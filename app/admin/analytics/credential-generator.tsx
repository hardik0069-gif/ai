'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Fingerprint, KeyRound, LoaderCircle } from 'lucide-react'

type Credential = { candidateId: string; pin: string }
type ExamOption = { id: string; title: string; status: string }

export function CredentialGenerator() {
  const [examId, setExamId] = useState('')
  const [exams, setExams] = useState<ExamOption[]>([])
  const [email, setEmail] = useState('')
  const [candidateIds, setCandidateIds] = useState('')
  const [credentials, setCredentials] = useState<Credential[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/exams', { cache: 'no-store' }).then(async (response) => {
      const data = await response.json()
      if (response.ok) { setExams(data.exams); if (data.exams[0]) setExamId(data.exams[0].id) }
    }).catch(() => setError('Sign in to load your exams.'))
  }, [])

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setCredentials([])
    setBusy(true)
    try {
      const response = await fetch('/api/credentials/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId: examId.trim(), sharedEmail: email.trim(), candidateIds: candidateIds.split(/\r?\n/).map((id) => id.trim()).filter(Boolean) }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Credential generation failed.')
      setCredentials(data.credentials)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Credential generation failed.')
    } finally {
      setBusy(false)
    }
  }

  async function copyCredentials() {
    await navigator.clipboard.writeText(credentials.map(({ candidateId, pin }) => `${candidateId}\t${email}\t${pin}`).join('\n'))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return <section className="panel credentials-panel" id="credentials">
    <div className="panel-head"><div><h2>Batch credential generator</h2><p>Generate secure candidate PINs for an assessment</p></div><span className="secure-badge"><KeyRound size={14}/> PINs are stored as keyed hashes</span></div>
    <form className="credential-form" onSubmit={generate}>
      <label>ASSESSMENT<select required value={examId} onChange={(event) => setExamId(event.target.value)}><option value="">Select an exam</option>{exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title} · {exam.status}</option>)}</select></label>
      <label>SHARED EMAIL ALIAS<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="exam@company.com"/></label>
      <label>CANDIDATE IDs<textarea required value={candidateIds} onChange={(event) => setCandidateIds(event.target.value)} placeholder={'CAND-8942\nCAND-1083'} rows={3}/><small>One unique candidate ID per line, up to 100.</small></label>
      <button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={15}/> : <Fingerprint size={16}/>} {busy ? 'Generating…' : 'Generate credentials'}</button>
    </form>
    {error && <p className="credential-error" role="alert">{error}</p>}
    {credentials.length > 0 && <div className="credential-results"><div className="credential-result-head"><span><b>{credentials.length} credentials generated</b><small>Copy and share securely. PINs can’t be retrieved later.</small></span><button type="button" className="button button-secondary" onClick={copyCredentials}>{copied ? <Check size={14}/> : <Copy size={14}/>} {copied ? 'Copied' : 'Copy list'}</button></div><div className="credential-result-list">{credentials.map(({ candidateId, pin }) => <div key={candidateId}><span>{candidateId}</span><code>{email}</code><b>{pin}</b></div>)}</div></div>}
    <div className="credential-example"><div><span className="example-icon"><Check size={15}/></span><span><b>Credential security</b><small>PINs are only shown once and never stored in plain text.</small></span></div><span className="example-code">Server-generated · HMAC-SHA256</span></div>
  </section>
}
