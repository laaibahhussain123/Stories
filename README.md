# Daily Arabic Story

A mobile-first web app for a beginner in Modern Standard Arabic. One short original story a day (14 included). Every Arabic word is tappable (meaning in that sentence), a personal Dictionary, three separate tests (vocabulary, comprehension, pronunciation), a "Review missed words" list, voice recording, and an optional daily reminder at a time each reader picks.

- **Stack:** Next.js 16 (App Router) + TypeScript. Supabase Postgres is used only for push-reminder subscriptions.
- **No sign-in.** Progress and missed words live in each phone's `localStorage`.
- **Zero runtime AI calls, no AI keys.** Stories are JSON files in Git.
- **Audio is never uploaded or saved.** A recording exists only in memory while you are on that question (see Voice).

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
- **Reminders are per device** (see "Reminder behaviour"). The story release schedule above is unchanged: it always follows India time.

## Story format (what a story file contains)

Everything the app shows is prepared ahead of time and saved in the story file, so there are **no runtime AI calls**:

- `paragraphs[]`: `ar` (Arabic, featured words marked `[[vocabId|word as it appears]]`), `en`, plus
  - `gloss[]`: one entry per whitespace-separated word of `ar`, in order. The word's meaning *in that sentence*. `"~"` means "use the shared meaning in `content/glossary.json`" (same word, same meaning, written once); any other text is a meaning specific to this sentence (words with attached prefixes such as وَ / بِ / ال get their own contextual meaning).
  - `sentencesEn[]`: the English for each sentence (sentences end at `. ! ? ؟`).
- `vocab[5]`: the five featured words, with an example sentence.
- `vocabQuiz[5]`: one authored question per featured word: `type: "meaning"` (what does it mean in the story sentence) or `"usage"` (match the English to the example sentence). `correct` + exactly 3 `distractors`. The validator rejects any option that appears twice anywhere in a story's vocabulary test.
- `comprehension[3]`: `promptAr`, `promptEn`, `correct`, 3 `distractors`, and `evidence` (checked verbatim against the story text).
- `exercises`: the typed/spoken fact and one-sentence questions (kept inside the Comprehension test).
- The pronunciation test is derived from the story (five featured words and one short phrase), so it needs no extra content.

## Story look: palette and cover (no code changes per story)

Every story uses the same Today card, Reader, Archive and test screens. What changes is one optional block in the story's JSON:

```json
"visual": {
  "palette": "sage-garden",
  "cover": "/covers/the-slow-tea.svg",
  "coverAlt": "A teapot and a box of young mint leaves on a balcony at sunset"
}
```

- `palette` is one of: `lavender-sun`, `midnight-silver`, `apricot-dawn`, `rose-clay`, `ocean-teal`, `sage-garden` (plus `neutral`, the fallback). It changes the page background, the header and cover, the primary button, the featured-word highlight and the bottom tabs. Pick by what happens in the story; `mood` in `src/lib/palettes.ts` says when each fits.
- `cover` is optional: a file in `public/covers/` (svg, png, jpg or webp, about 640 x 400, transparent or plain background so the palette shows through). `coverAlt` is required with it, and describes the picture for screen readers.
- No `cover`, or a file that is missing or fails to load: the app draws a text cover (pattern, icon, Arabic title) in the palette. No `visual` at all: neutral palette and a text cover.
- To add a story: create `content/stories/NN-slug.json` with a `visual` block. Add the picture to `public/covers/` whenever it is ready; nothing else changes.
- A new palette is one entry in `src/lib/palettes.ts` (add its id to `PALETTE_IDS`). `npm test` checks the colour contrast of every palette, so a hard-to-read combination fails before it ships.

Covers are plain SVG/PNG files served from the app. Nothing is generated at runtime and no service is called.

## Add a new batch of stories (no code changes)

1. Copy any existing story file (e.g. `content/stories/14-the-secret-of-the-bread.json`) to `15-your-slug.json`.
2. Set `order` to the next number (15, 16, …; no gaps). Mark vocabulary in the text as `[[vocabId|text as it appears]]`, with exactly 5 vocab entries. Fill in `gloss`, `sentencesEn`, `vocabQuiz` and `comprehension` as above (add new shared words to `content/glossary.json`).
3. Run `npm run validate:content`. It checks word count (100–150), that every vocab word is marked, that **every word has a usable meaning** and every sentence a translation, quiz evidence appears verbatim in the text, quiz options are unique, accepted-answer variants, and order continuity.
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

### 4. Supabase Cron (one shared job, every 30 minutes)

