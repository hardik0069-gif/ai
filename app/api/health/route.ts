import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerEnv } from '@/lib/env'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    getServerEnv()
    const admin = createAdminClient()
    const { error } = await admin.from('exams').select('id', { head: true, count: 'exact' })
    if (error) return NextResponse.json({ status: 'degraded', database: 'unreachable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    return NextResponse.json({ status: 'ok', database: 'reachable', monitoring: 'client-side' }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ status: 'degraded', configuration: 'incomplete' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
