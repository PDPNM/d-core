# DOOM — Complete Unified AI App (Cloud Core + Windows .exe + Android .apk)

Everything in one repository (`PDPNM/d-core`):
1. **Cloud Brain & Liquid Aura HUD (`src/`):** Deploys automatically on Vercel — Zero-Lag Multi-Model Router (DeepSeek, Gemini, Groq, OpenRouter), Auto-Healing 3D WebGL Forge Studio, Jarvis Live Voice + "Hey DOOM" wake word, 4-Tier Live Google Search, FLUX Images + `/video` + Cloudflare R2 offload, Projects/PDF Vault, and Anti-Hack JWT + Upstash Rate Limiting.
2. **Native Windows App (`src-tauri/`):** Tauri 2.0 + Rust binary with **Windows Boot Autostart**, **System Tray**, **`Alt + Space` global wake**, **0.1s App Launcher**, and **Vision Cursor Control (Pilot Mode)** with `Ctrl + Shift + X` / `ESC` kill-switch.
3. **Native Android App (`android-app/`):** Kotlin Android app with Microphone/Camera Jarvis Voice, instant Android app launching, and opt-in **Screen Pilot Accessibility Service** (`DoomPilotService.kt`).

## How to Go Live & Download Your Installers
1. **Supabase:** Run `supabase/schema.sql` in **Supabase -> SQL Editor**.
2. **GitHub + Vercel:** Upload all files inside this folder to `PDPNM/d-core` and commit to `main` — Vercel builds your cloud brain automatically.
3. **Download `DOOM-Windows-Setup.exe` & `DOOM-Android.apk` (Free via GitHub Actions):**
   - Open your repo on GitHub -> **Actions** tab -> click **Build DOOM Windows (.exe) & Android (.apk)** -> **Run workflow**.
   - Enter your live Vercel URL (e.g. `https://d-core.vercel.app`) and click **Run workflow**.
   - In ~5 minutes, download both **DOOM-Windows-Setup** (`.exe`) and **DOOM-Android-APK** (`.apk`) right from the completed run!
