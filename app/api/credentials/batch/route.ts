import { createHmac, randomInt } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getServerEnv } from '@/lib/env'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const requestSchema = z.object({
  examId: z.string().uuid(),
  sharedEmail: z.string().email().max(254),
  candidateIds: z.array(z.string().trim().min(2).max(64).regex(/^[A-Za-z0-9_-]+$/).transform((id) => id.toUpperCase())).min(1).max(100),
}).superRefine(({ candidateIds }, ctx) => {
  if (new Set(candidateIds.map((id) => id.toUpperCase())).size !== candidateIds.length) {
    ctx.addIssue({ code: 'custom', message: 'Candidate IDs must be unique.' })
  }
})

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to generate candidate credentials.' }, { status: 401 })

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!profile || !['owner', 'recruiter'].includes(profile.role)) {
    return NextResponse.json({ error: 'Only an owner or recruiter can generate credentials.' }, { status: 403 })
  }

  let body: unknown
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON request.' }, { status: 400 }) }
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the submitted fields.' }, { status: 400 })
  const input = parsed.data

  const admin = createAdminClient()
  const { data: exam } = await admin.from('exams').select('id,recruiter_id,status').eq('id', input.examId).maybeSingle()
  if (!exam || (profile.role !== 'owner' && exam.recruiter_id !== user.id)) {
    return NextResponse.json({ error: 'Exam not found or you do not have access to it.' }, { status: 404 })
  }
  if (exam.status === 'archived' || exam.status === 'closed') {
    return NextResponse.json({ error: 'Credentials cannot be issued for a closed or archived exam.' }, { status: 409 })
  }

  const { PIN_PEPPER } = getServerEnv()
  const pins = input.candidateIds.map((candidateId) => ({
    candidateId,
    pin: randomInt(0, 1_000_000).toString().padStart(6, '0'),
  }))
  const rows = pins.map(({ candidateId, pin }) => ({
    exam_id: input.examId,
    candidate_id: candidateId,
    shared_email: input.sharedEmail.toLowerCase(),
    pin_hash: createHmac('sha256', PIN_PEPPER).update(`${input.examId}:${candidateId.toUpperCase()}:${pin}`).digest('hex'),
  }))

  const { error } = await admin.from('candidate_credentials').insert(rows)
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'One or more candidate IDs already have credentials for this exam.' }, { status: 409 })
    console.error('Credential batch insert failed:', error.code)
    return NextResponse.json({ error: 'Could not save credentials. Check the database setup and try again.' }, { status: 500 })
  }

  return NextResponse.json({ credentials: pins }, { status: 201 })
}
