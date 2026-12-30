-- Per-device reminder time. Run this in the Supabase SQL editor BEFORE deploying the new app version.
-- Safe to run more than once. Existing subscriptions keep 7:00 p.m. India time until their owner changes it.
--
-- The older functions (claim_push_batch / count_push_remaining) are left in place so the old app
-- version keeps working while you deploy; the new app only uses the functions below.

-- 0. Make sure the server key can use the tables and functions (also fixes "permission denied" errors).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.push_subscriptions to service_role;
grant select, insert, update, delete on public.push_deliveries    to service_role;

-- 1. When each device wants its reminder: minutes after local midnight, in 30-minute steps. 1140 = 19:00.
alter table public.push_subscriptions
  add column if not exists reminder_minute smallint not null default 1140;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'push_subscriptions_reminder_minute_ck') then
    alter table public.push_subscriptions
      add constraint push_subscriptions_reminder_minute_ck
      check (reminder_minute between 0 and 1439 and reminder_minute % 30 = 0);
  end if;
end $$;
-- `timezone` already exists (default 'Asia/Kolkata'): it now holds each device's IANA timezone.

-- 2. Local clock of a device at a moment. NULL for an unknown timezone name, so one bad row can never break a run.
create or replace function public.local_time_at(p_now timestamptz, p_tz text)
returns timestamp
language plpgsql
stable
as $$
begin
  return p_now at time zone p_tz;
exception when others then
  return null;
end;
$$;

-- 3. Claim the devices that are due right now.
--    Due = their local clock has reached their reminder time, and it is still the same local day within
--    `p_grace_minutes` (so a run that was late or missed is made up, but a reminder is never sent at 3 a.m.).
--    The delivery row is keyed by the device's LOCAL date, so a device gets at most one reminder per local
--    date even if the scheduler runs twice, overlaps, or retries. Daylight saving follows the saved timezone.
create or replace function public.claim_due_push_batch(
  p_now timestamptz,
  p_limit int,
  p_max_attempts int,
  p_retry_after interval default interval '5 minutes',
  p_grace_minutes int default 180
)
returns table (id uuid, endpoint text, p256dh text, auth text, run_date date)
language sql
as $$
  with candidates as (
    select s.id, lt.local_date
    from public.push_subscriptions s
    cross join lateral (select public.local_time_at(p_now, s.timezone) as ts) t
    cross join lateral (
      select t.ts::date as local_date,
             (extract(hour from t.ts) * 60 + extract(minute from t.ts))::int as local_min
    ) lt
    left join public.push_deliveries d
      on d.subscription_id = s.id and d.run_date = lt.local_date
    where s.active
      and t.ts is not null
      and lt.local_min >= s.reminder_minute
      and lt.local_min <  s.reminder_minute + p_grace_minutes
      and (
        d.subscription_id is null
        or (d.status = 'failed' and d.attempts < p_max_attempts and d.updated_at < p_now - p_retry_after)
      )
    order by s.created_at
    limit p_limit
    for update of s skip locked
  ),
  claimed as (
    insert into public.push_deliveries as pd (run_date, subscription_id, status, attempts, updated_at)
    select c.local_date, c.id, 'pending', 1, p_now from candidates c
    on conflict (run_date, subscription_id) do update
      set status = 'pending', attempts = pd.attempts + 1, updated_at = p_now
      where pd.status = 'failed'
    returning pd.subscription_id, pd.run_date
  )
  select s.id, s.endpoint, s.p256dh, s.auth, c.run_date
  from public.push_subscriptions s
  join claimed c on c.subscription_id = s.id;
$$;

create or replace function public.count_due_push_remaining(
  p_now timestamptz,
  p_max_attempts int,
  p_grace_minutes int default 180
)
returns bigint
language sql
as $$
  select count(*)
  from public.push_subscriptions s
  cross join lateral (select public.local_time_at(p_now, s.timezone) as ts) t
  cross join lateral (
    select t.ts::date as local_date,
           (extract(hour from t.ts) * 60 + extract(minute from t.ts))::int as local_min
  ) lt
  left join public.push_deliveries d
    on d.subscription_id = s.id and d.run_date = lt.local_date
  where s.active
    and t.ts is not null
    and lt.local_min >= s.reminder_minute
    and lt.local_min <  s.reminder_minute + p_grace_minutes
    and (d.subscription_id is null or (d.status = 'failed' and d.attempts < p_max_attempts));
$$;

-- 4. When someone sets or edits their time and today's time has already passed on their clock, their next
--    reminder is tomorrow: record today as done so the change doesn't fire an immediate "late" reminder.
create or replace function public.skip_passed_reminder_today(p_id uuid, p_now timestamptz)
returns void
language sql
as $$
  insert into public.push_deliveries (run_date, subscription_id, status, attempts, last_error, updated_at)
  select lt.local_date, s.id, 'sent', 0, 'skipped: reminder time already passed today', p_now
  from public.push_subscriptions s
  cross join lateral (select public.local_time_at(p_now, s.timezone) as ts) t
  cross join lateral (
    select t.ts::date as local_date,
           (extract(hour from t.ts) * 60 + extract(minute from t.ts))::int as local_min
  ) lt
  where s.id = p_id and t.ts is not null and lt.local_min >= s.reminder_minute
  on conflict (run_date, subscription_id) do nothing;
$$;

revoke all on function public.local_time_at(timestamptz, text)                          from public, anon, authenticated;
revoke all on function public.claim_due_push_batch(timestamptz, int, int, interval, int) from public, anon, authenticated;
revoke all on function public.count_due_push_remaining(timestamptz, int, int)           from public, anon, authenticated;
revoke all on function public.skip_passed_reminder_today(uuid, timestamptz)             from public, anon, authenticated;
grant execute on function public.local_time_at(timestamptz, text)                          to service_role;
grant execute on function public.claim_due_push_batch(timestamptz, int, int, interval, int) to service_role;
grant execute on function public.count_due_push_remaining(timestamptz, int, int)           to service_role;
grant execute on function public.skip_passed_reminder_today(uuid, timestamptz)             to service_role;
