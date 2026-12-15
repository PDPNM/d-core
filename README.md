# V.I.R.U.S. — Hybrid Core (Google Allowlist Edition)

Executive Claude-style Bright/Dark hybrid AI workspace with **Sign in with Google** restricted strictly to your allowed Gmail addresses, calm human conversation persona, locked Digital Glitch logo, per-account **Personal Replica Voice**, and full Supabase Row Level Security isolation.

## Environment Variables (Vercel)
Required (10 variables):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `ALLOWED_EMAILS` (comma-separated Gmail addresses, e.g. `yourname@gmail.com,mama@gmail.com`)
- `LEMONADE_BASE_URL`
- `LEMONADE_API_KEY`
- `LEMONADE_CHAT_MODEL` (`Qwen3.5-4B-GGUF-Q4_K_M`)
- `LEMONADE_IMAGE_MODEL` (`SDXL-Turbo`)
- `OPENROUTER_API_KEY`
- `OPENROUTER_FREE_MODEL` (`openrouter/free`)
- `OPENROUTER_PRO_MODEL` (`openrouter/free`)

Optional Add-ons: `TAVILY_API_KEY`, `COMPOSIO_MCP_URL`, `COMPOSIO_API_KEY`.
