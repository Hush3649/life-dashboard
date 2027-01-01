-- While Monzo waits for the tap in its app, look every minute: its full history can only be read in the five minutes after.
-- Otherwise every 15 minutes, as before. The same name replaces the old schedule.
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('links', '* * * * *', $job$
      select net.http_post(
        url := 'https://fxptitbpuwablasrxuay.supabase.co/functions/v1/links',
        headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select key from private.link_cron)),
        body := '{}'::jsonb, timeout_milliseconds := 5000)
      where exists (select 1 from private.links where state ->> 'step' = 'approve' or extract(minute from now())::int % 15 = 0)
    $job$);
    perform cron.schedule('tidy-cron-log', '7 3 * * *', $job$ delete from cron.job_run_details where end_time < now() - interval '2 days' $job$);
  end if;
end $do$;
