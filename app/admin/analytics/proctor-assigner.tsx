'use client'

import { useCallback, useEffect, useState } from 'react'
import { LoaderCircle, UserPlus, X } from 'lucide-react'

type Exam = { id: string; title: string }
type Proctor = { proctor_id: string; email?: string | null; full_name?: string | null }

export function ProctorAssigner() {
  const [exams, setExams] = useState<Exam[]>([])
  const [examId, setExamId] = useState('')
  const [email, setEmail] = useState('')
  const [proctors, setProctors] = useState<Proctor[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { void fetch('/api/exams').then((response) => response.json()).then((data) => { if (data.exams) { setExams(data.exams); if (data.exams[0]) setExamId(data.exams[0].id) } }) }, [])
  const load = useCallback(async (exam: string) => {
    if (!exam) { setProctors([]); return }
    const response = await fetch(`/api/exam-proctors?examId=${encodeURIComponent(exam)}`)
    const data = await response.json()
    if (response.ok) setProctors(data.proctors)
    else setError(data.error ?? 'Could not load assigned proctors.')
  }, [])
  useEffect(() => { void load(examId) }, [examId, load])
  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const response = await fetch('/api/exam-proctors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId, email }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Assignment failed.')
    else { setEmail(''); await load(examId) }
    setBusy(false)
  }
  async function remove(proctorId: string) {
    setBusy(true); setError('')
    const response = await fetch('/api/exam-proctors', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId, proctorId }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Removal failed.')
    else await load(examId)
    setBusy(false)
  }

  return <section className="panel proctor-assigner"><div className="panel-head"><div><h2>Exam proctor assignments</h2><p>Give existing proctor accounts access only to selected exams</p></div></div><div className="proctor-assigner-body"><label>ASSESSMENT<select value={examId} onChange={(event)=>setExamId(event.target.value)}><option value="">Select assessment</option>{exams.map((exam)=><option key={exam.id} value={exam.id}>{exam.title}</option>)}</select></label><form onSubmit={assign}><label>PROCTOR ACCOUNT EMAIL<input required type="email" value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="proctor@company.com"/></label><button className="button button-primary" disabled={busy||!examId}>{busy?<LoaderCircle className="spin" size={13}/>:<UserPlus size={13}/>} Assign</button></form></div>{error&&<p className="credential-error">{error}</p>}<div className="assigned-proctors">{proctors.map((proctor)=><div key={proctor.proctor_id}><span><b>{proctor.full_name||proctor.email||proctor.proctor_id}</b><small>{proctor.email}</small></span><button disabled={busy} aria-label={`Remove ${proctor.email}`} onClick={()=>void remove(proctor.proctor_id)}><X size={13}/></button></div>)}{examId&&proctors.length===0&&<p className="live-empty">No proctors assigned to this exam.</p>}</div></section>
}
