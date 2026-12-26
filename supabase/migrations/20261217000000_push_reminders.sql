-- Push reminder storage. Run with `supabase db push`, or paste into the Supabase SQL editor.
-- Access model: the browser never talks to these tables. Only the Vercel server uses the
-- service-role key. Row-level security is ON with NO policies, so the public anon key sees nothing.

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  timezone      text not null default 'Asia/Kolkata', -- reserved for per-reader 7 p.m. later
  device_id     text,                                  -- reserved: anonymous device id for future sync
  user_id       uuid,                                  -- reserved: filled in when optional accounts exist
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  last_test_at  timestamptz
);
create index if not exists push_subscriptions_active_idx on public.push_subscriptions (active, created_at);

create table if not exists public.push_deliveries (
  run_date        date not null,
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts        int  not null default 1,
  last_error      text,
  updated_at      timestamptz not null default now(),
  primary key (run_date, subscription_id)
);

alter table public.push_subscriptions enable row level security;
alter table public.push_deliveries    enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_deliveries    from anon, authenticated;

-- Atomically claim a bounded batch for a day. The primary key plus the conditional upsert
-- means a subscription can be claimed once per day, so overlapping or repeated runs never double-send.
-- Failed rows are retried only after `p_retry_after` and at most `p_max_attempts` times.
create or replace function public.claim_push_batch(
  p_run_date date,
  p_limit int,
  p_max_attempts int,
  p_retry_after interval default interval '5 minutes'
)
returns table (id uuid, endpoint text, p256dh text, auth text)
language sql
as $$
  with candidates as (
    select s.id
    from public.push_subscriptions s
    left join public.push_deliveries d
      on d.subscription_id = s.id and d.run_date = p_run_date
    where s.active
      and (
        d.subscription_id is null
        or (d.status = 'failed' and d.attempts < p_max_attempts and d.updated_at < now() - p_retry_after)
      )
    order by s.created_at
    limit p_limit
    for update of s skip locked
  ),
  claimed as (
    insert into public.push_deliveries as pd (run_date, subscription_id, status, attempts, updated_at)
    select p_run_date, c.id, 'pending', 1, now() from candidates c
    on conflict (run_date, subscription_id) do update
      set status = 'pending', attempts = pd.attempts + 1, updated_at = now()
      where pd.status = 'failed'
    returning pd.subscription_id
  )
  select s.id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join claimed c on c.subscription_id = s.id;
$$;

create or replace function public.count_push_remaining(p_run_date date, p_max_attempts int)
returns bigint
language sql
as $$
  select count(*)
  from public.push_subscriptions s
  left join public.push_deliveries d
    on d.subscription_id = s.id and d.run_date = p_run_date
  where s.active
    and (d.subscription_id is null or (d.status = 'failed' and d.attempts < p_max_attempts));
$$;

revoke all on function public.claim_push_batch(date, int, int, interval) from public, anon, authenticated;
revoke all on function public.count_push_remaining(date, int)             from public, anon, authenticated;
grant execute on function public.claim_push_batch(date, int, int, interval) to service_role;
grant execute on function public.count_push_remaining(date, int)             to service_role;
