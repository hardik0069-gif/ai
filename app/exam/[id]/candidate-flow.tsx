'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, Expand, LoaderCircle, ShieldCheck, Video } from 'lucide-react'
import { FaceLandmarker, FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision'
import { createClient } from '@/lib/supabase/client'
import { CandidatePublisher } from './candidate-publisher'
import { ResultGate } from './result-gate'

type Question = { id: string; position: number; prompt: string; options: string[] }

export function CandidateFlow({ sessionId }: { sessionId: string }) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [consent, setConsent] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [index, setIndex] = useState(0)
  const [seconds, setSeconds] = useState(3600)
  const [submitted, setSubmitted] = useState(false)
  const [faceCount, setFaceCount] = useState<number | null>(null)
  const [aiStatus, setAiStatus] = useState('Starting local face monitor…')
  const videoRef = useRef<HTMLVideoElement>(null)
  const lastSignal = useRef<Record<string, number>>({})
  const lastTelemetry = useRef(0)
  const supabase = createClient()

  useEffect(() => { if (videoRef.current && stream) videoRef.current.srcObject = stream }, [stream])
  useEffect(() => () => stream?.getTracks().forEach((track) => track.stop()), [stream])
  useEffect(() => { if (!questions.length || submitted) return; const timer = window.setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000); return () => window.clearInterval(timer) }, [questions.length, submitted])
  useEffect(() => {
    if (!questions.length || submitted) return
    const heartbeat = async () => { await supabase.from('exam_sessions').update({ last_heartbeat_at: new Date().toISOString() }).eq('id', sessionId) }
    void heartbeat()
    const timer = window.setInterval(() => void heartbeat(), 15_000)
    return () => window.clearInterval(timer)
  }, [questions.length, submitted, sessionId, supabase])
  useEffect(() => {
    if (seconds !== 0 || !questions.length || submitted) return
    void supabase.rpc('submit_exam', { p_session_id: sessionId }).then(({ error: submitError }) => {
      if (submitError) setError('Time expired, but automatic submission failed. Please press Submit exam now.')
      else setSubmitted(true)
    })
  }, [seconds, questions.length, submitted, sessionId, supabase])

  useEffect(() => {
    if (!stream || !questions.length || submitted) return
    const activeStream = stream
    let cancelled = false
    let frame = 0
    let lastFrame = 0
    let missingTicks = 0
    let voiceStarted = 0
    let lastVoiceSignal = 0
    let sessionInfo: { exam_id: string; candidate_id: string; started_at: string } | null = null
    let landmarker: FaceLandmarker | null = null
    let objectDetector: ObjectDetector | null = null
    let lastObjectDetection = 0
    let audioContext: AudioContext | null = null
    let onVisibility: (() => void) | null = null
    let onFullscreen: (() => void) | null = null
    let onClipboard: ((event: Event) => void) | null = null
    let onContextMenu: ((event: Event) => void) | null = null
    let analyser: AnalyserNode | null = null
    const audioSamples = new Float32Array(512)
    async function start() {
      try {
        const [vision, sessionResult] = await Promise.all([
          FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'),
          supabase.from('exam_sessions').select('exam_id,candidate_id,started_at').eq('id', sessionId).single(),
        ])
        if (sessionResult.error || !sessionResult.data || cancelled) throw new Error('Session monitoring is not available.')
        sessionInfo = sessionResult.data
        onVisibility = () => { if (document.hidden && sessionInfo) void recordSignal('TAB_SWITCH', sessionInfo) }
        document.addEventListener('visibilitychange', onVisibility)
        onFullscreen = () => { if (!document.fullscreenElement && sessionInfo) void recordSignal('FULLSCREEN_EXIT', sessionInfo) }
        document.addEventListener('fullscreenchange', onFullscreen)
        onClipboard = (event) => { event.preventDefault(); if (sessionInfo) void recordSignal('CLIPBOARD_LOCK', sessionInfo) }
        onContextMenu = (event) => { event.preventDefault(); if (sessionInfo) void recordSignal('CLIPBOARD_LOCK', sessionInfo) }
        for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, onClipboard)
        document.addEventListener('contextmenu', onContextMenu)
        audioContext = new AudioContext()
        analyser = audioContext.createAnalyser()
        analyser.fftSize = 512
        const microphone = activeStream.getAudioTracks()[0]
        if (microphone) audioContext.createMediaStreamSource(new MediaStream([microphone])).connect(analyser)
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate: 'GPU' },
          runningMode: 'VIDEO', numFaces: 3, outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
        })
        try {
          objectDetector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite', delegate: 'GPU' },
            runningMode: 'VIDEO', scoreThreshold: 0.62, maxResults: 6, categoryAllowlist: ['cell phone'],
          })
        } catch { objectDetector = null }
        if (!cancelled) setAiStatus(objectDetector ? 'Face and phone monitor active · local inference' : 'Face monitor active · device model unavailable')
        const tick = (now: number) => {
          if (cancelled) return
          frame = requestAnimationFrame(tick)
          const video = videoRef.current
          if (!landmarker || !video || video.readyState < 2 || now - lastFrame < 250) return
          lastFrame = now
          try {
            const inferenceStarted = performance.now()
            const result = landmarker.detectForVideo(video, now)
            const faces = result.faceLandmarks
            setFaceCount(faces.length)
            let gazeX: number | null = null
            let gazeY: number | null = null
            let headYaw: number | null = null
            let headPitch: number | null = null
            const face = faces[0]
            if (face?.[468] && face[473] && face[33] && face[133] && face[362] && face[263]) {
              const relative = (pointX: number, edgeA: number, edgeB: number) => {
                const low = Math.min(edgeA, edgeB); const width = Math.abs(edgeA - edgeB)
                return width > 0.001 ? (pointX - low) / width : 0.5
              }
              const leftRatio = relative(face[468].x, face[33].x, face[133].x)
              const rightRatio = relative(face[473].x, face[362].x, face[263].x)
              gazeX = ((leftRatio + rightRatio) / 2) - 0.5
              const upper = [face[159].y, face[386].y].filter(Number.isFinite)
              const lower = [face[145].y, face[374].y].filter(Number.isFinite)
              const eyeTop = upper.length ? upper.reduce((sum, value) => sum + value, 0) / upper.length : 0
              const eyeBottom = lower.length ? lower.reduce((sum, value) => sum + value, 0) / lower.length : 0
              const irisY = (face[468].y + face[473].y) / 2
              gazeY = eyeBottom - eyeTop > 0.001 ? (irisY - eyeTop) / (eyeBottom - eyeTop) - 0.5 : 0
              const outerLeft = Math.min(face[33].x, face[133].x, face[362].x, face[263].x)
              const outerRight = Math.max(face[33].x, face[133].x, face[362].x, face[263].x)
              const eyeWidth = outerRight - outerLeft
              headYaw = eyeWidth > 0.001 ? (((face[1].x - outerLeft) / eyeWidth) - 0.5) * 100 : 0
              headPitch = eyeBottom - eyeTop > 0.001 ? ((face[1].y - (eyeTop + eyeBottom) / 2) / (eyeBottom - eyeTop)) * 10 : 0
              if (sessionInfo && (leftRatio < 0.16 || leftRatio > 0.84 || rightRatio < 0.16 || rightRatio > 0.84)) void recordSignal('OFF_SCREEN_GAZE', sessionInfo)
            }
            if (objectDetector && now - lastObjectDetection > 900) {
              lastObjectDetection = now
              const detected = objectDetector.detectForVideo(video, now).detections.some((item) => item.categories.some((category) => category.categoryName.toLowerCase() === 'cell phone' && category.score >= 0.62))
              if (detected && sessionInfo) void recordSignal('CELL_PHONE_DETECTED', sessionInfo)
            }
            if (analyser) {
              analyser.getFloatTimeDomainData(audioSamples)
              const rms = Math.sqrt(audioSamples.reduce((sum, value) => sum + value * value, 0) / audioSamples.length)
              if (rms > 0.055) {
                if (!voiceStarted) voiceStarted = Date.now()
                if (Date.now() - voiceStarted > 1600 && Date.now() - lastVoiceSignal > 20_000 && sessionInfo) {
                  lastVoiceSignal = Date.now()
                  void recordSignal('BACKGROUND_SPEECH', sessionInfo)
                }
              } else voiceStarted = 0
            }
            if (sessionInfo && Date.now() - lastTelemetry.current >= 10_000) {
              lastTelemetry.current = Date.now()
              void supabase.from('telemetry').insert({ session_id: sessionId, exam_id: sessionInfo.exam_id, candidate_id: sessionInfo.candidate_id, fps_rate: 4, ai_latency_ms: Math.round(performance.now() - inferenceStarted), face_count: faces.length, gaze_vector_x: gazeX, gaze_vector_y: gazeY, head_pose_yaw: headYaw, head_pose_pitch: headPitch, ws_status: 'connected' })
            }
            if (faces.length === 0) missingTicks += 1
            else missingTicks = 0
            if (sessionInfo && missingTicks >= 5) void recordSignal('MISSING_CANDIDATE', sessionInfo)
            if (sessionInfo && faces.length > 1) void recordSignal('MULTIPLE_FACES', sessionInfo)
          } catch { setAiStatus('Face monitor paused · camera unavailable') }
        }
        frame = requestAnimationFrame(tick)
      } catch { if (!cancelled) setAiStatus('Face monitor unavailable · check network and reload') }
    }
    async function recordSignal(type: string, info: { exam_id: string; candidate_id: string; started_at: string }) {
      const now = Date.now()
      if (now - (lastSignal.current[type] ?? 0) < 15_000) return
      lastSignal.current[type] = now
      const severity = type === 'MULTIPLE_FACES' || type === 'MISSING_CANDIDATE' ? 'HIGH' : 'LOW'
      let snapshot_url: string | null = null
      const video = videoRef.current
      if (video?.videoWidth && video.videoHeight) {
        const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480
        const context = canvas.getContext('2d')
        if (context) {
          context.drawImage(video, 0, 0, 640, 480)
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.58))
          if (blob && blob.size <= 200 * 1024) {
            const path = `${sessionId}/${crypto.randomUUID()}.jpg`
            const { error } = await supabase.storage.from('violation-snapshots').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
            if (!error) snapshot_url = path
          }
        }
      }
      const source = type === 'BACKGROUND_SPEECH' ? 'web_audio_vad' : type === 'TAB_SWITCH' ? 'document_visibility' : 'mediapipe_face_landmarker'
      await supabase.from('violations').insert({ session_id: sessionId, exam_id: info.exam_id, candidate_id: info.candidate_id, violation_type: type, severity, confidence: 0.6, snapshot_url, timestamp_ms: Math.max(0, now - new Date(info.started_at).getTime()), metadata: { source } })
    }
    void start()
    return () => {
      cancelled = true
      if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
      if (onFullscreen) document.removeEventListener('fullscreenchange', onFullscreen)
      if (onClipboard) for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, onClipboard)
      if (onContextMenu) document.removeEventListener('contextmenu', onContextMenu)
      cancelAnimationFrame(frame); landmarker?.close(); objectDetector?.close(); void audioContext?.close()
    }
  }, [stream, questions.length, submitted, sessionId, supabase])

  async function enableCamera() {
    setError('')
    try { setStream(await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: true })) }
    catch { setError('Camera and microphone access is required. Check browser permissions and try again.') }
  }

  async function captureBaseline() {
    if (!videoRef.current || !consent) return
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
    setStarting(true); setError('')
    try {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Camera capture is unavailable.')
      context.drawImage(videoRef.current, 0, 0, 640, 480)
      const jpeg = canvas.toDataURL('image/jpeg', 0.62)
      const response = await fetch('/api/candidate/baseline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, jpeg }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Unable to start exam.')
      const { data: session } = await supabase.from('exam_sessions').select('exam_id').eq('id', sessionId).single()
      if (!session) throw new Error('Could not load this exam session.')
      const [{ data: exam }, { data: questionRows }, { data: answerRows }] = await Promise.all([
        supabase.from('exams').select('duration_minutes').eq('id', session.exam_id).single(),
        supabase.from('exam_questions').select('id,position,prompt,options').eq('exam_id', session.exam_id).order('position'),
        supabase.from('candidate_answers').select('question_id,selected_option').eq('session_id', sessionId),
      ])
      if (!questionRows?.length) throw new Error('The organizer has not added questions to this exam yet.')
      setSeconds((exam?.duration_minutes ?? 60) * 60); setQuestions(questionRows as Question[]); setAnswers(Object.fromEntries((answerRows ?? []).map((row) => [row.question_id, row.selected_option])))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to start exam.') }
    finally { setStarting(false) }
  }

  async function choose(option: number) {
    const question = questions[index]
    if (!question) return
    setAnswers((prev) => ({ ...prev, [question.id]: option }))
    const { error: saveError } = await supabase.from('candidate_answers').upsert({ session_id: sessionId, question_id: question.id, selected_option: option, answered_at: new Date().toISOString() })
    if (saveError) setError('Your answer could not be saved. Check your connection before continuing.')
    else setError('')
  }

  async function submit() {
    const { error: submitError } = await supabase.rpc('submit_exam', { p_session_id: sessionId })
    if (submitError) setError('Submission failed. Please check your connection and retry.')
    else { setSubmitted(true); stream?.getTracks().forEach((track) => track.stop()) }
  }

  const question = questions[index]
  if (submitted) return <ResultGate sessionId={sessionId}/>
  if (questions.length && question) return <div className="exam-view"><CandidatePublisher sessionId={sessionId} stream={stream!}/><header className="exam-bar"><span className="exam-live"><i/> EXAM IN PROGRESS</span><span className="exam-ai">{aiStatus} · {faceCount ?? "…"} face(s)</span><span>Question {index + 1} of {questions.length}</span><span className="exam-timer"><Clock3 size={15}/> {String(Math.floor(seconds / 60)).padStart(2,'0')}:{String(seconds % 60).padStart(2,'0')}</span><button className="button button-secondary" onClick={() => document.documentElement.requestFullscreen?.()}><Expand size={14}/> Fullscreen</button></header><main className="question-area"><div className="question-count">QUESTION {String(question.position).padStart(2, '0')}</div><h1>{question.prompt}</h1><div className="answer-options">{question.options.map((option, i) => <button key={i} className={`answer-option ${answers[question.id] === i ? 'selected' : ''}`} onClick={() => void choose(i)}><span>{String.fromCharCode(65 + i)}</span>{option}{answers[question.id] === i && <Check size={16}/>}</button>)}</div>{error && <div className="candidate-error">{error}</div>}<div className="question-controls"><button className="button button-secondary" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}><ChevronLeft size={15}/> Previous</button><span>{Object.keys(answers).length} of {questions.length} answered</span>{index < questions.length - 1 ? <button className="button button-primary" onClick={() => setIndex((i) => i + 1)}>Next question <ChevronRight size={15}/></button> : <button className="button button-primary" onClick={() => void submit()}>Submit exam <Check size={15}/></button>}</div></main><aside className="exam-security"><ShieldCheck size={15}/> Your questions and answers are private to this exam.</aside></div>
  return <section className="candidate-card preflight-card"><div className="candidate-icon"><Video size={22}/></div><div className="eyebrow">STEP 2 OF 3 · DEVICE CHECK</div><h1>Prepare your workspace</h1><p>We’ll check your camera and microphone, then capture a baseline image for this session.</p><div className="camera-preview">{stream ? <video ref={videoRef} autoPlay muted playsInline/> : <div className="camera-placeholder"><Video size={24}/><span>Camera preview appears here</span></div>}</div>{stream ? <div className="device-pass"><Check size={14}/> Camera and microphone connected</div> : <button className="button button-secondary camera-button" onClick={() => void enableCamera()}><Video size={15}/> Run device check</button>}{stream && <div className="device-pass">{aiStatus}</div>}<label className="consent-line"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}/> I consent to private camera monitoring, face/device detection, microphone level analysis, and compressed evidence snapshots for this exam.</label>{error && <div className="candidate-error"><CircleAlert size={13}/> {error}</div>}<button className="button button-primary candidate-submit" disabled={!stream || !consent || starting} onClick={() => void captureBaseline()}>{starting ? <LoaderCircle className="spin" size={16}/> : <>Capture baseline and start <ChevronRight size={15}/></>}</button></section>
}
