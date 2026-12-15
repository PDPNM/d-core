import type { SearchSource } from "@/lib/types";

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function runLiveWebSearch(query: string): Promise<SearchSource[]> {
  const cleanQuery = query.trim().slice(0, 260);
  if (!cleanQuery) return [];

  const tavilyKey = process.env.TAVILY_API_KEY || "";

  // 1. Optional Tavily Search API (highest quality if TAVILY_API_KEY is added in Vercel)
  if (tavilyKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: cleanQuery,
          search_depth: "basic",
          max_results: 5,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results) && data.results.length > 0) {
          return data.results.slice(0, 5).map((r: { title?: string; url?: string; content?: string }) => ({
            title: (r.title || "Web Result").slice(0, 120),
            url: r.url || "",
            snippet: (r.content || "").slice(0, 320),
          }));
        }
      }
    } catch {
      // fall through to free DuckDuckGo search
    }
  }

  const results: SearchSource[] = [];

  // 2. Zero-key DuckDuckGo HTML Search
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const ddgRes = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    clearTimeout(timer);

    if (ddgRes.ok) {
      const html = await ddgRes.text();
      const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snipRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>/gi;

      const links: { url: string; title: string }[] = [];
      let lm: RegExpExecArray | null;
      while ((lm = linkRegex.exec(html)) !== null && links.length < 5) {
        let href = lm[1];
        const uddgMatch = href.match(/uddg=([^&]+)/);
        if (uddgMatch) {
          try {
            href = decodeURIComponent(uddgMatch[1]);
          } catch {
            // keep raw
          }
        }
        if (href.startsWith("http")) {
          links.push({ url: href, title: stripHtml(lm[2]) });
        }
      }

      const snippets: string[] = [];
      let sm: RegExpExecArray | null;
      while ((sm = snipRegex.exec(html)) !== null && snippets.length < 5) {
        snippets.push(stripHtml(sm[1] || sm[2] || ""));
      }

      for (let i = 0; i < links.length; i++) {
        results.push({
          title: links[i].title || "Web Result",
          url: links[i].url,
          snippet: snippets[i] || "",
        });
      }
    }
  } catch {
    // fall through to Wikipedia / DDG Instant Answer
  }

  if (results.length > 0) return results;

  // 3. Fallback: Wikipedia OpenSearch API
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const wikiRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        cleanQuery
      )}&limit=4&namespace=0&format=json`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timer);
    if (wikiRes.ok) {
      const data = (await wikiRes.json()) as [string, string[], string[], string[]];
      const titles = data[1] || [];
      const descs = data[2] || [];
      const urls = data[3] || [];
      for (let i = 0; i < titles.length; i++) {
        results.push({
          title: titles[i],
          url: urls[i] || "",
          snippet: descs[i] || "Wikipedia reference article.",
        });
      }
    }
  } catch {
    // ignore
  }

  return results;
}
