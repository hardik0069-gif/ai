import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

async function manager(examId: string) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }) }
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter'].includes(profile.role)) return { error: NextResponse.json({ error: 'Owner or recruiter access required.' }, { status: 403 }) }
  const admin = createAdminClient()
  const { data: exam } = await admin.from('exams').select('id,recruiter_id').eq('id', examId).maybeSingle()
  if (!exam || (profile.role !== 'owner' && exam.recruiter_id !== user.id)) return { error: NextResponse.json({ error: 'Exam not found or not manageable by this account.' }, { status: 404 }) }
  return { userId: user.id, admin }
}

export async function GET(request: Request) {
  const examId = new URL(request.url).searchParams.get('examId') ?? ''
  if (!z.string().uuid().safeParse(examId).success) return NextResponse.json({ error: 'Valid examId required.' }, { status: 400 })
  const access = await manager(examId)
  if (access.error) return access.error
  const { data: assignments, error } = await access.admin.from('exam_proctors').select('proctor_id,assigned_at').eq('exam_id', examId).order('assigned_at')
  if (error) return NextResponse.json({ error: 'Could not load exam proctors. Run migration 005.' }, { status: 500 })
  const ids = (assignments ?? []).map((row) => row.proctor_id)
  const { data: users } = ids.length ? await access.admin.from('users').select('id,email,full_name').in('id', ids) : { data: [] }
  return NextResponse.json({ proctors: (assignments ?? []).map((row) => ({ ...row, ...(users ?? []).find((u) => u.id === row.proctor_id) })) })
}

export async function POST(request: Request) {
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  const parsed = z.object({ examId: z.string().uuid(), email: z.string().trim().email().max(254) }).safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'Enter an exam and existing proctor email.' }, { status: 400 })
  const access = await manager(parsed.data.examId)
  if (access.error || !access.userId) return access.error ?? NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const { data: target } = await access.admin.from('users').select('id,role').ilike('email', parsed.data.email).maybeSingle()
  if (!target || target.role !== 'proctor') return NextResponse.json({ error: 'Create this account and assign the proctor role first.' }, { status: 404 })
  const { error } = await access.admin.from('exam_proctors').insert({ exam_id: parsed.data.examId, proctor_id: target.id, assigned_by: access.userId })
  if (error?.code === '23505') return NextResponse.json({ error: 'This proctor is already assigned to the exam.' }, { status: 409 })
  if (error) return NextResponse.json({ error: 'Could not assign proctor. Confirm migration 005 ran.' }, { status: 500 })
  return NextResponse.json({ ok: true }, { status: 201 })
}

export async function DELETE(request: Request) {
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  const parsed = z.object({ examId: z.string().uuid(), proctorId: z.string().uuid() }).safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid exam or proctor ID.' }, { status: 400 })
  const access = await manager(parsed.data.examId)
  if (access.error) return access.error
  const { error } = await access.admin.from('exam_proctors').delete().eq('exam_id', parsed.data.examId).eq('proctor_id', parsed.data.proctorId)
  if (error) return NextResponse.json({ error: 'Could not remove proctor assignment.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
