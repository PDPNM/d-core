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
  if (/^(hi|hello|hey|yo|thanks|thank you|ok|okay|cool|nice|good morning|good night|how are you)[!.?\s]*$/i.test(text)) {
    return false;
  }
  if (/^\/(img|image|video|vid)\b/i.test(text)) return false;

  // Always search for brand/startup/trademark/existence/fact/news/current-info checks
  const explicitFactCheck =
    /\b(taken|exist|exists|available|trademark|registered|startup|company|brand|domain|website|linkedin|instagram|founder|ceo|owner|price|pricing|cost|latest|current|today|headline|headlines|news|weather|score|match|won|winner|2025|2026|2027|who is|what is|where is|when did|check if|anyone using|verify|search|google|compare|best|top|vs|review|official|release|download|limit|free tier|rate limit)\b/i.test(
      text
    );
  if (explicitFactCheck) return true;

  // Skip pure creative, coding, translation, or rewrite tasks so chat stays instant (zero search delay)
  const pureLocalTask =
    /^(write|create|build|make|code|fix|debug|refactor|convert|translate|summarize|rewrite|explain|proofread|paraphrase|draft|give me a poem|tell me a story|solve|calculate)\b/i.test(
      text
    );
  if (pureLocalTask) return false;

  // Only search on genuine questions ("?") so casual chat never lags
  return text.includes("?");
}

