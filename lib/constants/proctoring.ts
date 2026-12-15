import type { ViolationSeverity, ViolationType } from '@/lib/types/database'

export const SNAPSHOT_WIDTH = 640
export const SNAPSHOT_HEIGHT = 480
export const MAX_SNAPSHOT_BYTES = 204_800 // 200 KB Supabase Free-Tier cap
export const RELEASE_LOCK_HOURS = 24
export const CANDIDATE_PIN_LENGTH = 6
export const TELEMETRY_INTERVAL_MS = 10_000
export const TARGET_EDGE_AI_FPS = 60
export const MAX_EDGE_AI_LATENCY_MS = 50

export const VIOLATION_CATALOG: Record<
  ViolationType,
  { label: string; penalty: number; defaultSeverity: ViolationSeverity }
> = {
  OFF_SCREEN_GAZE: {
    label: 'Off-Screen Eye Gaze',
    penalty: 2,
    defaultSeverity: 'LOW',
  },
  BACKGROUND_SPEECH: {
    label: 'Background Speech (VAD)',
    penalty: 5,
    defaultSeverity: 'MEDIUM',
  },
  TAB_SWITCH: {
    label: 'Browser Tab / Focus Switch',
    penalty: 5,
    defaultSeverity: 'MEDIUM',
  },
  FULLSCREEN_EXIT: {
    label: 'Fullscreen Mode Exited',
    penalty: 5,
    defaultSeverity: 'MEDIUM',
  },
  CLIPBOARD_LOCK: {
    label: 'Copy / Paste / Context Lock',
    penalty: 3,
    defaultSeverity: 'LOW',
  },
  MISSING_CANDIDATE: {
    label: 'Candidate Missing From Frame',
    penalty: 10,
    defaultSeverity: 'HIGH',
  },
  MULTIPLE_FACES: {
    label: 'Multiple Faces Detected',
    penalty: 15,
    defaultSeverity: 'HIGH',
  },
  CELL_PHONE_DETECTED: {
    label: 'Unauthorized Device Detected',
    penalty: 25,
    defaultSeverity: 'CRITICAL',
  },
}

export function computeIntegrityScore(violations: Array<{ violation_type: ViolationType }>): number {
  const totalPenalty = violations.reduce(
    (sum, item) => sum + (VIOLATION_CATALOG[item.violation_type]?.penalty ?? 0),
    0,
  )
  return Math.max(0, 100 - totalPenalty)
}
