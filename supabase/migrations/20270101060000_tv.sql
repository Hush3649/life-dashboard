-- A television may show a few things without being signed in. It shows six digits, a signed-in device approves them,
-- and from then on the long random key the television made for itself reads only the parts that were chosen.
-- It can never write, never sees money, notes or anything not listed in tv_fields, and stops after 30 days.
create table private.tvs (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  code text,
  code_until timestamptz,
  owner uuid references auth.users (id) on delete cascade,
  parts text[] not null default '{}',
  approved_at timestamptz,
  seen_at timestamptz
);
create unique index tvs_code on private.tvs (code) where owner is null;
alter table private.tvs enable row level security;
revoke all on private.tvs from public, anon, authenticated;

-- What each part holds, and the only fields of it that leave. Notes, places, guests and links stay behind.
create function private.tv_fields() returns table (part text, kind text, fields text[])
language sql immutable set search_path = '' as $$
  values
    ('calendar', 'event', array['title', 'day', 'endDay', 'time', 'endTime', 'repeat', 'shift']),
    ('calendar', 'google-event', array['title', 'at']),
    ('todo', 'todo', array['text', 'done', 'starred', 'due', 'order']),
    ('shopping', 'shopping-item', array['text', 'bought', 'order']),
    ('countdowns', 'countdown', array['title', 'day', 'time', 'repeat', 'from']),
    ('fitness', 'fit-session', array['plan', 'day', 'time', 'title', 'sport', 'km', 'effort', 'done', 'skipped', 'noMatch']),
    ('fitness', 'fit-plan', array['onCalendar']),
    ('fitness', 'fit-workout', array['day', 'sport', 'km'])
$$;
create function private.tv_hash(secret text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(secret, 'UTF8')), 'hex') $$;
create function private.tv_parts_ok(parts text[]) returns boolean
language sql immutable set search_path = '' as $$ select cardinality(parts) > 0 and parts <@ (select array_agg(f.part) from private.tv_fields() f) $$;
revoke all on function private.tv_fields(), private.tv_hash(text), private.tv_parts_ok(text[]) from public;

-- The television asks for a code. Codes last ten minutes, and only so many can be waiting at once.
create function public.tv_ask(secret text) returns text
language plpgsql security definer set search_path = '' as $$
declare fresh text; begin
  if secret is null or length(secret) not between 40 and 200 then raise exception 'That key is not long enough.'; end if;
  perform pg_advisory_xact_lock(4270102);
  delete from private.tvs t where (t.owner is null and (t.code_until < now() or t.key_hash = private.tv_hash(secret))) or t.approved_at < now() - interval '30 days';
  if exists (select 1 from private.tvs t where t.key_hash = private.tv_hash(secret)) then return null; end if;
  if (select count(*) from private.tvs t where t.owner is null) >= 50 then raise exception 'Too many screens are waiting. Try again in ten minutes.'; end if;
  loop
    fresh := lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
    exit when not exists (select 1 from private.tvs t where t.owner is null and t.code = fresh);
  end loop;
  insert into private.tvs (key_hash, code, code_until) values (private.tv_hash(secret), fresh, now() + interval '10 minutes');
  return fresh;
end $$;

-- `have` is the last stamp the television was given: nothing is sent again while nothing has changed.
create function public.tv_read(secret text, have bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tv private.tvs; stamp bigint; begin
  select * into tv from private.tvs t where t.key_hash = private.tv_hash(secret);
  if not found or tv.approved_at < now() - interval '30 days' or (tv.owner is null and tv.code_until < now()) then return '{"state":"gone"}'; end if;
  if tv.owner is null then return '{"state":"waiting"}'; end if;
  if tv.seen_at is null or tv.seen_at < now() - interval '5 minutes' then update private.tvs set seen_at = now() where id = tv.id; end if;
  select coalesce(max(r.seq), 0) into stamp from public.records r
  where r.user_id = tv.owner and (r.kind = 'setting' or r.kind in (select f.kind from private.tv_fields() f where f.part = any (tv.parts)));
  if stamp = have then return jsonb_build_object('state', 'on', 'stamp', stamp, 'parts', to_jsonb(tv.parts)); end if;
  return jsonb_build_object('state', 'on', 'stamp', stamp, 'parts', to_jsonb(tv.parts), 'records', coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'createdAt', r.created_at, 'data',
      case when r.kind = 'setting' then r.data else (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.data) e where e.key = any (f.fields)) end))
    from public.records r left join private.tv_fields() f on f.kind = r.kind and f.part = any (tv.parts)
    where r.user_id = tv.owner and r.deleted_at is null and not r.purged
      and (f.kind is not null or r.id in ('setting:weatherPlace', 'setting:night', 'setting:creatureCoat'))
      and not (r.kind = 'todo' and r.data -> 'done' = 'true') and not (r.kind = 'shopping-item' and r.data -> 'bought' = 'true')
      and not (r.kind in ('fit-workout', 'fit-session') and r.data ->> 'day' < to_char(now() - interval '14 days', 'YYYY-MM-DD'))
  ), '[]'));
end $$;

-- From a signed-in device only.
create function public.tv_approve(digits text, parts text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() or private.tv_parts_ok($2) is not true then return false; end if;
  update private.tvs t set owner = auth.uid(), parts = $2, approved_at = now(), code = null, code_until = null
  where t.owner is null and t.code = digits and t.code_until > now();
  return found;
end $$;
create function public.tv_list() returns table (id uuid, parts text[], approved_at timestamptz, seen_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.parts, t.approved_at, t.seen_at from private.tvs t
  where t.owner = auth.uid() and t.approved_at > now() - interval '30 days' and private.session_alive() order by t.approved_at
$$;
create function public.tv_remove(tv uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  delete from private.tvs t where t.id = tv and t.owner = auth.uid();
  return found;
end $$;
revoke all on function public.tv_ask(text), public.tv_read(text, bigint), public.tv_approve(text, text[]), public.tv_list(), public.tv_remove(uuid) from public, anon, authenticated;
grant execute on function public.tv_ask(text), public.tv_read(text, bigint) to anon, authenticated;
grant execute on function public.tv_approve(text, text[]), public.tv_list(), public.tv_remove(uuid) to authenticated;
