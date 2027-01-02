\set ON_ERROR_STOP on
-- Runs after core_test.sql: session a2 is a live device of the owner, a1 was signed out.
create function pg_temp.be(u text, s text) returns void language sql as $$
  select set_config('request.jwt', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || u, 'session_id', '00000000-0000-0000-0000-0000000000' || s)::text, false) $$;
create function pg_temp.want(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
-- Runs something that must be refused.
create function pg_temp.no(run text, what text) returns void language plpgsql as $$
  begin execute run; raise exception 'FAILED: %', what; exception when insufficient_privilege or raise_exception then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: %', what; end $$;
create temp table c (code text, other text); grant all on c to anon, authenticated;
\set song '{"v":1,"art":"k1","sessions":[{"app":"Spotify.exe","title":"Song"}]}'

set role anon;
select pg_temp.want(player_beat(repeat('a', 64)) = '{"state":"gone"}', 'an unknown key does nothing');
insert into c select player_ask(repeat('a', 64)), player_ask(repeat('b', 64));
select pg_temp.want((select code ~ '^\d{6}$' and code <> other from c), 'a computer gets six digits of its own');
select pg_temp.want(player_beat(repeat('a', 64), :'song') = '{"state":"waiting"}', 'and waits until it is approved');
select pg_temp.no($$select player_ask('short')$$, 'a short key is refused');
select pg_temp.no($$select player_approve('000000')$$, 'nobody can approve without signing in');
select pg_temp.no($$select player_now()$$, 'nor see what is playing');
select pg_temp.no($$select player_press('pause')$$, 'nor press a button');
select pg_temp.no($$select player_remove()$$, 'nor remove it');
select pg_temp.no($$select count(*) from private.players$$, 'nor open the table');

reset role; set role authenticated;
select pg_temp.be('0a', 'a1');
select pg_temp.want(not player_approve((select code from c)) and player_now() is null and not player_press('pause') and not player_remove(), 'a signed-out device can do nothing');
select pg_temp.be('0a', 'a2');
select pg_temp.want(player_now() = '{"state":"none"}', 'nothing is connected yet');
select pg_temp.want(player_approve((select code from c)), 'a signed-in device approves it');
select pg_temp.want(not player_approve((select code from c)), 'a code works once');
select pg_temp.want(not player_press('pause'), 'no button before it has been heard from');

reset role; set role anon;
select pg_temp.want(player_beat(repeat('a', 64), :'song', 'data:image/jpeg;base64,AAAA') ->> 'state' = 'on', 'it says what is playing');
select pg_temp.no(format('select player_beat(%L, %L)', repeat('a', 64), '{"sessions":5}'), 'but only in the right form');
select pg_temp.no(format('select player_beat(%L, null, %L)', repeat('a', 64), 'data:text/html;base64,AAAA'), 'and only a picture as the cover');
reset role; set role authenticated;
select pg_temp.want(player_now() -> 'playing' -> 'sessions' -> 0 ->> 'title' = 'Song' and player_now() ->> 'art' = 'data:image/jpeg;base64,AAAA', 'the owner sees it');
select pg_temp.want(not player_now('k1') ? 'art', 'and is not sent the same cover twice');
select pg_temp.want(player_press('seek', 'Spotify.exe', 30) and player_press('pause', 'Spotify.exe'), 'the owner can press buttons');
select pg_temp.no($$select player_press('format')$$, 'but only real ones');
select pg_temp.no($$select player_press('seek')$$, 'and only to a real place');
select pg_temp.be('0b', 'b1');
select pg_temp.want(player_now() = '{"state":"none"}' and not player_press('pause') and not player_remove(), 'another person sees and changes nothing');
reset role; set role anon;
create temp table b as select player_beat(repeat('a', 64)) r;
select pg_temp.want((select r ->> 'watched' = 'true' and r #>> '{presses,0,button}' = 'seek' and r #>> '{presses,1,button}' = 'pause' and not r -> 'presses' -> 0 ? 'at' from b), 'the computer gets the buttons in order');
select pg_temp.want(player_beat(repeat('a', 64)) -> 'presses' = '[]', 'once');
select pg_temp.want(player_beat(repeat('a', 64), '{"art":"k2","sessions":[]}') ->> 'watched' = 'false', 'with nothing playing it need not hurry');
reset role; set role authenticated; select pg_temp.be('0a', 'a2');
select pg_temp.want(player_now('k1') -> 'art' = 'null', 'an old cover is not shown for a new song');
select count(player_press('louder')) from generate_series(1, 30);
reset role;
select pg_temp.want((select jsonb_array_length(presses) = 10 from private.players where owner is not null), 'presses do not pile up');
update private.players set presses = jsonb_build_array(jsonb_build_object('button', 'pause', 'at', extract(epoch from now()) - 60)), playing = :'song', seen_at = now() - interval '3 minutes' where owner is not null;
set role authenticated;
select pg_temp.want(player_now() -> 'playing' = 'null', 'what was playing is forgotten once the computer is off');
select pg_temp.want(not player_press('pause'), 'and buttons do nothing then');
reset role;
select pg_temp.want((select playing is null from private.players where owner is not null), 'forgotten on the server too');
set role anon;
select pg_temp.want(player_beat(repeat('a', 64)) -> 'presses' = '[]', 'an old press is not acted on later');
-- Opening programs.
reset role; set role authenticated;
select pg_temp.want(not player_now() ? 'programs' and not player_press('open', 'Word'), 'an older helper lists no programs, and nothing can be opened');
reset role; set role anon;
select pg_temp.want(player_beat(repeat('a', 64), programs => '["Word","Caf\u00e9 \"Nine\""]') ->> 'state' = 'on', 'the computer lists its programs');
select pg_temp.no(format('select player_beat(%L, programs => %L)', repeat('a', 64), '{"a":1}'), 'but only as a list');
select pg_temp.no(format('select player_beat(%L, programs => %L)', repeat('a', 64), '[5]'), 'and only names');
reset role; set role authenticated;
select pg_temp.want(player_now() -> 'programs' ->> 0 = 'Word' and jsonb_array_length(player_now() -> 'programs') = 2, 'the owner sees them');
select pg_temp.want(player_press('open', 'Word') and not player_press('open', 'cmd') and not player_press('open', 'word'), 'and can open only what is listed');
select pg_temp.no($$select player_press('open')$$, 'with a name');
select pg_temp.be('0b', 'b1');
select pg_temp.want(not player_press('open', 'Word'), 'another person opens nothing');
select pg_temp.be('0a', 'a2');
reset role; set role anon;
select pg_temp.want((select r #>> '{presses,0,button}' = 'open' and r #>> '{presses,0,app}' = 'Word' from (select player_beat(repeat('a', 64)) r) x), 'the computer is asked to open it');
select pg_temp.want(player_beat(repeat('a', 64), programs => '[]') ->> 'state' = 'on', 'an empty folder is fine');
reset role; set role authenticated;
select pg_temp.want(player_now() -> 'programs' = '[]' and not player_press('open', 'Word'), 'and then nothing can be opened');

reset role; set role authenticated;
select pg_temp.want(player_approve((select other from c)), 'another computer can take its place');
reset role; set role anon;
select pg_temp.want(player_beat(repeat('a', 64)) ->> 'state' = 'gone' and player_beat(repeat('b', 64)) ->> 'state' = 'on', 'and then only that one is connected');
reset role; set role authenticated;
select pg_temp.want(player_remove() and player_now() = '{"state":"none"}', 'the owner can remove it');
reset role;
