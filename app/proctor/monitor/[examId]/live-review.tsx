'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ExternalLink, LoaderCircle, ShieldAlert } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Alert = { id: string; candidate_id: string; violation_type: string; severity: string; created_at: string; snapshot_url: string | null }
type Evidence = { id: string; violation_type: string; severity: string; created_at: string; snapshot_url: string | null }
type Review = { id: string; candidate_id: string; recruiter_approval: string; submitted_at: string | null; integrity_score: number | null; exam_score: number | null; evidence: Evidence[] }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function LiveReview({ examId }: { examId: string }) {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [reviewed, setReviewed] = useState<string[]>([])
  const supabase = createClient()

  useEffect(() => {
    if (!uuidPattern.test(examId)) return
    let active = true
    async function load() {
      const [alertResult, reviewResult] = await Promise.all([
        supabase.from('violations').select('id,candidate_id,violation_type,severity,created_at,snapshot_url').eq('exam_id', examId).order('created_at', { ascending: false }).limit(20),
        supabase.from('exam_sessions').select('id,candidate_id,recruiter_approval,submitted_at').eq('exam_id', examId).eq('status', 'submitted').order('submitted_at', { ascending: false }).limit(20),
      ])
      if (!active) return
      if (alertResult.error || reviewResult.error) { setError('Sign in as the exam recruiter or owner to load live review data.'); return }
      setAlerts(alertResult.data ?? [])
      const pending = (reviewResult.data ?? []).filter((row) => row.recruiter_approval === 'pending')
      const detailed = await Promise.all(pending.map(async (row) => {
        const [{ data: scoreData }, { data: evidence }] = await Promise.all([
          supabase.rpc('get_staff_session_review', { p_session_id: row.id }),
          supabase.from('violations').select('id,violation_type,severity,created_at,snapshot_url').eq('session_id', row.id).order('created_at', { ascending: true }),
        ])
        const score = Array.isArray(scoreData) ? scoreData[0] : scoreData
        return { ...row, integrity_score: score?.integrity_score ?? null, exam_score: score?.exam_score ?? null, evidence: evidence ?? [] }
      }))
      if (active) setReviews(detailed)
    }
    void load()
    const channel = supabase.channel(`monitor-${examId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'violations', filter: `exam_id=eq.${examId}` }, (payload) => {
        const incoming = payload.new as Alert
        setAlerts((current) => [incoming, ...current.filter((row) => row.id !== incoming.id)].slice(0, 20))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_sessions', filter: `exam_id=eq.${examId}` }, () => { void load() })
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [examId, supabase])

  async function openEvidence(path: string) {
    const { data, error: storageError } = await supabase.storage.from('violation-snapshots').createSignedUrl(path, 60)
    if (storageError || !data?.signedUrl) { setError('Evidence is unavailable or your account cannot view it.'); return }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  async function approve(review: Review) {
    if (!reviewed.includes(review.id)) return
    setBusy(review.id); setError('')
    const { error: updateError } = await supabase.from('exam_sessions').update({ recruiter_approval: 'approved' }).eq('id', review.id)
    if (updateError) setError('Approval failed. Confirm your staff role and database migration.')
    else { setReviews((current) => current.filter((row) => row.id !== review.id)); setReviewed((current) => current.filter((id) => id !== review.id)) }
    setBusy(null)
  }

  const label = (value: string) => value.toLowerCase().replaceAll('_', ' ')
  return <>
    <div className="feed-timeline live-feed">
      {!uuidPattern.test(examId) && <p className="live-empty">Use a real exam UUID in the URL to connect live data.</p>}
      {uuidPattern.test(examId) && alerts.length === 0 && <p className="live-empty">No integrity alerts have been recorded for this exam.</p>}
      <AnimatePresence initial={false}>{alerts.map((alert) => <motion.div className="feed-item" key={alert.id} layout initial={{ opacity: 0, x: 18, height: 0 }} animate={{ opacity: 1, x: 0, height: 'auto' }} exit={{ opacity: 0, x: -12, height: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 28 }}><span className={`feed-dot ${alert.severity === 'LOW' || alert.severity === 'MEDIUM' ? 'amber' : ''}`}/><div className="feed-item-main"><div className="feed-title"><b><ShieldAlert size={12}/> {label(alert.violation_type)}</b><span className={`feed-priority ${alert.severity === 'LOW' || alert.severity === 'MEDIUM' ? 'amber' : 'rose'}`}>{alert.severity}</span></div><span>{alert.candidate_id}</span><small>{new Date(alert.created_at).toLocaleTimeString()} {alert.snapshot_url && <button className="evidence-link" onClick={() => void openEvidence(alert.snapshot_url!)}>View evidence <ExternalLink size={10}/></button>}</small></div></motion.div>)}</AnimatePresence>
    </div>
    {reviews.length > 0 && <div className="review-queue"><div className="review-queue-title">Pending result approval <span>{reviews.length}</span></div>{reviews.map((review) => <div className="review-card" key={review.id}><div className="review-row"><span><b>{review.candidate_id}</b><small>Submitted {review.submitted_at ? new Date(review.submitted_at).toLocaleString() : 'recently'}</small></span><button className="review-open" onClick={() => setExpanded(expanded === review.id ? null : review.id)}>{expanded === review.id ? 'Close review' : 'Review evidence'}</button><button disabled={busy === review.id || !reviewed.includes(review.id)} title={reviewed.includes(review.id) ? 'Approve reviewed result' : 'Open evidence and mark the review complete first'} onClick={() => void approve(review)}>{busy === review.id ? <LoaderCircle className="spin" size={12}/> : <Check size={12}/>} Approve</button></div>{expanded === review.id && <div className="review-detail"><div className="review-score-pair"><span>Exam score <b>{review.exam_score ?? '—'}%</b></span><span>Integrity score <b>{review.integrity_score ?? '—'}%</b></span></div><div className="review-evidence-title">Evidence snapshots · {review.evidence.length}</div>{review.evidence.length ? review.evidence.map((item) => <div className="review-evidence-row" key={item.id}><span>{label(item.violation_type)} · {item.severity}</span><time>{new Date(item.created_at).toLocaleString()}</time>{item.snapshot_url ? <button onClick={() => void openEvidence(item.snapshot_url!)}>Open snapshot <ExternalLink size={10}/></button> : <small>No snapshot</small>}</div>) : <p className="live-empty">No violation snapshots were attached to this session.</p>}<label className="review-check"><input type="checkbox" checked={reviewed.includes(review.id)} onChange={(event) => setReviewed((current) => event.target.checked ? [...current, review.id] : current.filter((id) => id !== review.id))}/> I reviewed the score and available evidence for this candidate.</label></div>}</div>)}</div>}
    {error && <p className="live-review-error" role="status">{error}</p>}
  </>
}
