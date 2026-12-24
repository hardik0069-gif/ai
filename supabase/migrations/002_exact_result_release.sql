-- Approval never extends the original exam-completion release deadline.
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
