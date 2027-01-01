/** How much project text goes with one question, in letters. */
export const FILES_LIMIT = 120000;
const PIECE = 1600;

export interface SentFile {
  name: string;
  content: string;
  /** Only the parts that match the question, because everything together was too long. */
  part?: boolean;
}

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}\p{M}]{3,}/gu) ?? [];

function cut(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(text.length, at + PIECE);
    if (end < text.length) {
      const stop = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(". ", end) + 1);
      if (stop > at + PIECE / 2) end = stop;
    }
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

/** Everything when it fits. Otherwise the start of each file and the passages closest to the question, from any page. */
export function pickFiles(files: { name: string; content: string }[], question: string, limit = FILES_LIMIT): SentFile[] {
  const full = files.filter((f) => f.content.trim());
  if (full.reduce((n, f) => n + f.content.length, 0) <= limit) return full.map(({ name, content }) => ({ name, content }));

  const ask = [...new Set(words(question))];
  const pieces = full.flatMap((f, file) => cut(f.content).map((text, at) => ({ file, at, text, has: new Set(words(text)), score: 0 })));
  const weight = new Map(ask.map((w) => {
    const seen = pieces.filter((p) => p.has.has(w)).length;
    return [w, seen ? Math.log(1 + pieces.length / seen) : 0];
  }));
  for (const p of pieces) p.score = (p.at === 0 ? 1000 : 0) + ask.reduce((n, w) => n + (p.has.has(w) ? weight.get(w)! : 0), 0);

  const keep = new Set<(typeof pieces)[number]>();
  let room = limit;
  for (const p of [...pieces].sort((a, b) => b.score - a.score || a.file - b.file || a.at - b.at)) {
    if (p.text.length + 10 > room) break;
    room -= p.text.length + 10;
    keep.add(p);
  }
  return full.flatMap((f, file) => {
    const mine = pieces.filter((p) => p.file === file && keep.has(p));
    if (!mine.length) return [];
    return [{ name: f.name, part: true, content: mine.map((p, i) => (i && mine[i - 1].at !== p.at - 1 ? `\n[...]\n${p.text}` : p.text)).join("") }];
  });
}

/** The last few things the person asked, so "explain that more" still finds the right pages. */
export const asks = (messages: { role: string; content: string }[]) => messages.filter((m) => m.role === "user").slice(-3).map((m) => m.content.slice(0, 2000)).join("\n");
