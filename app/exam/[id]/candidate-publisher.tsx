'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

export function CandidatePublisher({ sessionId, stream }: { sessionId: string; stream: MediaStream }) {
  useEffect(() => {
    let stopped = false
    const client = createClient()
    let peer: RTCPeerConnection | null = null
    let channel: ReturnType<typeof client.channel> | null = null
    let userId = ''
    let examId = ''
    const sentIce = new Set<string>()
    const pendingIce: RTCIceCandidateInit[] = []
    async function send(type: 'offer' | 'ice', payload: unknown) {
      if (!userId || !examId) return
      await client.from('rtc_signals').insert({ exam_id: examId, session_id: sessionId, sender_id: userId, signal_type: type, payload })
    }
    async function start() {
      const [{ data: auth }, { data: session }] = await Promise.all([
        client.auth.getUser(), client.from('exam_sessions').select('exam_id').eq('id', sessionId).single(),
      ])
      if (stopped || !auth.user || !session) return
      userId = auth.user.id; examId = session.exam_id
      peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      stream.getTracks().forEach((track) => peer?.addTrack(track, stream))
      peer.onicecandidate = (event) => { if (event.candidate) void send('ice', event.candidate.toJSON()) }
      channel = client.channel(`candidate-video-${sessionId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rtc_signals', filter: `session_id=eq.${sessionId}` }, async (payload) => {
        const signal = payload.new as { sender_id: string; signal_type: string; payload: RTCSessionDescriptionInit | RTCIceCandidateInit }
        if (!peer || signal.sender_id === userId) return
        try {
          if (signal.signal_type === 'answer' && !peer.currentRemoteDescription) {
            await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
            for (const candidate of pendingIce.splice(0)) await peer.addIceCandidate(candidate)
          } else if (signal.signal_type === 'ice') {
            if (peer.remoteDescription) await peer.addIceCandidate(signal.payload as RTCIceCandidateInit)
            else pendingIce.push(signal.payload as RTCIceCandidateInit)
          }
        } catch { /* stale SDP or duplicate ICE; next session signal can recover */ }
      }).subscribe(async (status) => {
        if (status !== 'SUBSCRIBED' || stopped || !peer || sentIce.has('offer')) return
        sentIce.add('offer')
        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        await send('offer', offer)
      })
    }
    void start()
    return () => { stopped = true; peer?.close(); if (channel) void client.removeChannel(channel) }
  }, [sessionId, stream])
  return null
}
