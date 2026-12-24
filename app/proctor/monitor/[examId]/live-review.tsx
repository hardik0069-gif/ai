'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, LoaderCircle, ShieldAlert } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Alert = { id: string; candidate_id: string; violation_type: string; severity: string; created_at: string; snapshot_url: string | null }
type Review = { id: string; candidate_id: string; recruiter_approval: string; submitted_at: string | null }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function LiveReview({ examId }: { examId: string }) {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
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
      setReviews((reviewResult.data ?? []).filter((row) => row.recruiter_approval === 'pending'))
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
    setBusy(review.id); setError('')
    const { error: updateError } = await supabase.from('exam_sessions').update({ recruiter_approval: 'approved' }).eq('id', review.id)
    if (updateError) setError('Approval failed. Confirm your staff role and database migration.')
    else setReviews((current) => current.filter((row) => row.id !== review.id))
    setBusy(null)
  }

  const label = (value: string) => value.toLowerCase().replaceAll('_', ' ')
  return <>
    <div className="feed-timeline live-feed">
      {!uuidPattern.test(examId) && <p className="live-empty">Use a real exam UUID in the URL to connect live data.</p>}
      {uuidPattern.test(examId) && alerts.length === 0 && <p className="live-empty">No integrity alerts have been recorded for this exam.</p>}
      {alerts.map((alert) => <div className="feed-item" key={alert.id}><span className={`feed-dot ${alert.severity === 'LOW' || alert.severity === 'MEDIUM' ? 'amber' : ''}`}/><div className="feed-item-main"><div className="feed-title"><b><ShieldAlert size={12}/> {label(alert.violation_type)}</b><span className={`feed-priority ${alert.severity === 'LOW' || alert.severity === 'MEDIUM' ? 'amber' : 'rose'}`}>{alert.severity}</span></div><span>{alert.candidate_id}</span><small>{new Date(alert.created_at).toLocaleTimeString()} {alert.snapshot_url && <button className="evidence-link" onClick={() => void openEvidence(alert.snapshot_url!)}>View evidence <ExternalLink size={10}/></button>}</small></div></div>)}
    </div>
    {reviews.length > 0 && <div className="review-queue"><div className="review-queue-title">Pending result approval <span>{reviews.length}</span></div>{reviews.map((review) => <div className="review-row" key={review.id}><span><b>{review.candidate_id}</b><small>{review.submitted_at ? new Date(review.submitted_at).toLocaleString() : 'Submitted'}</small></span><button disabled={busy === review.id} onClick={() => void approve(review)}>{busy === review.id ? <LoaderCircle className="spin" size={12}/> : <Check size={12}/>} Approve</button></div>)}</div>}
    {error && <p className="live-review-error" role="status">{error}</p>}
  </>
}
