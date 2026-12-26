'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, LoaderCircle, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function StaffLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const { error: authError } = await createClient().auth.signInWithPassword({ email, password })
    if (authError) { setError('Email or password is incorrect.'); setBusy(false); return }
    const response = await fetch('/api/staff/role')
    const data = await response.json()
    if (!response.ok || !['owner', 'recruiter', 'proctor'].includes(data.role)) {
      await createClient().auth.signOut(); setError('This account does not have an approved staff role.'); setBusy(false); return
    }
    if (data.role === 'recruiter') router.push('/recruiter/dashboard')
    else if (data.role === 'proctor') {
      const examsResponse = await fetch('/api/exams')
      const examData = await examsResponse.json()
      if (!examsResponse.ok || !examData.exams?.length) { setError('Your owner needs to assign you to an exam first.'); setBusy(false); return }
      router.push(`/proctor/monitor/${examData.exams[0].id}`)
    } else router.push('/admin/analytics')
    router.refresh()
  }
  return <main className="candidate-shell"><header className="candidate-header"><Link className="brand" href="/"><span className="brand-mark"><ShieldCheck size={20}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link><span className="candidate-secure"><span/> STAFF ACCESS</span></header><section className="candidate-card"><div className="candidate-icon"><ShieldCheck size={22}/></div><div className="eyebrow">WORKSPACE SIGN IN</div><h1>Welcome back</h1><p>Sign in with your recruiter or owner account.</p><form className="candidate-form" onSubmit={submit}><label>WORK EMAIL<input required type="email" value={email} onChange={(e)=>setEmail(e.target.value)} autoComplete="username"/></label><label>PASSWORD<input required type="password" value={password} onChange={(e)=>setPassword(e.target.value)} autoComplete="current-password"/></label>{error&&<div className="candidate-error" role="alert">{error}</div>}<button className="button button-primary candidate-submit" disabled={busy}>{busy?<LoaderCircle className="spin" size={16}/>:<>Sign in <ArrowRight size={15}/></>}</button></form></section></main>
}
