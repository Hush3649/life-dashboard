-- What is playing on one computer, and the buttons pressed for it. A small helper on that computer (public/laptop-media.ps1)
-- has a long random key of its own. Six digits, approved from a signed-in device, tie that key to the owner.
-- The key can only say what is playing and collect button presses: it never reads records. Nothing is kept but the present moment.
create table private.players (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  code text,
  code_until timestamptz,
  owner uuid unique references auth.users (id) on delete cascade,
  seen_at timestamptz,
  watched_at timestamptz,
  playing jsonb,
  playing_at timestamptz,
  art text,
  art_key text,
  presses jsonb not null default '[]'
);
create unique index players_code on private.players (code) where owner is null;
alter table private.players enable row level security;
revoke all on private.players from public, anon, authenticated;

-- The helper asks for a code. As with televisions, codes last ten minutes and only so many can wait at once.
create function public.player_ask(secret text) returns text
language plpgsql security definer set search_path = '' as $$
declare fresh text; begin
  if secret is null or length(secret) not between 40 and 200 then raise exception 'That key is not long enough.'; end if;
  perform pg_advisory_xact_lock(4270103);
  delete from private.players p where p.owner is null and (p.code_until < now() or p.key_hash = private.tv_hash(secret));
  if exists (select 1 from private.players p where p.key_hash = private.tv_hash(secret)) then return null; end if;
  if (select count(*) from private.players p where p.owner is null) >= 50 then raise exception 'Too many computers are waiting. Try again in ten minutes.'; end if;
  loop
    fresh := lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
    exit when not exists (select 1 from private.players p where p.owner is null and p.code = fresh);
  end loop;
  insert into private.players (key_hash, code, code_until) values (private.tv_hash(secret), fresh, now() + interval '10 minutes');
  return fresh;
end $$;

-- The helper's heartbeat. `playing` is sent only when it has changed, `art` only with a new cover.
-- Back come the buttons pressed in the last 15 seconds, once, and whether anybody is looking.
create function public.player_beat(secret text, playing jsonb default null, art text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p private.players; todo jsonb; begin
  select * into p from private.players x where x.key_hash = private.tv_hash(secret) for update;
  if not found or (p.owner is null and p.code_until < now()) then return '{"state":"gone"}'; end if;
  if p.owner is null then return '{"state":"waiting"}'; end if;
  if $2 is not null and (jsonb_typeof($2 -> 'sessions') is distinct from 'array' or octet_length($2::text) > 8000) then raise exception 'That is not something playing.'; end if;
  if $3 is not null and (length($3) > 60000 or $3 !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then raise exception 'That is not a cover.'; end if;
  if $2 is not null then
    update private.players x set playing = $2, playing_at = now(),
      art = case when $2 ->> 'art' is null then null when $3 is not null then $3 when x.art_key = $2 ->> 'art' then x.art end,
      art_key = case when $2 ->> 'art' is null then null when $3 is not null or x.art_key = $2 ->> 'art' then $2 ->> 'art' end
    where x.id = p.id;
  end if;
  select coalesce(jsonb_agg(e.v - 'at' order by e.n), '[]') into todo from jsonb_array_elements(p.presses) with ordinality e (v, n)
  where (e.v ->> 'at')::double precision > extract(epoch from now()) - 15;
  if p.presses <> '[]' or p.seen_at is null or p.seen_at < now() - interval '10 seconds' then
    update private.players x set seen_at = now(), presses = '[]' where x.id = p.id;
  end if;
  return jsonb_build_object('state', 'on', 'watched', coalesce(p.watched_at > now() - interval '25 seconds' and jsonb_array_length(coalesce($2, p.playing) -> 'sessions') > 0, false), 'presses', todo);
end $$;

-- From a signed-in device only. One computer at a time: a new one takes the place of the last.
create function public.player_approve(digits text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare which uuid; begin
  if not private.session_alive() then return false; end if;
  select p.id into which from private.players p where p.owner is null and p.code = digits and p.code_until > now() for update;
  if which is null then return false; end if;
  delete from private.players p where p.owner = auth.uid();
  update private.players p set owner = auth.uid(), code = null, code_until = null where p.id = which;
  return true;
end $$;
-- `have` is the cover the page already has, so that it is sent once.
create function public.player_now(have text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p private.players; begin
  if not private.session_alive() then return null; end if;
  select * into p from private.players x where x.owner = auth.uid();
  if not found then return '{"state":"none"}'; end if;
  if p.watched_at is null or p.watched_at < now() - interval '8 seconds' then update private.players x set watched_at = now() where x.id = p.id; end if;
  -- The computer went to sleep or was switched off: what it was playing is not kept.
  if p.playing is not null and p.seen_at < now() - interval '2 minutes' then
    update private.players x set playing = null, playing_at = null, art = null, art_key = null where x.id = p.id;
    p.playing := null; p.art := null; p.art_key := null;
  end if;
  return jsonb_build_object('state', 'on', 'seen', extract(epoch from now() - p.seen_at), 'age', extract(epoch from now() - p.playing_at), 'playing', p.playing, 'artKey', p.art_key)
    || case when p.art_key is distinct from have then jsonb_build_object('art', p.art) else '{}' end;
end $$;
create function public.player_press(button text, app text default null, seconds double precision default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  if button is null or button not in ('play', 'pause', 'next', 'previous', 'seek', 'louder', 'quieter', 'mute') or length(app) > 300
    or (button = 'seek' and (seconds is null or seconds not between 0 and 1e6)) then raise exception 'There is no such button.'; end if;
  update private.players p set watched_at = now(), presses =
    (select coalesce(jsonb_agg(e.v order by e.n), '[]') from jsonb_array_elements(p.presses) with ordinality e (v, n) where e.n > jsonb_array_length(p.presses) - 9)
    || jsonb_build_object('button', button, 'app', app, 'seconds', seconds, 'at', extract(epoch from now()))
  where p.owner = auth.uid() and p.seen_at > now() - interval '1 minute';
  return found;
end $$;
create function public.player_remove() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  delete from private.players p where p.owner = auth.uid();
  return found;
end $$;
revoke all on function public.player_ask(text), public.player_beat(text, jsonb, text), public.player_approve(text), public.player_now(text), public.player_press(text, text, double precision), public.player_remove() from public, anon, authenticated;
grant execute on function public.player_ask(text), public.player_beat(text, jsonb, text) to anon, authenticated;
grant execute on function public.player_approve(text), public.player_now(text), public.player_press(text, text, double precision), public.player_remove() to authenticated;
