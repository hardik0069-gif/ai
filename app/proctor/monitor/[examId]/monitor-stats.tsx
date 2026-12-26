'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Activity, Cpu, ShieldAlert, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Metrics = {
  active: number | null
  completed: number | null
  alerts: number | null
  latency: number | null
}

const emptyMetrics: Metrics = { active: null, completed: null, alerts: null, latency: null }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function MonitorStats({ examId }: { examId: string }) {
  const [metrics, setMetrics] = useState<Metrics>(emptyMetrics)
  const [message, setMessage] = useState('Loading exam metrics…')

  useEffect(() => {
    if (!uuidPattern.test(examId)) { setMessage('Open a real exam to view live metrics.'); return }
    const client = createClient()
    let active = true
    let refreshTimer: number | undefined

    async function load() {
      const lastDay = new Date(Date.now() - 24 * 60 * 60_000).toISOString()
      const lastFiveMinutes = new Date(Date.now() - 5 * 60_000).toISOString()
      const [activeResult, completeResult, alertResult, latencyResult] = await Promise.all([
        client.from('exam_sessions').select('id', { count: 'exact', head: true }).eq('exam_id', examId).eq('status', 'in_progress'),
        client.from('exam_sessions').select('id', { count: 'exact', head: true }).eq('exam_id', examId).eq('status', 'submitted'),
        client.from('violations').select('id', { count: 'exact', head: true }).eq('exam_id', examId).gte('created_at', lastDay),
        client.from('telemetry').select('ai_latency_ms').eq('exam_id', examId).gte('recorded_at', lastFiveMinutes).order('recorded_at', { ascending: false }).limit(300),
      ])
      if (!active) return
      const results = [activeResult, completeResult, alertResult, latencyResult]
      if (results.some((result) => result.error)) { setMessage('Could not read metrics for this exam.'); return }
      const latencies = (latencyResult.data ?? []).map((row) => row.ai_latency_ms).filter(Number.isFinite)
      const average = latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null
      setMetrics({ active: activeResult.count ?? 0, completed: completeResult.count ?? 0, alerts: alertResult.count ?? 0, latency: average })
      setMessage('Live exam data · refreshed automatically')
    }

    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void load(), 350)
    }
    void load()
    const channel = client.channel(`monitor-metrics-${examId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_sessions', filter: `exam_id=eq.${examId}` }, scheduleRefresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'violations', filter: `exam_id=eq.${examId}` }, scheduleRefresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'telemetry', filter: `exam_id=eq.${examId}` }, scheduleRefresh)
      .subscribe()
    const interval = window.setInterval(() => void load(), 15_000)
    return () => { active = false; window.clearInterval(interval); window.clearTimeout(refreshTimer); void client.removeChannel(channel) }
  }, [examId])

  const cards: { icon: ReactNode; label: string; value: number | null; suffix?: string; note: string }[] = [
    { icon: <Users size={16}/>, label: 'Active candidates', value: metrics.active, note: 'In progress now' },
    { icon: <Activity size={16}/>, label: 'Completed sessions', value: metrics.completed, note: 'Submitted for review' },
    { icon: <ShieldAlert size={16}/>, label: 'Alerts · 24 hours', value: metrics.alerts, note: 'Recorded for this exam' },
    { icon: <Cpu size={16}/>, label: 'Average AI latency', value: metrics.latency, suffix: ' ms', note: 'Last five minutes' },
  ]

  return <>
    <div className="monitor-stats">
      {cards.map((card) => <div className="panel monitor-stat" key={card.label}>
        <span className="monitor-stat-label">{card.label}</span>
        <b>{card.value === null ? '—' : `${card.value}${card.suffix ?? ''}`}</b>
        <span className="monitor-stat-note"><i/>{card.value === null && message.startsWith('Could not') ? message : card.note}</span>
      </div>)}
    </div>
    <p className="monitor-stats-source">{message}</p>
  </>
}
