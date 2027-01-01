\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'me@example.com');
-- A second account cannot exist through sign-up. Forced in here to prove the other walls hold too.
set session_replication_role = replica;
insert into auth.users values ('00000000-0000-0000-0000-00000000000b', 'other@example.com');
set session_replication_role = origin;
insert into auth.sessions (id, user_id, user_agent) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'phone'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'desktop'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'other');
create function pg_temp.be(u text, s text) returns void language sql as $$
  select set_config('request.jwt', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || u, 'session_id', '00000000-0000-0000-0000-0000000000' || s)::text, false) $$;
create function pg_temp.want(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

do $$ begin
  insert into auth.users (email) values ('stranger@example.com');
  raise exception 'FAILED: a stranger could sign up';
exception when raise_exception then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: strangers cannot sign up'; end $$;

set role authenticated;
select pg_temp.be('0a', 'a1');
select push_records('[{"id":"x","kind":"todo","data":{"t":"new"},"created_at":1,"updated_at":10}]');
select push_records('[{"id":"x","kind":"todo","data":{"t":"old"},"created_at":1,"updated_at":5}]');
select pg_temp.want((select data ->> 't' from records) = 'new', 'an older edit does not win');
select pg_temp.be('0a', 'a2');
select push_records('[{"id":"x","kind":"todo","data":{"t":"newer"},"created_at":1,"updated_at":11}]');
select pg_temp.want((select data ->> 't' from records) = 'newer', 'another device can update it');
select pg_temp.want((select count(*) from list_devices()) = 2, 'both devices are listed, nobody else''s');
select pg_temp.be('0b', 'b1');
select pg_temp.want((select count(*) from records) = 0, 'another person sees nothing');
select pg_temp.want(not sign_out_device('00000000-0000-0000-0000-0000000000a1'), 'nor can they sign out my device');
select push_records('[{"id":"x","kind":"todo","data":{},"created_at":1,"updated_at":99}]');
select pg_temp.be('0a', 'a2');
select pg_temp.want((select data ->> 't' from records) = 'newer', 'the same id from someone else stays separate');
select pg_temp.want(sign_out_device('00000000-0000-0000-0000-0000000000a1'), 'I can sign out my phone');
select pg_temp.be('0a', 'a1');
select pg_temp.want((select count(*) from records) = 0 and not am_i_signed_in(), 'the signed-out phone reads nothing');
do $$ begin
  perform push_records('[{"id":"y","kind":"todo","data":{},"created_at":1,"updated_at":1}]');
  raise exception 'FAILED: a signed-out phone could write';
exception when insufficient_privilege then raise notice 'ok: the signed-out phone cannot write'; end $$;
reset role;
insert into auth.sessions (id, user_id, created_at) values ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', now() - interval '31 days');
set role authenticated;
select pg_temp.be('0a', 'a3');
select pg_temp.want((select count(*) from records) = 0 and not am_i_signed_in(), 'a sign-in older than 30 days stops working');
select pg_temp.be('0a', 'a2');
select pg_temp.want((select count(*) from list_devices()) = 1 and am_i_signed_in(), 'newer ones carry on, and the old one is not listed');
reset role; set role anon;
do $$ begin
  perform count(*) from records;
  raise exception 'FAILED: anon could read';
exception when insufficient_privilege then raise notice 'ok: nobody can read without signing in'; end $$;

-- Keys for outside services: only server functions can touch them.
reset role; set role service_role;
select set_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya', 'one');
select set_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya', 'two');
select pg_temp.want(get_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya') = 'two', 'a server function can save, replace and read a key');
select pg_temp.want(get_connection_key('00000000-0000-0000-0000-00000000000b', 'tuya') is null, 'and only for its owner');
reset role; set role authenticated;
select pg_temp.be('0a', 'a2');
do $$ begin
  perform get_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya');
  raise exception 'FAILED: a browser could read a key';
exception when insufficient_privilege then raise notice 'ok: a signed-in browser cannot read a key'; end $$;
do $$ begin
  perform set_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya', 'x');
  raise exception 'FAILED: a browser could write a key directly';
exception when insufficient_privilege then raise notice 'ok: nor write one directly'; end $$;
do $$ begin
  perform count(*) from private.connection_keys;
  raise exception 'FAILED: a browser could read the keys table';
exception when insufficient_privilege then raise notice 'ok: nor read the table'; end $$;
reset role; set role service_role;
select set_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya', null);
select pg_temp.want(get_connection_key('00000000-0000-0000-0000-00000000000a', 'tuya') is null, 'a key can be forgotten');
