"use client";

import React, { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { SyntaxCodeBlock } from "./SyntaxCodeBlock";
import type { ArtifactItem, ArtifactType } from "@/lib/types";

// Lightweight runtime KaTeX loader via CDN
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let katexPromise: Promise<any> | null = null;
function loadKatex() {
  if (!katexPromise && typeof window !== "undefined") {
    katexPromise = Function("u", "return import(u)")(
      "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.mjs"
    ).catch(() => null);
  }
  return katexPromise;
}

function MathSpan({ tex, display = false }: { tex: string; display?: boolean }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    loadKatex()?.then((katex) => {
      if (!active || !katex?.renderToString) return;
      try {
        setHtml(katex.renderToString(tex, { displayMode: display, throwOnError: false }));
      } catch {
        setHtml(null);
      }
    });
    return () => {
      active = false;
    };
  }, [tex, display]);

  if (html) {
    return display ? (
      <div className="my-3 overflow-x-auto py-1 text-center" dangerouslySetInnerHTML={{ __html: html }} />
    ) : (
      <span dangerouslySetInnerHTML={{ __html: html }} />
    );
  }
  return display ? (
    <pre className="my-2 overflow-x-auto rounded-xl bg-[var(--bg-elevated)] p-3 font-mono text-xs">{tex}</pre>
  ) : (
    <code className="rounded bg-[var(--bg-elevated)] px-1 py-0.5 font-mono text-xs">{tex}</code>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const regex =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\)|\$(?!\$)([^$\n]+?)\$|\*[^*\n]+\*)/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      out.push(<React.Fragment key={k++}>{text.slice(last, match.index)}</React.Fragment>);
    }
    const tok = match[0];
    if (tok.startsWith("**") && tok.endsWith("**")) {
      out.push(<strong key={k++} className="font-semibold text-[var(--text-main)]">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      out.push(
        <code
          key={k++}
          className="rounded-md border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[0.84em] text-[var(--accent)]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("[")) {
      const m = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (m) {
        out.push(
          <a
            key={k++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--accent)] underline decoration-emerald-500/40 underline-offset-2 transition hover:decoration-emerald-400"
          >
            {m[1]}
          </a>
        );
      } else {
        out.push(<React.Fragment key={k++}>{tok}</React.Fragment>);
      }
    } else if (tok.startsWith("$") && tok.endsWith("$")) {
      out.push(<MathSpan key={k++} tex={match[3] || tok.slice(1, -1)} />);
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      out.push(<em key={k++} className="italic">{tok.slice(1, -1)}</em>);
    } else {
      out.push(<React.Fragment key={k++}>{tok}</React.Fragment>);
    }
    last = match.index + tok.length;
  }
  if (last < text.length) {
    out.push(<React.Fragment key={k++}>{text.slice(last)}</React.Fragment>);
  }
  return out;
}

export function extractArtifactFromContent(raw: string): {
  cleanMarkdown: string;
  artifact: ArtifactItem | null;
} {
  const regex = /<doom_artifact\s+([^>]+)>([\s\S]*?)(?:<\/doom_artifact>|$)/i;
  const match = raw.match(regex);
  if (!match) return { cleanMarkdown: raw, artifact: null };

  const attrs = match[1] || "";
  const body = (match[2] || "").trim();
  const titleMatch = attrs.match(/title=["']([^"']+)["']/i);
  const typeMatch = attrs.match(/type=["']([^"']+)["']/i);
  const langMatch = attrs.match(/language=["']([^"']+)["']/i);

  const rawType = (typeMatch?.[1] || "html").toLowerCase();
  const validTypes: ArtifactType[] = ["html", "react", "svg", "mermaid", "csv", "markdown", "code"];
  const type: ArtifactType = validTypes.includes(rawType as ArtifactType)
    ? (rawType as ArtifactType)
    : "code";

  const artifact: ArtifactItem = {
    id: `art_${Date.now()}`,
    title: titleMatch?.[1] || "DOOM Studio Artifact",
    type,
    language: langMatch?.[1],
    content: body,
    version: 1,
    createdAt: new Date().toISOString(),
  };

  const cleanMarkdown = raw.replace(match[0], "").trim();
  return { cleanMarkdown, artifact };
}

