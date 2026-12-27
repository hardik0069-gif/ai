'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, LoaderCircle, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const [checking, setChecking] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)

  useEffect(() => {
    let active = true
    void createClient().auth.getUser().then(({ data }) => {
      if (active) { setHasSession(Boolean(data.user)); setChecking(false) }
    }).catch(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 12) { setError('Choose a password with at least 12 characters.'); return }
    if (password !== confirm) { setError('The passwords do not match.'); return }
    setBusy(true)
    const supabase = createClient()
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) { setError(updateError.message); setBusy(false); return }
    await supabase.auth.signOut()
    setComplete(true)
    setBusy(false)
  }

  return <main className="candidate-shell">
    <header className="candidate-header"><Link className="brand" href="/staff/login"><span className="brand-mark"><ShieldCheck size={20}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link><span className="candidate-secure"><span/> ACCOUNT SECURITY</span></header>
    <section className="candidate-card">
      <div className="candidate-icon"><ShieldCheck size={22}/></div>
      {complete ? <><div className="eyebrow">PASSWORD UPDATED</div><h1>You’re back in control</h1><p>Your password has been changed. Sign in with the new password to continue.</p><Link className="button button-primary candidate-submit reset-login-link" href="/staff/login"><Check size={15}/> Return to sign in</Link></> : <>
        <div className="eyebrow">ACCOUNT RECOVERY</div><h1>Set a new password</h1>
        {checking ? <div className="result-loading"><LoaderCircle className="spin" size={16}/> Checking reset link…</div> : !hasSession ? <><p>This password reset link is missing or expired. Request another one from the staff sign-in page.</p><Link className="button button-secondary reset-login-link" href="/staff/login"><ArrowLeft size={15}/> Back to sign in</Link></> : <>
          <p>Choose a new password for your staff account.</p>
          <form className="candidate-form" onSubmit={submit}>
            <label>NEW PASSWORD<input required type="password" minLength={12} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)}/></label>
            <label>CONFIRM PASSWORD<input required type="password" minLength={12} autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)}/></label>
            {error && <div className="candidate-error" role="alert">{error}</div>}
            <button className="button button-primary candidate-submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <Check size={15}/>} Update password</button>
          </form>
        </>}
      </>}
    </section>
  </main>
}
