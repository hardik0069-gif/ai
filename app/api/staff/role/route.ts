import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
  const { data } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  if (!data) return NextResponse.json({ error: 'Staff profile not found.' }, { status: 403 })
  return NextResponse.json({ role: data.role })
}
