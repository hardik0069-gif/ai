'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FilePlus2, LoaderCircle, Plus, RefreshCw, Trash2 } from 'lucide-react'

type Exam = { id: string; title: string; status: string; shared_email_alias: string; duration_minutes: number }
type QuestionDraft = { prompt: string; optionsText: string; correctOption: number }
const newQuestion = (): QuestionDraft => ({ prompt: '', optionsText: '', correctOption: 1 })

export function ExamManager() {
  const [exams, setExams] = useState<Exam[]>([])
  const [title, setTitle] = useState('')
  const [alias, setAlias] = useState('')
  const [duration, setDuration] = useState(60)
  const [questions, setQuestions] = useState<QuestionDraft[]>([newQuestion()])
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

  function updateQuestion(index: number, changes: Partial<QuestionDraft>) {
    setQuestions((current) => current.map((question, i) => i === index ? { ...question, ...changes } : question))
  }

  async function createExam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    const payload = questions.map((question) => ({ prompt: question.prompt, options: question.optionsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean), correctOption: question.correctOption - 1 }))
    const response = await fetch('/api/exams', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, sharedEmailAlias: alias, durationMinutes: duration, questions: payload }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Exam creation failed.')
    else { setSuccess(`Created ${data.exam.title} with ${payload.length} questions.`); setTitle(''); setQuestions([newQuestion()]); await reload() }
    setBusy(false)
  }

  async function toggleStatus(exam: Exam) {
    const status = exam.status === 'live' ? 'closed' : 'live'
    const response = await fetch('/api/exams', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId: exam.id, status }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Could not update exam status.')
    else await reload()
  }

  return <section id="exams" className="panel exam-manager">
    <div className="panel-head"><div><h2>Assessments</h2><p>Create an exam and keep its answer key private</p></div><button className="more-button" onClick={() => void reload()}><RefreshCw size={13}/> Refresh</button></div>
    <div className="exam-manager-body"><form className="exam-create-form" onSubmit={createExam}>
      <label>ASSESSMENT TITLE<input required minLength={3} maxLength={120} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Frontend Engineer assessment"/></label>
      <div className="exam-inline-fields"><label>SHARED EMAIL ALIAS<input required type="email" value={alias} onChange={(e)=>setAlias(e.target.value)} placeholder="exam@company.com"/></label><label>DURATION (MIN)<input required type="number" min={5} max={480} value={duration} onChange={(e)=>setDuration(Number(e.target.value))}/></label></div>
      <div className="question-builder-head"><b>Questions ({questions.length}/100)</b><button type="button" className="add-question" disabled={questions.length >= 100} onClick={() => setQuestions((current) => [...current, newQuestion()])}><Plus size={12}/> Add question</button></div>
      {questions.map((question, index) => {
        const optionCount = question.optionsText.split(/\r?\n/).filter((item) => item.trim()).length
        return <div className="question-draft" key={index}><div className="question-draft-head"><b>Question {index + 1}</b>{questions.length > 1 && <button type="button" aria-label={`Remove question ${index + 1}`} onClick={() => setQuestions((current) => current.filter((_, i) => i !== index))}><Trash2 size={13}/></button>}</div><label>QUESTION<input required minLength={4} maxLength={3000} value={question.prompt} onChange={(e)=>updateQuestion(index,{prompt:e.target.value})} placeholder="Write the question"/></label><label>ANSWER OPTIONS<textarea required value={question.optionsText} onChange={(e)=>updateQuestion(index,{optionsText:e.target.value})} placeholder={'One option per line\nMinimum 2 options'} rows={3}/></label><label>CORRECT OPTION NUMBER<input required type="number" min={1} max={Math.max(2, optionCount)} value={question.correctOption} onChange={(e)=>updateQuestion(index,{correctOption:Number(e.target.value)})}/></label></div>
      })}
      <button disabled={busy} className="button button-primary">{busy?<LoaderCircle className="spin" size={14}/>:<FilePlus2 size={14}/>} Create exam</button>
    </form><div className="exam-list"><div className="exam-list-title">Your exams <span>{exams.length}</span></div>{exams.length===0?<p className="live-empty">No exams yet. Create your first one here.</p>:exams.map((exam)=><article className="exam-list-row" key={exam.id}><span className="exam-list-icon"><FilePlus2 size={14}/></span><span className="exam-list-details"><b>{exam.title}</b><small>{exam.duration_minutes} min · {exam.shared_email_alias}</small><code>{exam.id}</code></span><span className={`exam-state exam-${exam.status}`}>{exam.status}</span><button className="exam-link" onClick={() => void toggleStatus(exam)}>{exam.status === 'live' ? 'Close exam' : 'Publish live'}</button><Link href={`/exam/${exam.id}`} target="_blank" className="exam-link">Candidate link ↗</Link></article>)}</div></div>
    {error&&<p className="credential-error" role="alert">{error}</p>}{success&&<p className="exam-success">{success}</p>}<div className="exam-manager-note"><Plus size={13}/> Review questions, publish the exam, then issue candidate credentials.</div>
  </section>
}
