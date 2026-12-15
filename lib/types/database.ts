export type UserRole = 'pending' | 'candidate' | 'recruiter' | 'proctor' | 'owner'

export type ExamStatus = 'draft' | 'live' | 'closed' | 'archived'

export type CredentialStatus = 'unused' | 'active' | 'completed'

export type SessionStatus = 'onboarding' | 'in_progress' | 'submitted' | 'terminated'

export type ApprovalStatus = 'pending' | 'approved' | 'flagged'

export type ViolationType =
  | 'OFF_SCREEN_GAZE'
  | 'BACKGROUND_SPEECH'
  | 'TAB_SWITCH'
  | 'FULLSCREEN_EXIT'
  | 'CLIPBOARD_LOCK'
  | 'MISSING_CANDIDATE'
  | 'MULTIPLE_FACES'
  | 'CELL_PHONE_DETECTED'

export type ViolationSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export type WebSocketStatus = 'connected' | 'degraded' | 'disconnected'

export type ResultReleaseState =
  | 'not_submitted'
  | 'pending_review'
  | 'flagged_under_review'
  | 'locked_24h'
  | 'released'

export interface ProctoringConfig {
  requireFullscreen: boolean
  enableGazeTracking: boolean
  enableFaceMesh: boolean
  enableAudioVad: boolean
  enableDeviceDetector: boolean
  maxViolationsBeforeFlag: number
}

export interface UserProfile {
  id: string
  email: string | null
  full_name: string | null
  role: UserRole
  created_at: string
  updated_at: string
}

export interface Exam {
  id: string
  title: string
  description: string | null
  recruiter_id: string
  shared_email_alias: string
  duration_minutes: number
  status: ExamStatus
  proctoring_config: ProctoringConfig
  created_at: string
  updated_at: string
}

export interface ExamQuestion {
  id: string
  exam_id: string
  position: number
  prompt: string
  options: string[]
  points: number
  created_at: string
}

export interface CandidateCredential {
  id: string
  exam_id: string
  candidate_id: string
  shared_email: string
  auth_user_id: string | null
  webcam_baseline_url: string | null
  baseline_uploads: number
  baseline_captured_at: string | null
  consented_at: string | null
  hardware_diagnostics: Record<string, unknown> | null
  status: CredentialStatus
  expires_at: string
  created_at: string
}

export interface ExamSession {
  id: string
  exam_id: string
  credential_id: string
  candidate_id: string
  status: SessionStatus
  started_at: string
  last_heartbeat_at: string
  submitted_at: string | null
  exam_score: number | null
  integrity_score: number
  recruiter_approval: ApprovalStatus
  approved_by: string | null
  approved_at: string | null
  results_release_at: string | null
}

export interface CandidateAnswer {
  session_id: string
  question_id: string
  selected_option: number
  answered_at: string
}

export interface Violation {
  id: string
  session_id: string
  exam_id: string
  candidate_id: string
  violation_type: ViolationType
  severity: ViolationSeverity
  confidence: number | null
  snapshot_url: string | null
  metadata: Record<string, unknown>
  timestamp_ms: number
  created_at: string
}

export interface TelemetryPoint {
  id: string
  session_id: string
  exam_id: string
  candidate_id: string
  fps_rate: number
  ai_latency_ms: number
  head_pose_yaw: number | null
  head_pose_pitch: number | null
  gaze_vector_x: number | null
  gaze_vector_y: number | null
  face_count: number
  audio_rms: number | null
  ws_status: WebSocketStatus
  recorded_at: string
}

export interface CandidateResultStatus {
  result_state: ResultReleaseState
  submitted_at: string | null
  results_release_at: string | null
  exam_score: number | null
  integrity_score: number | null
}
