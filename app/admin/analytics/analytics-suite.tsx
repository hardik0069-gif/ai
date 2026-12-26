'use client'

import { useEffect, useState } from 'react'
import { Activity, Database, RefreshCw, ShieldAlert } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type Analytics = {
  candidateCredentials: number; sessionsLastSevenDays: number; completedSessions: number; completionRate: number; averageIntegrity: number | null; averageCompletedMinutes: number | null; averageActiveMinutes: number | null; pendingReviews: number; approvalRate: number; averageAlertsPerSession: number; highPriorityAlerts: number; faceAnomalyPoints: number; audioAlerts: number; networkDegradedPoints: number; violationTypes: string[]; dailySessions: { day: string; count: number }[]; violationDistribution: { type: string; count: number }[]; latencyTrend: { hour: string; avg: number }[]; recentActivity: { candidateId: string; status: string; startedAt: string; integrity: number; approval: string }[]
}
type Data = { analytics: Analytics; storageUsedBytes: number | null; storageObjects: number | null; storageQuotaBytes: number | null; storagePercent: number | null; avgLatencyMs: number | null }
const labels: Record<string, string> = { OFF_SCREEN_GAZE: 'Off-screen gaze alerts', BACKGROUND_SPEECH: 'Audio activity alerts', TAB_SWITCH: 'Tab switches', FULLSCREEN_EXIT: 'Fullscreen exits', CLIPBOARD_LOCK: 'Clipboard events', MISSING_CANDIDATE: 'Candidate missing', MULTIPLE_FACES: 'Multiple faces', CELL_PHONE_DETECTED: 'Cell phones detected' }

