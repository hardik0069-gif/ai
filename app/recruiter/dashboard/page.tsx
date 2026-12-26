import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Activity, ArrowLeft, FileCheck2, Fingerprint, Shield, ShieldCheck, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { ExamManager } from '@/app/admin/analytics/exam-manager'
import { CredentialGenerator } from '@/app/admin/analytics/credential-generator'
import { ProctorAssigner } from '@/app/admin/analytics/proctor-assigner'

export default async function RecruiterDashboard() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/staff/login')
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role === 'owner') redirect('/admin/analytics')
  if (profile?.role !== 'recruiter') redirect('/')
  return <main className="shell"><aside className="sidebar"><Link className="brand" href="/"><span className="brand-mark"><ShieldCheck size={21}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link><div className="workspace"><span className="workspace-icon">W</span><span><b>Recruiter workspace</b><small>Exam and candidate access</small></span></div><div className="nav-label">WORKSPACE</div><nav className="nav"><Link className="nav-item active" href="/recruiter/dashboard"><FileCheck2 size={17}/> Exams</Link><Link className="nav-item" href="#credentials"><Fingerprint size={17}/> Credentials</Link><Link className="nav-item" href="#proctors"><Users size={17}/> Proctor access</Link><Link className="nav-item" href="/proctor/monitor/demo"><Activity size={17}/> Monitor</Link></nav><div className="sidebar-bottom"><div className="support-card"><span className="support-icon"><Shield size={16}/></span><b>Recruiter console</b><small>Candidate operations</small></div><div className="user-row"><span className="avatar avatar-user">{(user.email??'R').slice(0,1).toUpperCase()}</span><span><b>{user.email}</b><small>Recruiter</small></span></div></div></aside><section className="main-area"><header className="topbar"><Link href="/" className="crumb"><ArrowLeft size={14}/> Workspace <span>/</span> <b>Recruiter</b></Link><div className="top-actions"><span className="live-status"><i/> Signed in securely</span><span className="avatar avatar-user">{(user.email??'R').slice(0,1).toUpperCase()}</span></div></header><div className="content"><div className="welcome-row"><div><div className="eyebrow"><span/> RECRUITER WORKSPACE</div><h1>Your assessments</h1><p>Create exams, issue candidate PINs, and assign proctors.</p></div></div><ExamManager/><div id="credentials"><CredentialGenerator/></div><div id="proctors"><ProctorAssigner/></div></div></section></main>
}
