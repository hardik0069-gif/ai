create or replace function public.get_owner_storage_usage()
returns table (used_bytes bigint, object_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Owner access required'; end if;
  return query
    select coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint,
           count(*)::bigint
    from storage.objects o
    where o.bucket_id in ('baseline-selfies', 'violation-snapshots')
      and coalesce(o.metadata->>'size', '') ~ '^[0-9]+$';
end $$;

revoke all on function public.get_owner_storage_usage() from public, anon;
grant execute on function public.get_owner_storage_usage() to authenticated;