export function AnalyticsSuite() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [updated, setUpdated] = useState<Date | null>(null)
  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const response = await fetch('/api/analytics', { cache: 'no-store' })
        const json = await response.json()
        if (!response.ok) throw new Error(json.error ?? 'Analytics are unavailable.')
        if (active) { setData(json); setUpdated(new Date()); setError('') }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Analytics are unavailable.') }
    }
    void load()
    const timer = window.setInterval(() => void load(), 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const analytics = data?.analytics
  const distribution = analytics?.violationDistribution ?? []
  const getCount = (type: string) => distribution.find((row) => row.type === type)?.count ?? 0
  const features: [string, string][] = analytics ? [
    ['Candidate credentials', String(analytics.candidateCredentials)], ['Sessions · 7 days', String(analytics.sessionsLastSevenDays)], ['Session completion', `${analytics.completionRate}%`], ['Completed sessions', String(analytics.completedSessions)], ['Average integrity', analytics.averageIntegrity === null ? '—' : `${analytics.averageIntegrity}%`], ['Average exam duration', analytics.averageCompletedMinutes === null ? '—' : `${analytics.averageCompletedMinutes} min`], ['Average live duration', analytics.averageActiveMinutes === null ? '—' : `${analytics.averageActiveMinutes} min`], ['Pending reviews', String(analytics.pendingReviews)], ['Approval rate', `${analytics.approvalRate}%`], ['Alerts per session', String(analytics.averageAlertsPerSession)], ['High priority alerts', String(analytics.highPriorityAlerts)], ['Face anomaly samples', String(analytics.faceAnomalyPoints)], ['Audio activity alerts', String(analytics.audioAlerts)], ['Degraded telemetry points', String(analytics.networkDegradedPoints)], ['Off-screen gaze alerts', String(getCount('OFF_SCREEN_GAZE'))], ['Tab switches', String(getCount('TAB_SWITCH'))], ['Fullscreen exits', String(getCount('FULLSCREEN_EXIT'))], ['Candidate missing alerts', String(getCount('MISSING_CANDIDATE'))], ['Multiple face alerts', String(getCount('MULTIPLE_FACES'))], ['Cell phone detections', String(getCount('CELL_PHONE_DETECTED'))],
  ] : []
  const usedMb = data?.storageUsedBytes === null || data?.storageUsedBytes === undefined ? null : (data.storageUsedBytes / 1024 / 1024).toFixed(1)
  const quotaMb = data?.storageQuotaBytes ? (data.storageQuotaBytes / 1024 / 1024).toFixed(1) : null
  const remainingMb = data?.storageUsedBytes !== null && data?.storageUsedBytes !== undefined && data?.storageQuotaBytes !== null && data?.storageQuotaBytes !== undefined
    ? Math.max(0, (data.storageQuotaBytes - data.storageUsedBytes) / 1024 / 1024).toFixed(1)
    : null

  return <>
    <div className="analytics-section-title"><div><h2>Live analytics suite</h2><p>Seven-day operational picture · refreshes every minute</p></div><span><i/> {updated ? `Updated ${updated.toLocaleTimeString()}` : 'Loading live data'}</span></div>
    {error && <p className="credential-error">{error} Run migration 004 if storage analytics are missing.</p>}
    <div className="analytics-chart-grid">
      <section className="panel analytics-chart"><div className="panel-head"><div><h2>Session activity</h2><p>Started sessions by day</p></div><Activity size={15} color="#61d6c0"/></div><div className="chart-canvas">{analytics ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={analytics.dailySessions}><defs><linearGradient id="sessionGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#54d6c1" stopOpacity={0.35}/><stop offset="95%" stopColor="#54d6c1" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#33415555" strokeDasharray="3 4" vertical={false}/><XAxis dataKey="day" tick={{ fill:'#7d8da1',fontSize:9 }} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{ fill:'#7d8da1',fontSize:8 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background:'#101822',border:'1px solid #293747',borderRadius:7,fontSize:10 }} /><Area type="monotone" dataKey="count" stroke="#5bd7c1" fill="url(#sessionGradient)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <div className="chart-loading">Loading session activity…</div>}</div></section>
      <section className="panel analytics-chart"><div className="panel-head"><div><h2>AI latency</h2><p>Average inference time by hour</p></div><span className="latency-chip">{data?.avgLatencyMs ?? '—'} ms avg</span></div><div className="chart-canvas">{analytics ? <ResponsiveContainer width="100%" height="100%"><LineChart data={analytics.latencyTrend}><CartesianGrid stroke="#33415555" strokeDasharray="3 4" vertical={false}/><XAxis dataKey="hour" tick={{ fill:'#7d8da1',fontSize:8 }} axisLine={false} tickLine={false}/><YAxis tick={{ fill:'#7d8da1',fontSize:8 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background:'#101822',border:'1px solid #293747',borderRadius:7,fontSize:10 }}/><Line type="monotone" dataKey="avg" stroke="#65c9f0" dot={false} strokeWidth={2}/></LineChart></ResponsiveContainer> : <div className="chart-loading">Waiting for telemetry…</div>}</div></section>
      <section className="panel analytics-chart violation-chart"><div className="panel-head"><div><h2>Violation distribution</h2><p>Recorded events · last 7 days</p></div><ShieldAlert size={15} color="#e8b965"/></div><div className="chart-canvas">{analytics && distribution.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={distribution.map((item) => ({ ...item, label: labels[item.type] ?? item.type }))} layout="vertical" margin={{ left: 8, right: 12 }}><CartesianGrid stroke="#33415555" strokeDasharray="3 4" horizontal={false}/><XAxis type="number" allowDecimals={false} tick={{ fill:'#7d8da1',fontSize:8 }} axisLine={false} tickLine={false}/><YAxis type="category" dataKey="label" width={115} tick={{ fill:'#a5b1c1',fontSize:8 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background:'#101822',border:'1px solid #293747',borderRadius:7,fontSize:10 }}/><Bar dataKey="count" fill="#e8b965" radius={[0,4,4,0]}/></BarChart></ResponsiveContainer> : <div className="chart-loading">No violation events recorded in this period.</div>}</div></section>
      <section className="panel storage-live"><div className="panel-head"><div><h2>Evidence storage</h2><p>Private baseline and violation objects</p></div><Database size={15} color="#61d6c0"/></div><strong>{usedMb === null ? '—' : `${usedMb} MB`}</strong><span>{data?.storageObjects ?? '—'} stored objects</span>{data?.storagePercent !== null && data?.storagePercent !== undefined ? <><div className="storage-quota-head"><span>Capacity used</span><b>{data.storagePercent}%</b></div><div className={`storage-progress ${data.storagePercent >= 85 ? 'danger' : data.storagePercent >= 70 ? 'caution' : ''}`} role="progressbar" aria-label="Supabase storage quota used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(data.storagePercent)}><i style={{ width: `${data.storagePercent}%` }}/></div><small>{remainingMb} MB remaining of {quotaMb} MB configured. Update the server-only quota setting to match your current Supabase plan.</small></> : <small>Set the server-only SUPABASE_STORAGE_QUOTA_BYTES value to your current Supabase plan limit to enable capacity tracking. Storage usage is still read directly from Supabase.</small>}</section>
    </div>
    <section className="panel features-panel live-feature-panel"><div className="panel-head"><div><h2>Analytics suite <span className="alert-badge">20</span></h2><p>Operational measures from sessions, violations, and telemetry</p></div></div><div className="feature-grid">{features.map(([label,value])=><div className="feature-item" key={label}><span className="feature-check">{value}</span><span>{label}</span></div>)}</div></section>
    <section className="panel activity-table"><div className="panel-head"><div><h2>Recent candidate activity</h2><p>Latest sessions and integrity review state</p></div><RefreshCw size={14} color="#73839a"/></div><div className="table-wrap"><table><thead><tr><th>CANDIDATE</th><th>SESSION</th><th>INTEGRITY</th><th>REVIEW</th><th>STARTED</th></tr></thead><tbody>{analytics?.recentActivity.map((row,index)=><tr key={`${row.candidateId}-${index}`}><td>{row.candidateId}</td><td>{row.status.replaceAll('_',' ')}</td><td>{row.integrity}%</td><td>{row.approval}</td><td>{new Date(row.startedAt).toLocaleString()}</td></tr>)}</tbody></table>{!analytics?.recentActivity.length&&<p className="chart-loading">No sessions recorded in the last seven days.</p>}</div></section>
  </>
}