export function RichMessageBody({
  content,
  artifact,
  onOpenArtifact,
}: {
  content: string;
  artifact?: ArtifactItem | null;
  onOpenArtifact?: (art: ArtifactItem) => void;
}) {
  const { cleanMarkdown, artifact: inlineArt } = extractArtifactFromContent(content);
  const effectiveArtifact = artifact || inlineArt;

  // Split by fenced code blocks or display math $$...$$
  const segments = cleanMarkdown.split(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$)/g);

  return (
    <div className="space-y-2.5 text-[15px] leading-7 text-[var(--text-main)]">
      {segments.map((seg, idx) => {
        if (!seg) return null;

        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3);
          const firstNl = inner.indexOf("\n");
          const lang = firstNl > -1 ? inner.slice(0, firstNl).trim() : "";
          const code = firstNl > -1 ? inner.slice(firstNl + 1) : inner;
          return <SyntaxCodeBlock key={idx} language={lang} code={code} />;
        }

        if (seg.startsWith("$$") && seg.endsWith("$$")) {
          return <MathSpan key={idx} tex={seg.slice(2, -2).trim()} display />;
        }

        // Parse markdown blocks (tables, headings, lists, blockquotes, paragraphs)
        const lines = seg.split("\n");
        const blocks: React.ReactNode[] = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i];
          const trimmed = line.trim();

          if (!trimmed) {
            i++;
            continue;
          }

          // Horizontal rule
          if (/^[-*_]{3,}$/.test(trimmed)) {
            blocks.push(<hr key={i} className="my-4 border-[var(--border-glass)]" />);
            i++;
            continue;
          }

          // Markdown table detection
          if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
            const headers = trimmed
              .replace(/^\||\|$/g, "")
              .split("|")
              .map((c) => c.trim());
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].trim().includes("|")) {
              rows.push(
                lines[i]
                  .trim()
                  .replace(/^\||\|$/g, "")
                  .split("|")
                  .map((c) => c.trim())
              );
              i++;
            }
            blocks.push(
              <div
                key={`tbl_${i}`}
                className="my-3 overflow-x-auto rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)]"
              >
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border-glass)] bg-[var(--accent-soft)]">
                      {headers.map((h, hi) => (
                        <th key={hi} className="px-3.5 py-2.5 font-semibold text-[var(--text-main)]">
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, ri) => (
                      <tr
                        key={ri}
                        className="border-b border-[var(--border-glass)] last:border-b-0 hover:bg-emerald-500/5"
                      >
                        {headers.map((_, ci) => (
                          <td key={ci} className="px-3.5 py-2.5 align-top text-[var(--text-main)]">
                            {renderInline(r[ci] || "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
            continue;
          }

          // Headings
          const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
          if (hMatch) {
            const lvl = hMatch[1].length;
            const cls =
              lvl === 1
                ? "mt-5 font-serif text-2xl font-semibold tracking-tight"
                : lvl === 2
                ? "mt-4 font-serif text-xl font-semibold tracking-tight"
                : "mt-3 text-base font-semibold";
            blocks.push(
              <div key={i} className={cls}>
                {renderInline(hMatch[2])}
              </div>
            );
            i++;
            continue;
          }

          // Blockquote
          if (trimmed.startsWith(">")) {
            const quoteLines: string[] = [];
            while (i < lines.length && lines[i].trim().startsWith(">")) {
              quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
              i++;
            }
            blocks.push(
              <blockquote
                key={`q_${i}`}
                className="my-2.5 rounded-r-xl border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-sm text-[var(--text-main)]"
              >
                {renderInline(quoteLines.join(" "))}
              </blockquote>
            );
            continue;
          }

          // Bullet list
          if (/^[-*•]\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
              i++;
            }
            blocks.push(
              <ul key={`ul_${i}`} className="my-2 list-disc space-y-1.5 pl-5 marker:text-[var(--accent)]">
                {items.map((it, ii) => (
                  <li key={ii}>{renderInline(it)}</li>
                ))}
              </ul>
            );
            continue;
          }

          // Numbered list
          if (/^\d+\.\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
              items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
              i++;
            }
            blocks.push(
              <ol key={`ol_${i}`} className="my-2 list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-[var(--accent)]">
                {items.map((it, ii) => (
                  <li key={ii}>{renderInline(it)}</li>
                ))}
              </ol>
            );
            continue;
          }

          // Regular paragraph
          blocks.push(
            <p key={i} className="whitespace-pre-wrap">
              {renderInline(line)}
            </p>
          );
          i++;
        }

        return <React.Fragment key={idx}>{blocks}</React.Fragment>;
      })}

      {effectiveArtifact && onOpenArtifact && (
        <button
          type="button"
          onClick={() => onOpenArtifact(effectiveArtifact)}
          className="mt-3 flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-glass)] px-4 py-3 text-left transition hover:border-emerald-400/60 hover:bg-[var(--accent-soft)]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-[var(--accent)]">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--text-main)]">
                {effectiveArtifact.title}
              </div>
              <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                {effectiveArtifact.type} · Open in Liquid Studio
              </div>
            </div>
          </div>
          <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-[var(--accent)]">
            Open
          </span>
        </button>
      )}
    </div>
  );
}
