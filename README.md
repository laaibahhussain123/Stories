# Daily Arabic Story

A mobile-first web app for a beginner in Modern Standard Arabic. One short original story a day (14 included), tappable vocabulary, quizzes, a "Review missed words" list, optional voice answers, and an optional 7 p.m. India-time reminder.

- **Stack:** Next.js 16 (App Router) + TypeScript. Supabase Postgres is used only for push-reminder subscriptions.
- **No sign-in.** Progress and missed words live in each phone's `localStorage`.
- **Zero runtime AI calls, no AI keys.** Stories are JSON files in Git.
- **Raw audio is never stored** (and never captured by the app; see Voice).

## Run locally

```bash
npm install
cp .env.example .env.local     # LAUNCH_DATE is the only value reading needs
npm run dev
```

Checks: `npm run typecheck`, `npm test`, `npm run validate:content`, `npm run build` (validates content first).

## How the daily schedule works

- `LAUNCH_DATE` (YYYY-MM-DD, India date) is **an explicit setting**. Story N appears on `LAUNCH_DATE + N-1` at midnight Asia/Kolkata. Redeploys never reset it. **Set it once and never change it.** In production the app refuses to run without it.
- Not-yet-released stories never reach the browser: the server only sends published ones.
- Past stories go to the Archive. When all stories are out, Today shows "all caught up" and the archive stays.
- Timezone and reminder rules live in one file, `src/lib/config.ts`, so per-reader local 7 p.m. can be added later (the `push_subscriptions.timezone` column is already reserved).

## Add a new batch of stories (no code changes)

1. Copy any existing story file (e.g. `content/stories/14-the-secret-of-the-bread.json`) to `15-your-slug.json`.
2. Set `order` to the next number (15, 16, …; no gaps). Mark vocabulary in the text as `[[vocabId|text as it appears]]`, with exactly 5 vocab entries.
3. Run `npm run validate:content`. It checks word count (100–150), that every vocab word is marked, that quiz evidence appears verbatim in the text, accepted-answer variants, and order continuity.
4. Commit and push. The new story appears on its calendar day automatically. If the app was "caught up", it resumes from the next day and reminders resume with it.

Files whose names start with `_` are ignored.

## Setup order (nothing below was done for you: no accounts or credentials were available)

### 1. Supabase (free) — only for reminders
1. Create a project at supabase.com (no paid plan needed).
2. SQL editor → paste and run `supabase/migrations/20261217000000_push_reminders.sql` (or `supabase db push`). This creates the two tables, turns row-level security **on with no policies**, revokes access from `anon`/`authenticated`, and grants the two functions to `service_role` only. Nobody using the public key can read subscriptions.
3. Project settings → API: copy the **Project URL** and the **service_role** key (server-only secret).

### 2. Generate secrets
```bash
npm run gen:vapid        # prints NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY
openssl rand -hex 32     # use as CRON_SECRET (dedicated; do NOT reuse the service-role key)
```
Only `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is meant for the browser. Everything else stays server-side. `.env*` is git-ignored; `.env.example` has placeholders only.

### 3. Deploy to Vercel (Hobby)
1. Push the repo to GitHub and import it at vercel.com.
2. Environment variables (Project → Settings → Environment Variables), values as in `.env.example`:
   `LAUNCH_DATE`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:you@example.com`), `CRON_SECRET`.
3. Deploy. `NEXT_PUBLIC_*` values are baked in at build time, so redeploy after changing the public key.
4. Open the site. Reading works even if steps 1–2 are incomplete; the reminder card simply says reminders aren't set up.

### 4. Supabase Cron (one job)
Run `supabase/cron.sql` in the SQL editor after replacing the two placeholders (your Vercel URL + `/api/cron/daily`, and the same `CRON_SECRET`). It schedules `30 13 * * *` UTC = **19:00 India time** (IST is UTC+5:30, no DST), sending `Authorization: Bearer <CRON_SECRET>`.

Dashboard alternative: Integrations → Cron → Create job → HTTP request, POST, schedule `30 13 * * *`, and add the `Authorization: Bearer …` header. Check header support in the form; if it isn't offered, use the SQL file.

Verify: `select * from cron.job_run_details order by start_time desc limit 5;` and `select id, status_code, content from net._http_response order by created desc limit 5;`

Caveat: `pg_net` keeps request headers (including decrypted Vault secrets) in a queue table while a request waits. That's why `CRON_SECRET` must be dedicated and rotatable, never the service-role key.

