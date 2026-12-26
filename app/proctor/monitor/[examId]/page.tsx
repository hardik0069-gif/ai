import Link from 'next/link'
import { ArrowLeft, Shield, ShieldCheck } from 'lucide-react'
import { LiveReview } from './live-review'
import { LiveVideoGrid } from './live-video-grid'
import { MonitorStats } from './monitor-stats'
import { createClient } from '@/lib/supabase/server'
import { notFound, redirect } from 'next/navigation'

export default async function MonitorPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params
  let examTitle = 'Demo monitor'
  let userLabel = 'D'

  if (examId !== 'demo') {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/staff/login')
    userLabel = (user.email?.trim()[0] ?? 'S').toUpperCase()
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
    if (!profile || !['owner', 'recruiter', 'proctor'].includes(profile.role)) redirect('/')
    const { data: exam } = await supabase.from('exams').select('title').eq('id', examId).maybeSingle()
    if (!exam) notFound()
    examTitle = exam.title
  }

  return <main className="monitor-page">
    <header className="monitor-top">
      <Link href="/" className="back-link"><ArrowLeft size={16}/> Back to overview</Link>
      <span className="monitor-brand"><span className="brand-mark"><ShieldCheck size={19}/></span> cheat<span>shield</span><sup>AI</sup></span>
      <div className="monitor-top-right"><span className="live-status"><i/> Monitoring live</span><span className="avatar avatar-user">{userLabel}</span></div>
    </header>
    <div className="monitor-content">
      <div className="monitor-heading">
        <div>
          <div className="eyebrow">ASSESSMENT <span className="mono">/ {examId.toUpperCase()}</span></div>
          <h1>{examTitle} <span className="live-tag"><i/> LIVE</span></h1>
          <p>{examId === 'demo' ? 'Preview the monitor layout. Open a real exam to load sessions and alerts.' : 'Live session health, candidate feeds, and integrity events for this exam.'}</p>
        </div>
      </div>
      <MonitorStats examId={examId}/>
      <div className="monitor-layout">
        <LiveVideoGrid examId={examId}/>
        <aside className="panel monitor-feed">
          <div className="panel-head"><div><h2>Alert feed <span className="live-count">LIVE</span></h2><p>New integrity events appear here</p></div></div>
          <LiveReview examId={examId}/>
          <div className="feed-summary"><span className="summary-shield"><ShieldCheck size={15}/></span><span><b>Candidate alert stream</b><small>Candidate answers remain private</small></span></div>
        </aside>
      </div>
      <div className="monitor-footer"><span><span className="footer-shield"><Shield size={12}/></span> Candidate answers are private and hidden from this view.</span><span><i/> Secure monitoring active · <span className="mono">{examId}</span></span></div>
    </div>
  </main>
}
