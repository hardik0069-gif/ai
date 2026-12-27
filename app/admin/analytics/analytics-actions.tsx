'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Download, LoaderCircle, Plus } from 'lucide-react'

type ExportData = {
  totalExams: number
  activeSessions: number
  violationsFlagged: number
  avgLatencyMs: number | null
  storageUsedBytes: number | null
  storageObjects: number | null
  analytics: {
    candidateCredentials: number
    sessionsLastSevenDays: number
    completedSessions: number
    completionRate: number
    averageIntegrity: number | null
    pendingReviews: number
    violationDistribution: { type: string; count: number }[]
    dailySessions: { day: string; count: number }[]
    recentActivity: { candidateId: string; status: string; startedAt: string; integrity: number | null; approval: string }[]
  }
}

function csvCell(value: unknown) {
  const text = String(value ?? '')
  const spreadsheetSafe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${spreadsheetSafe.replaceAll('"', '""')}"`
}

export function AnalyticsActions() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function exportReport() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/analytics', { cache: 'no-store' })
      const data = await response.json() as ExportData & { error?: string }
      if (!response.ok) throw new Error(data.error ?? 'Could not export analytics.')
      const rows: unknown[][] = [
        ['CheatShield AI analytics report', new Date().toISOString()],
        [],
        ['Platform metric', 'Value'],
        ['Total exams', data.totalExams],
        ['Active sessions', data.activeSessions],
        ['Violations flagged', data.violationsFlagged],
        ['Average AI latency (ms)', data.avgLatencyMs],
        ['Candidate credentials', data.analytics.candidateCredentials],
        ['Sessions in last 7 days', data.analytics.sessionsLastSevenDays],
        ['Completed sessions', data.analytics.completedSessions],
        ['Completion rate (%)', data.analytics.completionRate],
        ['Average integrity (%)', data.analytics.averageIntegrity],
        ['Pending reviews', data.analytics.pendingReviews],
        ['Evidence storage (bytes)', data.storageUsedBytes],
        ['Evidence storage objects', data.storageObjects],
        [],
        ['Violation type', 'Count'],
        ...data.analytics.violationDistribution.map((item) => [item.type, item.count]),
        [],
        ['Day', 'Sessions started'],
        ...data.analytics.dailySessions.map((item) => [item.day, item.count]),
        [],
        ['Candidate ID', 'Status', 'Started at', 'Integrity score', 'Approval'],
        ...data.analytics.recentActivity.map((item) => [item.candidateId, item.status, item.startedAt, item.integrity, item.approval]),
      ]
      const contents = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
      const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `cheatshield-analytics-${new Date().toISOString().slice(0, 10)}.csv`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export analytics.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="dashboard-actions">
    <button className="button button-secondary" type="button" onClick={() => void exportReport()} disabled={busy}>
      {busy ? <LoaderCircle className="spin" size={15}/> : <Download size={15}/>} Export report
    </button>
    <Link className="button button-primary" href="#exams"><Plus size={16}/> New assessment</Link>
    {error && <span className="dashboard-action-error" role="status">{error}</span>}
  </div>
}
