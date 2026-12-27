import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET() {
  const admin = createAdminClient()
  const { data: owner, error } = await admin.from('users').select('id').eq('role', 'owner').limit(1).maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not check workspace setup.' }, { status: 500 })
  return NextResponse.json({ needsFirstOwner: !owner, ownerEmailConfigured: Boolean(process.env.OWNER_SETUP_EMAIL?.trim()) })
}
