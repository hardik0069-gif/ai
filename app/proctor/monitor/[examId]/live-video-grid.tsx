'use client'

import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Video, Wifi } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Session = { id: string; candidate_id: string; started_at: string; last_heartbeat_at: string }
type Signal = { session_id: string; sender_id: string; signal_type: 'offer' | 'answer' | 'ice'; payload: RTCSessionDescriptionInit | RTCIceCandidateInit }
type PeerView = { candidateId: string; stream?: MediaStream; connected: boolean; lastHeartbeat: string }

export function LiveVideoGrid({ examId }: { examId: string }) {
  const [views, setViews] = useState<Record<string, PeerView>>({})
  const [message, setMessage] = useState('Connecting to live candidate sessions…')
  const [now, setNow] = useState(Date.now())
  const peers = useRef(new Map<string, RTCPeerConnection>())
  const pendingIce = useRef(new Map<string, RTCIceCandidateInit[]>())
  const started = useRef(false)
  const client = createClient()

  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(timer) }, [])

  useEffect(() => {
    let disposed = false
    let userId = ''
    const peerConnections = peers.current
    const channel = client.channel(`proctor-video-${examId}`)
    function getPeer(session: Session) {
      let peer = peerConnections.get(session.id)
      if (peer) {
        setViews((current) => ({ ...current, [session.id]: { ...current[session.id], candidateId: session.candidate_id, lastHeartbeat: session.last_heartbeat_at } }))
        return peer
      }
      peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      peerConnections.set(session.id, peer)
      setViews((current) => ({ ...current, [session.id]: { candidateId: session.candidate_id, connected: false, lastHeartbeat: session.last_heartbeat_at } }))
      peer.ontrack = (event) => {
        const media = event.streams[0]
        if (media) setViews((current) => ({ ...current, [session.id]: { candidateId: session.candidate_id, stream: media, connected: true, lastHeartbeat: session.last_heartbeat_at } }))
      }
      peer.onconnectionstatechange = () => setViews((current) => ({ ...current, [session.id]: { ...current[session.id], candidateId: session.candidate_id, lastHeartbeat: session.last_heartbeat_at, connected: peer?.connectionState === 'connected' } }))
      peer.onicecandidate = (event) => {
        if (event.candidate && userId) void client.from('rtc_signals').insert({ exam_id: examId, session_id: session.id, sender_id: userId, signal_type: 'ice', payload: event.candidate.toJSON() })
      }
      return peer
    }
    async function handleSignal(signal: Signal, session: Session) {
      if (!userId || signal.sender_id === userId || disposed) return
      const peer = getPeer(session)
      try {
        if (signal.signal_type === 'offer' && !peer.currentRemoteDescription) {
          await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
          for (const candidate of pendingIce.current.get(session.id) ?? []) await peer.addIceCandidate(candidate)
          pendingIce.current.delete(session.id)
          const answer = await peer.createAnswer()
          await peer.setLocalDescription(answer)
          await client.from('rtc_signals').insert({ exam_id: examId, session_id: session.id, sender_id: userId, signal_type: 'answer', payload: answer })
        } else if (signal.signal_type === 'ice') {
          if (peer.remoteDescription) await peer.addIceCandidate(signal.payload as RTCIceCandidateInit)
          else pendingIce.current.set(session.id, [...(pendingIce.current.get(session.id) ?? []), signal.payload as RTCIceCandidateInit])
        }
      } catch { setMessage('A camera peer connection failed. Candidate may need to reload.') }
    }
    async function loadSessions() {
      const { data, error } = await client.from('exam_sessions').select('id,candidate_id,started_at,last_heartbeat_at').eq('exam_id', examId).eq('status', 'in_progress')
      if (error) { if (!disposed) setMessage('Sign in as this exam’s recruiter or owner to view live video.'); return }
      const sessions = (data ?? []) as Session[]
      if (!sessions.length) { setMessage('Waiting for candidates to finish device setup…'); return }
      setMessage('Waiting for candidate cameras to connect…')
      for (const session of sessions) {
        if (disposed) return
        const peer = getPeer(session)
        const { data: offers } = await client.from('rtc_signals').select('session_id,sender_id,signal_type,payload').eq('session_id', session.id).eq('signal_type', 'offer').order('created_at')
        for (const offer of (offers ?? []) as Signal[]) await handleSignal(offer, session)
        void peer
      }
    }
    async function start() {
      const { data: { user } } = await client.auth.getUser()
      if (!user || disposed) { setMessage('Sign in as staff to view live video.'); return }
      userId = user.id
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rtc_signals', filter: `exam_id=eq.${examId}` }, async (payload) => {
        const signal = payload.new as Signal
        const { data } = await client.from('exam_sessions').select('id,candidate_id,started_at,last_heartbeat_at').eq('id', signal.session_id).eq('status', 'in_progress').maybeSingle()
        if (data) await handleSignal(signal, data as Session)
      }).on('postgres_changes', { event: '*', schema: 'public', table: 'exam_sessions', filter: `exam_id=eq.${examId}` }, () => { void loadSessions() }).subscribe(() => {
        if (!started.current) { started.current = true; void loadSessions() }
      })
    }
    void start()
    return () => { disposed = true; void client.removeChannel(channel); peerConnections.forEach((peer) => peer.close()); peerConnections.clear() }
  }, [client, examId])

  const entries = Object.entries(views)
  return <section className="live-video-grid">{entries.length ? entries.map(([id, view]) => { const stale = now - new Date(view.lastHeartbeat).getTime() > 45_000; return <article className={`video-card ${stale ? 'video-flagged' : ''}`} key={id}><div className="live-video-surface">{view.stream ? <RemoteVideo stream={view.stream}/> : <div className="camera-placeholder"><LoaderCircle className="spin" size={22}/><span>{stale ? 'Candidate heartbeat lost' : 'Waiting for candidate camera…'}</span></div>}<span className="cam-status"><i/> {stale ? 'SESSION STALE' : view.connected ? 'CAMERA LIVE' : 'CONNECTING'}</span><span className="video-time"><Wifi size={12}/> {view.connected && !stale ? 'P2P CONNECTED' : stale ? 'HEARTBEAT LOST' : 'SIGNALING'}</span></div><div className="video-meta"><span className="video-person"><b>{view.candidateId}</b><small>{id}</small></span><span className={`status ${view.connected && !stale ? 'status-clear' : 'status-review'}`}><i/> {stale ? 'Stale' : view.connected ? 'Live' : 'Connecting'}</span></div></article>}) : <div className="live-video-empty"><Video size={22}/><span>{message}</span></div>}</section>
}

function RemoteVideo({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (video.current) video.current.srcObject = stream }, [stream])
  return <video className="remote-video" ref={video} autoPlay playsInline/>
}