**Order matters when upgrading from the fixed 7 p.m. version:**
1. Run `supabase/migrations/20261226000000_per_device_reminder_time.sql` in the SQL editor **first**. It is safe to run twice, keeps the old functions so the old app keeps working, and includes the `service_role` grants.
2. Push/deploy the new app version (GitHub `main` auto-deploys on Vercel).
3. Switch the job: `select cron.unschedule('daily-arabic-reminder');` then run `supabase/cron.sql` (it reuses your existing Vault secrets `reminder_url` / `reminder_secret`). The new job runs at `0,30 * * * *` and sends `Authorization: Bearer <CRON_SECRET>`.

On a brand-new project, uncomment the two `vault.create_secret` lines in `supabase/cron.sql` and fill in your Vercel URL + `/api/cron/daily` and the same `CRON_SECRET`.

Dashboard alternative: Integrations → Cron → Create job → HTTP request, POST, schedule `0,30 * * * *`, and add the `Authorization: Bearer …` header. Check header support in the form; if it isn't offered, use the SQL file.

Between 30-minute runs most calls report `sent: 0`: that is normal (nobody was due).

Verify: `select * from cron.job_run_details order by start_time desc limit 5;` and `select id, status_code, content from net._http_response order by created desc limit 5;`

Caveat: `pg_net` keeps request headers (including decrypted Vault secrets) in a queue table while a request waits. That's why `CRON_SECRET` must be dedicated and rotatable, never the service-role key.

### 5. Test on a phone
1. **Android / desktop Chrome, Edge, Firefox:** open the site (HTTPS) → "Turn on reminders" → allow → "Send me a test reminder". It should arrive within seconds on this device only.
2. **iPhone / iPad:** Safari → Share → **Add to Home Screen** → open the app from the Home Screen → then turn on reminders. Web push does not work from a normal Safari tab. The card explains this on iOS.
3. Tap the notification: it opens today's story (the Today screen).
4. Dry-run the cron: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://YOUR-APP.vercel.app/api/cron/daily`. It returns `{status:"skipped"…}` when there's no new story, otherwise a send summary. Re-running it the same day sends nothing new.
5. Calendar fallback: "Calendar reminder instead" → download `.ics` or open Google Calendar. Works anywhere, no push needed.

## Reminder behaviour (what to expect)

- **Opt-in per device, with its own time.** "Turn on reminders" shows a dropdown (30-minute steps, default 7:00 PM) with the detected time zone beside it. Notification permission is asked only after the person confirms the time. Settings shows the saved time; **Change time** updates it without asking for permission again; **Turn off** deletes the subscription.
- **Where it's stored:** `reminder_minute` (minutes after local midnight) and the IANA `timezone` on each `push_subscriptions` row. Existing subscriptions keep **7:00 PM India time** until their owner changes it.
- **One shared scheduler.** Supabase Cron calls `/api/cron/daily` every 30 minutes. The SQL function `claim_due_push_batch` works out each device's *local* date and minute from its saved timezone (so daylight saving is handled by the database's timezone rules) and claims the devices that are due.
- **At most one per device per local date.** The delivery row is keyed by (device local date, device). Overlapping, repeated or late runs can't double-send. A missed run is made up for up to 3 hours, then dropped for the day. Failed sends retry after 5 minutes, up to 3 attempts. If the process dies mid-send, that device may miss the day instead of getting a duplicate.
- **Changing the time to one that already passed today** means "tomorrow" (no instant late reminder). Changing to a later time today still delivers today.
- **What the notification says:** the story that is current in India right now. Tapping it opens the Today screen.
- **A browser-rotated subscription** keeps its chosen time and timezone (the service worker passes the old subscription along).
- **If you travel:** Settings shows a notice when the device's time zone no longer matches the saved one, with a one-tap "Use <zone>".
- **No new story → no notification, and the job doesn't touch the database.**
- **Bounded:** batches of 100, concurrency 10, 45 s budget, 60 s function limit. A partial run reports what's left; the next 30-minute run (or a re-call) finishes it.
- **Cap:** 300 active subscriptions (set `MAX_ACTIVE_SUBSCRIPTIONS` in `src/lib/config.ts`).
- **Endpoint allowlist:** only Chrome/Android (fcm.googleapis.com), Firefox (push.services.mozilla.com), Apple (push.apple.com) and Edge (notify.windows.com) push services are accepted, so the server can't be turned into a request forwarder.
- **Calendar fallback:** the `.ics` / Google Calendar link uses the chosen time on the phone's own clock (a "floating" time with no timezone attached).

## Words, Dictionary, tests and voice

