import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

async function ownerClient() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return { response: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }), userId: null, actorEmail: null }
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'owner') return { response: NextResponse.json({ error: 'Owner access required.' }, { status: 403 }), userId: null, actorEmail: null }
  return { response: null, userId: user.id, actorEmail: user.email ?? 'Unknown owner' }
}

export async function GET() {
  const auth = await ownerClient()
  if (auth.response) return auth.response
  const admin = createAdminClient()
  const [{ data, error }, { data: audit, error: auditError }] = await Promise.all([
    admin.from('users').select('id,email,full_name,role,created_at').in('role', ['pending', 'recruiter', 'proctor', 'owner']).order('created_at', { ascending: false }).limit(200),
    admin.from('staff_access_audit').select('id,actor_email,target_email,action,previous_role,new_role,created_at').order('created_at', { ascending: false }).limit(30),
  ])
  if (error || auditError) return NextResponse.json({ error: 'Could not load staff access data. Check that migration 006 has been applied.' }, { status: 500 })
  return NextResponse.json({ staff: data ?? [], audit: audit ?? [] })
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
  const { data: account } = await admin.from('users').select('id,email,role').ilike('email', parsed.data.email).maybeSingle()
  if (!account) return NextResponse.json({ error: 'No Supabase account exists for this email. Create the account in Supabase Auth first.' }, { status: 404 })
  if (account.id === auth.userId) return NextResponse.json({ error: 'You cannot change your own owner role.' }, { status: 409 })
  if (account.role === 'owner') return NextResponse.json({ error: 'Owner roles can only be changed directly in Supabase SQL Editor.' }, { status: 409 })
  const { data, error } = await admin.from('users').update({ role: parsed.data.role }).eq('id', account.id).select('id,email,full_name,role,created_at').single()
  if (error || !data) return NextResponse.json({ error: 'Could not update the account role.' }, { status: 500 })
  const { error: auditError } = await admin.from('staff_access_audit').insert({
    actor_id: auth.userId,
    actor_email: auth.actorEmail ?? 'Unknown owner',
    target_user_id: account.id,
    target_email: account.email ?? parsed.data.email,
    action: parsed.data.role === 'pending' ? 'access_removed' : 'role_changed',
    previous_role: account.role,
    new_role: parsed.data.role,
  })
  if (auditError) {
    await admin.from('users').update({ role: account.role }).eq('id', account.id)
    return NextResponse.json({ error: 'Role change was rolled back because the audit record could not be saved. Apply migration 006 and try again.' }, { status: 500 })
  }
  return NextResponse.json({ staff: data })
}

export async function POST(request: Request) {
  const auth = await ownerClient()
  if (auth.response) return auth.response
  let body: unknown
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }) }
  const parsed = z.object({ email: z.string().trim().email().max(254), role: z.enum(['recruiter', 'proctor']) }).safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email and staff role.' }, { status: 400 })

  const admin = createAdminClient()
  const { data: existing } = await admin.from('users').select('id').ilike('email', parsed.data.email).maybeSingle()
  if (existing) return NextResponse.json({ error: 'An account already exists for this email. Use Apply role to update it.' }, { status: 409 })

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
    redirectTo: new URL('/auth/callback', request.url).toString(),
  })
  if (inviteError || !invited.user) {
    return NextResponse.json({ error: inviteError?.message ?? 'Could not send the invitation.' }, { status: 400 })
  }

  const { data: staff, error: roleError } = await admin.from('users').update({ role: parsed.data.role }).eq('id', invited.user.id).select('id,email,full_name,role,created_at').maybeSingle()
  if (roleError || !staff) {
    await admin.auth.admin.deleteUser(invited.user.id)
    return NextResponse.json({ error: 'Invitation could not be assigned a staff role. No account was kept.' }, { status: 500 })
  }
  const { error: auditError } = await admin.from('staff_access_audit').insert({
    actor_id: auth.userId,
    actor_email: auth.actorEmail ?? 'Unknown owner',
    target_user_id: staff.id,
    target_email: staff.email ?? parsed.data.email,
    action: 'invited',
    previous_role: 'pending',
    new_role: parsed.data.role,
  })
  if (auditError) {
    await admin.auth.admin.deleteUser(invited.user.id)
    return NextResponse.json({ error: 'Invitation was canceled because its audit record could not be saved. Apply migration 006 and try again.' }, { status: 500 })
  }
  return NextResponse.json({ staff }, { status: 201 })
}
