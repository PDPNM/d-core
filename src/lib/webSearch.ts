import type { SourceLink } from "./types";

export async function runWebSearch(query: string): Promise<{
  sources: SourceLink[];
  contextBlock: string;
}> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return { sources: [], contextBlock: "" };

  const tavilyKey = process.env.TAVILY_API_KEY || "";
  if (tavilyKey) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: cleanQuery,
          max_results: 5,
          search_depth: "basic",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const sources: SourceLink[] = (data.results || []).map(
          (r: { title?: string; url?: string; content?: string }) => ({
            title: r.title || r.url || "Web Result",
            url: r.url || "",
            snippet: (r.content || "").slice(0, 320),
          })
        );
        const contextBlock = sources
          .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`)
          .join("\n\n");
        return { sources, contextBlock };
      }
    } catch {
      // fall through
    }
  }

  const sources: SourceLink[] = [];

  try {
    const [ddgRes, wikiRes] = await Promise.allSettled([
      fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
        { headers: { "User-Agent": "DOOM-Cloud-Core/1.0" } }
      ),
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          cleanQuery
        )}&utf8=&format=json&srlimit=4`,
        { headers: { "User-Agent": "DOOM-Cloud-Core/1.0" } }
      ),
    ]);

    if (ddgRes.status === "fulfilled" && ddgRes.value.ok) {
      const ddg = await ddgRes.value.json();
      if (ddg.AbstractText && ddg.AbstractURL) {
        sources.push({
          title: ddg.Heading || "Summary",
          url: ddg.AbstractURL,
          snippet: ddg.AbstractText.slice(0, 350),
        });
      }
      if (Array.isArray(ddg.RelatedTopics)) {
        for (const item of ddg.RelatedTopics.slice(0, 3)) {
          if (item?.Text && item?.FirstURL) {
            sources.push({
              title: item.Text.split(" - ")[0].slice(0, 72),
              url: item.FirstURL,
              snippet: item.Text.slice(0, 260),
            });
          }
        }
      }
    }

    if (wikiRes.status === "fulfilled" && wikiRes.value.ok) {
      const wiki = await wikiRes.value.json();
      const hits = wiki?.query?.search || [];
      for (const h of hits.slice(0, 3)) {
        const cleanSnippet = String(h.snippet || "").replace(/<[^>]+>/g, "");
        sources.push({
          title: `Wikipedia: ${h.title}`,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(
            String(h.title).replace(/ /g, "_")
          )}`,
          snippet: cleanSnippet,
        });
      }
    }
  } catch {
    // non-fatal
  }

  const deduped = sources.slice(0, 5);
  const contextBlock = deduped
    .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet || ""}`)
    .join("\n\n");

  return { sources: deduped, contextBlock };
}
