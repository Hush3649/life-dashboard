-- The orb on the Windows desktop (public/desktop-orb.ps1). It has a long random key of its own, tied to the owner by a one-time
-- link that is good for ten minutes. With that key it can do two things only: read a short summary the dashboard wrote for it
-- (`glance`), and leave things in a tray (`orb_items`). It never reads or changes records: a signed-in dashboard empties the tray
-- and files each thing itself. One computer at a time.
create table private.orbs (
  owner uuid primary key references auth.users (id) on delete cascade,
  key_hash text unique,
  invite_hash text unique,
  invite_until timestamptz,
  seen_at timestamptz,
  glance jsonb,
  glance_at timestamptz
);
create table private.orb_items (
  id uuid not null,
  owner uuid not null references auth.users (id) on delete cascade,
  item jsonb, -- emptied once filed; the id stays for a while, so that the same thing sent twice is filed once
  sent_at timestamptz not null default now(),
  taken_at timestamptz,
  primary key (owner, id)
);
alter table private.orbs enable row level security;
alter table private.orb_items enable row level security;
revoke all on private.orbs, private.orb_items from public, anon, authenticated;

create function private.orb_item_ok(item jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(item) = 'object' and item ->> 'what' in ('note', 'todo', 'diary', 'shopping', 'tick')
    and item ->> 'id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    and jsonb_typeof(item -> 'text') = 'string' and length(item ->> 'text') between 1 and 8000
    and item ->> 'day' ~ '^\d{4}-\d{2}-\d{2}$' and item ->> 'time' ~ '^\d{2}:\d{2}$'
    and (coalesce(item -> 'due', 'null') = 'null' or item ->> 'due' ~ '^\d{4}-\d{2}-\d{2}$'), false)
$$;
revoke all on function private.orb_item_ok(jsonb) from public;

-- From the orb.
create function public.orb_join(invite text, secret text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if secret is null or length(secret) not between 40 and 200 then raise exception 'That key is not long enough.'; end if;
  update private.orbs o set key_hash = private.tv_hash(secret), invite_hash = null, invite_until = null, seen_at = now()
  where o.invite_hash = private.tv_hash(invite) and o.invite_until > now();
  return found;
end $$;
-- `have` is when the summary it already holds was written, so that the same one is not sent again.
create function public.orb_look(secret text, have double precision default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o private.orbs; begin
  select * into o from private.orbs x where x.key_hash = private.tv_hash(secret);
  if not found then return '{"state":"gone"}'; end if;
  if o.seen_at < now() - interval '1 minute' then update private.orbs x set seen_at = now() where x.owner = o.owner; end if;
  return jsonb_build_object('state', 'on', 'at', extract(epoch from o.glance_at))
    || case when extract(epoch from o.glance_at)::double precision is not distinct from have then '{}' else jsonb_build_object('glance', o.glance) end;
end $$;
create function public.orb_add(secret text, items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid; begin
  select o.owner into who from private.orbs o where o.key_hash = private.tv_hash(secret);
  if who is null then return '{"state":"gone"}'; end if;
  if jsonb_typeof(items) is distinct from 'array' then raise exception 'That is not a list.'; end if;
  if jsonb_array_length(items) > 50 or exists (select 1 from jsonb_array_elements(items) e where not private.orb_item_ok(e)) then raise exception 'That cannot be kept.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('orb' || who::text, 0));
  if (select count(*) from private.orb_items i where i.owner = who and i.item is not null) + jsonb_array_length(items) > 500 then raise exception 'The tray is full. Open the dashboard to empty it.'; end if;
  insert into private.orb_items (id, owner, item) select (e ->> 'id')::uuid, who, e from jsonb_array_elements(items) e on conflict do nothing;
  return '{"state":"on"}';
end $$;

-- From a signed-in device only. A new link leaves a connected orb alone until the link is used.
create function public.orb_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare fresh text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); begin
  if not private.session_alive() then return null; end if;
  insert into private.orbs (owner, invite_hash, invite_until) values (auth.uid(), private.tv_hash(fresh), now() + interval '10 minutes')
  on conflict (owner) do update set invite_hash = excluded.invite_hash, invite_until = excluded.invite_until;
  return fresh;
end $$;
-- What is in the tray, oldest first. Each thing is handed to one device; if that one never says it is filed, it is handed out again after two minutes.
create function public.orb_take() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o private.orbs; list jsonb; begin
  if not private.session_alive() then return null; end if;
  select * into o from private.orbs x where x.owner = auth.uid() and x.key_hash is not null;
  if not found then return '{"on":false}'; end if;
  delete from private.orb_items i where i.owner = o.owner and i.item is null and i.taken_at < now() - interval '7 days';
  with mine as (
    select i.id from private.orb_items i where i.owner = o.owner and i.item is not null and (i.taken_at is null or i.taken_at < now() - interval '2 minutes')
    order by i.sent_at, i.id limit 100 for update skip locked
  ), got as (update private.orb_items i set taken_at = now() from mine where i.owner = o.owner and i.id = mine.id returning i.item, i.sent_at, i.id)
  select coalesce(jsonb_agg(got.item order by got.sent_at, got.item ->> 'day', got.item ->> 'time', got.id), '[]') into list from got;
  return jsonb_build_object('on', true, 'seen', extract(epoch from now() - o.seen_at), 'items', list);
end $$;
create function public.orb_filed(ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return; end if;
  update private.orb_items i set item = null, taken_at = now() where i.owner = auth.uid() and i.id = any (ids);
end $$;
create function public.orb_show(glance jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  if jsonb_typeof($1) is distinct from 'object' or octet_length($1::text) > 60000 then raise exception 'That is not a summary.'; end if;
  update private.orbs o set glance = $1, glance_at = now() where o.owner = auth.uid() and o.key_hash is not null;
  return found;
end $$;
-- What was still in the tray stays there only for as long as the orb is connected, so the page empties it first.
create function public.orb_remove() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  delete from private.orb_items i where i.owner = auth.uid();
  delete from private.orbs o where o.owner = auth.uid();
  return found;
end $$;
revoke all on function public.orb_join(text, text), public.orb_look(text, double precision), public.orb_add(text, jsonb), public.orb_invite(), public.orb_take(), public.orb_filed(uuid[]), public.orb_show(jsonb), public.orb_remove() from public, anon, authenticated;
grant execute on function public.orb_join(text, text), public.orb_look(text, double precision), public.orb_add(text, jsonb) to anon, authenticated;
grant execute on function public.orb_invite(), public.orb_take(), public.orb_filed(uuid[]), public.orb_show(jsonb), public.orb_remove() to authenticated;
