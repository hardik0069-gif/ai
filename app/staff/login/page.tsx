'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, LoaderCircle, ShieldCheck, UserRoundPlus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type SetupStatus = { needsFirstOwner: boolean; ownerEmailConfigured: boolean }

export default function StaffLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'signin' | 'setup'>('signin')
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null)

  useEffect(() => {
    let active = true
    void fetch('/api/setup/status', { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) return
      const status = await response.json() as SetupStatus
      if (active) setSetupStatus(status)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  async function bootstrapOwner() {
    const response = await fetch('/api/setup/bootstrap-owner', { method: 'POST' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error ?? 'First-owner setup could not be completed.')
    router.replace('/admin/analytics')
    router.refresh()
  }

  async function requestPasswordReset() {
    if (!email.trim()) { setError('Enter your work email first.'); return }
    setBusy(true)
    setError('')
    setNotice('')
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/staff/reset-password')}`
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), { redirectTo })
    if (resetError) setError(resetError.message)
    else setNotice('If an account exists for this email, Supabase will send a password reset link.')
    setBusy(false)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const supabase = createClient()

    if (mode === 'setup') {
      const { data, error: signupError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() } },
      })
      if (signupError) {
        setError(signupError.message.includes('already registered') ? 'That email already has an account. Sign in with it to finish setup.' : signupError.message)
        setBusy(false)
        return
      }
      if (!data.session) {
        setMode('signin')
        setNotice('Check your email and confirm the account. Then sign in here with the same email and password to finish owner setup.')
        setBusy(false)
        return
      }
      try { await bootstrapOwner() }
      catch (cause) { await supabase.auth.signOut(); setError(cause instanceof Error ? cause.message : 'First-owner setup could not be completed.') }
      setBusy(false)
      return
    }

    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (authError) {
      setError('Email or password is incorrect. If this is a new project, configure the first owner below first.')
      setBusy(false)
      return
    }
    const response = await fetch('/api/staff/role', { cache: 'no-store' })
    const data = await response.json()
    if (data.role === 'pending') {
      try { await bootstrapOwner() }
      catch (cause) { await supabase.auth.signOut(); setError(cause instanceof Error ? cause.message : 'First-owner setup could not be completed.') }
      setBusy(false)
      return
    }
    if (!response.ok || !['owner', 'recruiter', 'proctor'].includes(data.role)) {
      await supabase.auth.signOut()
      setError(data.role === 'candidate' ? 'Candidate accounts must enter through the exam link and PIN.' : 'This account does not have an approved staff role. Ask your owner to assign one.')
      setBusy(false)
      return
    }
    if (data.role === 'recruiter') router.replace('/recruiter/dashboard')
    else if (data.role === 'proctor') router.replace('/')
    else router.replace('/admin/analytics')
    router.refresh()
    setBusy(false)
  }

  const setupEnabled = Boolean(setupStatus?.needsFirstOwner && setupStatus.ownerEmailConfigured)
  return <main className="candidate-shell">
    <header className="candidate-header"><Link className="brand" href="/"><span className="brand-mark"><ShieldCheck size={20}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link><span className="candidate-secure"><span/> STAFF ACCESS</span></header>
    <section className="candidate-card">
      <div className="candidate-icon"><ShieldCheck size={22}/></div>
      <div className="eyebrow">{mode === 'setup' ? 'FIRST WORKSPACE OWNER' : 'WORKSPACE SIGN IN'}</div>
      <h1>{mode === 'setup' ? 'Set up your workspace' : 'Welcome back'}</h1>
      <p>{mode === 'setup' ? 'Create the first owner account for this CheatShield workspace.' : 'Sign in with your recruiter or owner account.'}</p>
      {setupEnabled && mode === 'signin' && <div className="setup-callout"><b>New workspace?</b><span>Create the first owner account with the email configured by your administrator.</span><button type="button" onClick={() => { setMode('setup'); setError(''); setNotice('') }}><UserRoundPlus size={15}/> Set up workspace</button></div>}
      {setupStatus?.needsFirstOwner && !setupStatus.ownerEmailConfigured && mode === 'signin' && <div className="setup-callout"><b>Workspace setup is not finished.</b><span>Add OWNER_SETUP_EMAIL to the server environment in .env.local, then restart the app. Use that email to create the first owner account.</span></div>}
      <form className="candidate-form" onSubmit={submit}>
        {mode === 'setup' && <label>YOUR NAME<input required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name"/></label>}
        <label>WORK EMAIL<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username"/></label>
        <label>PASSWORD<input required type="password" minLength={mode === 'setup' ? 12 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}/>{mode === 'setup' && <small className="input-hint">Use at least 12 characters. This email must match OWNER_SETUP_EMAIL.</small>}</label>
        {error && <div className="candidate-error" role="alert">{error}</div>}
        {notice && <div className="setup-notice" role="status">{notice}</div>}
        <button className="button button-primary candidate-submit" disabled={busy || (mode === 'setup' && !setupEnabled)}>{busy ? <LoaderCircle className="spin" size={16}/> : mode === 'setup' ? <><UserRoundPlus size={15}/> Create owner account</> : <>Sign in <ArrowRight size={15}/></>}</button>
        {mode === 'signin' && <button className="forgot-password" type="button" disabled={busy} onClick={() => void requestPasswordReset()}>Forgot password?</button>}
      </form>
      {mode === 'setup' && <button className="setup-back" type="button" onClick={() => { setMode('signin'); setError(''); setNotice('') }}>Back to sign in</button>}
    </section>
  </main>
}
