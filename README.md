# DOOM — Liquid Aura + Jarvis Live Voice (Emerald Edition · v4.3)

Original **Liquid Aura + Latverian Emerald** personal AI workspace combining **Type + Real-Time Jarvis Voice**, **Claude-Level Skills**, **Zero-Hallucination Live Google Verification**, and **Auto Image Routing** on a **₹0 24/7 Cloud Stack**.

## What's New in v4.3
- **Real-Time Jarvis Voice Mode (ChatGPT Type + Talk):**
  - Tap the **Emerald Talk Orb** right inside the composer (or say **"Hey DOOM"** with the optional wake-word toggle ON) to enter full-screen Liquid Aura Voice Mode.
  - **Primary Engine — Gemini 4 Live (`gemini-4-live`):** Direct browser WebSocket via secure server-minted ephemeral tokens (`/api/live-token`), real-time audio-to-audio streaming, natural voice personas (`Charon`, `Fenrir`, `Puck`, `Kore`, `Aoede`, `Fola`), **instant live interruption (barge-in)**, **live Google Search tool-calling mid-speech**, and optional **Live Camera Vision**.
  - **Backup / PDF Engine — Grounded Voice:** Uses **Groq Whisper Turbo (`/api/stt`)** + full **DOOM Brain (PDFs + Serper/Tavily + Memory)** + **Groq Orpheus Neural TTS (`/api/tts`)** with automatic browser voice fallback.
  - Every spoken conversation syncs straight back into your active chat thread and Supabase history.
- **No More Typing `/img`:** Natural prompts like *"draw a minimalist emerald study desk"* or *"generate a logo for Teenovate"* automatically route to Cloudflare FLUX / Pollinations (`/api/image`).
- **Zero-Hallucination Live Google Verification:** Auto-searches brand, startup, trademark, people, and factual checks via **Serper.dev** + **Tavily** with visible **`Web Verified (N sources)`** badges.

## Zero-Code Vercel Launch
1. Unzip `doom-liquid-aura-v4.3.zip` and upload all files into your GitHub repo (`PDPNM/d-core`).
2. Confirm your **₹0 Environment Variables** in **Vercel → Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `GEMINI_API_KEY` *(powers Jarvis Gemini 4 Live Voice + 1M PDF/Vision)*
   - `GROQ_API_KEY` *(powers fast GPT-OSS 120B chat + Whisper Turbo STT + Orpheus TTS)*
   - `OPENROUTER_API_KEY` *(free backup failover)*
   - `SERPER_API_KEY` *(2,500 exact Google searches free at `serper.dev`)* and/or `TAVILY_API_KEY` *(1,000/month free at `tavily.com`)*
   - Optional cloud images: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `POLLINATIONS_API_KEY`
3. *(Optional, safe on existing DB)* Run `supabase/schema.sql` once in Supabase SQL Editor.
