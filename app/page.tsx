import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'

export default async function Home() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/staff/login')
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role === 'owner') redirect('/admin/analytics')
  if (profile?.role === 'recruiter') redirect('/recruiter/dashboard')
  if (profile?.role === 'proctor') {
    const { data: assignments } = await supabase.from('exam_proctors').select('exam_id').eq('proctor_id', user.id).limit(1)
    if (assignments?.[0]) redirect(`/proctor/monitor/${assignments[0].exam_id}`)
    return <main className="candidate-shell"><section className="candidate-card"><span className="brand-mark"><ShieldCheck size={21}/></span><h1>No exam assigned</h1><p>Ask your recruiter to assign you as a proctor to an exam.</p><Link href="/staff/login" className="button button-secondary">Return to sign in</Link></section></main>
  }
  if (profile?.role === 'candidate') return <main className="candidate-shell"><section className="candidate-card"><span className="brand-mark"><ShieldCheck size={21}/></span><h1>Candidate account</h1><p>Open the exam link from your recruiter to continue to your exam.</p></section></main>
  redirect('/staff/login')
}
