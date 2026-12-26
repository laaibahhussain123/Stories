-- ONE scheduled job: 13:30 UTC every day = 19:00 India time (IST is UTC+5:30, no daylight saving).
-- Run this once in the Supabase SQL editor AFTER the app is deployed. Replace the two placeholders.
-- Docs: https://supabase.com/docs/guides/cron/quickstart

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keep the URL and secret in Vault instead of pasting them into the job text.
select vault.create_secret('https://YOUR-APP.vercel.app/api/cron/daily', 'reminder_url');
select vault.create_secret('PASTE-THE-SAME-VALUE-AS-CRON_SECRET', 'reminder_secret');

select cron.schedule(
  'daily-arabic-reminder',
  '30 13 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $$
);

-- Check it ran:      select * from cron.job_run_details order by start_time desc limit 5;
-- See the response:  select id, status_code, content from net._http_response order by created desc limit 5;
-- Remove the job:    select cron.unschedule('daily-arabic-reminder');
