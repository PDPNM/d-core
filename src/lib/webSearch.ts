import type { WebSource } from "./types";

export interface SearchRunOutput {
  results: WebSource[];
  provider: string;
  attempted: boolean;
  error?: string;
}

const IDENTITY_OR_CHAT_SKIP =
  /^(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|good morning|good night|who are you|who made you|who built you|who created you|who is your owner|when were you built|when were you made|what is your name|are you gemini|are you chatgpt|are you claude)\b/i;

export function shouldAutoSearch(prompt: string, mode: "auto" | "always" | "off"): boolean {
  if (mode === "off") return false;
  const text = prompt.trim();
  if (text.length < 4) return false;
  if (IDENTITY_OR_CHAT_SKIP.test(text)) return false;
  if (mode === "always") return true;

  // Questions about the user's own day are answered from their reminders, not the web.
  if (/\b(my|mera|mere|meri)\s+(day|week|plans?|reminders?|tasks?|orbit|schedule|agenda|to-?do)\b|\bdo i have\b|\bshould i do\b|\bbrief me\b/i.test(text)) return false;

  const pureCreativeOrCode =
    /^(write|create|build|make|generate|refactor|fix|debug|convert|translate|summarize|explain)\b.*\b(code|html|css|react|python|javascript|typescript|3d|three\.?js|webgl|website|app|game|poem|story|essay|email|sql|algorithm)\b/i.test(
      text
    );
  if (pureCreativeOrCode) return false;

  const freshSignals =
    /\b(today|latest|news|headline|headlines|current|now|recent|recently|yesterday|20[23]\d|price|prices|cost|costs|salary|exchange rate|interest rate|deadline|last date|exam date|admit card|results?|schedule|release date|this (?:week|month|year)|how much (?:is|are|does|do)|when (?:is|are|does|will)|stock|weather|score|match|who is|ceo|president|prime minister|released|launch|update|taken|exist|exists|available|trademark|registered|startup|company|brand|domain|website|linkedin|vs|compare|best|near me)\b/i;
  // Hindi questions, in Devanagari or typed in English letters (\b does not work with Devanagari).
  const hindiFresh = /आज|ताज़ा|ताजा|खबर|समाचार|मौसम|राष्ट्रपति|प्रधानमंत्री|\b(aaj|khabar|samachar|mausam|taaza|taza|rashtrapati|pradhan ?mantri)\b/i;
  return freshSignals.test(text) || hindiFresh.test(text);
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
    .slice(0, 240);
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

async function fetchWithTimeout(url: string, init: RequestInit, ms = 2600) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function runLiveWebSearch(rawQuery: string): Promise<SearchRunOutput> {
  const out = await searchProviders(rawQuery);
  // Source links are clickable, so only real web addresses may pass.
  return { ...out, results: out.results.filter((r) => /^https?:\/\//i.test(r.url)) };
}

async function searchProviders(rawQuery: string): Promise<SearchRunOutput> {
  const query = cleanSearchQuery(rawQuery);
  if (!query) return { results: [], provider: "none", attempted: false };

  const deadline = Date.now() + 4800;
  const serperKey = (process.env.SERPER_API_KEY || "").trim();
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();
  const firecrawlKey = (process.env.FIRECRAWL_API_KEY || "").trim();
  const serpApiKey = (process.env.SERPAPI_API_KEY || "").trim();

  if (serperKey && Date.now() < deadline) {
    try {
      const news = isNewsQuery(query);
      const endpoint = news
        ? "https://google.serper.dev/news"
        : "https://google.serper.dev/search";
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: { "X-API-KEY": serperKey, "Content-Type": "application/json" },
          body: JSON.stringify({ q: query, gl: "in", hl: "en", num: 6 }),
        },
        2600
      );

      if (res.ok) {
        const data = await res.json();
        const collected: WebSource[] = [];

        if (data?.answerBox?.snippet || data?.answerBox?.answer) {
          collected.push({
            title: String(data.answerBox.title || "Direct Answer"),
            url: String(
              data.answerBox.link ||
                "https://www.google.com/search?q=" + encodeURIComponent(query)
            ),
            snippet: String(data.answerBox.answer || data.answerBox.snippet || ""),
            provider: "Leander Web",
          });
        }

        const list = Array.isArray(data?.news)
          ? data.news
          : Array.isArray(data?.organic)
          ? data.organic
          : [];

        for (const item of list.slice(0, 6)) {
          if (item?.link && item?.title) {
            const dateTag = item?.date ? `[${item.date}] ` : "";
            collected.push({
              title: String(item.title),
              url: String(item.link),
              snippet: `${dateTag}${String(item.snippet || "")}`.slice(0, 320),
              provider: "Leander Web",
            });
          }
        }

        if (collected.length > 0) {
          return { results: collected.slice(0, 6), provider: "Leander Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  if (tavilyKey && Date.now() < deadline) {
    try {
      const res = await fetchWithTimeout(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: tavilyKey,
            query,
            search_depth: "basic",
            topic: isNewsQuery(query) ? "news" : "general",
            max_results: 6,
          }),
        },
        2600
      );
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.results) ? data.results : [];
        const mapped: WebSource[] = items
          .filter((r: { url?: string; title?: string }) => r?.url && r?.title)
          .slice(0, 6)
          .map((r: { title: string; url: string; content?: string }) => ({
            title: String(r.title),
            url: String(r.url),
            snippet: String(r.content || "").slice(0, 320),
            provider: "Leander Web",
          }));
        if (mapped.length > 0) {
          return { results: mapped, provider: "Leander Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  if (firecrawlKey && Date.now() < deadline) {
    try {
      const res = await fetchWithTimeout(
        "https://api.firecrawl.dev/v1/search",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${firecrawlKey}`,
          },
          body: JSON.stringify({ query, limit: 5 }),
        },
        2500
      );
      if (res.ok) {
        const data = await res.json();
        const rows = data?.data?.web || data?.data || [];
        const mapped: WebSource[] = (Array.isArray(rows) ? rows : [])
          .filter((r: { url?: string }) => Boolean(r?.url))
          .slice(0, 5)
          .map((r: { title?: string; url?: string; description?: string; markdown?: string }) => ({
            title: String(r.title || r.url || "Web Result"),
            url: String(r.url || ""),
            snippet: String(r.description || r.markdown || "").slice(0, 320),
            provider: "Leander Web",
          }));
        if (mapped.length > 0) {
          return { results: mapped, provider: "Leander Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  if (serpApiKey && Date.now() < deadline) {
    try {
      const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(
        query
      )}&gl=in&hl=en&num=5&api_key=${encodeURIComponent(serpApiKey)}`;
      const res = await fetchWithTimeout(url, { method: "GET" }, 2400);
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.organic_results) ? data.organic_results : [];
        const mapped: WebSource[] = items
          .filter((r: { link?: string; title?: string }) => r?.link && r?.title)
          .slice(0, 5)
          .map((r: { title: string; link: string; snippet?: string }) => ({
            title: String(r.title),
            url: String(r.link),
            snippet: String(r.snippet || "").slice(0, 320),
            provider: "Leander Web",
          }));
        if (mapped.length > 0) {
          return { results: mapped, provider: "Leander Web", attempted: true };
        }
      }
    } catch {
      // fall through
    }
  }

  if (Date.now() < deadline) {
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
        2400
      );
      if (res.ok) {
        const html = await res.text();
        const results: WebSource[] = [];
        const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        const snipRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
        const links = Array.from(html.matchAll(linkRegex));
        const snips = Array.from(html.matchAll(snipRegex));

        for (let i = 0; i < Math.min(links.length, 5); i++) {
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
            results.push({ title, url: href, snippet, provider: "Leander Web" });
          }
        }
        if (results.length > 0) {
          return { results, provider: "Leander Web", attempted: true };
        }
      }
    } catch {
      // none
    }
  }

  return { results: [], provider: "none", attempted: true, error: "No live web results." };
}

export const runWebSearch = runLiveWebSearch;
