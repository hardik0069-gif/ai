import { createHash, createHmac } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getServerEnv } from '@/lib/env'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const schema = z.object({ examId: z.string().uuid(), candidateId: z.string().trim().min(2).max(64), sharedEmail: z.string().email(), pin: z.string().regex(/^\d{6}$/) })

export async function POST(request: Request) {
  const sessionClient = await createClient()
  const { data: { user } } = await sessionClient.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Start a candidate session and try again.' }, { status: 401 })
  const admin = createAdminClient()
  const { data: authUser } = await admin.auth.admin.getUserById(user.id)
  if (!authUser.user?.is_anonymous) return NextResponse.json({ error: 'Candidate PIN login requires an anonymous candidate session.' }, { status: 403 })

  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }) }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'Enter the exam, candidate, email, and six-digit PIN.' }, { status: 400 })
  const input = parsed.data
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const ipHash = createHash('sha256').update(ip).digest('hex')
  const cutoff = new Date(Date.now() - 10 * 60_000).toISOString()
  const { count } = await admin.from('login_attempts').select('id', { count: 'exact', head: true }).eq('exam_id', input.examId).eq('ip_hash', ipHash).gte('attempted_at', cutoff)
  if ((count ?? 0) >= 20) return NextResponse.json({ error: 'Too many attempts. Please wait ten minutes.' }, { status: 429 })

  const candidateId = input.candidateId.toUpperCase()
  const pinHash = createHmac('sha256', getServerEnv().PIN_PEPPER).update(`${input.examId}:${candidateId}:${input.pin}`).digest('hex')
  const { data: credential } = await admin.from('candidate_credentials').select('id,exam_id,candidate_id,shared_email,auth_user_id,status,expires_at').eq('exam_id', input.examId).eq('candidate_id', candidateId).eq('pin_hash', pinHash).maybeSingle()
  const valid = credential && credential.shared_email.toLowerCase() === input.sharedEmail.toLowerCase() && credential.status === 'unused' && new Date(credential.expires_at) > new Date()
  await admin.from('login_attempts').insert({ exam_id: input.examId, candidate_id: candidateId, ip_hash: ipHash, succeeded: Boolean(valid) })
  if (!valid) return NextResponse.json({ error: 'Those credentials are invalid, expired, or already used.' }, { status: 401 })
  const { data: exam } = await admin.from('exams').select('status').eq('id', input.examId).maybeSingle()
  if (exam?.status !== 'live') return NextResponse.json({ error: 'This exam is not open yet. Contact the exam organizer.' }, { status: 403 })

  const { data: claimed } = await admin.from('candidate_credentials').update({ auth_user_id: user.id }).eq('id', credential.id).is('auth_user_id', null).eq('status', 'unused').select('id').maybeSingle()
  if (!claimed) return NextResponse.json({ error: 'This credential has already been used.' }, { status: 409 })
  const { data: session, error } = await admin.from('exam_sessions').insert({ exam_id: credential.exam_id, credential_id: credential.id, candidate_id: candidateId, status: 'onboarding' }).select('id').single()
  if (error || !session) {
    await admin.from('candidate_credentials').update({ auth_user_id: null }).eq('id', credential.id).eq('auth_user_id', user.id)
    return NextResponse.json({ error: 'Could not start your session. Please retry.' }, { status: 500 })
  }
  return NextResponse.json({ sessionId: session.id }, { status: 200 })
}
