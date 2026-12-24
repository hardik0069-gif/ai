import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'owner') return NextResponse.json({ error: 'Owner access required.' }, { status: 403 })
  const admin = createAdminClient()
  const [examCount, activeCount, violationCount, telemetry] = await Promise.all([
    admin.from('exams').select('id', { count: 'exact', head: true }),
    admin.from('exam_sessions').select('id', { count: 'exact', head: true }).eq('status', 'in_progress'),
    admin.from('violations').select('id', { count: 'exact', head: true }),
    admin.from('telemetry').select('ai_latency_ms').gte('recorded_at', new Date(Date.now() - 24 * 60 * 60_000).toISOString()).limit(5000),
  ])
  if (examCount.error || activeCount.error || violationCount.error || telemetry.error) return NextResponse.json({ error: 'Could not load analytics.' }, { status: 500 })
  const latencies = (telemetry.data ?? []).map((row) => row.ai_latency_ms).filter((value): value is number => Number.isFinite(value))
  const avgLatencyMs = latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null
  return NextResponse.json({ totalExams: examCount.count ?? 0, activeSessions: activeCount.count ?? 0, violationsFlagged: violationCount.count ?? 0, avgLatencyMs, telemetryPoints: latencies.length })
}
