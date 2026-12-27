import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export async function POST() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'Sign in with the configured owner email first.' }, { status: 401 })

  const allowedEmail = process.env.OWNER_SETUP_EMAIL?.trim().toLowerCase()
  if (!allowedEmail) return NextResponse.json({ error: 'Set OWNER_SETUP_EMAIL in the server environment before first-owner setup.' }, { status: 503 })
  if (user.email.trim().toLowerCase() !== allowedEmail) return NextResponse.json({ error: 'This email is not configured for first-owner setup.' }, { status: 403 })

  const admin = createAdminClient()
  const { data: currentProfile, error: profileError } = await admin.from('users').select('id,role').eq('id', user.id).maybeSingle()
  if (profileError || !currentProfile) return NextResponse.json({ error: 'The Supabase user profile is not ready. Try signing in again.' }, { status: 409 })
  if (currentProfile.role === 'owner') return NextResponse.json({ role: 'owner' })
  if (currentProfile.role !== 'pending') return NextResponse.json({ error: 'Only a new pending staff account can initialize the workspace.' }, { status: 403 })

  const { data: existingOwner, error: ownerError } = await admin.from('users').select('id').eq('role', 'owner').limit(1).maybeSingle()
  if (ownerError) return NextResponse.json({ error: 'Could not verify workspace ownership.' }, { status: 500 })
  if (existingOwner) return NextResponse.json({ error: 'The first owner has already been created. Ask that owner to assign your staff role.' }, { status: 409 })

  const { data: promoted, error: updateError } = await admin.from('users').update({ role: 'owner' }).eq('id', user.id).eq('role', 'pending').select('id').maybeSingle()
  if (updateError || !promoted) return NextResponse.json({ error: 'Could not finish first-owner setup. Sign in again and retry.' }, { status: 500 })
  return NextResponse.json({ role: 'owner' })
}