function isNewsQuery(q: string): boolean {
  const rx = /\b(news|headline|headlines|breaking|top\s+\d+\s+news|today(?:'s)?\s+news|latest\s+updates)\b/i; return rx.test(
    q
  );
}

function cleanSearchQuery(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^(?:tell\s+me|give\s+me|show\s+me|what\s+are|find\s+me)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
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

async function fetchWithTimeout(url: string, init: RequestInit, ms = 4200) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function runLiveWebSearch(rawQuery: string): Promise<SearchRunOutput> {
  const query = cleanSearchQuery(rawQuery);
  if (!query) {
    return { results: [], provider: "none", attempted: false };
  }

  const serperKey = (process.env.SERPER_API_KEY || "").trim();
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();
  const firecrawlKey = (process.env.FIRECRAWL_API_KEY || "").trim();
  const serpApiKey = (process.env.SERPAPI_API_KEY || "").trim();
  const newsIntent = isNewsQuery(rawQuery);

  // 1. Tier 1: Serper.dev (Google News endpoint for news queries + Google Web Search)
  if (serperKey) {
    // 1a. If user asked for news/headlines, hit Serper News first for real dated headlines!
    if (newsIntent) {
      try {
        const newsQ = query.replace(/\b(top\s*\d+|of\s+today|today)\b/gi, "").trim() || "India world top headlines";
        const res = await fetchWithTimeout(
          "https://google.serper.dev/news",
          {
            method: "POST",
            headers: {
              "X-API-KEY": serperKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ q: newsQ, gl: "in", hl: "en", num: 8 }),
          },
          4000
        );
        if (res.ok) {
          const data = await res.json();
          const newsItems = Array.isArray(data?.news) ? data.news : [];
          const collected: WebSource[] = newsItems
            .filter((item: { link?: string; title?: string }) => item?.link && item?.title)
            .slice(0, 7)
            .map((item: { title: string; link: string; snippet?: string; source?: string; date?: string }) => ({
              title: String(item.title),
              url: String(item.link),
              snippet: `${item.source ? `[${item.source}${item.date ? ` · ${item.date}` : ""}] ` : ""}${String(
                item.snippet || ""
              )}`.trim(),
              provider: "Google News (Serper)",
            }));
          if (collected.length > 0) {
            return { results: collected, provider: "Google News (Serper)", attempted: true };
          }
        }
      } catch {
        // fall through to standard Serper Web Search
      }
    }

    try {
      const res = await fetchWithTimeout(
        "https://google.serper.dev/search",
        {
          method: "POST",
          headers: {
            "X-API-KEY": serperKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ q: query, gl: "in", hl: "en", num: 7 }),
        },
        4200
      );

      if (res.ok) {
        const data = await res.json();
        const collected: WebSource[] = [];

        if (data?.answerBox?.snippet || data?.answerBox?.answer) {
          collected.push({
            title: data.answerBox.title || "Google Answer Box",
            url:
              data.answerBox.link ||
              "https://www.google.com/search?q=" + encodeURIComponent(query),
            snippet: String(data.answerBox.answer || data.answerBox.snippet || ""),
            provider: "Google (Serper)",
          });
        }

        if (data?.knowledgeGraph?.title && data?.knowledgeGraph?.description) {
          collected.push({
            title: String(data.knowledgeGraph.title),
            url: String(
              data.knowledgeGraph.website ||
                data.knowledgeGraph.descriptionLink ||
                "https://www.google.com"
            ),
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
          return {
            results: collected.slice(0, 7),
            provider: "Google (Serper)",
            attempted: true,
          };
        }
      }
    } catch {
      // Fast failover to Tier 2 (Tavily)
    }
  }

  // 2. Tier 2: Tavily AI Web Search (1,000 free/month, supports topic="news")
  if (tavilyKey) {
    try {
      const res = await fetchWithTimeout(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: tavilyKey,
            query,
            topic: newsIntent ? "news" : "general",
            search_depth: "basic",
            include_answer: false,
            max_results: 7,
          }),
        },
        4500
      );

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
      // Fast failover to Tier 3 (Firecrawl)
    }
  }

  // 3. Tier 3: Firecrawl Search (~500 free credits/month)
  if (firecrawlKey) {
    try {
      const res = await fetchWithTimeout(
        "https://api.firecrawl.dev/v1/search",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${firecrawlKey}`,
          },
          body: JSON.stringify({ query, limit: 7 }),
        },
        4500
      );

      if (res.ok) {
        const data = await res.json();
        const rows = data?.data?.web || data?.data || [];
        const mapped: WebSource[] = (Array.isArray(rows) ? rows : [])
          .filter((r: { url?: string; title?: string }) => r?.url)
          .slice(0, 7)
          .map(
            (r: {
              title?: string;
              url: string;
              description?: string;
              markdown?: string;
            }) => ({
              title: String(r.title || r.url),
              url: String(r.url),
              snippet: String(r.description || r.markdown || "").slice(0, 360),
              provider: "Firecrawl Web",
            })
          );

        if (mapped.length > 0) {
          return { results: mapped, provider: "Firecrawl Web", attempted: true };
        }
      }
    } catch {
      // Fast failover to Tier 4 (SerpApi)
    }
  }

  // 4. Tier 4: SerpApi Google Search (250 free/month)
  if (serpApiKey) {
    try {
      const tbm = newsIntent ? "&tbm=nws" : "";
      const url = `https://serpapi.com/search.json?engine=google${tbm}&q=${encodeURIComponent(
        query
      )}&gl=in&hl=en&num=7&api_key=${encodeURIComponent(serpApiKey)}`;
      const res = await fetchWithTimeout(url, { method: "GET" }, 4500);

      if (res.ok) {
        const data = await res.json();
        const rawList = Array.isArray(data?.news_results)
          ? data.news_results
          : Array.isArray(data?.organic_results)
          ? data.organic_results
          : [];
        const mapped: WebSource[] = rawList
          .filter((r: { link?: string; title?: string }) => r?.link && r?.title)
          .slice(0, 7)
          .map((r: { title: string; link: string; snippet?: string }) => ({
            title: String(r.title),
            url: String(r.link),
            snippet: String(r.snippet || "").slice(0, 360),
            provider: "Google (SerpApi)",
          }));

        if (mapped.length > 0) {
          return {
            results: mapped,
            provider: "Google (SerpApi)",
            attempted: true,
          };
        }
      }
    } catch {
      // Fast failover to zero-key fallback
    }
  }

  // 5. Zero-Key Fallback: DuckDuckGo Lite HTML + Wikipedia OpenSearch
  try {
    const ddgRes = await fetchWithTimeout(
      "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query),
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
          "Accept-Language": "en-IN,en;q=0.9",
        },
      },
      3800
    );

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const results: WebSource[] = [];
      const linkRegex =
        /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snipRegex =
        /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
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
    const wikiRes = await fetchWithTimeout(
      "https://en.wikipedia.org/w/api.php?action=opensearch&limit=4&namespace=0&format=json&search=" +
        encodeURIComponent(query),
      {},
      3000
    );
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

  const anyKeySet = Boolean(serperKey || tavilyKey || firecrawlKey || serpApiKey);
  return {
    results: [],
    provider: "none",
    attempted: true,
    error: !anyKeySet
      ? "Add free SERPER_API_KEY, TAVILY_API_KEY, FIRECRAWL_API_KEY, or SERPAPI_API_KEY in Vercel for guaranteed live web verification."
      : "No matching web results returned.",
  };
}

export const runWebSearch = runLiveWebSearch;
