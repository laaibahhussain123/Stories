-- ONE shared scheduler for every reader's own reminder time.
-- It runs every 30 minutes (at :00 and :30, UTC). Each run sends only to devices whose own local reminder
-- time has arrived, so people on different times and time zones are all served by this single job.
-- Docs: https://supabase.com/docs/guides/cron/quickstart
--
-- FIRST RUN: run supabase/migrations/20261226000000_per_device_reminder_time.sql, then deploy the app, then this file.
--
-- UPGRADING from the old fixed 7 p.m. India-time job? Remove it first (the new job replaces it):
--   select cron.unschedule('daily-arabic-reminder');
-- Your Vault secrets (reminder_url, reminder_secret) are reused: don't create them again.
-- On a brand-new project, uncomment the next two lines and fill in the values:
--   select vault.create_secret('https://YOUR-APP.vercel.app/api/cron/daily', 'reminder_url');
--   select vault.create_secret('PASTE-THE-SAME-VALUE-AS-CRON_SECRET', 'reminder_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'arabic-reminders-every-30-min',
  '0,30 * * * *',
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
--                    (most runs say "complete" with sent 0: nobody is due at that minute)
-- Remove the job:    select cron.unschedule('arabic-reminders-every-30-min');
