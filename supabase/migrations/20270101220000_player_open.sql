-- Opening programs on the laptop. The helper lists the shortcuts in one folder there ("Life dashboard programs"), by name only,
-- and opens one of them when asked. What is in the folder is decided on the laptop: nothing here can add to it.
-- The list of names is the one thing kept beside the present moment. It goes when the laptop is disconnected.
alter table private.players add column programs text[];

-- One more thing the helper may send. The old form goes, so that a call from an older helper still finds exactly one.
drop function public.player_beat(text, jsonb, text);
create function public.player_beat(secret text, playing jsonb default null, art text default null, programs jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p private.players; todo jsonb; names text[]; begin
  select * into p from private.players x where x.key_hash = private.tv_hash(secret) for update;
  if not found or (p.owner is null and p.code_until < now()) then return '{"state":"gone"}'; end if;
  if p.owner is null then return '{"state":"waiting"}'; end if;
  if $2 is not null and (jsonb_typeof($2 -> 'sessions') is distinct from 'array' or octet_length($2::text) > 8000) then raise exception 'That is not something playing.'; end if;
  if $3 is not null and (length($3) > 60000 or $3 !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then raise exception 'That is not a cover.'; end if;
  if $4 is not null then
    if jsonb_typeof($4) is distinct from 'array' then raise exception 'That is not a list of programs.'; end if;
    if jsonb_array_length($4) > 60 or exists (select 1 from jsonb_array_elements($4) e where jsonb_typeof(e) <> 'string' or length(e #>> '{}') not between 1 and 120) then raise exception 'That is not a list of programs.'; end if;
    select coalesce(array_agg(e), '{}') into names from jsonb_array_elements_text($4) e;
    update private.players x set programs = names where x.id = p.id;
  end if;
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

create or replace function public.player_now(have text default null) returns jsonb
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
    || case when p.programs is null then '{}' else jsonb_build_object('programs', p.programs) end
    || case when p.art_key is distinct from have then jsonb_build_object('art', p.art) else '{}' end;
end $$;

-- `open` names a program from the laptop's own list, in `app`.
create or replace function public.player_press(button text, app text default null, seconds double precision default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  if button is null or button not in ('play', 'pause', 'next', 'previous', 'seek', 'louder', 'quieter', 'mute', 'open') or length(app) > 300
    or (button = 'open' and app is null) or (button = 'seek' and (seconds is null or seconds not between 0 and 1e6)) then raise exception 'There is no such button.'; end if;
  update private.players p set watched_at = now(), presses =
    (select coalesce(jsonb_agg(e.v order by e.n), '[]') from jsonb_array_elements(p.presses) with ordinality e (v, n) where e.n > jsonb_array_length(p.presses) - 9)
    || jsonb_build_object('button', button, 'app', app, 'seconds', seconds, 'at', extract(epoch from now()))
  where p.owner = auth.uid() and p.seen_at > now() - interval '1 minute' and (button <> 'open' or app = any (p.programs));
  return found;
end $$;
revoke all on function public.player_beat(text, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.player_beat(text, jsonb, text, jsonb) to anon, authenticated;
