import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const schema = z.object({
  title: z.string().trim().min(3).max(120),
  sharedEmailAlias: z.string().email().max(254),
  durationMinutes: z.coerce.number().int().min(5).max(480),
  questions: z.array(z.object({ prompt: z.string().trim().min(4).max(3000), options: z.array(z.string().trim().min(1).max(500)).min(2).max(8), correctOption: z.number().int().min(0).max(7) })).min(1).max(100),
}).superRefine(({ questions }, ctx) => questions.forEach((question, index) => {
  if (question.correctOption >= question.options.length) ctx.addIssue({ code: 'custom', path: ['questions', index, 'correctOption'], message: 'Correct option must point to an existing answer.' })
}))

export async function POST(request: Request) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter'].includes(profile.role)) return NextResponse.json({ error: 'Only owners and recruiters can create exams.' }, { status: 403 })
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Review your exam fields.' }, { status: 400 })

  const admin = createAdminClient()
  const { data: exam, error: examError } = await admin.from('exams').insert({ title: parsed.data.title, shared_email_alias: parsed.data.sharedEmailAlias.toLowerCase(), duration_minutes: parsed.data.durationMinutes, recruiter_id: user.id, status: 'draft' }).select('id,title').single()
  if (examError || !exam) return NextResponse.json({ error: 'Could not create the exam. Check the database schema.' }, { status: 500 })
  const questionRows = parsed.data.questions.map((question, i) => ({ exam_id: exam.id, position: i + 1, prompt: question.prompt, options: question.options }))
  const { data: questions, error: questionError } = await admin.from('exam_questions').insert(questionRows).select('id')
  if (questionError || !questions) {
    await admin.from('exams').delete().eq('id', exam.id)
    return NextResponse.json({ error: 'Could not save exam questions.' }, { status: 500 })
  }
  const answerKeys = questions.map((question, i) => ({ question_id: question.id, correct_option: parsed.data.questions[i].correctOption }))
  const { error: keyError } = await admin.from('exam_answer_keys').insert(answerKeys)
  if (keyError) {
    await admin.from('exams').delete().eq('id', exam.id)
    return NextResponse.json({ error: 'Could not save the private answer key.' }, { status: 500 })
  }
  return NextResponse.json({ exam }, { status: 201 })
}

export async function GET() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter', 'proctor'].includes(profile.role)) return NextResponse.json({ error: 'Staff access required.' }, { status: 403 })
  const admin = createAdminClient()
  let query = admin.from('exams').select('id,title,status,created_at,shared_email_alias,duration_minutes').order('created_at', { ascending: false }).limit(100)
  if (profile.role === 'recruiter') query = query.eq('recruiter_id', user.id)
  if (profile.role === 'proctor') {
    const { data: assignments, error: assignmentError } = await admin.from('exam_proctors').select('exam_id').eq('proctor_id', user.id)
    if (assignmentError) return NextResponse.json({ error: 'Could not load proctor assignments. Run migration 005.' }, { status: 500 })
    const examIds = (assignments ?? []).map((item) => item.exam_id)
    if (!examIds.length) return NextResponse.json({ exams: [] })
    query = query.in('id', examIds)
  }
  const { data, error } = await query
  if (error) return NextResponse.json({ error: 'Could not load exams.' }, { status: 500 })
  return NextResponse.json({ exams: data ?? [] })
}

export async function PATCH(request: Request) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter'].includes(profile.role)) return NextResponse.json({ error: 'Only owners and recruiters can change exam status.' }, { status: 403 })
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) }
  const parsed = z.object({ examId: z.string().uuid(), status: z.enum(['draft', 'live', 'closed']) }).safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'Exam ID or status is invalid.' }, { status: 400 })
  const admin = createAdminClient()
  let query = admin.from('exams').update({ status: parsed.data.status }).eq('id', parsed.data.examId).select('id,status')
  if (profile.role !== 'owner') query = query.eq('recruiter_id', user.id)
  const { data, error } = await query.maybeSingle()
  if (error || !data) return NextResponse.json({ error: 'Exam was not found or you cannot manage it.' }, { status: 404 })
  return NextResponse.json({ exam: data })
}
