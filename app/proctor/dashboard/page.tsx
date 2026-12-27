import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Activity, ArrowLeft, ArrowUpRight, Clock3, FileCheck2, Shield, ShieldCheck, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'

type ExamCard = {
  id: string
  title: string
  status: string
  duration_minutes: number
  created_at: string
  active_sessions: number
}

export default async function ProctorDashboard() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/staff/login')
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter', 'proctor'].includes(profile.role)) redirect('/')

  let query = supabase.from('exams').select('id,title,status,duration_minutes,created_at')
  if (profile.role === 'recruiter') query = query.eq('recruiter_id', user.id)
  if (profile.role === 'proctor') {
    const { data: assignments } = await supabase.from('exam_proctors').select('exam_id').eq('proctor_id', user.id)
    const ids = (assignments ?? []).map((assignment) => assignment.exam_id)
    if (!ids.length) query = query.in('id', ['00000000-0000-0000-0000-000000000000'])
    else query = query.in('id', ids)
  }

  const { data: exams } = await query.order('created_at', { ascending: false })
  const examIds = (exams ?? []).map((exam) => exam.id)
  const { data: activeRows } = examIds.length
    ? await supabase.from('exam_sessions').select('exam_id').in('exam_id', examIds).eq('status', 'in_progress')
    : { data: [] }
  const activeCounts = new Map<string, number>()
  for (const row of activeRows ?? []) activeCounts.set(row.exam_id, (activeCounts.get(row.exam_id) ?? 0) + 1)
  const cards: ExamCard[] = (exams ?? []).map((exam) => ({ ...exam, active_sessions: activeCounts.get(exam.id) ?? 0 }))
  const roleLabel = profile.role === 'owner' ? 'Owner' : profile.role === 'recruiter' ? 'Recruiter' : 'Proctor'
  const activeTotal = cards.reduce((total, exam) => total + exam.active_sessions, 0)

  return <main className="shell">
    <aside className="sidebar">
      <Link className="brand" href="/"><span className="brand-mark"><ShieldCheck size={21}/></span><span>cheat<span className="brand-light">shield</span><sup>AI</sup></span></Link>
      <div className="workspace"><span className="workspace-icon">C</span><span><b>Monitoring workspace</b><small>Assigned assessments</small></span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav"><Link className="nav-item active" href="/proctor/dashboard"><Activity size={17}/> Live sessions</Link>{profile.role !== 'proctor' && <Link className="nav-item" href={profile.role === 'owner' ? '/admin/analytics' : '/recruiter/dashboard'}><FileCheck2 size={17}/> Assessments</Link>}</nav>
      <div className="sidebar-bottom"><div className="support-card"><span className="support-icon"><Shield size={16}/></span><b>Secure monitor</b><small>Candidate answers stay private</small></div><div className="user-row"><span className="avatar avatar-user">{(user.email?.trim()[0] ?? 'S').toUpperCase()}</span><span><b>{user.email ?? 'Staff account'}</b><small>{roleLabel}</small></span></div></div>
    </aside>
    <section className="main-area">
      <header className="topbar"><Link href="/" className="crumb"><ArrowLeft size={14}/> Workspace <span>/</span> <b>Live sessions</b></Link><div className="top-actions"><span className="live-status"><i/> Signed in securely</span><span className="avatar avatar-user">{(user.email?.trim()[0] ?? 'S').toUpperCase()}</span></div></header>
      <div className="content">
        <div className="welcome-row"><div><div className="eyebrow"><span/> LIVE MONITORING</div><h1>Assessment sessions</h1><p>Open an exam to view its candidate feeds, alerts, and integrity activity.</p></div></div>
        <div className="monitor-overview-stats"><div className="panel"><span className="overview-stat-icon"><Users size={16}/></span><span><small>ASSESSMENTS</small><b>{cards.length}</b></span></div><div className="panel"><span className="overview-stat-icon"><Activity size={16}/></span><span><small>ACTIVE CANDIDATES</small><b>{activeTotal}</b></span></div></div>
        <section className="monitor-assessment-list">
          {cards.map((exam) => <article className="panel monitor-assessment-card" key={exam.id}>
            <div className="monitor-assessment-main"><span className={`exam-status-pill status-${exam.status}`}>{exam.status}</span><h2>{exam.title}</h2><div className="monitor-assessment-meta"><span><Clock3 size={13}/>{exam.duration_minutes} min</span><span><Users size={13}/>{exam.active_sessions} active</span><span>Created {new Date(exam.created_at).toLocaleDateString()}</span></div></div>
            <Link className="button button-primary" href={`/proctor/monitor/${exam.id}`}>Open monitor <ArrowUpRight size={15}/></Link>
          </article>)}
          {cards.length === 0 && <div className="panel monitor-empty-state"><span className="brand-mark"><ShieldCheck size={20}/></span><h2>{profile.role === 'proctor' ? 'No assessments assigned yet' : 'No assessments created yet'}</h2><p>{profile.role === 'proctor' ? 'Ask a recruiter to assign you to an assessment. It will appear here when access is granted.' : 'Create an assessment first. It will appear here when available for monitoring.'}</p></div>}
        </section>
        <footer className="page-footer"><span><span className="footer-shield"><Shield size={12}/></span> Candidate answers remain private from proctors</span><span>Live candidate count <i/></span></footer>
      </div>
    </section>
  </main>
}
