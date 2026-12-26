import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const dayKey = (date: Date) => date.toISOString().slice(0, 10)

export async function GET() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const { data: profile } = await client.from('users').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'owner') return NextResponse.json({ error: 'Owner access required.' }, { status: 403 })

  const admin = createAdminClient()
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString()
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000).toISOString()
  const [examCount, activeCount, violationCount, sessions, violations, telemetry, candidateCount, storage] = await Promise.all([
    admin.from('exams').select('id', { count: 'exact', head: true }),
    admin.from('exam_sessions').select('id', { count: 'exact', head: true }).eq('status', 'in_progress'),
    admin.from('violations').select('id', { count: 'exact', head: true }),
    admin.from('exam_sessions').select('id,candidate_id,status,started_at,submitted_at,integrity_score,recruiter_approval').gte('started_at', sevenDaysAgo).order('started_at', { ascending: false }).limit(5000),
    admin.from('violations').select('violation_type,severity,created_at').gte('created_at', sevenDaysAgo).limit(5000),
    admin.from('telemetry').select('ai_latency_ms,ws_status,face_count,audio_rms,recorded_at').gte('recorded_at', dayAgo).order('recorded_at').limit(5000),
    admin.from('candidate_credentials').select('id', { count: 'exact', head: true }),
    client.rpc('get_owner_storage_usage'),
  ])
  if (examCount.error || activeCount.error || violationCount.error || sessions.error || violations.error || telemetry.error) {
    return NextResponse.json({ error: 'Could not load analytics. Confirm migrations 001–004 ran successfully.' }, { status: 500 })
  }

  const sessionRows = sessions.data ?? []
  const violationRows = violations.data ?? []
  const telemetryRows = telemetry.data ?? []
  const submitted = sessionRows.filter((row) => row.status === 'submitted')
  const completed = sessionRows.filter((row) => row.status === 'submitted' || row.status === 'terminated')
  const approved = submitted.filter((row) => row.recruiter_approval === 'approved')
  const pendingReview = submitted.filter((row) => row.recruiter_approval === 'pending')
  const latency = telemetryRows.map((row) => row.ai_latency_ms).filter(Number.isFinite)
  const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  const dailySessions = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(Date.now() - (6 - offset) * 24 * 60 * 60_000)
    const key = dayKey(date)
    return { day: date.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }), count: sessionRows.filter((row) => dayKey(new Date(row.started_at)) === key).length }
  })
  const distributionMap = new Map<string, number>()
  for (const violation of violationRows) distributionMap.set(violation.violation_type, (distributionMap.get(violation.violation_type) ?? 0) + 1)
  const violationDistribution = [...distributionMap.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count)
  const latencyMap = new Map<string, number[]>()
  for (const point of telemetryRows) {
    const hour = new Date(point.recorded_at).toISOString().slice(11, 13) + ':00'
    latencyMap.set(hour, [...(latencyMap.get(hour) ?? []), point.ai_latency_ms])
  }
  const latencyTrend = [...latencyMap.entries()].map(([hour, values]) => ({ hour, avg: Math.round(average(values) ?? 0) }))
  const durations = submitted.filter((row) => row.submitted_at).map((row) => (new Date(row.submitted_at!).getTime() - new Date(row.started_at).getTime()) / 60_000)
  const activeMinutes = sessionRows.filter((row) => row.status === 'in_progress').map((row) => (Date.now() - new Date(row.started_at).getTime()) / 60_000)
  const integrity = sessionRows.map((row) => row.integrity_score).filter(Number.isFinite)
  const offline = telemetryRows.filter((row) => row.ws_status !== 'connected').length
  const faceEvents = telemetryRows.filter((row) => row.face_count !== 1).length
  const audioEvents = violationRows.filter((row) => row.violation_type === 'BACKGROUND_SPEECH').length
  const highPriority = violationRows.filter((row) => row.severity === 'HIGH' || row.severity === 'CRITICAL').length
  const violationTypes = ['OFF_SCREEN_GAZE', 'BACKGROUND_SPEECH', 'TAB_SWITCH', 'FULLSCREEN_EXIT', 'CLIPBOARD_LOCK', 'MISSING_CANDIDATE', 'MULTIPLE_FACES', 'CELL_PHONE_DETECTED']
  const configuredQuota = Number(process.env.SUPABASE_STORAGE_QUOTA_BYTES)
  const storageQuotaBytes = Number.isSafeInteger(configuredQuota) && configuredQuota > 0 ? configuredQuota : null
  const storageUsedBytes = storage.error ? null : Number(storage.data?.[0]?.used_bytes ?? 0)
  const storagePercent = storageUsedBytes !== null && storageQuotaBytes !== null
    ? Math.min(100, Math.round((storageUsedBytes / storageQuotaBytes) * 1000) / 10)
    : null

  return NextResponse.json({
    totalExams: examCount.count ?? 0,
    activeSessions: activeCount.count ?? 0,
    violationsFlagged: violationCount.count ?? 0,
    avgLatencyMs: average(latency) === null ? null : Math.round(average(latency)!),
    telemetryPoints: telemetryRows.length,
    storageUsedBytes,
    storageObjects: storage.error ? null : Number(storage.data?.[0]?.object_count ?? 0),
    storageQuotaBytes,
    storagePercent,
    analytics: {
      candidateCredentials: candidateCount.count ?? 0,
      sessionsLastSevenDays: sessionRows.length,
      completedSessions: completed.length,
      completionRate: sessionRows.length ? Math.round(100 * completed.length / sessionRows.length) : 0,
      averageIntegrity: average(integrity) === null ? null : Math.round(average(integrity)! * 10) / 10,
      averageCompletedMinutes: average(durations) === null ? null : Math.round(average(durations)! * 10) / 10,
      averageActiveMinutes: average(activeMinutes) === null ? null : Math.round(average(activeMinutes)! * 10) / 10,
      pendingReviews: pendingReview.length,
      approvalRate: submitted.length ? Math.round(100 * approved.length / submitted.length) : 0,
      averageAlertsPerSession: sessionRows.length ? Math.round(10 * violationRows.length / sessionRows.length) / 10 : 0,
      highPriorityAlerts: highPriority,
      faceAnomalyPoints: faceEvents,
      audioAlerts: audioEvents,
      networkDegradedPoints: offline,
      violationTypes,
      dailySessions,
      violationDistribution,
      latencyTrend,
      recentActivity: sessionRows.slice(0, 10).map((row) => ({ candidateId: row.candidate_id, status: row.status, startedAt: row.started_at, integrity: row.integrity_score, approval: row.recruiter_approval })),
    },
  })
}
