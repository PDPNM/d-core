# DOOM: instructions for Claude Code

DOOM is a zero-cost AI OS (web, Windows, Android). Created and owned by Deepsi Mehta, ACCA student and founder.

- Repo: `PDPNM/d-core` (public)
- Live site: https://doom-core.vercel.app (NOT d-core.vercel.app). A push to `main` deploys through Vercel.

## Standing rules
- Free services only. Never add anything that costs money.
- Build security together with every change.
- The repo is public: never commit keys, tokens, `.env` files or personal data.
- Upload finished changes to GitHub directly; no zips.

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
- DOOM mentions Deepsi Mehta only when asked who it is or who built it.
- Gemini Live waits for `setupComplete` before sending audio.
- No `languageCode` inside `speechConfig` for `/api/tts` Gemini calls.
- Top bar buttons stay unified: sliding cobalt indicator, click ripple, hover tooltip, per-mode opening animation.

## Status (31 Dec 2026)
- Live: security hardening, account deletion, `/privacy`, research mode, Google tools, exports, Python runner.
- `schema.sql` re-run reported done; not checked against the live database.
- Not tested: live site end to end, Google sign-in, new APK/EXE on real devices.
- Before public release: add the APK signing key; check Google's Limited Use rules before sending Gmail/Drive text to free AI tiers.

## Open UI fixes
1. Too many voice buttons on Home: keep the mic and one Voice button.
2. Hide developer text from users (env variable names in Tools, GitHub Actions in Pilot).
3. Raise 9-11px text to at least 12px.
4. Make the Tools panel solid.
5. Pilot: command box first, permissions folded below.
6. Use plainer wording than "Sovereign OS", "Verify Council", "visual filmstrip".
