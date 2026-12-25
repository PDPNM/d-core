import type { WebSource } from "./types";

export interface SearchRunOutput {
  results: WebSource[];
  provider: string;
  attempted: boolean;
  error?: string;
}

export function shouldAutoSearch(prompt: string, mode: "auto" | "always" | "off"): boolean {
  if (mode === "off") return false;
  if (mode === "always") return true;

  const text = prompt.trim();
  if (text.length < 4) return false;

  const pureCreativeOrCode =
    /^(write|create|build|make|generate|refactor|fix|debug|convert|translate|summarize)\b.*\b(code|html|css|react|python|javascript|typescript|3d|three\.?js|webgl|website|app|game|poem|story|essay|email|sql)\b/i.test(
      text
    );
  if (pureCreativeOrCode) return false;

  const freshSignals =
    /\b(today|latest|news|headline|headlines|current|now|2025|2026|2027|price|stock|weather|score|match|who is|ceo|president|prime minister|released|launch|update|vs|compare|best|near me)\b/i;
  if (freshSignals.test(text)) return true;

  return text.includes("?") && text.split(/\s+/).length >= 4;
}

function isNewsQuery(q: string): boolean {
  return /\b(news|headline|headlines|breaking|top\s+\d+\s+news|today'?s\s+news|latest\s+updates)\b/i.test(
    q
  );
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

async function fetchWithTimeout(url: string, init: RequestInit, ms = 6500) {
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
  if (!query) return { results: [], provider: "none", attempted: false };

  const serperKey = (process.env.SERPER_API_KEY || "").trim();
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();
  const firecrawlKey = (process.env.FIRECRAWL_API_KEY || "").trim();
  const serpApiKey = (process.env.SERPAPI_API_KEY || "").trim();

  // Tier 1: Serper (Google Search & Google News)
  if (serperKey) {
    try {
      const news = isNewsQuery(query);
      const endpoint = news
        ? "https://google.serper.dev/news"
        : "https://google.serper.dev/search";
      const res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "X-API-KEY": serperKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: query, gl: "in", hl: "en", num: 7 }),
      });

      if (res.ok) {
        const data = await res.json();
        const collected: WebSource[] = [];

        if (data?.answerBox?.snippet || data?.answerBox?.answer) {
          collected.push({
            title: String(data.answerBox.title || "Google Answer Box"),
            url: String(
              data.answerBox.link ||
                "https://www.google.com/search?q=" + encodeURIComponent(query)
            ),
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

        const list = Array.isArray(data?.news)
          ? data.news
          : Array.isArray(data?.organic)
          ? data.organic
          : [];

        for (const item of list.slice(0, 7)) {
          if (item?.link && item?.title) {
            const dateTag = item?.date ? `[${item.date}] ` : "";
            collected.push({
              title: String(item.title),
              url: String(item.link),
              snippet: `${dateTag}${String(item.snippet || "")}`.slice(0, 340),
              provider: news ? "Google News" : "Google (Serper)",
            });
          }
        }

        if (collected.length > 0) {
          return {
            results: collected.slice(0, 7),
            provider: news ? "Google News (Serper)" : "Google (Serper)",
            attempted: true,
          };
        }
      }
    } catch {
      // fall through
    }
  }

  // Tier 2: Tavily
  if (tavilyKey) {
    try {
      const res = await fetchWithTimeout("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          search_depth: "basic",
          topic: isNewsQuery(query) ? "news" : "general",
          max_results: 7,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.results) ? data.results : [];
        const mapped: WebSource[] = items
          .filter((r: { url?: string; title?: string }) => r?.url && r?.title)
          .slice(0, 7)
          .map((r: { title: string; url: string; content?: string }) => ({
            title: String(r.title),
            url: String(r.url),
            snippet: String(r.content || "").slice(0, 340),
            provider: "Tavily",
          }));
        if (mapped.length > 0) {
          return { results: mapped, provider: "Tavily Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  // Tier 3: Firecrawl
  if (firecrawlKey) {
    try {
      const res = await fetchWithTimeout("https://api.firecrawl.dev/v1/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey}`,
        },
        body: JSON.stringify({ query, limit: 6 }),
      });
      if (res.ok) {
        const data = await res.json();
        const rows = data?.data?.web || data?.data || [];
        const mapped: WebSource[] = (Array.isArray(rows) ? rows : [])
          .filter((r: { url?: string }) => Boolean(r?.url))
          .slice(0, 6)
          .map(
            (r: { title?: string; url?: string; description?: string; markdown?: string }) => ({
              title: String(r.title || r.url || "Web Result"),
              url: String(r.url || ""),
              snippet: String(r.description || r.markdown || "").slice(0, 340),
              provider: "Firecrawl",
            })
          );
        if (mapped.length > 0) {
          return { results: mapped, provider: "Firecrawl Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  // Tier 4: SerpApi
  if (serpApiKey) {
    try {
      const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(
        query
      )}&gl=in&hl=en&num=6&api_key=${encodeURIComponent(serpApiKey)}`;
      const res = await fetchWithTimeout(url, { method: "GET" });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.organic_results) ? data.organic_results : [];
        const mapped: WebSource[] = items
          .filter((r: { link?: string; title?: string }) => r?.link && r?.title)
          .slice(0, 6)
          .map((r: { title: string; link: string; snippet?: string }) => ({
            title: String(r.title),
            url: String(r.link),
            snippet: String(r.snippet || "").slice(0, 340),
            provider: "SerpApi",
          }));
        if (mapped.length > 0) {
          return { results: mapped, provider: "SerpApi Google", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  // Tier 5: Zero-Key DuckDuckGo Lite HTML Fallback
  try {
    const res = await fetchWithTimeout(
      "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query),
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36",
          "Accept-Language": "en-IN,en;q=0.9",
        },
      },
      5000
    );
    if (res.ok) {
      const html = await res.text();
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
            // keep
          }
        }
        const title = stripHtml(links[i][2] || "");
        const snippet = stripHtml(snips[i]?.[1] || "");
        if (href.startsWith("http") && title) {
          results.push({ title, url: href, snippet, provider: "DuckDuckGo" });
        }
      }
      if (results.length > 0) {
        return { results, provider: "DuckDuckGo Web", attempted: true };
      }
    }
  } catch {
    // fall through
  }

  // Tier 6: Wikipedia OpenSearch Fallback
  try {
    const res = await fetchWithTimeout(
      "https://en.wikipedia.org/w/api.php?action=opensearch&limit=4&namespace=0&format=json&search=" +
        encodeURIComponent(query),
      { method: "GET" },
      3500
    );
    if (res.ok) {
      const arr = await res.json();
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

  return { results: [], provider: "none", attempted: true, error: "No search results returned." };
}

export const runWebSearch = runLiveWebSearch;
