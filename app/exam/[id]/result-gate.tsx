'use client'

import { useEffect, useState } from 'react'
import { Check, Clock3, LoaderCircle, ShieldAlert, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Result = { result_state: string; submitted_at: string | null; results_release_at: string | null; exam_score: number | null; integrity_score: number | null }

export function ResultGate({ sessionId }: { sessionId: string }) {
  const [result, setResult] = useState<Result | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const client = createClient()

  useEffect(() => {
    let active = true
    const load = async () => {
      const { data, error: rpcError } = await client.rpc('get_candidate_result', { p_session_id: sessionId })
      if (rpcError) { if (active) setError('Result status is temporarily unavailable. Please refresh later.'); return }
      const row = (Array.isArray(data) ? data[0] : data) as Result | undefined
      if (!active || !row) return
      setResult(row); setError('')
      setSeconds(row.results_release_at ? Math.max(0, Math.ceil((new Date(row.results_release_at).getTime() - Date.now()) / 1000)) : 0)
    }
    void load()
    const poll = window.setInterval(() => void load(), 30_000)
    return () => { active = false; window.clearInterval(poll) }
  }, [client, sessionId])

  useEffect(() => {
    if (result?.result_state !== 'locked_24h') return
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [result?.result_state])

  const format = (value: number) => `${String(Math.floor(value / 3600)).padStart(2,'0')}:${String(Math.floor((value % 3600) / 60)).padStart(2,'0')}:${String(value % 60).padStart(2,'0')}`
  const pending = result?.result_state === 'pending_review'
  const flagged = result?.result_state === 'flagged_under_review'
  const locked = result?.result_state === 'locked_24h'
  const released = result?.result_state === 'released'

  return <section className="candidate-card result-card"><div className="candidate-icon">{released ? <Check size={22}/> : flagged ? <ShieldAlert size={22}/> : locked ? <Clock3 size={22}/> : <ShieldCheck size={22}/>}</div><div className="eyebrow">EXAM SUBMITTED</div><h1>{released ? 'Your results are ready' : flagged ? 'Your submission is under review' : locked ? 'Your result is approved' : 'Your exam is submitted'}</h1><p>{released ? 'Your recruiter has reviewed your submission and the release window has ended.' : flagged ? 'A recruiter is reviewing your exam. Your score will stay private until the review is resolved.' : pending ? 'A recruiter must review and approve your result before the release countdown begins.' : locked ? 'Your result will unlock when the 24-hour post-submission release window ends.' : 'Waiting for the secure result status from Supabase.'}</p>
    {locked && <div className="release-countdown"><span>RESULT RELEASE IN</span><strong>{format(seconds)}</strong><small>Release time: {result?.results_release_at ? new Date(result.results_release_at).toLocaleString() : '—'}</small></div>}
    {released && <div className="result-scores"><div><span>EXAM SCORE</span><strong>{result?.exam_score ?? '—'}%</strong></div><div><span>INTEGRITY SCORE</span><strong>{result?.integrity_score ?? '—'}%</strong></div></div>}
    {!result && !error && <div className="result-loading"><LoaderCircle className="spin" size={15}/> Checking result status…</div>}{error && <div className="candidate-error">{error}</div>}
    <div className="candidate-footer"><ShieldCheck size={13}/> Result status is protected by the database release gate.</div></section>
}
