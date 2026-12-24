-- ============================================================================
-- CheatShield AI — Phase 1: Core Database Schema, RLS, Storage & Realtime
-- Target: Supabase Free Tier (PostgreSQL 15+)
-- ============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- Dedicated private schema for SECURITY DEFINER helpers (never exposed via API)
create schema if not exists private;
grant usage on schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 1. USERS (Staff & Candidate Identity Profiles)
-- ----------------------------------------------------------------------------
create table public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'pending'
                check (role in ('pending', 'candidate', 'recruiter', 'proctor', 'owner')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. EXAMS & PRIVATELY ISOLATED QUESTIONS / ANSWER KEYS
-- ----------------------------------------------------------------------------
create table public.exams (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  description         text,
  recruiter_id        uuid not null references public.users(id) on delete restrict,
  shared_email_alias  text not null,
  duration_minutes    int not null default 60 check (duration_minutes between 5 and 480),
  status              text not null default 'draft'
                        check (status in ('draft', 'live', 'closed', 'archived')),
  proctoring_config   jsonb not null default '{
    "requireFullscreen": true,
    "enableGazeTracking": true,
    "enableFaceMesh": true,
    "enableAudioVad": true,
    "enableDeviceDetector": true,
    "maxViolationsBeforeFlag": 10
  }'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.exam_questions (
  id          uuid primary key default gen_random_uuid(),
  exam_id     uuid not null references public.exams(id) on delete cascade,
  position    int not null check (position >= 1),
  prompt      text not null,
  options     jsonb not null, -- e.g. ["Option A", "Option B", "Option C", "Option D"]
  points      int not null default 1 check (points >= 1),
  created_at  timestamptz not null default now(),
  unique (exam_id, position)
);

-- Answer keys are strictly server-only; never readable by candidates or proctors via client API
create table public.exam_answer_keys (
  question_id     uuid primary key references public.exam_questions(id) on delete cascade,
  correct_option  int not null check (correct_option >= 0)
);

-- ----------------------------------------------------------------------------
-- 3. CANDIDATE BATCH CREDENTIALS (Shared Email Alias + 6-Digit Numeric PIN Hash)
-- ----------------------------------------------------------------------------
create table public.candidate_credentials (
  id                    uuid primary key default gen_random_uuid(),
  exam_id               uuid not null references public.exams(id) on delete cascade,
  candidate_id          text not null, -- e.g. "CAND-8942"
  shared_email          text not null, -- e.g. "exam2026@company.com"
  pin_hash              text not null, -- Keyed HMAC-SHA256 hash; never plaintext
  auth_user_id          uuid unique references auth.users(id) on delete set null,
  webcam_baseline_url   text,          -- Private storage object path
  baseline_uploads      int not null default 0,
  baseline_captured_at  timestamptz,
  consented_at          timestamptz,
  hardware_diagnostics  jsonb,
  status                text not null default 'unused'
                          check (status in ('unused', 'active', 'completed')),
  expires_at            timestamptz not null default (now() + interval '7 days'),
  created_at            timestamptz not null default now(),
  unique (exam_id, candidate_id),
  unique (exam_id, pin_hash)
);

