"use client";

import React, { useEffect, useState } from "react";
import SyntaxCodeBlock from "./SyntaxCodeBlock";
import { normalizeMath } from "@/lib/mathText";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let katexLoader: Promise<any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadKatex(): Promise<any> {
  if (!katexLoader && typeof window !== "undefined") {
    // Bundled with the app: no third-party script runs on Leander's own page.
    katexLoader = import("katex").catch(() => null);
  }
  return katexLoader || Promise.resolve(null);
}

function MathSpan({ tex, display = false }: { tex: string; display?: boolean }) {
  const [html, setHtml] = useState<string>("");

  useEffect(() => {
    let active = true;
    loadKatex().then((mod) => {
      if (!active || !mod) return;
      const k = mod.default || mod;
      try {
        setHtml(k.renderToString(tex, { displayMode: display, throwOnError: false }));
      } catch {
        setHtml("");
      }
    });
    return () => {
      active = false;
    };
  }, [tex, display]);

  if (!html) {
    return (
      <code className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-xs">
        {tex}
      </code>
    );
  }
  if (display) {
    return (
      <div
        className="my-3 overflow-x-auto py-2 px-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-glass)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function renderInline(text: string): React.ReactNode[] {
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\$([^$\n]+)\$)/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;

  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];

    if (tok.startsWith("`")) {
      out.push(
        <code
          key={k++}
          className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[0.86em]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("**")) {
      out.push(
        <strong key={k++} className="font-semibold text-[var(--text-main)]">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith("*")) {
      out.push(<em key={k++} className="italic">{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith("[")) {
      out.push(
        <a
          key={k++}
          href={m[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent)] underline decoration-current/40 hover:decoration-current underline-offset-2"
        >
          {m[2]}
        </a>
      );
    } else if (tok.startsWith("$")) {
      out.push(<MathSpan key={k++} tex={m[4]} display={false} />);
    }

    last = m.index + tok.length;
  }

  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderMarkdownBlocks(segment: string, keyPrefix: string): React.ReactNode[] {
  const lines = normalizeMath(segment).split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let bIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i += 1; continue; }

    if (trimmed.startsWith("$$")) {
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2);
      if (firstRest.endsWith("$$") && firstRest.length > 2) {
        blocks.push(<MathSpan key={`${keyPrefix}-m-${bIdx++}`} tex={firstRest.slice(0, -2)} display />);
        i += 1;
        continue;
      }
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith("$$")) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const endLine = lines[i].trim().slice(0, -2);
        if (endLine) mathLines.push(endLine);
        i += 1;
      }
      blocks.push(<MathSpan key={`${keyPrefix}-m-${bIdx++}`} tex={mathLines.join("\n")} display />);
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`${keyPrefix}-hr-${bIdx++}`} className="my-4 border-[var(--border-glass)]" />);
      i += 1;
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      const cls =
        lvl === 1
          ? "text-xl font-display font-semibold mt-5 mb-2"
          : lvl === 2
          ? "text-lg font-display font-semibold mt-4 mb-2"
          : "text-base font-semibold mt-3 mb-1.5";
      blocks.push(
        <div key={`${keyPrefix}-h-${bIdx++}`} className={`${cls} text-[var(--text-main)]`}>
          {renderInline(hMatch[2])}
        </div>
      );
      i += 1;
      continue;
    }

    if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (row: string) =>
        row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

      const headers = parseRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div key={`${keyPrefix}-tbl-${bIdx++}`} className="my-3 overflow-x-auto rounded-xl border border-[var(--border-glass)]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-[var(--accent-soft)] border-b border-[var(--border-glass)]">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3.5 py-2 font-semibold text-[var(--text-main)]">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b last:border-b-0 border-[var(--border-glass)]">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3.5 py-2 text-[var(--text-muted)]">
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

    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={`${keyPrefix}-q-${bIdx++}`} className="my-3 pl-3.5 py-1 border-l-2 border-[var(--accent)] text-[var(--text-muted)] italic">
          {renderInline(qLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`${keyPrefix}-ul-${bIdx++}`} className="my-2.5 pl-5 list-disc space-y-1.5">
          {items.map((it, ii) => (
            <li key={ii} className="leading-relaxed">{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      // Keep the model's numbering when a list is split by maths or paragraphs.
      const first = parseInt(trimmed, 10);
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`${keyPrefix}-ol-${bIdx++}`} start={first} className="my-2.5 pl-5 list-decimal space-y-1.5">
          {items.map((it, ii) => (
            <li key={ii} className="leading-relaxed">{renderInline(it)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|[-*•]\s|\d+\.\s|>|\$\$|[-*_]{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p key={`${keyPrefix}-p-${bIdx++}`} className="my-2 leading-7 whitespace-pre-wrap">
        {renderInline(paraLines.join("\n"))}
      </p>
    );
  }

  return blocks;
}

function RichMessageBodyInner({ content }: { content: string }) {
  const sanitized = content.replace(
    /<(?:forge_artifact|forge|doom_artifact)[^>]*>[\s\S]*?(?:<\/(?:forge_artifact|forge|doom_artifact)>|$)/gi,
    "\n> *Building live deliverable in Leander Studio...*\n"
  );
  const parts = sanitized.split(/(```[a-zA-Z0-9_-]*\n[\s\S]*?```)/g);

  return (
    <div className="text-[15px] text-[var(--text-main)] break-words">
      {parts.map((part, idx) => {
        const fence = part.match(/^```([a-zA-Z0-9_-]*)\n([\s\S]*?)```$/);
        if (fence) {
          return <SyntaxCodeBlock key={`code-${idx}`} language={fence[1] || "code"} code={fence[2]} />;
        }
        return <React.Fragment key={`md-${idx}`}>{renderMarkdownBlocks(part, `seg-${idx}`)}</React.Fragment>;
      })}
    </div>
  );
}

const RichMessageBody = React.memo(RichMessageBodyInner);
export default RichMessageBody;
