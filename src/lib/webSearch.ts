import type { WebSource } from "./types";

export interface SearchRunOutput {
  results: WebSource[];
  provider: string;
  attempted: boolean;
  error?: string;
}

export function shouldAutoSearch(prompt: string, mode: "auto" | "always" | "off"): boolean {
  if (mode === "always") return true;
  if (mode === "off") return false;

  const text = prompt.trim();
  if (text.length < 8) return false;
  if (/^(hi|hello|hey|yo|thanks|thank you|ok|okay|cool|nice|good morning|good night)[!.?\s]*$/i.test(text)) {
    return false;
  }
  if (/^\/(img|video)\b/i.test(text)) return false;

  // Always search for brand/startup/trademark/existence/fact/current-info checks
  const explicitFactCheck =
    /\b(taken|exist|exists|available|trademark|registered|startup|company|brand|domain|website|linkedin|instagram|founder|ceo|owner|price|pricing|cost|latest|current|today|news|weather|score|2025|2026|2027|who is|what is|where is|when did|check if|anyone using|verify|search|google|compare|best|top|vs|review|official|release|download|limit|free tier|rate limit)\b/i.test(
      text
    );
  if (explicitFactCheck) return true;

  // Skip pure creative, coding, translation, or rewrite tasks unless factual terms appeared above
  const pureLocalTask =
    /^(write|create|build|make|code|fix|debug|refactor|convert|translate|summarize|rewrite|explain this|proofread|paraphrase|draft an email|give me a poem|tell me a story)\b/i.test(
      text
    );
  if (pureLocalTask) return false;

  // Default ON for questions ("?") or medium factual prompts so DOOM verifies instead of guessing
  return text.includes("?") || text.split(/\s+/).length >= 5;
}

function cleanSearchQuery(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function runLiveWebSearch(rawQuery: string): Promise<SearchRunOutput> {
  const query = cleanSearchQuery(rawQuery);
  if (!query) {
    return { results: [], provider: "none", attempted: false };
  }

  const serperKey = (process.env.SERPER_API_KEY || "").trim();
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();

  // 1. Primary: Exact Google Search via Serper.dev (2,500 free queries, no card, India localized)
  if (serperKey) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      const res = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": serperKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: query, gl: "in", hl: "en", num: 7 }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const collected: WebSource[] = [];

        if (data?.answerBox?.snippet || data?.answerBox?.answer) {
          collected.push({
            title: data.answerBox.title || "Google Answer Box",
            url: data.answerBox.link || "https://www.google.com/search?q=" + encodeURIComponent(query),
            snippet: String(data.answerBox.answer || data.answerBox.snippet || ""),
            provider: "Google (Serper)",
          });
        }

        if (data?.knowledgeGraph?.title && data?.knowledgeGraph?.description) {
          collected.push({
            title: String(data.knowledgeGraph.title),
            url: String(data.knowledgeGraph.website || data.knowledgeGraph.descriptionLink || "https://www.google.com"),
            snippet: String(data.knowledgeGraph.description),
            provider: "Google Knowledge Graph",
          });
        }

        const organic = Array.isArray(data?.organic) ? data.organic : [];
        for (const item of organic.slice(0, 7)) {
          if (item?.link && item?.title) {
            collected.push({
              title: String(item.title),
              url: String(item.link),
              snippet: String(item.snippet || ""),
              provider: "Google (Serper)",
            });
          }
        }

        if (collected.length > 0) {
          return { results: collected.slice(0, 7), provider: "Google (Serper)", attempted: true };
        }
      }
    } catch {
      // Fall through to Tavily
    }
  }

  // 2. Secondary: Tavily AI Web Search (1,000 free/month forever, no card)
  if (tavilyKey) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7000);
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          search_depth: "basic",
          include_answer: false,
          max_results: 7,
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.results) ? data.results : [];
        const mapped: WebSource[] = items
          .filter((r: { url?: string; title?: string }) => r?.url && r?.title)
          .slice(0, 7)
          .map((r: { title: string; url: string; content?: string }) => ({
            title: String(r.title),
            url: String(r.url),
            snippet: String(r.content || "").slice(0, 360),
            provider: "Tavily Web",
          }));

        if (mapped.length > 0) {
          return { results: mapped, provider: "Tavily Web", attempted: true };
        }
      }
    } catch {
      // Fall through to zero-key public fallback
    }
  }

  // 3. Zero-Key Fallback: DuckDuckGo Lite HTML + Wikipedia OpenSearch (best-effort ₹0 fallback before user adds keys)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const ddgRes = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
        "Accept-Language": "en-IN,en;q=0.9",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const results: WebSource[] = [];
      const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snipRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
      const links = Array.from(html.matchAll(linkRegex));
      const snips = Array.from(html.matchAll(snipRegex));

      for (let i = 0; i < Math.min(links.length, 6); i++) {
        let href = links[i][1] || "";
        const uddg = href.match(/uddg=([^&]+)/);
        if (uddg) {
          try {
            href = decodeURIComponent(uddg[1]);
          } catch {
            // keep original
          }
        }
        const title = stripHtml(links[i][2] || "");
        const snippet = stripHtml(snips[i]?.[1] || "");
        if (href.startsWith("http") && title) {
          results.push({ title, url: href, snippet, provider: "DuckDuckGo Web" });
        }
      }

      if (results.length > 0) {
        return { results, provider: "DuckDuckGo Web", attempted: true };
      }
    }
  } catch {
    // Try Wikipedia fallback
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const wikiRes = await fetch(
      "https://en.wikipedia.org/w/api.php?action=opensearch&limit=4&namespace=0&format=json&search=" +
        encodeURIComponent(query),
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (wikiRes.ok) {
      const arr = await wikiRes.json();
      const titles: string[] = Array.isArray(arr?.[1]) ? arr[1] : [];
      const descs: string[] = Array.isArray(arr?.[2]) ? arr[2] : [];
      const urls: string[] = Array.isArray(arr?.[3]) ? arr[3] : [];
      const mapped: WebSource[] = titles
        .map((t, i) => ({
          title: t,
          url: urls[i] || "",
          snippet: descs[i] || "",
          provider: "Wikipedia",
        }))
        .filter((x) => x.url);
      if (mapped.length > 0) {
        return { results: mapped, provider: "Wikipedia", attempted: true };
      }
    }
  } catch {
    // none
  }

  return {
    results: [],
    provider: "none",
    attempted: true,
    error: !serperKey && !tavilyKey
      ? "Add free SERPER_API_KEY (serper.dev) or TAVILY_API_KEY (tavily.com) in Vercel for guaranteed live Google verification."
      : "No matching web results returned.",
  };
}
