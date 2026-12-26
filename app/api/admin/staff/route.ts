import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

async function ownerClient() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return { response: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }), userId: null }
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'owner') return { response: NextResponse.json({ error: 'Owner access required.' }, { status: 403 }), userId: null }
  return { response: null, userId: user.id }
}

export async function GET() {
  const auth = await ownerClient()
  if (auth.response) return auth.response
  const admin = createAdminClient()
  const { data, error } = await admin.from('users').select('id,email,full_name,role,created_at').in('role', ['pending', 'recruiter', 'proctor', 'owner']).order('created_at', { ascending: false }).limit(200)
  if (error) return NextResponse.json({ error: 'Could not load staff accounts.' }, { status: 500 })
  return NextResponse.json({ staff: data ?? [] })
}

export async function PATCH(request: Request) {
  const auth = await ownerClient()
  if (auth.response) return auth.response
  if (!auth.userId) return NextResponse.json({ error: 'Owner access required.' }, { status: 403 })
  let body: unknown
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) }
  const parsed = z.object({ email: z.string().trim().email().max(254), role: z.enum(['pending', 'recruiter', 'proctor']) }).safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email and staff role.' }, { status: 400 })
  const admin = createAdminClient()
  const { data: account } = await admin.from('users').select('id,role').ilike('email', parsed.data.email).maybeSingle()
  if (!account) return NextResponse.json({ error: 'No Supabase account exists for this email. Create the account in Supabase Auth first.' }, { status: 404 })
  if (account.id === auth.userId) return NextResponse.json({ error: 'You cannot change your own owner role.' }, { status: 409 })
  if (account.role === 'owner') return NextResponse.json({ error: 'Owner roles can only be changed directly in Supabase SQL Editor.' }, { status: 409 })
  const { data, error } = await admin.from('users').update({ role: parsed.data.role }).eq('id', account.id).select('id,email,full_name,role,created_at').single()
  if (error || !data) return NextResponse.json({ error: 'Could not update the account role.' }, { status: 500 })
  return NextResponse.json({ staff: data })
}
