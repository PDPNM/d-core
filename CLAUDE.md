# Leander (formerly DOOM): instructions for Claude Code

Leander is a zero-cost AI OS (web, Windows, Android). Created and owned by Deepsi Mehta, ACCA student and founder.

- Repo: `PDPNM/d-core` (public)
- Live site: https://doom-core.vercel.app (NOT d-core.vercel.app). A push to `main` deploys through Vercel.

## Standing rules
- Free services only. Never add anything that costs money. One exception, agreed by the user: paid AI keys, and only behind the plan limits below.
- Build security together with every change.
- The repo is public: never commit keys, tokens, `.env` files or personal data.
- Upload finished changes to GitHub directly; no zips.

## Tests by hand

`TESTS.md` lists what needs a real phone, account or microphone. It also holds the "Waiting on you" list. Do not hand the user any of this until they say they are free or ask for it; then show what is not ticked, the quickest first. Tick them when the user says they passed, and add new ones with each feature. `AI-TESTS.md` has questions with known answers for checking real replies.

## Check before pushing
```
npm ci
npx tsc --noEmit
npm run build
```
If `supabase/schema.sql` changes, the database tests in `.github/workflows/check.yml` must pass, and the schema must be re-run in Supabase.

## Stack
- Next.js 16, React 19, TypeScript, Tailwind CSS v3, Lucide
- Supabase (database and auth)
- AI: Groq, Gemini, OpenRouter free models
- Search: Serper, Tavily, Firecrawl, SerpApi, DuckDuckGo/Wikipedia fallback
- Windows: Tauri 2 + Rust (`src-tauri/`). Android: Kotlin (`android-app/`)
- APK and EXE are built by `.github/workflows/build-doom-apps.yml`

## Key files
- `src/components/DoomApp.tsx`: main shell and chat engine
- `src/components/OrbitalCoreBackdrop.tsx`: home canvas animation
- `src/components/JarvisVoiceOverlay.tsx`: voice
- `src/components/ArtifactPreview.tsx`: sandboxed Studio preview
- `src/lib/brand.ts`: identity and voice identity rule
- `src/app/api/`: server routes
- `supabase/schema.sql`: schema and access rules

