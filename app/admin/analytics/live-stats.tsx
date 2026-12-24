'use client'

import { useEffect, useState } from 'react'
import { Activity, Cpu, ShieldAlert, ShieldCheck, Users } from 'lucide-react'

type Metrics = { totalExams: number; activeSessions: number; violationsFlagged: number; avgLatencyMs: number | null }
const empty: Metrics = { totalExams: 0, activeSessions: 0, violationsFlagged: 0, avgLatencyMs: null }

export function LiveStats() {
  const [metrics, setMetrics] = useState<Metrics>(empty)
  const [message, setMessage] = useState('Loading live data…')
  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const response = await fetch('/api/analytics', { cache: 'no-store' })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Analytics unavailable.')
        if (active) { setMetrics(data); setMessage('Live Supabase data') }
      } catch { if (active) setMessage('Sign in as workspace owner to view live metrics.') }
    }
    void load()
    const timer = window.setInterval(() => void load(), 30_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])
  const cards = [
    { icon: <ShieldCheck size={17}/>, label: 'Total assessments', value: String(metrics.totalExams), note: message },
    { icon: <Users size={17}/>, label: 'Active sessions', value: String(metrics.activeSessions), note: 'Candidates in progress' },
    { icon: <ShieldAlert size={17}/>, label: 'Violations flagged', value: String(metrics.violationsFlagged), note: 'Recorded integrity events' },
    { icon: <Cpu size={17}/>, label: 'Avg. AI latency', value: metrics.avgLatencyMs === null ? '—' : `${metrics.avgLatencyMs}ms`, note: metrics.avgLatencyMs === null ? 'No telemetry recorded' : 'Last 24 hours' },
  ]
  return <><div className="stats-grid">{cards.map((card) => <div className="panel stat-card" key={card.label}><div className="stat-top"><span className="stat-icon">{card.icon}</span><Activity size={14} color="#62728a"/></div><span className="stat-label">{card.label}</span><div className="stat-value">{card.value}</div><div className="stat-change"><span className="positive">●</span><span>{card.note}</span></div></div>)}</div><p className="stats-source">Metrics refresh every 30 seconds · counts are scoped to your project.</p></>
}