### 5. Test on a phone
1. **Android / desktop Chrome, Edge, Firefox:** open the site (HTTPS) → "Turn on reminders" → allow → "Send me a test reminder". It should arrive within seconds on this device only.
2. **iPhone / iPad:** Safari → Share → **Add to Home Screen** → open the app from the Home Screen → then turn on reminders. Web push does not work from a normal Safari tab. The card explains this on iOS.
3. Tap the notification: it opens today's story (the Today screen).
4. Dry-run the cron: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://YOUR-APP.vercel.app/api/cron/daily`. It returns `{status:"skipped"…}` when there's no new story, otherwise a send summary. Re-running it the same day sends nothing new.
5. Calendar fallback: "Calendar reminder instead" → download `.ics` or open Google Calendar. Works anywhere, no push needed.

## Reminder behaviour (what to expect)

- **Opt-in per device**, independent per friend. Turn off any time; the subscription is deleted.
- **No new story → no notification, and the job doesn't touch the database.**
- **At most once per device per day.** A device is "claimed" atomically before sending. If a run crashes mid-send, that device is not sent a second copy (trade-off: it may miss that day rather than get a duplicate). Transient failures are retried only after 5 minutes, up to 3 attempts. Expired subscriptions (HTTP 404/410) are deleted.
- **Bounded:** batches of 100, concurrency 10, 45 s budget, 60 s function limit. A partial run reports what's left; a re-call finishes it.
- **Cap:** 300 active subscriptions (set `MAX_ACTIVE_SUBSCRIPTIONS` in `src/lib/config.ts`).
- **Endpoint allowlist:** only Chrome/Android (fcm.googleapis.com), Firefox (push.services.mozilla.com), Apple (push.apple.com) and Edge (notify.windows.com) push services are accepted, so the server can't be turned into a request forwarder.
- Unsubscribe and test require the device's own endpoint **and** its secret auth key. Test sends to that one device only, with a 30 s cooldown.

## Voice (speaking practice)

The mic button uses the browser's built-in speech recognition (Arabic locale, falls back across `ar-SA`/`ar-EG`/`ar`). The UI says the browser may send audio to its own speech service. The app never records audio (no `MediaRecorder`/`getUserMedia`) and stores only text. The transcript is editable; a typed field is always there; unsupported/denied/failed states are handled. Matching ignores vowel marks, punctuation and spacing and accepts approved spellings. There is **no pronunciation grading**.

## Free-tier limits (checked 2026-12-17; confirm before relying on them)

Sources: supabase.com/pricing, supabase.com/docs/guides/cron, vercel.com/docs/limits, vercel.com/docs/plans/hobby.

- **Supabase Free:** 2 active projects, 500 MB database per project, 5 GB egress. **Projects pause after about a week of inactivity.** This app writes to the DB only on days a story is due, so **once the 14 stories run out, the DB goes quiet and the project can pause** and reminders will stop working. Add the next batch before then, or unpause from the dashboard.
- **Vercel Hobby:** free for personal, non-commercial use. Documented function-duration limits differ between doc versions (10–60 s vs. up to 300 s); the code sets 60 s. Roughly 100k function invocations, 100 GB-hours and 100 GB bandwidth a month were listed; this app uses a tiny fraction. Exceeding limits can pause the project.
- **Supabase Cron:** uses `pg_cron` + `pg_net` + Vault, included on the free plan.
- Expected use for ~10 friends: 1 cron call/day, ~10 pushes/day, a few KB of data.

## What was verified, and what wasn't

**Passed locally:** `tsc`, 58 vitest tests, content validation (14 stories, 100–105 words each), production build, and `next start` smoke tests of the pages and routes (401 without/with a wrong cron secret, a clean 503 when Supabase/VAPID aren't configured while reading still works, invalid endpoints rejected, `/sw.js` served). Unit tests cover: India-time rollover and launch-date rules, caught-up and new-batch behaviour, quiz building/scoring data, answer matching, speech helpers and the typed fallback, no-send when no new story, one-send-per-device with repeated and **concurrent** runs, retry limits, 404/410 removal, batching and time budget, notification payload, the endpoint allowlist, cron auth, the current-device-only test, and `.ics` output.

**Needs live testing (not possible here):** real browser push on Android/iOS/desktop, the iOS Home Screen flow, tapping a notification, the microphone and real speech recognition, the SQL migration and `claim_push_batch` under real concurrency (it is tested only through an in-memory twin that mirrors its rules), the Supabase Cron job firing, the Vercel deploy, `.ics` import on phones, and quiz taps in a real mobile browser.

## Language review: what was and wasn't done

The 14 stories are original. Review was **mechanical validation plus one careful self-read** for grammar, translation accuracy and quiz support; every quiz evidence quote is checked verbatim against the story text. There was **no native-speaker or professional review**, and vowel marks (tashkeel) are **not machine-verified**. Please have a fluent speaker check them before relying on them. Items worth a look: عَمّ حَسَن, حَاضِر and مَبْرُوك lean colloquial; second-person prompts use the default masculine form where a neutral wording wasn't possible. Stories avoid inventing or attributing religious quotations.
