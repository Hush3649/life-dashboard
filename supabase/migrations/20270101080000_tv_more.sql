-- More that a television may be allowed to show: goals, jobs around the home, steps and sleep, energy use.
-- A television already connected keeps only the parts that were ticked for it.
create or replace function private.tv_fields() returns table (part text, kind text, fields text[])
language sql immutable set search_path = '' as $$
  values
    ('calendar', 'event', array['title', 'day', 'endDay', 'time', 'endTime', 'repeat', 'shift']),
    ('calendar', 'google-event', array['title', 'at']),
    ('todo', 'todo', array['text', 'done', 'starred', 'due', 'order']),
    ('shopping', 'shopping-item', array['text', 'bought', 'order']),
    ('countdowns', 'countdown', array['title', 'day', 'time', 'repeat', 'from']),
    ('fitness', 'fit-session', array['plan', 'day', 'time', 'title', 'sport', 'km', 'effort', 'done', 'skipped', 'noMatch']),
    ('fitness', 'fit-plan', array['onCalendar']),
    ('fitness', 'fit-workout', array['day', 'sport', 'km']),
    ('health', 'fit-workout', array['day', 'sport', 'km', 'minutes', 'title']),
    ('health', 'fit-steps', array['day', 'steps']),
    ('health', 'fit-sleep', array['day', 'minutes']),
    ('health', 'fit-target', array['value']),
    ('goals', 'goal', array['title', 'target', 'done', 'order']),
    ('goals', 'milestone', array['goal', 'title', 'done', 'order']),
    ('goals', 'xp', array['points', 'day']),
    ('home', 'maintenance', array['title', 'every', 'unit', 'fixed', 'anchor', 'due', 'dueFor']),
    ('home', 'maintenance-log', array['job', 'day', 'due']),
    ('home', 'renewal', array['sort', 'title', 'expires', 'leads', 'settled', 'renewedOn']),
    ('energy', 'energy-day', array['day', 'fuel', 'kwh', 'slots'])
$$;

-- As before, but a kind may now belong to two parts: it is sent once, with the fields of each part that was ticked.
create or replace function public.tv_read(secret text, have bigint default null) returns jsonb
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
    with may as (select f.kind, array_agg(x) as fields from private.tv_fields() f, unnest(f.fields) x where f.part = any (tv.parts) group by f.kind)
    select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'createdAt', r.created_at, 'data',
      case when r.kind = 'setting' then r.data else (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.data) e where e.key = any (may.fields)) end))
    from public.records r left join may on may.kind = r.kind
    where r.user_id = tv.owner and r.deleted_at is null and not r.purged
      and (may.kind is not null or r.id in ('setting:weatherPlace', 'setting:night', 'setting:creatureCoat'))
      and not (r.kind = 'todo' and r.data -> 'done' = 'true') and not (r.kind = 'shopping-item' and r.data -> 'bought' = 'true')
      and not (r.kind in ('fit-workout', 'fit-session', 'fit-steps', 'fit-sleep', 'energy-day') and r.data ->> 'day' < to_char(now() - interval '14 days', 'YYYY-MM-DD'))
  ), '[]'));
end $$;
