'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FilePlus2, LoaderCircle, Plus, RefreshCw } from 'lucide-react'

type Exam = { id: string; title: string; status: string; shared_email_alias: string; duration_minutes: number }

export function ExamManager() {
  const [exams, setExams] = useState<Exam[]>([])
  const [title, setTitle] = useState('')
  const [alias, setAlias] = useState('')
  const [duration, setDuration] = useState(60)
  const [prompt, setPrompt] = useState('')
  const [optionsText, setOptionsText] = useState('')
  const [correctOption, setCorrectOption] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')

  async function reload() {
    const response = await fetch('/api/exams', { cache: 'no-store' })
    const data = await response.json()
    if (response.ok) setExams(data.exams)
    else setError(data.error ?? 'Could not load exams.')
  }
  useEffect(() => { void reload() }, [])

  async function createExam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    const options = optionsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
    const response = await fetch('/api/exams', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, sharedEmailAlias: alias, durationMinutes: duration, questions: [{ prompt, options, correctOption: correctOption - 1 }] }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Exam creation failed.')
    else { setSuccess(`Created ${data.exam.title}. Share its candidate link after issuing PINs.`); setTitle(''); setPrompt(''); setOptionsText(''); await reload() }
    setBusy(false)
  }

  async function toggleStatus(exam: Exam) {
    const status = exam.status === 'live' ? 'closed' : 'live'
    const response = await fetch('/api/exams', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId: exam.id, status }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Could not update exam status.')
    else await reload()
  }

  return <section className="panel exam-manager"><div className="panel-head"><div><h2>Assessments</h2><p>Create an exam and keep its answer key private</p></div><button className="more-button" onClick={() => void reload()}><RefreshCw size={13}/> Refresh</button></div><div className="exam-manager-body"><form className="exam-create-form" onSubmit={createExam}><label>ASSESSMENT TITLE<input required minLength={3} maxLength={120} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Frontend Engineer assessment"/></label><div className="exam-inline-fields"><label>SHARED EMAIL ALIAS<input required type="email" value={alias} onChange={(e)=>setAlias(e.target.value)} placeholder="exam@company.com"/></label><label>DURATION (MIN)<input required type="number" min={5} max={480} value={duration} onChange={(e)=>setDuration(Number(e.target.value))}/></label></div><label>QUESTION<input required minLength={4} value={prompt} onChange={(e)=>setPrompt(e.target.value)} placeholder="Write your first question"/></label><label>ANSWER OPTIONS<textarea required value={optionsText} onChange={(e)=>setOptionsText(e.target.value)} placeholder={'One option per line\nMinimum 2 options'} rows={3}/></label><label>CORRECT OPTION NUMBER<input required type="number" min={1} max={8} value={correctOption} onChange={(e)=>setCorrectOption(Number(e.target.value))}/></label><button disabled={busy} className="button button-primary">{busy?<LoaderCircle className="spin" size={14}/>:<FilePlus2 size={14}/>} Create exam</button></form><div className="exam-list"><div className="exam-list-title">Your exams <span>{exams.length}</span></div>{exams.length===0?<p className="live-empty">No exams yet. Create your first one here.</p>:exams.map((exam)=><article className="exam-list-row" key={exam.id}><span className="exam-list-icon"><FilePlus2 size={14}/></span><span className="exam-list-details"><b>{exam.title}</b><small>{exam.duration_minutes} min · {exam.shared_email_alias}</small><code>{exam.id}</code></span><span className={`exam-state exam-${exam.status}`}>{exam.status}</span><button className="exam-link" onClick={() => void toggleStatus(exam)}>{exam.status === 'live' ? 'Close exam' : 'Publish live'}</button><Link href={`/exam/${exam.id}`} target="_blank" className="exam-link">Candidate link ↗</Link></article>)}</div></div>{error&&<p className="credential-error" role="alert">{error}</p>}{success&&<p className="exam-success">{success}</p>}<div className="exam-manager-note"><Plus size={13}/> Review your questions, publish the exam, then issue candidate credentials.</div></section>
}
