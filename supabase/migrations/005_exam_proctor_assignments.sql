create table if not exists public.exam_proctors (
  exam_id uuid not null references public.exams(id) on delete cascade,
  proctor_id uuid not null references public.users(id) on delete cascade,
  assigned_by uuid not null references public.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key (exam_id, proctor_id)
);

create index if not exists idx_exam_proctors_user on public.exam_proctors(proctor_id, exam_id);
alter table public.exam_proctors enable row level security;

create or replace function private.can_manage_exam(p_exam_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams
    where id = p_exam_id and (recruiter_id = (select auth.uid()) or private.is_owner())
  );
$$;

create or replace function private.owns_exam(p_exam_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e
    where e.id = p_exam_id
      and (
        e.recruiter_id = (select auth.uid())
        or private.is_owner()
        or exists (select 1 from public.exam_proctors ep where ep.exam_id = e.id and ep.proctor_id = (select auth.uid()))
      )
  );
$$;

grant execute on function private.can_manage_exam(uuid) to authenticated;
grant execute on function private.owns_exam(uuid) to authenticated;

-- Proctors need exam/session/video visibility, but cannot edit questions, see
-- answer keys or credentials, or approve results on behalf of recruiters.
drop policy if exists "staff manage exam questions" on public.exam_questions;
create policy "recruiter owner manage exam questions" on public.exam_questions
  for all to authenticated
  using (private.can_manage_exam(exam_id))
  with check (private.can_manage_exam(exam_id));

drop policy if exists "staff manage answer keys" on public.exam_answer_keys;
create policy "recruiter owner manage answer keys" on public.exam_answer_keys
  for all to authenticated
  using (exists (select 1 from public.exam_questions q where q.id = question_id and private.can_manage_exam(q.exam_id)))
  with check (exists (select 1 from public.exam_questions q where q.id = question_id and private.can_manage_exam(q.exam_id)));

drop policy if exists "staff read exam credentials" on public.candidate_credentials;
create policy "recruiter owner read exam credentials" on public.candidate_credentials
  for select to authenticated using (private.can_manage_exam(exam_id));

drop policy if exists "staff update approval on exam sessions" on public.exam_sessions;
create policy "recruiter owner update approval on exam sessions" on public.exam_sessions
  for update to authenticated
  using (private.can_manage_exam(exam_id))
  with check (private.can_manage_exam(exam_id));

drop policy if exists "assigned proctors read exams" on public.exams;
create policy "assigned proctors read exams" on public.exams
  for select to authenticated using (private.owns_exam(id));

drop policy if exists "exam staff can read assignments" on public.exam_proctors;
create policy "exam staff can read assignments" on public.exam_proctors
  for select to authenticated using (private.owns_exam(exam_id));

drop policy if exists "recruiter owner manage proctor assignments" on public.exam_proctors;
create policy "recruiter owner manage proctor assignments" on public.exam_proctors
  for all to authenticated
  using (private.can_manage_exam(exam_id))
  with check (
    private.can_manage_exam(exam_id)
    and exists (select 1 from public.users u where u.id = proctor_id and u.role = 'proctor')
  );

revoke all on public.exam_proctors from anon;
grant select, insert, delete on public.exam_proctors to authenticated;
