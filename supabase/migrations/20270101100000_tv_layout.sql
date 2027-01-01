-- How each television is arranged: kept with it, so that it can be changed from the television itself or from a signed-in device.
-- This is the one thing a television may write, and it holds no records: only which cards, where, how big, and when to dim.
alter table private.tvs add column layout jsonb;
create function private.tv_layout_ok(layout jsonb) returns boolean language sql immutable set search_path = '' as $$
  select layout is null or (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 8000)
$$;

-- More to draw graphs with: calories burnt, and what the training plan leads to.
create or replace function private.tv_fields() returns table (part text, kind text, fields text[])
language sql immutable set search_path = '' as $$
  values
    ('calendar', 'event', array['title', 'day', 'endDay', 'time', 'endTime', 'repeat', 'shift']),
    ('calendar', 'google-event', array['title', 'at']),
    ('todo', 'todo', array['text', 'done', 'starred', 'due', 'order']),
    ('shopping', 'shopping-item', array['text', 'bought', 'order']),
    ('countdowns', 'countdown', array['title', 'day', 'time', 'repeat', 'from']),
    ('fitness', 'fit-session', array['plan', 'day', 'time', 'title', 'sport', 'km', 'effort', 'done', 'skipped', 'noMatch']),
    ('fitness', 'fit-plan', array['onCalendar', 'name', 'end', 'raceKm']),
    ('fitness', 'fit-workout', array['day', 'sport', 'km']),
    ('health', 'fit-workout', array['day', 'sport', 'km', 'minutes', 'title']),
    ('health', 'fit-steps', array['day', 'steps']),
    ('health', 'fit-sleep', array['day', 'minutes']),
    ('health', 'fit-burn', array['day', 'total']),
    ('health', 'fit-target', array['value']),
    ('goals', 'goal', array['title', 'target', 'done', 'order']),
    ('goals', 'milestone', array['goal', 'title', 'done', 'order']),
    ('goals', 'xp', array['points', 'day']),
    ('home', 'maintenance', array['title', 'every', 'unit', 'fixed', 'anchor', 'due', 'dueFor']),
    ('home', 'maintenance-log', array['job', 'day', 'due']),
    ('home', 'renewal', array['sort', 'title', 'expires', 'leads', 'settled', 'renewedOn']),
    ('energy', 'energy-day', array['day', 'fuel', 'kwh', 'slots'])
$$;

-- As before, with the arrangement, the cat's name, and two months of measurements instead of two weeks.
create or replace function public.tv_read(secret text, have bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tv private.tvs; stamp bigint; base jsonb; begin
  select * into tv from private.tvs t where t.key_hash = private.tv_hash(secret);
  if not found or tv.approved_at < now() - interval '30 days' or (tv.owner is null and tv.code_until < now()) then return '{"state":"gone"}'; end if;
  if tv.owner is null then return '{"state":"waiting"}'; end if;
  if tv.seen_at is null or tv.seen_at < now() - interval '5 minutes' then update private.tvs set seen_at = now() where id = tv.id; end if;
  select coalesce(max(r.seq), 0) into stamp from public.records r
  where r.user_id = tv.owner and (r.kind = 'setting' or r.kind in (select f.kind from private.tv_fields() f where f.part = any (tv.parts)));
  base := jsonb_build_object('state', 'on', 'stamp', stamp, 'parts', to_jsonb(tv.parts), 'layout', tv.layout);
  if stamp = have then return base; end if;
  return base || jsonb_build_object('records', coalesce((
    with may as (select f.kind, array_agg(x) as fields from private.tv_fields() f, unnest(f.fields) x where f.part = any (tv.parts) group by f.kind)
    select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'createdAt', r.created_at, 'data',
      case when r.kind = 'setting' then r.data else (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.data) e where e.key = any (may.fields)) end))
    from public.records r left join may on may.kind = r.kind
    where r.user_id = tv.owner and r.deleted_at is null and not r.purged
      and (may.kind is not null or r.id in ('setting:weatherPlace', 'setting:night', 'setting:creatureCoat', 'setting:creatureName'))
      and not (r.kind = 'todo' and r.data -> 'done' = 'true') and not (r.kind = 'shopping-item' and r.data -> 'bought' = 'true')
      and not (r.kind in ('fit-workout', 'fit-session', 'fit-steps', 'fit-sleep', 'fit-burn', 'energy-day') and r.data ->> 'day' < to_char(now() - interval '60 days', 'YYYY-MM-DD'))
  ), '[]'));
end $$;

-- From the television: only its own arrangement.
create function public.tv_layout(secret text, layout jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if $2 is null or private.tv_layout_ok($2) is not true then return false; end if;
  update private.tvs t set layout = $2 where t.key_hash = private.tv_hash($1) and t.owner is not null and t.approved_at > now() - interval '30 days';
  return found;
end $$;
-- From a signed-in device: the arrangement, and what it may show, without a new code. The 30 days run on from when it was approved.
create function public.tv_arrange(tv uuid, parts text[], layout jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() or private.tv_parts_ok($2) is not true or private.tv_layout_ok($3) is not true then return false; end if;
  update private.tvs t set parts = $2, layout = $3 where t.id = $1 and t.owner = auth.uid() and t.approved_at > now() - interval '30 days';
  return found;
end $$;
drop function public.tv_list();
create function public.tv_list() returns table (id uuid, parts text[], approved_at timestamptz, seen_at timestamptz, layout jsonb)
language sql stable security definer set search_path = '' as $$
  select t.id, t.parts, t.approved_at, t.seen_at, t.layout from private.tvs t
  where t.owner = auth.uid() and t.approved_at > now() - interval '30 days' and private.session_alive() order by t.approved_at
$$;
revoke all on function public.tv_layout(text, jsonb), public.tv_arrange(uuid, text[], jsonb), public.tv_list() from public, anon, authenticated;
grant execute on function public.tv_layout(text, jsonb) to anon, authenticated;
grant execute on function public.tv_arrange(uuid, text[], jsonb), public.tv_list() to authenticated;
