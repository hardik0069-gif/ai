'use client'

import { useEffect, useState } from 'react'
import { LoaderCircle, ShieldCheck, UserCog } from 'lucide-react'

type Staff = { id: string; email: string | null; full_name: string | null; role: string; created_at: string }

export function StaffManager() {
  const [staff, setStaff] = useState<Staff[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('recruiter')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    const response = await fetch('/api/admin/staff', { cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Could not load staff.')
    else setStaff(data.staff)
  }
  useEffect(() => { void load() }, [])

  async function update(emailValue: string, nextRole: string) {
    setBusyId(emailValue); setError(''); setNotice('')
    const response = await fetch('/api/admin/staff', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: emailValue, role: nextRole }) })
    const data = await response.json()
    if (!response.ok) setError(data.error ?? 'Role update failed.')
    else { setNotice(`${data.staff.email} is now ${data.staff.role}.`); await load() }
    setBusyId('')
  }

  return <section className="panel staff-manager" id="staff"><div className="panel-head"><div><h2>Staff access</h2><p>Manage recruiter and proctor roles for existing Supabase accounts</p></div><span className="secure-badge"><ShieldCheck size={13}/> Owner only</span></div><form className="staff-assignment" onSubmit={(event)=>{event.preventDefault();void update(email,role)}}><label>ACCOUNT EMAIL<input required type="email" value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="staff@company.com"/></label><label>ROLE<select value={role} onChange={(event)=>setRole(event.target.value)}><option value="recruiter">Recruiter</option><option value="proctor">Proctor</option><option value="pending">Remove staff access</option></select></label><button className="button button-primary" disabled={Boolean(busyId)}>{busyId===email?<LoaderCircle className="spin" size={14}/>:<UserCog size={14}/>} Apply role</button></form>{error&&<p className="credential-error" role="alert">{error}</p>}{notice&&<p className="staff-notice">{notice}</p>}<div className="staff-table"><div className="staff-table-head"><span>ACCOUNT</span><span>ROLE</span><span>ADDED</span></div>{staff.map((account)=><div className="staff-table-row" key={account.id}><span><b>{account.full_name || account.email || 'Unnamed account'}</b><small>{account.email}</small></span><span className={`role-label role-${account.role}`}>{account.role}</span><span>{new Date(account.created_at).toLocaleDateString()}</span></div>)}{staff.length===0&&<p className="live-empty">No staff accounts yet. Create accounts in Supabase Auth, then assign their roles here.</p>}</div><div className="exam-manager-note">Create new user accounts in Supabase Authentication first. This page assigns roles and does not send invitations.</div></section>
}
