\set ON_ERROR_STOP on
-- Runs after core_test.sql: session a2 is a live device of the owner, a1 was signed out.
create function pg_temp.be(u text, s text) returns void language sql as $$
  select set_config('request.jwt', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || u, 'session_id', '00000000-0000-0000-0000-0000000000' || s)::text, false) $$;
create function pg_temp.want(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.no(run text, what text) returns void language plpgsql as $$
  begin execute run; raise exception 'FAILED: %', what; exception when insufficient_privilege or raise_exception then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.thing(n int, what text default 'note', text text default 'Ring the vet') returns jsonb language sql as $$
  select jsonb_build_object('id', '00000000-0000-0000-0000-' || lpad(n::text, 12, '0'), 'what', what, 'text', text, 'day', '2027-01-02', 'time', '09:30', 'due', null) $$;
create temp table c (invite text, other text); grant all on c to anon, authenticated;
\set key 'repeat(''a'', 64)'

set role anon;
select pg_temp.want(orb_look(:key) = '{"state":"gone"}' and orb_add(:key, '[]') = '{"state":"gone"}', 'an unknown key does nothing');
select pg_temp.want(not orb_join('nonsense', :key), 'nor does a made-up link');
select pg_temp.want(orb_join(null, :key) is not true, 'nor none at all');
select pg_temp.no($$select orb_invite()$$, 'nobody can make a link without signing in');
select pg_temp.no($$select orb_take()$$, 'nor empty the tray');
select pg_temp.no($$select orb_filed('{}')$$, 'nor mark things filed');
select pg_temp.no($$select orb_show('{}')$$, 'nor write the summary');
select pg_temp.no($$select orb_remove()$$, 'nor remove it');
select pg_temp.no($$select count(*) from private.orb_items$$, 'nor open the tray itself');
reset role; set role authenticated; select pg_temp.be('0a', 'a1');
select pg_temp.want(orb_invite() is null and orb_take() is null and not orb_show('{}') and not orb_remove(), 'a signed-out device can do nothing');
select pg_temp.be('0a', 'a2');
select pg_temp.want(orb_take() = '{"on":false}' and not orb_show('{}'), 'nothing is connected yet');
insert into c select orb_invite();
update c set other = orb_invite();
select pg_temp.want(orb_take() = '{"on":false}', 'a link alone connects nothing');
reset role; set role anon;
select pg_temp.want(not orb_join((select invite from c), :key), 'only the newest link works');
select pg_temp.no($$select orb_join((select other from c), 'short')$$, 'a short key is refused');
select pg_temp.want(orb_join((select other from c), :key), 'the link connects the orb');
select pg_temp.want(not orb_join((select other from c), repeat('b', 64)), 'once');
select pg_temp.want(orb_look(:key) ->> 'state' = 'on', 'and its key works');
select pg_temp.want(orb_add(:key, jsonb_build_array(pg_temp.thing(1), pg_temp.thing(2, 'todo'))) ->> 'state' = 'on', 'it can leave things');
select pg_temp.want(orb_add(:key, jsonb_build_array(pg_temp.thing(1))) ->> 'state' = 'on', 'sending one again is harmless');
select pg_temp.no(format('select orb_add(%s, %L)', :'key', jsonb_build_array(pg_temp.thing(3, 'setting'))), 'but only kinds of thing it knows');
select pg_temp.no(format('select orb_add(%s, %L)', :'key', jsonb_build_array(pg_temp.thing(3, 'note', repeat('x', 8001)))), 'and not too long');
select pg_temp.no(format('select orb_add(%s, %L)', :'key', '[{"what":"note"}]'), 'and complete');
select pg_temp.no(format('select orb_add(%s, %L)', :'key', '5'), 'and as a list');
reset role; set role authenticated; select pg_temp.be('0b', 'b1');
select pg_temp.want(orb_take() = '{"on":false}', 'another person sees nothing');
select orb_filed(array['00000000-0000-0000-0000-000000000001']::uuid[]);
select pg_temp.be('0a', 'a2');
create temp table t as select orb_take() r;
select pg_temp.want((select jsonb_array_length(r -> 'items') = 2 and r #>> '{items,0,text}' = 'Ring the vet' and r ->> 'on' = 'true' from t), 'the owner gets both');
select pg_temp.want(orb_take() -> 'items' = '[]', 'and a second device does not get them too');
select orb_filed(array['00000000-0000-0000-0000-000000000001']::uuid[]);
reset role; update private.orb_items set taken_at = now() - interval '3 minutes'; set role authenticated;
select pg_temp.want(orb_take() #>> '{items,0,what}' = 'todo', 'what was never filed is handed out again');
select orb_filed(array['00000000-0000-0000-0000-000000000002']::uuid[]);
select pg_temp.want(orb_show('{"v":1}'), 'the dashboard writes the summary');
select pg_temp.no(format('select orb_show(%L)', jsonb_build_object('x', repeat('x', 60001))), 'of a sensible size');
reset role; set role anon;
select orb_add(:key, jsonb_build_array(pg_temp.thing(1)));
select pg_temp.want(orb_look(:key) -> 'glance' = '{"v":1}', 'the orb reads the summary');
select pg_temp.want(not orb_look(:key, (orb_look(:key) ->> 'at')::double precision) ? 'glance', 'and not the same one twice');
reset role;
select pg_temp.want((select count(*) = 2 and bool_and(item is null) from private.orb_items), 'a filed thing does not come back, and its words are gone');
set role authenticated; select pg_temp.be('0a', 'a2');
select pg_temp.want(orb_remove(), 'the owner removes it');
reset role; set role anon;
select pg_temp.want(orb_look(:key) = '{"state":"gone"}', 'and its key is dead');
reset role;
