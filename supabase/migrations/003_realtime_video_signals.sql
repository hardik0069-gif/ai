-- Ephemeral WebRTC signaling records. Video/audio media stays peer-to-peer.
create table if not exists public.rtc_signals (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  signal_type text not null check (signal_type in ('offer', 'answer', 'ice')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_rtc_signals_exam_created on public.rtc_signals(exam_id, created_at desc);
create index if not exists idx_rtc_signals_session_created on public.rtc_signals(session_id, created_at desc);
alter table public.rtc_signals enable row level security;

drop policy if exists "candidate and staff read session signals" on public.rtc_signals;
create policy "candidate and staff read session signals" on public.rtc_signals
  for select to authenticated
  using (private.owns_active_session(session_id) or private.owns_exam(exam_id));

drop policy if exists "candidate and staff send session signals" on public.rtc_signals;
create policy "candidate and staff send session signals" on public.rtc_signals
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (private.owns_active_session(session_id) or private.owns_exam(exam_id))
  );

revoke all on public.rtc_signals from anon;
grant select, insert on public.rtc_signals to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rtc_signals'
  ) then
    alter publication supabase_realtime add table public.rtc_signals;
  end if;
end $$;
