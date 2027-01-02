-- Hours of sleep typed before the watch had sent any give way to the watch. How it felt and the notes stay, and so do hours
-- changed by hand after the watch sent them (`fixed`). Everything else is as it was in 20270101030000_live_links.sql.
create or replace function public.link_write(who uuid, rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  x record; r public.records; had jsonb; next jsonb; n int := 0;
  at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  for x in select * from jsonb_to_recordset(rows) as j (id text, kind text, first jsonb, data jsonb, gone boolean, mirror boolean) order by j.id loop
    select * into r from public.records where user_id = who and id = x.id for update;
    if not found then
      if coalesce(x.gone, false) then continue; end if;
      insert into public.records (user_id, id, kind, data, created_at, updated_at, seq)
      values (who, x.id, x.kind, coalesce(x.first, '{}') || coalesce(x.data, '{}'), at, at, 0)
      on conflict do nothing;
      n := n + 1;
      continue;
    end if;
    if coalesce(x.gone, false) then
      if r.purged then continue; end if;
      update public.records set data = '{}', purged = true, deleted_at = coalesce(r.deleted_at, at), updated_at = greatest(at, r.updated_at + 1)
      where user_id = who and id = x.id;
      n := n + 1;
      continue;
    end if;
    if r.purged or r.deleted_at is not null then
      if not coalesce(x.mirror, false) then continue; end if;
      next := coalesce(x.data, '{}');
    else
      next := r.data || coalesce(x.data, '{}');
      if r.data ->> 'source' = 'manual' then
        select coalesce(jsonb_object_agg(e.key, e.value), '{}') into had from jsonb_each(r.data) e where e.value <> 'null'::jsonb
          and not (x.kind = 'fit-sleep' and x.data ->> 'minutes' is not null and r.data ->> 'fixed' is distinct from 'true' and e.key in ('minutes', 'bed', 'wake', 'source'));
        next := next || had;
      end if;
      if next = r.data then continue; end if;
    end if;
    update public.records set data = next, purged = false, deleted_at = null, updated_at = greatest(at, r.updated_at + 1)
    where user_id = who and id = x.id;
    n := n + 1;
  end loop;
  return n;
end $$;
