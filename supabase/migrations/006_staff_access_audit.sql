create table if not exists public.staff_access_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  actor_email text not null,
  target_user_id uuid references public.users(id) on delete set null,
  target_email text not null,
  action text not null check (action in ('invited', 'role_changed', 'access_removed')),
  previous_role text check (previous_role in ('pending', 'recruiter', 'proctor', 'owner')),
  new_role text check (new_role in ('pending', 'recruiter', 'proctor', 'owner')),
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_access_audit_created_at
  on public.staff_access_audit (created_at desc);

alter table public.staff_access_audit enable row level security;

drop policy if exists "owners read staff access audit" on public.staff_access_audit;
create policy "owners read staff access audit" on public.staff_access_audit
  for select to authenticated using (private.is_owner());

revoke all on public.staff_access_audit from public, anon;
grant select on public.staff_access_audit to authenticated;
