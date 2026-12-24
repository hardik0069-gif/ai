'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Check, Eye, Fingerprint, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { CandidateFlow } from './candidate-flow'

export default function CandidateEntry() {
  const params = useParams<{ id: string }>()
  const [candidateId, setCandidateId] = useState('')
  const [email, setEmail] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionId, setSessionId] = useState('')

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const supabase = createClient()
      const { error: authError } = await supabase.auth.signInAnonymously()
      if (authError) throw new Error('Candidate sign-in is unavailable. Ask the exam organizer to check Supabase anonymous sign-ins.')
      const response = await fetch('/api/candidate/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId: params.id, candidateId, sharedEmail: email, pin }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Login failed.')
      setSessionId(data.sessionId)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Login failed.') } finally { setBusy(false) }
  }

  return <main className="candidate-shell"><header className="candidate-header"><Link className="brand" href="/"><span className="brand-mark"><ShieldCheck size={20}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link><span className="candidate-secure"><span/> SECURE EXAM PORTAL</span></header><section className="candidate-card"><div className="candidate-icon">{sessionId ? <Check size={22}/> : <Fingerprint size={22}/>}</div>{sessionId ? <CandidateFlow sessionId={sessionId}/> : <><div className="eyebrow">CANDIDATE ACCESS</div><h1>Enter your exam</h1><p>Use the shared email and one-time PIN provided by your exam organizer.</p><form className="candidate-form" onSubmit={login}><label>EXAM ID<input required value={params.id} readOnly/></label><label>CANDIDATE ID<input required value={candidateId} onChange={(e)=>setCandidateId(e.target.value)} placeholder="CAND-8942" autoComplete="username"/></label><label>SHARED EMAIL<input required type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="exam@company.com" autoComplete="email"/></label><label>SIX-DIGIT PIN<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={(e)=>setPin(e.target.value.replace(/\D/g,''))} placeholder="000000" autoComplete="one-time-code"/></label>{error&&<div className="candidate-error" role="alert">{error}</div>}<button disabled={busy} className="button button-primary candidate-submit">{busy?<LoaderCircle className="spin" size={16}/>:<>Continue <ArrowRight size={16}/></>}</button></form><div className="candidate-privacy"><Eye size={14}/> Your answers stay private to your exam viewport.</div></>}<div className="candidate-footer"><KeyRound size={13}/> Protected with encrypted session credentials</div></section></main>
}
