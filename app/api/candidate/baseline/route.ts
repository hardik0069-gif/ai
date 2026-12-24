import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const schema = z.object({ sessionId: z.string().uuid(), jpeg: z.string().min(32).max(280_000) })

export async function POST(request: Request) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Candidate session expired. Sign in again.' }, { status: 401 })
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 }) }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: 'Baseline image is too large or invalid.' }, { status: 400 })
  const { sessionId, jpeg } = parsed.data
  const matches = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(jpeg)
  if (!matches) return NextResponse.json({ error: 'A compressed JPEG baseline is required.' }, { status: 400 })
  const image = Buffer.from(matches[1], 'base64')
  if (image.length > 200 * 1024 || image.length < 100 || image[0] !== 0xff || image[1] !== 0xd8) {
    return NextResponse.json({ error: 'Baseline must be a JPEG under 200 KB.' }, { status: 400 })
  }
  const admin = createAdminClient()
  const { data: session } = await admin.from('exam_sessions').select('id,exam_id,credential_id,status,candidate_credentials!inner(auth_user_id)').eq('id', sessionId).maybeSingle()
  const credential = session?.candidate_credentials as unknown as { auth_user_id: string | null } | undefined
  if (!session || credential?.auth_user_id !== user.id || session.status !== 'onboarding') {
    return NextResponse.json({ error: 'Candidate session not found or already started.' }, { status: 403 })
  }
  const { count } = await admin.from('exam_questions').select('id', { count: 'exact', head: true }).eq('exam_id', session.exam_id)
  if (!count) return NextResponse.json({ error: 'The organizer has not added questions to this exam yet.' }, { status: 409 })
  const objectPath = `${session.credential_id}/${randomUUID()}.jpg`
  const { error: uploadError } = await admin.storage.from('baseline-selfies').upload(objectPath, image, { contentType: 'image/jpeg', upsert: false })
  if (uploadError) return NextResponse.json({ error: 'Could not save the baseline image.' }, { status: 500 })
  const { error: updateError } = await admin.from('candidate_credentials').update({ webcam_baseline_url: objectPath, baseline_uploads: 1, baseline_captured_at: new Date().toISOString(), consented_at: new Date().toISOString() }).eq('id', session.credential_id)
  if (!updateError) {
    const { error } = await admin.from('exam_sessions').update({ status: 'in_progress' }).eq('id', sessionId).eq('status', 'onboarding')
    if (error) return NextResponse.json({ error: 'Image saved, but the exam could not start.' }, { status: 500 })
  }
  if (updateError) return NextResponse.json({ error: 'Could not save baseline details.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