## Design rules (do not break)
- Colors: deep midnight obsidian `#050811` and electric cobalt blue. No green anywhere.
- No `backdrop-blur-2xl` or `blur-3xl` over the live canvas.
- Backdrop stays at 1x DPR, pre-baked sprites, 36fps on Home, 20fps behind chats, paused in Canvas, Studio and Voice.
- Keep `RichMessageBody` and `SyntaxCodeBlock` in `React.memo`.
- Tailwind v3: no `/96` opacity (use `/95` or solid), no `xs:` breakpoints.
- Leander mentions Deepsi Mehta only when asked who it is or who built it.
- The name people see is Leander. Storage keys, `doom-*` classes, file names, app ids (`com.doom.apex`, `com.doom.sovereign.os`) and `DOOM_*` secrets still say `doom`; renaming those would wipe saved settings or break app updates.
- The logo is an L holding a light (`DoomLogo.tsx`, `public/icon.svg`). `useLogoLight.ts` moves the light and must stop its loop at rest.
- The orbit on Home shows reminders and pinned chats: closer ring means sooner. `src/lib/orbit.ts` reads dates and sets the rings, `useOrbit.ts` saves on the device and then to `orbit_items`. Planets sit on the rings drawn by the backdrop, so change ring sizes in one place only. Every drag action must also work from the list.
- Alerts with Leander closed: each device makes its own push key (`push.ts`), the database timer runs `ring_due_reminders` every minute and calls `/api/ring` only when something is due. That route may only contact the push services listed in `pushAlerts.ts`. Never promise closed-app alerts unless `ringsClosed` is true.
- Answers: `src/lib/answer.ts` carries on when a reply hits the length limit and hands over when an engine fails. Search queries are built only from what the user typed, never from replies, files or mail. Reminders go to the AI only when the message is about time or plans (`agendaFor`), never in incognito.
- The morning brief (`src/lib/brief.ts`) is worked out on the device, shown on Home once a day.
- Android app: the phone rings reminders itself (`ReminderAlarms.kt`, list sent by `setPhoneReminders`). When signed in it also checks the account every 30 minutes and just before ringing (`ReminderSync.kt`): its own key, made on the phone, can only call `phone_reminders`, and the account stores only the fingerprint (`phoneLink.ts`, `phone_links`). Never give the phone the account's login. The check is off while the page holds unsaved changes. `USE_EXACT_ALARM` needs a declaration if the app goes on Google Play.
- Repeats: `src/lib/repeat.ts` holds the rule as text that the database also checks. The app works out the next 60 times and hands them to the phone and to `orbit_items.later`, so neither needs to know time zones. Done moves a repeat to its next time.
- Models: Spark (Haiku, low effort), Beam (Haiku, high), Lumen (Sonnet), Prism (OpenAI, code only), Halo (Opus) and Zenith (Opus drafts, a different engine checks, `zenith.ts`). They are ways of using outside engines, not models we trained: never claim otherwise. A lighter engine that steps in must not carry a stronger name, and a reply that was not checked must not be labelled Zenith. Auto never picks Halo or Zenith. With plans off, only Spark, Beam and Zenith exist, on the free engines.
- Paid engine: `claude.ts` may run only for answers that were counted first (`spend` returned a hold). Every call to it goes through `Meter` in `cost.ts`, and `settle` runs at the end even when the reply was stopped. Update the prices in `cost.ts` when a provider changes them.
- The owner's choice of engines: Claude for all chat and for code, OpenAI only for code and pictures, no Gemini. `isCode` decides what may go to OpenAI; anything else asked of Prism is answered by Lumen. Zenith has OpenAI check Claude's code.
- With plans on and a Claude key set, `geminiKey()` is empty, so Gemini writes nothing. It stays only for speech (`/api/live-token`, `/api/tts`) until another live voice replaces it.
- Verify, quizzes, Studio fixes and Pilot ask Claude first through `askClaude` (`ownAi.ts`), counted like a chat answer. The free engines step in when it returns nothing.
- OpenAI (`openai.ts`) runs under the same money rules. Without its key, Prism and the better pictures are hidden. A picture it declines must not be retried on another service. OpenAI sells no video since September 2026.
- Every API route starts with `protectApiRoute`, or `fromOwnPage` when it has its own sign-in check (the exceptions are `/api/ring` and `/api/job/done`, called by the database timer, and `/api/apps/back`, where Notion and Slack send people back: that one needs the locked pass from `/api/apps`). It refuses other websites, unconfirmed and guest accounts, and counts in the database through `take_turn`, which every server shares. A new route needs its name in the `take_turn` list and, if it is costly, a number in `DAY_MOST`.
- A new table that people can write to needs the `hold_room` trigger, so nobody can fill the database.
- The owner page (`/owner`) shows emails, counts and costs, never what anyone wrote. Each of its database functions checks `is_owner()` itself; owners are added only by hand in the SQL editor. A blocked account gets no answers but keeps its export and delete.
- The bot check on sign-in appears only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set. Each pass works once. If another password sign-in is ever added, it needs a pass too.
- `/api/health` never names an outside service or says which limits are on. The repo's `LICENSE` is "all rights reserved", and `/terms` forbids using Leander to run another AI.
- Jobs (Studio, `jobs.ts`, `/api/job`) run at Anthropic on a computer of their own, with no keys inside and only code sites reachable. Each round sets its full cap aside first, and Anthropic enforces the same cap. `close_job` gives back the rest once. Change `SETUP` when the job rules or settings change. Files made by a job are only ever downloaded or shown in a sandboxed frame.
- Job files come in pieces of up to 4 MB through `PUT /api/job` and are listed in `job_uploads` for their owner; a job takes them out of that list, so a file id is never trusted alone. Up to 30 MB and 10 files. Pieces are joined on the job's computer.
- A private GitHub project needs a fine-grained key (`github_pat_`). It is checked with GitHub before money is held, goes only to Anthropic's gateway, and is never saved, logged or put in the task. Refuse the older account-wide keys.
- Finished-job alerts: the database timer calls `/api/job/done` while a job runs. `knowsNow` makes sure there is one alert at most. Promise an alert only when `newsClosed` is true (the Android app rings reminders only).
- Changing a photo (`/api/image` with `photos`, `photoEdit.ts`) uses OpenAI only, is counted first and never falls back to another service. `isPhotoEdit` decides from the words; when unsure it is chat.
- Notion and Slack (`/api/apps`, `appsServer.ts`) are read only. The app's key is locked with AES in an httpOnly cookie on the person's device, tied to their account: never put it in the database, the page or a log. Search words come only from what the person typed (`wordsFor`). Text read from them is never saved with the chat (`keepOut`) and goes only to the paid engines, never to a free one (`fromApp` in `/api/chat`), so the apps show only when plans and Claude are on. Slack direct messages are left out.
- Shared plans: a row in `plan_groups` (made only by the server, like `subscriptions`) gives Family or Team to the people in `plan_people`. The pool is counted in `group_use` and stays with the group, so swapping people does not refill it; `one_day` stops one person from using up the day. The payer sees emails and percentages, never chats; other members see only who pays. Invite codes travel after the `#` and only their fingerprint is saved. Removing someone turns the invite off.
- Project files: `pickFiles` sends everything when it fits, otherwise the passages closest to the question from the whole file.
- Plans: Free, Lite, Plus, Pro, and two shared ones, Family and Team (priced for each person). Prices and limits live only in the table `plans`, as money spent on AI, not as a number of messages. The database test fails if a plan could spend more than about half of what it earns: keep that test. Plans are off until `PLANS_ENABLED=true`. Nothing may be sold before the "Before selling" list in `TESTS.md` is done.
- Exam mode: `src/lib/exam.ts` decides what to study on the device; `/api/quiz` writes questions and a second engine solves them without seeing the answers, dropping any it disagrees with. Always tell people to check with their book.
- Calendar in the brief asks for calendar access only, keeps events in memory, and is hidden in the apps because Google blocks its sign-in there.
- Gemini Live waits for `setupComplete` before sending audio.
- No `languageCode` inside `speechConfig` for `/api/tts` Gemini calls.
- Workspace tabs stay unified: sliding cobalt indicator, click ripple, hover tooltip, per-mode opening animation.
- Layout: sidebar on desktop (`Sidebar.tsx`), bottom tabs and a slide-in chat list on phones.
- Colour tokens: `--accent` for text and icons, `--accent-fill` for filled buttons.
- One typeface, Anek (Latin and Devanagari). Headings use `font-display`, its wide cut.
- The rings are drawn around the element marked `data-orbit-core`.

## Status (31 Dec 2026)
- Live: security hardening, account deletion, `/privacy`, research mode, Google tools, exports, Python runner.
- `schema.sql` re-run reported done; not checked against the live database.
- Not tested: live site end to end, Google sign-in, new APK/EXE on real devices.
- Before public release: add the APK signing key; check Google's Limited Use rules before sending Gmail/Drive text to free AI tiers.

## UI writing and layout rules
- Text is never smaller than 12px (`text-xs`).
- Plain words only: no developer terms, env names or build steps in the interface.
- Home has one mic and one Voice button (sidebar, or top bar on phones).
- Dialogs use the solid `--bg-panel`. Text on accent buttons uses `--on-accent`.
- Pilot: command box first, permissions folded below.
- Check every screen at 360px, 390px and 1280px, in dark and light.
