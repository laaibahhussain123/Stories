# Upgrading your deployed app (do these in order)

1. **Supabase SQL editor:** run `supabase/migrations/20261226000000_per_device_reminder_time.sql`. Safe to run twice. Do this BEFORE step 3.
2. **Copy this folder's contents over your repo folder** (replace files). Then **delete** `src/components/Quiz.tsx` (replaced by `src/components/quiz/`).
   Run `npm install` once (adds a test-only dev dependency, `@electric-sql/pglite`).
3. `git add -A && git commit -m "Tappable words, dictionary, three tests, recorder, per-device reminder time" && git push` — Vercel redeploys `main` by itself. **Do not touch `LAUNCH_DATE`.**
4. **Supabase SQL editor:** `select cron.unschedule('daily-arabic-reminder');` then run `supabase/cron.sql` (reuses your existing Vault secrets).
5. On your phone: Settings tab -> check the reminder shows 7:00 PM, then try changing it to a time a few minutes ahead.
