\set ON_ERROR_STOP on
reset role;
create function pg_temp.want(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.d(x text) returns jsonb language sql as $$ select data from public.records where id = x and user_id = '00000000-0000-0000-0000-00000000000a' $$;
create function pg_temp.w(rows jsonb) returns int language sql as $$ select public.link_write('00000000-0000-0000-0000-00000000000a', rows) $$;
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    execute 'set local role ' || r;
    begin perform public.link_take('google', 1); raise exception 'FAILED: % could take keys', r;
    exception when insufficient_privilege then raise notice 'ok: % cannot reach the keys', r; end;
    begin perform public.link_write('00000000-0000-0000-0000-00000000000a', '[]'); raise exception 'FAILED: % could write', r;
    exception when insufficient_privilege then raise notice 'ok: % cannot write as a link', r; end;
  end loop;
end $$;
select pg_temp.want(link_take('google', 60) is null, 'nothing to take before it is set up');
select link_keep('google', '00000000-0000-0000-0000-00000000000a', '{"t":1}', '{}', true);
select pg_temp.want(link_take('google', 60) -> 'secret' ->> 't' = '1', 'the first worker gets it');
select pg_temp.want(link_take('google', 60) is null, 'a second one at the same time does not');
select link_keep('google', '00000000-0000-0000-0000-00000000000a', '{"t":2}', '{}', true);
select pg_temp.want(link_take('google', 60) -> 'secret' ->> 't' = '2', 'it is free again afterwards, with the new key');

select link_keep('bright', '00000000-0000-0000-0000-00000000000a', '{}', '{}', true);
select pg_temp.want((select count(*) from link_list()) = 2, 'the smart meter has a place too');

select pg_temp.w('[{"id":"tx:1","kind":"fin-transaction","first":{"name":"Shop","notes":""},"data":{"amount":-100}}]');
update records set data = data || '{"notes":"mine"}' where id = 'tx:1';
select pg_temp.want(pg_temp.w('[{"id":"tx:1","kind":"fin-transaction","first":{"name":"Other","notes":""},"data":{"amount":-100}}]') = 0, 'nothing changed, nothing written');
select pg_temp.w('[{"id":"tx:1","kind":"fin-transaction","first":{"name":"Other"},"data":{"amount":-120}}]');
select pg_temp.want(pg_temp.d('tx:1') = '{"name":"Shop","notes":"mine","amount":-120}', 'the amount follows the bank and my note stays');
update records set deleted_at = 5 where id = 'tx:1';
select pg_temp.w('[{"id":"tx:1","kind":"fin-transaction","data":{"amount":-130}}]');
select pg_temp.want((select deleted_at from records where id = 'tx:1') = 5, 'what I deleted stays deleted');

insert into records values ('00000000-0000-0000-0000-00000000000a', 'sleep:1', 'fit-sleep', '{"source":"manual","quality":4,"minutes":null,"sets":[{"kg":null}]}', 1, 1, null, false, 0);
select pg_temp.w('[{"id":"sleep:1","kind":"fit-sleep","data":{"source":"garmin","minutes":430}}]');
select pg_temp.want(pg_temp.d('sleep:1') = '{"source":"garmin","quality":4,"minutes":430,"sets":[{"kg":null}]}', 'the watch fills in the hours beside how it felt');
select pg_temp.w('[{"id":"sleep:1","kind":"fit-sleep","data":{"source":"garmin","minutes":400}}]');
select pg_temp.want(pg_temp.d('sleep:1') ->> 'minutes' = '400', 'and keeps them right');
update records set data = data || '{"source":"manual","minutes":450,"bed":"23:00","notes":"Mine"}' where id = 'sleep:1';
select pg_temp.w('[{"id":"sleep:1","kind":"fit-sleep","data":{"source":"garmin","minutes":null}}]');
select pg_temp.want(pg_temp.d('sleep:1') ->> 'minutes' = '450', 'a watch with no hours leaves typed ones');
select pg_temp.w('[{"id":"sleep:1","kind":"fit-sleep","data":{"source":"garmin","minutes":410,"bed":"23:20"}}]');
select pg_temp.want(pg_temp.d('sleep:1') @> '{"source":"garmin","minutes":410,"bed":"23:20","quality":4,"notes":"Mine"}', 'typed hours give way to the watch, and nothing else does');
update records set data = data || '{"source":"manual","minutes":300,"fixed":true}' where id = 'sleep:1';
select pg_temp.w('[{"id":"sleep:1","kind":"fit-sleep","data":{"source":"garmin","minutes":410}}]');
select pg_temp.want(pg_temp.d('sleep:1') ->> 'minutes' = '300', 'hours corrected by hand stay');
insert into records values ('00000000-0000-0000-0000-00000000000a', 'weight:1', 'fit-weight', '{"source":"manual","kg":80}', 1, 1, null, false, 0);
select pg_temp.w('[{"id":"weight:1","kind":"fit-weight","data":{"source":"garmin","kg":90}}]');
select pg_temp.want(pg_temp.d('weight:1') ->> 'kg' = '80', 'a typed weight is not overwritten');

select pg_temp.w('[{"id":"g:1","kind":"google-event","data":{"title":"A"}}]');
select pg_temp.w('[{"id":"g:1","gone":true},{"id":"never","gone":true}]');
select pg_temp.want((select purged and data = '{}' from records where id = 'g:1') and pg_temp.d('never') is null, 'a copy goes when the original does');
select pg_temp.w('[{"id":"g:1","kind":"google-event","data":{"title":"A"},"mirror":true}]');
select pg_temp.want((select not purged and deleted_at is null from records where id = 'g:1'), 'and returns with it');
select pg_temp.want((select count(*) from link_read('00000000-0000-0000-0000-00000000000a', '{google-event,fin-transaction}')) = 1, 'reading leaves out deleted ones');
select pg_temp.want(link_cron_ok((select key from private.link_cron)) and not link_cron_ok('x'), 'only the scheduler''s key is accepted');