-- Login rate-limiting audit log (server-only)
create table public.login_attempts (
  id            bigint generated always as identity primary key,
  exam_id       uuid not null,
  candidate_id  text,
  ip_hash       text not null,
  succeeded     boolean not null default false,
  attempted_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. EXAM SESSIONS & 2-STAGE RESULT RELEASE LIFECYCLE
-- ----------------------------------------------------------------------------
create table public.exam_sessions (
  id                  uuid primary key default gen_random_uuid(),
  exam_id             uuid not null references public.exams(id) on delete cascade,
  credential_id       uuid not null unique references public.candidate_credentials(id) on delete cascade,
  candidate_id        text not null,
  status              text not null default 'onboarding'
                        check (status in ('onboarding', 'in_progress', 'submitted', 'terminated')),
  started_at          timestamptz not null default now(),
  last_heartbeat_at   timestamptz not null default now(),
  submitted_at        timestamptz,
  exam_score          numeric(5, 2),
  integrity_score     int not null default 100 check (integrity_score between 0 and 100),
  recruiter_approval  text not null default 'pending'
                        check (recruiter_approval in ('pending', 'approved', 'flagged')),
  approved_by         uuid references public.users(id),
  approved_at         timestamptz,
  results_release_at  timestamptz -- Enforced as submitted_at + 24 hours
);

-- Candidate selected answers: STRICT VIEWPORT PRIVACY ISOLATION
-- Proctors, recruiters, and admins have NO SELECT policy on this table.
create table public.candidate_answers (
  session_id       uuid not null references public.exam_sessions(id) on delete cascade,
  question_id      uuid not null references public.exam_questions(id) on delete cascade,
  selected_option  int not null check (selected_option >= 0),
  answered_at      timestamptz not null default now(),
  primary key (session_id, question_id)
);

-- ----------------------------------------------------------------------------
-- 5. VIOLATIONS & INTEGRITY SCORING WEIGHTS
-- ----------------------------------------------------------------------------
create table public.violation_weights (
  violation_type  text primary key,
  penalty         int not null check (penalty >= 0),
  default_severity text not null check (default_severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'))
);

insert into public.violation_weights (violation_type, penalty, default_severity) values
  ('OFF_SCREEN_GAZE',     2,  'LOW'),
  ('BACKGROUND_SPEECH',   5,  'MEDIUM'),
  ('TAB_SWITCH',          5,  'MEDIUM'),
  ('FULLSCREEN_EXIT',     5,  'MEDIUM'),
  ('CLIPBOARD_LOCK',      3,  'LOW'),
  ('MISSING_CANDIDATE',  10,  'HIGH'),
  ('MULTIPLE_FACES',     15,  'HIGH'),
  ('CELL_PHONE_DETECTED', 25, 'CRITICAL')
on conflict (violation_type) do nothing;

create table public.violations (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.exam_sessions(id) on delete cascade,
  exam_id         uuid not null references public.exams(id) on delete cascade,
  candidate_id    text not null,
  violation_type  text not null references public.violation_weights(violation_type),
  severity        text not null check (severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  confidence      numeric(4, 3) check (confidence between 0 and 1),
  snapshot_url    text, -- Path to compressed 640x480 JPEG in 'violation-snapshots'
  metadata        jsonb not null default '{}'::jsonb,
  timestamp_ms    bigint not null,
  created_at      timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 6. REAL-TIME EDGE AI TELEMETRY STREAM
-- ----------------------------------------------------------------------------
create table public.telemetry (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.exam_sessions(id) on delete cascade,
  exam_id          uuid not null references public.exams(id) on delete cascade,
  candidate_id     text not null,
  fps_rate         int not null default 60 check (fps_rate between 0 and 240),
  ai_latency_ms    int not null default 25 check (ai_latency_ms >= 0),
  head_pose_yaw    numeric(6, 2),
  head_pose_pitch  numeric(6, 2),
  gaze_vector_x    numeric(5, 3),
  gaze_vector_y    numeric(5, 3),
  face_count       int not null default 1 check (face_count >= 0),
  audio_rms        numeric(5, 4),
  ws_status        text not null default 'connected'
                     check (ws_status in ('connected', 'degraded', 'disconnected')),
  recorded_at      timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
create index idx_exams_recruiter          on public.exams (recruiter_id);
create index idx_questions_exam           on public.exam_questions (exam_id);
create index idx_credentials_exam         on public.candidate_credentials (exam_id);
create index idx_credentials_auth_user    on public.candidate_credentials (auth_user_id);
create index idx_sessions_exam            on public.exam_sessions (exam_id);
create index idx_violations_session_time  on public.violations (session_id, created_at desc);
create index idx_violations_exam_time     on public.violations (exam_id, created_at desc);
create index idx_telemetry_session_time   on public.telemetry (session_id, recorded_at desc);
create index idx_telemetry_exam_time      on public.telemetry (exam_id, recorded_at desc);
create index idx_login_attempts_lookup    on public.login_attempts (exam_id, ip_hash, attempted_at desc);

-- ----------------------------------------------------------------------------
-- 8. SECURITY DEFINER HELPER FUNCTIONS (RLS Recursion Safe)
-- ----------------------------------------------------------------------------
create or replace function private.user_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.users where id = (select auth.uid());
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.user_role() = 'owner';
$$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.user_role() in ('recruiter', 'proctor', 'owner');
$$;

create or replace function private.owns_exam(p_exam_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams
    where id = p_exam_id
      and (recruiter_id = (select auth.uid()) or private.is_owner())
  );
$$;

create or replace function private.owns_credential(p_cred_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.candidate_credentials
    where id = p_cred_id and auth_user_id = (select auth.uid())
  );
$$;

create or replace function private.has_credential_for_exam(p_exam_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.candidate_credentials
    where exam_id = p_exam_id and auth_user_id = (select auth.uid())
  );
$$;

create or replace function private.owns_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exam_sessions s
    join public.candidate_credentials c on c.id = s.credential_id
    where s.id = p_session_id and c.auth_user_id = (select auth.uid())
  );
$$;

create or replace function private.owns_active_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exam_sessions s
    join public.candidate_credentials c on c.id = s.credential_id
    where s.id = p_session_id
      and s.status in ('onboarding', 'in_progress')
      and c.auth_user_id = (select auth.uid())
  );
$$;

create or replace function private.compute_integrity_score(p_session_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, 100 - coalesce(sum(w.penalty), 0))::int
  from public.violations v
  join public.violation_weights w on w.violation_type = v.violation_type
  where v.session_id = p_session_id;
$$;

grant execute on all functions in schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 9. TRIGGERS & SERVER-SIDE BUSINESS LOGIC
-- ----------------------------------------------------------------------------
create or replace function private.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when coalesce(new.is_anonymous, false) then 'candidate' else 'pending' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger trg_users_updated_at
  before update on public.users
  for each row execute function private.touch_updated_at();

create trigger trg_exams_updated_at
  before update on public.exams
  for each row execute function private.touch_updated_at();

create or replace function private.sync_credential_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.candidate_credentials set status = 'active' where id = new.credential_id;
  elsif tg_op = 'UPDATE' and new.status in ('submitted', 'terminated') and old.status <> new.status then
    update public.candidate_credentials set status = 'completed' where id = new.credential_id;
  end if;
  return new;
end $$;

create trigger trg_session_credential_sync
  after insert or update on public.exam_sessions
  for each row execute function private.sync_credential_status();

create or replace function private.stamp_recruiter_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.recruiter_approval is distinct from old.recruiter_approval then
    if not private.is_staff() then
      raise exception 'Only authorized staff can update approval status';
    end if;
    new.approved_by := (select auth.uid());
    if new.recruiter_approval = 'approved' then
      new.approved_at := now();
      if new.submitted_at is not null then
        new.results_release_at := new.submitted_at + interval '24 hours';
      end if;
    else
      new.approved_at := null;
      new.results_release_at := null;
    end if;
  end if;
  return new;
end $$;

create trigger trg_exam_session_approval
  before update on public.exam_sessions
  for each row execute function private.stamp_recruiter_approval();

-- ----------------------------------------------------------------------------
-- 10. PUBLIC RPC FUNCTIONS (Submit Exam & 24-Hour Release Lock Gate)
-- ----------------------------------------------------------------------------
create or replace function public.submit_exam(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_session   public.exam_sessions;
  v_total     int;
  v_earned    int;
  v_exam_pct  numeric(5, 2);
  v_integrity int;
  v_now       timestamptz := now();
begin
  if not private.owns_active_session(p_session_id) then
    raise exception 'Unauthorized session submission';
  end if;

  select * into v_session from public.exam_sessions where id = p_session_id for update;

  select coalesce(sum(q.points), 0) into v_total
  from public.exam_questions q
  where q.exam_id = v_session.exam_id;

  select coalesce(sum(q.points), 0) into v_earned
  from public.candidate_answers a
  join public.exam_questions q on q.id = a.question_id
  join public.exam_answer_keys k on k.question_id = q.id and k.correct_option = a.selected_option
  where a.session_id = p_session_id;

  v_exam_pct := case when v_total = 0 then 0 else round((100.0 * v_earned) / v_total, 2) end;
  v_integrity := private.compute_integrity_score(p_session_id);

  update public.exam_sessions
  set status = 'submitted',
      submitted_at = v_now,
      exam_score = v_exam_pct,
      integrity_score = v_integrity,
      results_release_at = v_now + interval '24 hours'
  where id = p_session_id;

  return p_session_id;
end $$;

create or replace function public.get_candidate_result(p_session_id uuid)
returns table (
  result_state text,
  submitted_at timestamptz,
  results_release_at timestamptz,
  exam_score numeric,
  integrity_score int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.exam_sessions;
  v_release timestamptz;
begin
  if not private.owns_session(p_session_id) then
    raise exception 'Unauthorized';
  end if;

  select * into s from public.exam_sessions where id = p_session_id;
  if not found or s.submitted_at is null then
    return query select 'not_submitted'::text, null::timestamptz, null::timestamptz, null::numeric, null::int;
    return;
  end if;

  if s.recruiter_approval = 'pending' then
    return query select 'pending_review'::text, s.submitted_at, null::timestamptz, null::numeric, null::int;
  elsif s.recruiter_approval = 'flagged' then
    return query select 'flagged_under_review'::text, s.submitted_at, null::timestamptz, null::numeric, null::int;
  else
    v_release := coalesce(s.results_release_at, s.submitted_at + interval '24 hours');
    if now() < v_release then
      return query select 'locked_24h'::text, s.submitted_at, v_release, null::numeric, null::int;
    else
      return query select 'released'::text, s.submitted_at, v_release, s.exam_score, s.integrity_score;
    end if;
  end if;
end $$;

-- Staff review is separate from the candidate result RPC. Candidate sessions
-- intentionally have no direct SELECT privilege on score columns below.
create or replace function public.get_staff_session_review(p_session_id uuid)
returns table (
  session_id uuid,
  exam_score numeric,
  integrity_score int,
  recruiter_approval text,
  submitted_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_exam_id uuid;
begin
  select s.exam_id into v_exam_id
  from public.exam_sessions s
  where s.id = p_session_id;
  if v_exam_id is null or not private.owns_exam(v_exam_id) then
    raise exception 'Unauthorized';
  end if;
  return query
    select s.id, s.exam_score, s.integrity_score, s.recruiter_approval, s.submitted_at
    from public.exam_sessions s where s.id = p_session_id;
end $$;

-- ----------------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY (RLS) & COLUMN GRANTS
-- ----------------------------------------------------------------------------
alter table public.users                 enable row level security;
alter table public.exams                 enable row level security;
alter table public.exam_questions        enable row level security;
alter table public.exam_answer_keys      enable row level security; -- Server-only for candidates
alter table public.candidate_credentials enable row level security;
alter table public.login_attempts        enable row level security; -- Server-only
alter table public.exam_sessions         enable row level security;
alter table public.candidate_answers     enable row level security; -- Candidate-only
alter table public.violation_weights     enable row level security; -- Read-only config
alter table public.violations            enable row level security;
alter table public.telemetry             enable row level security;

-- Users
create policy "users read self or owner reads all" on public.users
  for select to authenticated
  using (id = (select auth.uid()) or private.is_owner());

-- Exams
create policy "staff manage own exams" on public.exams
  for all to authenticated
  using (private.is_staff() and (recruiter_id = (select auth.uid()) or private.is_owner()))
  with check (private.is_staff() and (recruiter_id = (select auth.uid()) or private.is_owner()));

create policy "candidate reads assigned exam" on public.exams
  for select to authenticated
  using (private.has_credential_for_exam(id));

-- Questions
create policy "staff manage exam questions" on public.exam_questions
  for all to authenticated
  using (private.owns_exam(exam_id))
  with check (private.owns_exam(exam_id));

create policy "candidate reads questions during active session" on public.exam_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.exam_sessions s
      join public.candidate_credentials c on c.id = s.credential_id
      where s.exam_id = exam_questions.exam_id
        and s.status = 'in_progress'
        and c.auth_user_id = (select auth.uid())
    )
  );

-- Answer keys: staff only
create policy "staff manage answer keys" on public.exam_answer_keys
  for all to authenticated
  using (
    exists (
      select 1 from public.exam_questions q
      where q.id = exam_answer_keys.question_id and private.owns_exam(q.exam_id)
    )
  )
  with check (
    exists (
      select 1 from public.exam_questions q
      where q.id = exam_answer_keys.question_id and private.owns_exam(q.exam_id)
    )
  );

-- Candidate credentials
create policy "staff read exam credentials" on public.candidate_credentials
  for select to authenticated
  using (private.owns_exam(exam_id));

create policy "candidate reads own credential" on public.candidate_credentials
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

-- Exam sessions
create policy "candidate reads own session" on public.exam_sessions
  for select to authenticated
  using (private.owns_session(id));

create policy "candidate updates own active heartbeat" on public.exam_sessions
  for update to authenticated
  using (private.owns_active_session(id))
  with check (private.owns_active_session(id));

create policy "staff read and approve exam sessions" on public.exam_sessions
  for select to authenticated
  using (private.owns_exam(exam_id));

create policy "staff update approval on exam sessions" on public.exam_sessions
  for update to authenticated
  using (private.owns_exam(exam_id))
  with check (private.owns_exam(exam_id));

-- Candidate answers (STRICTLY PRIVATE TO CANDIDATE)
create policy "candidate reads own answers" on public.candidate_answers
  for select to authenticated
  using (private.owns_active_session(session_id));

create policy "candidate writes own answers" on public.candidate_answers
  for insert to authenticated
  with check (private.owns_active_session(session_id));

create policy "candidate updates own answers" on public.candidate_answers
  for update to authenticated
  using (private.owns_active_session(session_id))
  with check (private.owns_active_session(session_id));

-- Violation weights (readable by authenticated)
create policy "authenticated reads violation weights" on public.violation_weights
  for select to authenticated using (true);

-- Violations (append-only by active candidate; readable by owning staff)
create policy "candidate inserts own violations" on public.violations
  for insert to authenticated
  with check (private.owns_active_session(session_id));

create policy "staff reads exam violations" on public.violations
  for select to authenticated
  using (private.owns_exam(exam_id));

-- Telemetry (append-only by active candidate; readable by owning staff)
create policy "candidate inserts own telemetry" on public.telemetry
  for insert to authenticated
  with check (private.owns_active_session(session_id));

create policy "staff reads exam telemetry" on public.telemetry
  for select to authenticated
  using (private.owns_exam(exam_id));

-- Column-level privilege hardening
revoke all on all tables in schema public from anon;

revoke all on public.candidate_credentials from authenticated;
grant select (
  id, exam_id, candidate_id, shared_email, auth_user_id,
  webcam_baseline_url, baseline_uploads, baseline_captured_at,
  consented_at, hardware_diagnostics, status, expires_at, created_at
) on public.candidate_credentials to authenticated;

revoke insert, update, delete on public.exam_sessions from authenticated;
revoke select on public.exam_sessions from authenticated;
grant select (
  id, exam_id, credential_id, candidate_id, status, started_at,
  last_heartbeat_at, submitted_at, recruiter_approval, approved_by,
  approved_at, results_release_at
) on public.exam_sessions to authenticated;
grant update (last_heartbeat_at, recruiter_approval) on public.exam_sessions to authenticated;

revoke insert, update, delete on public.users from authenticated;
revoke update, delete on public.violations from authenticated;
revoke update, delete on public.telemetry from authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.submit_exam(uuid) to authenticated;
grant execute on function public.get_candidate_result(uuid) to authenticated;
grant execute on function public.get_staff_session_review(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 12. PRIVATE STORAGE BUCKETS (Free-Tier 640x480 Compressed JPEG <= 200 KB)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('baseline-selfies',    'baseline-selfies',    false, 204800, array['image/jpeg']),
  ('violation-snapshots', 'violation-snapshots', false, 204800, array['image/jpeg'])
on conflict (id) do nothing;

create policy "candidate uploads violation snapshot" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'violation-snapshots'
    and private.owns_active_session(((storage.foldername(name))[1])::uuid)
  );

create policy "staff reads violation snapshots" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'violation-snapshots'
    and exists (
      select 1 from public.exam_sessions s
      where s.id = ((storage.foldername(name))[1])::uuid
        and private.owns_exam(s.exam_id)
    )
  );

create policy "staff reads baseline selfies" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'baseline-selfies'
    and exists (
      select 1 from public.candidate_credentials c
      where c.id = ((storage.foldername(name))[1])::uuid
        and private.owns_exam(c.exam_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 13. SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.violations,
  public.exam_sessions,
  public.telemetry;
