-- Live links (Google Calendar, Garmin, Monzo). Keys and tokens stay here, where no browser can read them.
-- Only the server function supabase/functions/links may call what is below.
create table private.links (
  service text primary key check (service in ('google', 'garmin', 'monzo')),
  owner uuid not null references auth.users (id) on delete cascade,
  secret jsonb not null default '{}',
  state jsonb not null default '{}',
  busy_until timestamptz not null default '-infinity'
);
-- The scheduled job proves itself with this. It is made here and never leaves the database except in that call.
create table private.link_cron (key text not null);
insert into private.link_cron values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
revoke all on private.links, private.link_cron from public;

create function public.link_cron_ok(k text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.link_cron where key = k) $$;

-- One worker at a time per service: Monzo's renewal codes work once, so two at once would lose the sign-in.
create function public.link_take(which text, secs int) returns jsonb
language sql security definer set search_path = '' as $$
  update private.links set busy_until = clock_timestamp() + make_interval(secs => secs)
  where service = which and busy_until < clock_timestamp()
  returning jsonb_build_object('owner', owner, 'secret', secret, 'state', state)
$$;
create function public.link_keep(which text, who uuid, new_secret jsonb, new_state jsonb, done boolean) returns void
language sql security definer set search_path = '' as $$
  insert into private.links as l (service, owner, secret, state) values (which, who, new_secret, new_state)
  on conflict (service) do update set owner = excluded.owner, secret = excluded.secret, state = excluded.state,
    busy_until = case when done then '-infinity' else l.busy_until end
$$;
create function public.link_drop(which text) returns void
language sql security definer set search_path = '' as $$ delete from private.links where service = which $$;
create function public.link_list() returns table (service text, state jsonb)
language sql stable security definer set search_path = '' as $$ select l.service, l.state from private.links l $$;
create function public.link_read(who uuid, kinds text[]) returns table (id text, kind text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, r.data from public.records r
  where r.user_id = who and r.kind = any (kinds) and r.deleted_at is null and not r.purged
$$;

-- Saves what a link brought in, without undoing anything the person did.
--   first: used only when the record is new          data: kept in step with the source
--   gone:  the source no longer has it
-- A record the person typed (source "manual") only has its gaps filled. One they deleted stays deleted, unless `mirror`
-- says that the record is a plain copy they cannot edit. Nothing is written when nothing changed.
create function public.link_write(who uuid, rows jsonb) returns int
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
        select coalesce(jsonb_object_agg(e.key, e.value), '{}') into had from jsonb_each(r.data) e where e.value <> 'null'::jsonb;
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

do $$ declare f text; begin
  foreach f in array array['link_cron_ok(text)', 'link_take(text, int)', 'link_keep(text, uuid, jsonb, jsonb, boolean)', 'link_drop(text)', 'link_list()', 'link_read(uuid, text[])', 'link_write(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Every 15 minutes, whether or not the dashboard is open. Left out where the scheduler does not exist, as in the tests.
do $do$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('links', '*/15 * * * *', $job$
      select net.http_post(
        url := 'https://fxptitbpuwablasrxuay.supabase.co/functions/v1/links',
        headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select key from private.link_cron)),
        body := '{}'::jsonb, timeout_milliseconds := 5000)
      where exists (select 1 from private.links)
    $job$);
  end if;
end $do$;
