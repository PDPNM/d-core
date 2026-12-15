"use client";

import React, { useEffect, useState } from "react";
import { SyntaxCodeBlock } from "@/components/SyntaxCodeBlock";

// Lazy-load KaTeX CSS & JS once on client when math delimiters appear
let katexPromise: Promise<unknown> | null = null;

function ensureKatexLoaded(): Promise<unknown> {
  if (typeof window === "undefined") return Promise.resolve(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((window as any).katex) return Promise.resolve((window as any).katex);
  if (katexPromise) return katexPromise;

  katexPromise = new Promise((resolve) => {
    if (!document.getElementById("virus-katex-css")) {
      const link = document.createElement("link");
      link.id = "virus-katex-css";
      link.rel = "stylesheet";
      link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
      document.head.appendChild(link);
    }
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
    script.async = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    script.onload = () => resolve((window as any).katex || null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return katexPromise;
}

function MathSpan({ tex, display = false }: { tex: string; display?: boolean }) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    ensureKatexLoaded().then((katex) => {
      if (!active || !katex) return;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rendered = (katex as any).renderToString(tex, {
          displayMode: display,
          throwOnError: false,
          strict: false,
        });
        setHtml(rendered);
      } catch {
        setHtml(null);
      }
    });
    return () => {
      active = false;
    };
  }, [tex, display]);

  if (html) {
    if (display) {
      return (
        <div
          className="my-3 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-center"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
    return <span className="inline-block align-baseline" dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return display ? (
    <div className="my-2 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-center font-mono text-xs">
      {tex}
    </div>
  ) : (
    <code className="rounded bg-[var(--bg-elevated)] px-1 py-0.5 font-mono text-xs">{tex}</code>
  );
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  // Supports `code`, **bold**, *italic*, [label](url), and $inline math$
  const tokens = text.split(
    /(`[^`]+`|\$\$[^$]+\$\$|\$[^$\n]+?\$|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g
  );

  return tokens.map((tok, i) => {
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[12.5px] text-[var(--text-main)]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("$$") && tok.endsWith("$$") && tok.length > 4) {
      return <MathSpan key={i} tex={tok.slice(2, -2).trim()} display />;
    }
    if (tok.startsWith("$") && tok.endsWith("$") && tok.length > 2 && !/^\$\d/.test(tok)) {
      return <MathSpan key={i} tex={tok.slice(1, -1).trim()} />;
    }
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[var(--text-main)]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[#D97757] underline underline-offset-2 hover:opacity-85"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function MarkdownBlocks({ segment }: { segment: string }) {
  const lines = segment.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Multi-line display math $$ ... $$
    if (trimmed === "$$" || (trimmed.startsWith("$$") && !trimmed.endsWith("$$"))) {
      const mathLines: string[] = [];
      if (trimmed.length > 2) mathLines.push(trimmed.slice(2));
      i++;
      while (i < lines.length && !lines[i].trim().endsWith("$$")) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const endLine = lines[i].trim();
        if (endLine.length > 2) mathLines.push(endLine.slice(0, -2));
        i++;
      }
      elements.push(<MathSpan key={`math-${i}`} tex={mathLines.join("\n").trim()} display />);
      continue;
    }

    // Single-line display math $$...$$
    if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length > 4) {
      elements.push(<MathSpan key={`math1-${i}`} tex={trimmed.slice(2, -2).trim()} display />);
      i++;
      continue;
    }

    // Markdown table detection: header line + separator line
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      elements.push(
        <div
          key={`tbl-${i}`}
          className="my-3 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]"
        >
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-elevated)]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3.5 py-2 font-semibold text-[var(--text-main)]">
                    {renderInlineFormatting(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[var(--bg-elevated)]/40">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2 text-[var(--text-main)]">
                      {renderInlineFormatting(row[cIdx] || "")}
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

    if (!trimmed) {
      elements.push(<div key={`sp-${i}`} className="h-1" />);
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="my-3 border-[var(--border-subtle)]" />);
      i++;
      continue;
    }
    if (trimmed.startsWith("### ")) {
      elements.push(
        <h4 key={`h4-${i}`} className="pt-2 text-sm font-semibold text-[var(--text-main)]">
          {renderInlineFormatting(trimmed.slice(4))}
        </h4>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith("## ")) {
      elements.push(
        <h3 key={`h3-${i}`} className="pt-2 text-base font-semibold text-[var(--text-main)]">
          {renderInlineFormatting(trimmed.slice(3))}
        </h3>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith("# ")) {
      elements.push(
        <h2 key={`h2-${i}`} className="pt-2 text-lg font-semibold text-[var(--text-main)]">
          {renderInlineFormatting(trimmed.slice(2))}
        </h2>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith("> ")) {
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-[var(--border-strong)] py-1 pl-3.5 text-[13.5px] text-[var(--text-muted)]"
        >
          {renderInlineFormatting(trimmed.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      elements.push(
        <div key={`ul-${i}`} className="flex items-start gap-2.5 pl-1">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
          <div className="min-w-0 flex-1">
            {renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ""))}
          </div>
        </div>
      );
      i++;
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      const num = trimmed.match(/^(\d+\.)/)?.[1] || "1.";
      elements.push(
        <div key={`ol-${i}`} className="flex items-start gap-2.5 pl-1">
          <span className="shrink-0 font-mono text-xs font-medium text-[var(--text-muted)]">
            {num}
          </span>
          <div className="min-w-0 flex-1">
            {renderInlineFormatting(trimmed.replace(/^\d+\.\s+/, ""))}
          </div>
        </div>
      );
      i++;
      continue;
    }

    elements.push(<p key={`p-${i}`}>{renderInlineFormatting(rawLine)}</p>);
    i++;
  }

  return <div className="space-y-2">{elements}</div>;
}

export function RichMessageBody({ content }: { content: string }) {
  const hasOpenForge = content.includes("<forge") && !content.includes("</forge>");
  const displayContent = hasOpenForge
    ? `${content.slice(0, content.indexOf("<forge")).trim()}\n\n> Generating Artifact in the side panel...`
    : content;

  const segments = displayContent.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-[15px] leading-[1.7] text-[var(--text-main)]">
      {segments.map((segment, idx) => {
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
          return <SyntaxCodeBlock key={idx} language={lang} code={code} />;
        }
        return <MarkdownBlocks key={idx} segment={segment} />;
      })}
    </div>
  );
}
