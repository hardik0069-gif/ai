'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, LoaderCircle, Video, Wifi } from 'lucide-react'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { createClient } from '@/lib/supabase/client'

type Session = { id: string; candidate_id: string; started_at: string; last_heartbeat_at: string }
type Signal = { session_id: string; sender_id: string; signal_type: 'offer' | 'answer' | 'ice'; payload: RTCSessionDescriptionInit | RTCIceCandidateInit }
type PeerView = { candidateId: string; stream?: MediaStream; connected: boolean; lastHeartbeat: string }
type OverlayTarget = { video: HTMLVideoElement; canvas: HTMLCanvasElement; landmarks: { x: number; y: number }[] | null }

export function LiveVideoGrid({ examId }: { examId: string }) {
  const [views, setViews] = useState<Record<string, PeerView>>({})
  const [message, setMessage] = useState('Connecting to live candidate sessions…')
  const [now, setNow] = useState(Date.now())
  const [layout, setLayout] = useState<1 | 2 | 3>(2)
  const [page, setPage] = useState(0)
  const peers = useRef(new Map<string, RTCPeerConnection>())
  const pendingIce = useRef(new Map<string, RTCIceCandidateInit[]>())
  const overlayTargets = useRef(new Map<string, OverlayTarget>())
  const started = useRef(false)
  const client = createClient()

  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(timer) }, [])

  useEffect(() => {
    let disposed = false
    let animationFrame = 0
    let landmarker: FaceLandmarker | null = null
    let lastInference = 0
    let targetIndex = 0
    const targetsRef = overlayTargets.current
    async function startOverlay() {
      try {
        const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm')
        const model = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate: 'GPU' },
          runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
        })
        if (disposed) { model.close(); return }
        landmarker = model
        const draw = (now: number) => {
          if (disposed) return
          const targets = [...targetsRef.values()]
          if (landmarker && targets.length && now - lastInference >= 250) {
            lastInference = now
            const target = targets[targetIndex % targets.length]
            targetIndex += 1
            if (target.video.readyState >= 2) {
              try { target.landmarks = landmarker.detectForVideo(target.video, now).faceLandmarks[0] ?? null } catch { target.landmarks = null }
            }
          }
          for (const target of targets) {
            const width = target.video.videoWidth
            const height = target.video.videoHeight
            if (!width || !height) continue
            if (target.canvas.width !== width || target.canvas.height !== height) { target.canvas.width = width; target.canvas.height = height }
            const context = target.canvas.getContext('2d')
            if (!context) continue
            context.clearRect(0, 0, width, height)
            const face = target.landmarks
            if (!face?.length) continue
            let minX = 1; let minY = 1; let maxX = 0; let maxY = 0
            for (const point of face) { minX = Math.min(minX, point.x); minY = Math.min(minY, point.y); maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y) }
            context.strokeStyle = 'rgba(87, 235, 213, .9)'
            context.lineWidth = Math.max(2, width / 480)
            context.shadowColor = '#51dec9'
            context.shadowBlur = 12
            context.strokeRect(minX * width, minY * height, (maxX - minX) * width, (maxY - minY) * height)
            const irisLeft = face[468]; const irisRight = face[473]
            if (irisLeft && irisRight) {
              const eyeX = ((face[33].x + face[133].x + face[362].x + face[263].x) / 4) * width
              const eyeY = ((face[159].y + face[145].y + face[386].y + face[374].y) / 4) * height
              const irisX = ((irisLeft.x + irisRight.x) / 2) * width
              const irisY = ((irisLeft.y + irisRight.y) / 2) * height
              context.beginPath(); context.moveTo(eyeX, eyeY); context.lineTo(irisX, irisY); context.stroke()
              context.fillStyle = '#9affec'; context.beginPath(); context.arc(irisX, irisY, Math.max(3, width / 180), 0, Math.PI * 2); context.fill()
            }
          }
          animationFrame = requestAnimationFrame(draw)
        }
        animationFrame = requestAnimationFrame(draw)
      } catch { /* Live video remains available if overlay assets or GPU support are unavailable. */ }
    }
    void startOverlay()
    return () => { disposed = true; cancelAnimationFrame(animationFrame); landmarker?.close(); targetsRef.clear() }
  }, [])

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
  const pageSize = layout * layout
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleEntries = entries.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const registerOverlay = useCallback((key: string, target: OverlayTarget | null) => { if (target) overlayTargets.current.set(key, target); else overlayTargets.current.delete(key) }, [])
  return <div className="live-grid-wrap">
    <div className="live-grid-toolbar">
      <span>Candidate feeds <b>{entries.length}</b></span>
      <div className="live-grid-controls">
        <div className="layout-switch" role="group" aria-label="Candidate video layout">
          {([1, 2, 3] as const).map((size) => <button key={size} type="button" aria-label={`${size} by ${size} grid`} aria-pressed={layout === size} className={layout === size ? 'active' : ''} onClick={() => { setLayout(size); setPage(0) }}>{size}×{size}</button>)}
        </div>
        {pageCount > 1 && <div className="live-grid-pager"><button type="button" aria-label="Previous candidate page" disabled={currentPage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}><ChevronLeft size={15}/></button><span>{currentPage + 1} / {pageCount}</span><button type="button" aria-label="Next candidate page" disabled={currentPage >= pageCount - 1} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}><ChevronRight size={15}/></button></div>}
      </div>
    </div>
    <section className="live-video-grid" style={{ gridTemplateColumns: `repeat(${layout}, minmax(0, 1fr))` }}>
      {visibleEntries.length ? visibleEntries.map(([id, view], index) => {
        const stale = now - new Date(view.lastHeartbeat).getTime() > 45_000
        return <motion.article className={`video-card ${stale ? 'video-flagged' : ''}`} key={id} layout initial={{ opacity: 0, y: 14, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 280, damping: 24, delay: index * .04 }} whileHover={{ y: -3 }}>
          <div className="live-video-surface">{view.stream ? <RemoteVideo key={id} id={id} stream={view.stream} register={registerOverlay}/> : <div className="camera-placeholder"><LoaderCircle className="spin" size={22}/><span>{stale ? 'Candidate heartbeat lost' : 'Waiting for candidate camera…'}</span></div>}<span className="cam-status"><i/> {stale ? 'SESSION STALE' : view.connected ? 'CAMERA LIVE' : 'CONNECTING'}</span><span className="video-time"><Wifi size={12}/> {view.connected && !stale ? 'P2P CONNECTED' : stale ? 'HEARTBEAT LOST' : 'SIGNALING'}</span></div>
          <div className="video-meta"><span className="video-person"><b>{view.candidateId}</b><small>{id}</small></span><span className={`status ${view.connected && !stale ? 'status-clear' : 'status-review'}`}><i/> {stale ? 'Stale' : view.connected ? 'Live' : 'Connecting'}</span></div>
        </motion.article>
      }) : <div className="live-video-empty"><Video size={22}/><span>{entries.length ? 'No candidate sessions on this page.' : message}</span></div>}
    </section>
  </div>
}

function RemoteVideo({ id, stream, register }: { id: string; stream: MediaStream; register: (id: string, target: OverlayTarget | null) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!video.current || !canvas.current) return
    video.current.srcObject = stream
    const target: OverlayTarget = { video: video.current, canvas: canvas.current, landmarks: null }
    register(id, target)
    return () => register(id, null)
  }, [id, register, stream])
  return <><video className="remote-video" ref={video} autoPlay playsInline/><canvas className="face-overlay" ref={canvas} aria-hidden="true"/></>
}
