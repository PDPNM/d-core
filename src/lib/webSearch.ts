import type { SourceLink } from "./types";

type SearchResult = {
  sources: SourceLink[];
  contextBlock: string;
  provider?: string;
};

function formatResults(sources: SourceLink[], provider: string): SearchResult {
  const deduped = sources.filter((s) => s.url).slice(0, 6);
  const contextBlock = deduped
    .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet || ""}`)
    .join("\n\n");
  return { sources: deduped, contextBlock, provider };
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchSerper(query: string, apiKey: string): Promise<SourceLink[]> {
  const res = await fetchWithTimeout("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q: query, num: 6 }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.organic || []).map(
    (r: { title?: string; link?: string; snippet?: string }) => ({
      title: r.title || r.link || "Google Result",
      url: r.link || "",
      snippet: (r.snippet || "").slice(0, 320),
    })
  );
}

async function searchTavily(query: string, apiKey: string): Promise<SourceLink[]> {
  const res = await fetchWithTimeout("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: 6,
      search_depth: "basic",
    }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map(
    (r: { title?: string; url?: string; content?: string }) => ({
      title: r.title || r.url || "Web Result",
      url: r.url || "",
      snippet: (r.content || "").slice(0, 320),
    })
  );
}

async function searchFirecrawl(query: string, apiKey: string): Promise<SourceLink[]> {
  const res = await fetchWithTimeout("https://api.firecrawl.dev/v1/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ query, limit: 6 }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = data?.data?.web || data?.data || [];
  return (Array.isArray(rows) ? rows : []).map(
    (r: { title?: string; url?: string; description?: string; markdown?: string }) => ({
      title: r.title || r.url || "Web Result",
      url: r.url || "",
      snippet: (r.description || r.markdown || "").slice(0, 320),
    })
  );
}

async function searchSerpApi(query: string, apiKey: string): Promise<SourceLink[]> {
  const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(
    query
  )}&num=6&api_key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(url, { method: "GET" });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.organic_results || []).map(
    (r: { title?: string; link?: string; snippet?: string }) => ({
      title: r.title || r.link || "Google Result",
      url: r.link || "",
      snippet: (r.snippet || "").slice(0, 320),
    })
  );
}

export async function runWebSearch(query: string): Promise<SearchResult> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return { sources: [], contextBlock: "" };

  const providers: Array<{ name: string; fn: () => Promise<SourceLink[]> }> = [];

  const serperKey = (process.env.SERPER_API_KEY || "").trim();
  const tavilyKey = (process.env.TAVILY_API_KEY || "").trim();
  const firecrawlKey = (process.env.FIRECRAWL_API_KEY || "").trim();
  const serpApiKey = (process.env.SERPAPI_API_KEY || "").trim();

  if (serperKey) providers.push({ name: "serper", fn: () => searchSerper(cleanQuery, serperKey) });
  if (tavilyKey) providers.push({ name: "tavily", fn: () => searchTavily(cleanQuery, tavilyKey) });
  if (firecrawlKey) {
    providers.push({ name: "firecrawl", fn: () => searchFirecrawl(cleanQuery, firecrawlKey) });
  }
  if (serpApiKey) {
    providers.push({ name: "serpapi", fn: () => searchSerpApi(cleanQuery, serpApiKey) });
  }

  for (const provider of providers) {
    try {
      const hits = await provider.fn();
      if (hits.length > 0) {
        return formatResults(hits, provider.name);
      }
    } catch {
      // Automatically fail over to the next configured provider on timeout or quota error
    }
  }

  // Zero-key fallback (DuckDuckGo + Wikipedia)
  try {
    const fallbackSources: SourceLink[] = [];
    const [ddgRes, wikiRes] = await Promise.allSettled([
      fetchWithTimeout(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
        { headers: { "User-Agent": "DOOM-Cloud-Core/1.0" } },
        5000
      ),
      fetchWithTimeout(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          cleanQuery
        )}&utf8=&format=json&srlimit=4`,
        { headers: { "User-Agent": "DOOM-Cloud-Core/1.0" } },
        5000
      ),
    ]);

    if (ddgRes.status === "fulfilled" && ddgRes.value.ok) {
      const ddg = await ddgRes.value.json();
      if (ddg.AbstractText && ddg.AbstractURL) {
        fallbackSources.push({
          title: ddg.Heading || "Summary",
          url: ddg.AbstractURL,
          snippet: ddg.AbstractText.slice(0, 350),
        });
      }
    }
    if (wikiRes.status === "fulfilled" && wikiRes.value.ok) {
      const wiki = await wikiRes.value.json();
      for (const h of (wiki?.query?.search || []).slice(0, 3)) {
        fallbackSources.push({
          title: `Wikipedia: ${h.title}`,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(
            String(h.title).replace(/ /g, "_")
          )}`,
          snippet: String(h.snippet || "").replace(/<[^>]+>/g, ""),
        });
      }
    }
    if (fallbackSources.length > 0) {
      return formatResults(fallbackSources, "fallback");
    }
  } catch {
    // non-fatal
  }

  return { sources: [], contextBlock: "" };
}

// Backwards-compatible alias for older /api/search route
export const runLiveWebSearch = runWebSearch;
