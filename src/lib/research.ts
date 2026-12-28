import { readPage } from "./safeFetch";
import type { WebSource } from "./types";
import { runLiveWebSearch } from "./webSearch";

export interface ResearchPack {
  sources: WebSource[];
  notes: string;
}

/** Splits the question into several searches, then reads the best pages in full.
 *  Only the user's question is used: attachments, mail and memories never reach a search engine. */
export async function runResearch(
  question: string,
  ask: (system: string, user: string) => Promise<string>
): Promise<ResearchPack> {
  const q = question.slice(0, 600);
  const plan = await ask(
    "Write 3 different web search queries that together answer the question. One per line. No numbering, no commentary.",
    q
  );
  const queries = [q, ...plan.split("\n").map((l) => l.replace(/^[\s\d.)\-*"]+|"$/g, "").trim())]
    .filter((l) => l.length > 3)
    .slice(0, 4);

  const found = await Promise.all(queries.map((s) => runLiveWebSearch(s).catch(() => null)));
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  // Take results in turns so every query is represented.
  for (let i = 0; i < 6 && sources.length < 8; i++) {
    for (const out of found) {
      const r = out?.results[i];
      if (r && !seen.has(r.url) && sources.length < 8) {
        seen.add(r.url);
        sources.push(r);
      }
    }
  }

  const pages = await Promise.all(sources.map((s) => readPage(s.url)));
  const notes = sources
    .map((s, i) => `[${i + 1}] ${s.title}\nURL: ${s.url}\n${pages[i] || s.snippet}`)
    .join("\n\n");
  return { sources, notes };
}
