\set ON_ERROR_STOP on
-- Runs after core_test.sql: session a2 is a live device of the owner, a1 was signed out.
create function pg_temp.be(u text, s text) returns void language sql as $$
  select set_config('request.jwt', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || u, 'session_id', '00000000-0000-0000-0000-0000000000' || s)::text, false) $$;
create function pg_temp.want(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create temp table t (code text, other text); grant all on t to anon, authenticated;
delete from public.records;
insert into public.records (user_id, id, kind, data, created_at, updated_at, seq) select '00000000-0000-0000-0000-00000000000a', x.id, x.kind, x.data::jsonb, 1, 1, 0 from (values
  ('e', 'event', '{"title":"Dentist","day":"2027-01-04","notes":"private note"}'), ('g', 'google-event', '{"title":"Tea","at":[],"place":"home address","link":"x"}'),
  ('d', 'todo', '{"text":"Done one","done":true}'), ('o', 'todo', '{"text":"Open one","done":false,"notes":"secret"}'),
  ('m', 'fin-transaction', '{"amount":5}'), ('n', 'note', '{"text":"diary"}'),
  ('setting:night', 'setting', '{"value":"snow"}'), ('setting:name', 'setting', '{"value":"Somebody"}')) x (id, kind, data);

set role anon;
select pg_temp.want(tv_read(repeat('a', 64)) ->> 'state' = 'gone', 'an unknown key reads nothing');
insert into t select tv_ask(repeat('a', 64)), tv_ask(repeat('b', 64));
select pg_temp.want((select code ~ '^\d{6}$' and code <> other from t), 'a television gets six digits of its own');
select pg_temp.want(tv_read(repeat('a', 64)) = '{"state":"waiting"}', 'and reads nothing before it is approved');
do $$ begin perform tv_ask('short'); raise exception 'FAILED: a short key was taken'; exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: a short key is refused'; end $$;
do $$ begin perform tv_approve('000000', '{todo}'); raise exception 'FAILED: anon could approve'; exception when insufficient_privilege then raise notice 'ok: nobody can approve without signing in'; end $$;
do $$ begin perform tv_list(); raise exception 'FAILED: anon could list'; exception when insufficient_privilege then raise notice 'ok: nor see the televisions'; end $$;
do $$ begin perform count(*) from private.tvs; raise exception 'FAILED: anon could open the table'; exception when insufficient_privilege then raise notice 'ok: nor open the table'; end $$;

reset role; set role authenticated;
select pg_temp.be('0a', 'a1');
select pg_temp.want(not tv_approve((select code from t), '{todo}'), 'a signed-out device cannot approve');
select pg_temp.be('0a', 'a2');
select pg_temp.want(not tv_approve((select code from t), '{finance}') and not tv_approve((select code from t), '{}') and not tv_approve((select code from t), null), 'money, or nothing at all, cannot be chosen');
select pg_temp.want(tv_approve((select code from t), '{calendar,todo}'), 'a signed-in device approves it');
select pg_temp.want(not tv_approve((select code from t), '{calendar}'), 'a code works once');
reset role; set role anon;
select pg_temp.want((select string_agg(r ->> 'id', ',' order by r ->> 'id') from jsonb_array_elements(tv_read(repeat('a', 64)) -> 'records') r) = 'e,g,o,setting:night', 'it reads only the chosen parts');
select pg_temp.want(tv_read(repeat('a', 64))::text !~ 'private note|home address|secret|diary|Somebody|amount', 'and none of the private fields');
reset role; update private.tvs set parts = '{fitness,health}' where owner is not null;
insert into public.records (user_id, id, kind, data, created_at, updated_at, seq) values ('00000000-0000-0000-0000-00000000000a', 'w', 'fit-workout', jsonb_build_object('day', to_char(now(), 'YYYY-MM-DD'), 'title', 'Run', 'km', 5, 'notes', 'secret'), 1, 1, 0);
set role anon;
select pg_temp.want((select count(*) = 1 and bool_and(r -> 'data' ? 'title' and r -> 'data' ? 'km' and not r -> 'data' ? 'notes') from jsonb_array_elements(tv_read(repeat('a', 64)) -> 'records') r where r ->> 'id' = 'w'), 'something in two parts is sent once, with the fields of both');
reset role; update private.tvs set parts = '{calendar,todo}' where owner is not null; set role anon;
select pg_temp.want(not tv_read(repeat('a', 64), (tv_read(repeat('a', 64)) ->> 'stamp')::bigint) ? 'records', 'nothing is sent twice');
select pg_temp.want(tv_read(repeat('b', 64)) ->> 'state' = 'waiting', 'the other television is still waiting');
select pg_temp.want(tv_ask(repeat('a', 64)) is null, 'an approved television needs no new code');
reset role; update private.tvs set code_until = now() - interval '1 second' where owner is null;
set role anon;
select pg_temp.want(tv_read(repeat('a', 64)) -> 'layout' = 'null' and tv_layout(repeat('a', 64), '{"size":"small"}') and tv_read(repeat('a', 64)) -> 'layout' ->> 'size' = 'small', 'a television keeps its own arrangement');
select pg_temp.want(not tv_layout(repeat('b', 64), '{}') and not tv_layout(repeat('c', 64), '{}'), 'one that is not approved, or not known, keeps nothing');
select pg_temp.want(not tv_layout(repeat('a', 64), '[]') and not tv_layout(repeat('a', 64), null) and not tv_layout(repeat('a', 64), jsonb_build_object('x', repeat('y', 9000))), 'and only a small arrangement');
do $$ begin perform tv_arrange(gen_random_uuid(), '{todo}', '{}'); raise exception 'FAILED: anon could arrange'; exception when insufficient_privilege then raise notice 'ok: what it may show is not its own choice'; end $$;
reset role; set role authenticated;
select pg_temp.want(not tv_approve((select other from t), '{todo}'), 'an old code is refused');
select pg_temp.be('0b', 'b1');
select pg_temp.want((select count(*) from tv_list()) = 0, 'another person does not see it');
reset role; select id as tv from private.tvs where owner is not null \gset
set role authenticated;
select pg_temp.want(not tv_remove(:'tv'), 'nor can they remove it');
select pg_temp.want(not tv_arrange(:'tv', '{todo}', '{}'), 'nor arrange it');
select pg_temp.be('0a', 'a1');
select pg_temp.want(not tv_arrange(:'tv', '{todo}', '{}'), 'nor can a signed-out device');
select pg_temp.be('0a', 'a2');
select pg_temp.want(not tv_arrange(:'tv', '{finance}', '{}') and not tv_arrange(:'tv', '{}', '{}'), 'money cannot be added to it later');
select pg_temp.want(tv_arrange(:'tv', '{todo}', '{"cols":2}'), 'I can change it');
select pg_temp.want((select parts = '{todo}' and layout ->> 'cols' = '2' from tv_list()), 'both what it shows, and how');
reset role; update private.tvs set approved_at = now() - interval '31 days' where id = :'tv';
set role anon;
select pg_temp.want(tv_read(repeat('a', 64)) ->> 'state' = 'gone', 'it stops after 30 days');
reset role; update private.tvs set approved_at = now() where id = :'tv';
set role authenticated; select pg_temp.be('0a', 'a2');
select pg_temp.want((select count(*) from tv_list()) = 1 and tv_remove(:'tv'), 'I can remove it');
reset role; set role anon;
select pg_temp.want(tv_read(repeat('a', 64)) ->> 'state' = 'gone', 'and it reads nothing from then on');