- **Tap any word** for its meaning in that sentence, the story sentence with its English, a speaker button, and "Add to Dictionary". Featured words are terracotta with a heavier underline and a ★ (never colour alone). The original Arabic, vowel marks, punctuation, spacing and right-to-left layout are untouched: the words are buttons inside the same text.
- **Dictionary tab:** saved words with their sentence, replay and remove. Stored per device in the existing `kahani:v1` localStorage entry (older saved data without a dictionary still loads). Same word + same meaning is one entry; a different meaning of the same word is saved separately.
- **Reading aloud** uses the browser's own speech synthesis with an Arabic voice if the device has one. If it has none, the UI says so briefly. No paid voice service.
- **Three separate tests** per story (Vocabulary, Comprehension, Pronunciation), each with Previous/Next. Next may skip a question; going back restores the answer and feedback; skipped questions are listed before finishing and can be revisited; results are stored separately. Wrong vocabulary answers still go to Review.
- **Recording:** Start begins one recording that continues through pauses until you press Stop (clear indicator, elapsed time, playback, re-record). Audio (MediaRecorder) and speech-to-text (SpeechRecognition) are separate: if recognition ends or fails, the recording continues and you can type or edit the text. The microphone is released on Stop, when you leave the screen, when the tab is hidden, and if the microphone is lost. Audio lives in memory only and is never uploaded or saved. Speech-to-text uses the browser's own service (e.g. Google on Chrome), which may send audio to its provider.
- **Pronunciation test:** hear the reference (speaker icon), record yourself (microphone icon), play back, compare. If the browser gives a transcript the app shows what it heard and a **text match**. That is not a pronunciation score.

## Free-tier limits (checked 2026-12-17; confirm before relying on them)

Sources: supabase.com/pricing, supabase.com/docs/guides/cron, vercel.com/docs/limits, vercel.com/docs/plans/hobby.

- **Supabase Free:** 2 active projects, 500 MB database per project, 5 GB egress. **Projects pause after about a week of inactivity.** This app writes to the DB only on days a story is due, so **once the 14 stories run out, the DB goes quiet and the project can pause** and reminders will stop working. Add the next batch before then, or unpause from the dashboard.
- **Vercel Hobby:** free for personal, non-commercial use. Documented function-duration limits differ between doc versions (10–60 s vs. up to 300 s); the code sets 60 s. Roughly 100k function invocations, 100 GB-hours and 100 GB bandwidth a month were listed; this app uses a tiny fraction. Exceeding limits can pause the project.
- **Supabase Cron:** uses `pg_cron` + `pg_net` + Vault, included on the free plan.
- Expected use for ~10 friends: 1 cron call/day, ~10 pushes/day, a few KB of data.

## What was verified, and what wasn't

**Verified here** (`npm run typecheck`, `npm test`, `npm run validate:content`, `npm run build`, plus a real headless Chrome on a 393 px phone viewport):

- 14 stories validate; **every word of every story (1,439 words) has a meaning** and every sentence a translation; the vocabulary test never repeats an option within a story; evidence quotes match the text.
- The reader renders the exact original Arabic (checked paragraph by paragraph against the JSON), every word is a button, RTL, no horizontal scroll, tap targets over 40 px, featured words styled by colour **and** underline **and** star.
- Word panel, Add to Dictionary (no duplicates), Dictionary after reload and removal, older saved data still loading.
- Quizzes: skip, go back, answer and feedback restored, skipped list before finishing, results stored separately.
- Recording (fake microphone): indicator, timer, Stop, playable audio, re-record, leaving the screen. Unit tests with fakes prove a pause (recognition ending) does not stop the recording, recognition failure leaves the recording usable, and the microphone is released on Stop / leave / mic lost / unmount.
- Reminder time: the **real migration SQL is run in an in-process Postgres (PGlite)**: two devices on different times, DST (New York winter/summer and a spring-forward gap), one reminder per local date, retries, grace window, invalid timezones, batch limit, "time already passed" edits, and running the migration twice. Route tests cover the time/timezone validation, settings and status.
- The Settings time picker (48 half-hour options, default 7:00 PM, detected time zone shown, permission not requested until confirmed).

**Needs a real phone (not possible here):** Arabic voice playback and whether the device has an Arabic voice; speech-to-text quality in Arabic; whether Android Chrome allows recording and recognition at the same time (if not, the recording is kept and you type the text); real push delivery and tapping the notification on Android/iOS (iOS needs the Home Screen app); the Supabase Cron job firing every 30 minutes; saving a new time on a subscribed device end to end; `.ics` import; true concurrency of two overlapping scheduler runs (the SQL uses row locks and a unique key, but PGlite runs one connection).

## Language review: what was and wasn't done

The 14 stories are original. The new word meanings, sentence translations and quiz questions were written the same way. Review was **mechanical validation plus one careful self-read** for grammar, translation accuracy and quiz support; every quiz evidence quote is checked verbatim against the story text. There was **no native-speaker or professional review** of the stories, the 1,439 word meanings or the quiz questions, and vowel marks (tashkeel) are **not machine-verified**. Please have a fluent speaker check them before relying on them. Items worth a look: عَمّ حَسَن, حَاضِر and مَبْرُوك lean colloquial; second-person prompts use the default masculine form where a neutral wording wasn't possible. Stories avoid inventing or attributing religious quotations.
