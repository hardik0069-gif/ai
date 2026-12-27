import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function Home() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/staff/login')
  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role === 'owner') redirect('/admin/analytics')
  if (profile?.role === 'recruiter') redirect('/recruiter/dashboard')
  if (profile?.role === 'proctor') redirect('/proctor/dashboard')
  if (profile?.role === 'candidate') return <main className="candidate-shell"><section className="candidate-card"><span className="brand-mark"><ShieldCheck size={21}/></span><h1>Candidate account</h1><p>Open the exam link from your recruiter to continue to your exam.</p></section></main>
  redirect('/staff/login')
}
