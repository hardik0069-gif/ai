'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Detection = { x: number; y: number; width: number; height: number; score: number }
type Message = { kind: 'ready' } | { kind: 'error'; message: string } | { kind: 'result'; id: number; detections: Detection[] }
const modelUrl = process.env.NEXT_PUBLIC_YOLO11_MODEL_URL || 'https://huggingface.co/unileon-robotics/YOLO11-ONNX/resolve/main/yolo11n.onnx'

export function YoloDeviceMonitor({ sessionId, stream }: { sessionId: string; stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null)
  const lastAlert = useRef(0)
  const [status, setStatus] = useState('Loading YOLOv11 model…')
  const [phoneFound, setPhoneFound] = useState(false)

  useEffect(() => {
    const element = video.current
    if (!element) return
    element.srcObject = stream
    let disposed = false
    let ready = false
    let inFlight = false
    let sequence = 0
    const client = createClient()
    const worker = new Worker(new URL('./yolo.worker.ts', import.meta.url), { type: 'module' })
    worker.postMessage({ kind: 'init', modelUrl })
    worker.onmessage = (event: MessageEvent<Message>) => {
      if (disposed) return
      if (event.data.kind === 'ready') { ready = true; setStatus('YOLOv11 worker active · local inference'); return }
      if (event.data.kind === 'error') { ready = false; setStatus(`Device model unavailable · ${event.data.message.slice(0, 70)}`); return }
      const resultMessage = event.data
      inFlight = false
      const detected = resultMessage.detections.length > 0
      setPhoneFound(detected)
      if (!detected || Date.now() - lastAlert.current < 20_000) return
      lastAlert.current = Date.now()
      void (async () => {
        const [{ data: { user } }, { data: session }] = await Promise.all([
          client.auth.getUser(), client.from('exam_sessions').select('exam_id,candidate_id,started_at').eq('id', sessionId).single(),
        ])
        if (!user || !session || !video.current) return
        const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480
        const context = canvas.getContext('2d')
        if (!context) return
        context.drawImage(video.current, 0, 0, 640, 480)
        const snapshot = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.58))
        let snapshotUrl: string | null = null
        if (snapshot && snapshot.size <= 200 * 1024) {
          const path = `${sessionId}/${crypto.randomUUID()}.jpg`
          const { error: uploadError } = await client.storage.from('violation-snapshots').upload(path, snapshot, { contentType: 'image/jpeg' })
          if (!uploadError) snapshotUrl = path
        }
        await client.from('violations').insert({ session_id: sessionId, exam_id: session.exam_id, candidate_id: session.candidate_id, violation_type: 'CELL_PHONE_DETECTED', severity: 'CRITICAL', confidence: Math.max(...resultMessage.detections.map((item) => item.score)), snapshot_url: snapshotUrl, timestamp_ms: Math.max(0, Date.now() - new Date(session.started_at).getTime()), metadata: { source: 'yolo11n_onnx_worker', detection_count: resultMessage.detections.length } })
      })()
    }
    const timer = window.setInterval(async () => {
      if (!ready || inFlight || disposed || element.readyState < 2) return
      inFlight = true
      try {
        const bitmap = await createImageBitmap(element, { resizeWidth: 640, resizeHeight: 480 })
        sequence += 1
        worker.postMessage({ kind: 'frame', id: sequence, bitmap }, [bitmap])
      } catch { inFlight = false }
    }, 700)
    return () => { disposed = true; window.clearInterval(timer); worker.terminate() }
  }, [sessionId, stream])

  return <><video ref={video} autoPlay muted playsInline className="yolo-monitor-video" aria-hidden="true"/><div className={`device-monitor-status ${phoneFound ? 'device-alert' : ''}`}><i/> {phoneFound ? 'Phone detection needs review' : status}</div></>
}
