"use client";

import React, { useState } from "react";
import { RichMessageBody } from "@/components/RichMessageBody";
import { SyntaxCodeBlock } from "@/components/SyntaxCodeBlock";
import type { ForgeArtifact, ThemeMode } from "@/lib/types";

function buildReactSrcDoc(rawCode: string, themeMode: ThemeMode): string {
  const bg = themeMode === "dark" ? "#1D1D1C" : "#FAF9F5";
  const fg = themeMode === "dark" ? "#ECEBE4" : "#1F1E1D";

  // Clean imports & normalize export default so Babel Standalone runs it reliably
  const cleaned = rawCode
    .replace(/^```(?:jsx|tsx|react|javascript|typescript)?\s*/i, "")
    .replace(/```\s*$/, "")
    .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, "")
    .replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/, "function App")
    .replace(/export\s+default\s+function\s*\(/, "function App(")
    .replace(/export\s+default\s+([A-Za-z0-9_]+)\s*;?/, "const App = $1;");

  const safeCode = cleaned.replace(/<\/script>/gi, "<\\/script>");

  return `<!DOCTYPE html>
<html class="${themeMode === "dark" ? "dark" : ""}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<script src="https://cdn.tailwindcss.com"></script>
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
<style>
  body { margin: 0; padding: 16px; background: ${bg}; color: ${fg}; font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif; }
  #err { color: #f87171; font-family: monospace; font-size: 12px; white-space: pre-wrap; padding: 16px; }
</style>
</head>
<body>
<div id="root"></div>
<div id="err"></div>
<script type="text/babel">
const { useState, useEffect, useMemo, useRef, useCallback } = React;
try {
${safeCode}
const TargetComponent = typeof App !== "undefined" ? App : () => <div className="p-4 text-sm">Export a default React component to preview.</div>;
ReactDOM.createRoot(document.getElementById("root")).render(<TargetComponent />);
} catch (e) {
  document.getElementById("err").textContent = "React Preview Error: " + (e?.message || String(e));
}
</script>
</body>
</html>`;
}

function buildMermaidSrcDoc(code: string, themeMode: ThemeMode): string {
  const cleaned = code
    .replace(/^```mermaid\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();

  const escaped = cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const bg = themeMode === "dark" ? "#1D1D1C" : "#FFFFFF";
  const fg = themeMode === "dark" ? "#ECEBE4" : "#1F1E1D";
  const mermaidTheme = themeMode === "dark" ? "dark" : "default";

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 24px; background: ${bg}; color: ${fg}; font-family: system-ui, sans-serif; display: flex; justify-content: center; align-items: flex-start; min-height: 100vh; box-sizing: border-box; }
  .mermaid { width: 100%; display: flex; justify-content: center; }
  svg { max-width: 100%; height: auto; }
</style>
<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
  mermaid.initialize({ startOnLoad: true, theme: "${mermaidTheme}", securityLevel: "loose" });
</script>
</head>
<body>
  <pre class="mermaid">${escaped}</pre>
</body>
</html>`;
}

export function buildStandaloneHtmlForNewTab(artifact: ForgeArtifact, themeMode: ThemeMode): string {
  if (artifact.type === "html") return artifact.content;
  if (artifact.type === "react") return buildReactSrcDoc(artifact.content, themeMode);
  if (artifact.type === "mermaid") return buildMermaidSrcDoc(artifact.content, themeMode);
  if (artifact.type === "svg") {
    const bg = themeMode === "dark" ? "#1D1D1C" : "#FAF9F5";
    return `<!DOCTYPE html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:${bg};padding:24px;box-sizing:border-box;">${artifact.content}</body></html>`;
  }
  const escaped = artifact.content.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!DOCTYPE html><html><head><title>${artifact.title}</title></head><body style="max-width:860px;margin:40px auto;padding:0 20px;font-family:system-ui,sans-serif;line-height:1.6;"><h1>${artifact.title}</h1><pre style="white-space:pre-wrap;background:#f4f3ee;padding:20px;border-radius:12px;">${escaped}</pre></body></html>`;
}

function CsvTablePreview({ content }: { content: string }) {
  const rows = content
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((r) => r.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "")));

  if (rows.length === 0) return null;
  const headers = rows[0];
  const body = rows.slice(1);

  return (
    <div className="overflow-x-auto p-4">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-main)]">
            {headers.map((h, i) => (
              <th key={i} className="px-3 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-main)]">
          {body.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-[var(--bg-elevated)]/50">
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SvgPreview({ svgContent }: { svgContent: string }) {
  const [checkerLight, setCheckerLight] = useState(false);
  const cleaned = svgContent
    .replace(/^```(?:svg|xml)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();

  const safeSrcDoc = `<!DOCTYPE html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:${
    checkerLight ? "#FAF9F5" : "#181817"
  };"><style>svg{max-width:100%;max-height:85vh;height:auto;}</style>${cleaned}</body></html>`;

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="flex items-center justify-end border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setCheckerLight(!checkerLight)}
          className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
        >
          Canvas: {checkerLight ? "Light" : "Dark"}
        </button>
      </div>
      <iframe
        title="SVG Preview"
        sandbox=""
        srcDoc={safeSrcDoc}
        className="w-full flex-1 border-0"
      />
    </div>
  );
}

export function ArtifactPreview({
  artifact,
  tab,
  themeMode,
}: {
  artifact: ForgeArtifact;
  tab: "preview" | "code";
  themeMode: ThemeMode;
}) {
  if (tab === "code" || artifact.type === "code") {
    return (
      <div className="p-3">
        <SyntaxCodeBlock
          compact
          language={artifact.language || artifact.type}
          code={artifact.content}
        />
      </div>
    );
  }

  if (artifact.type === "html") {
    return (
      <iframe
        title={artifact.title}
        sandbox="allow-scripts allow-forms"
        srcDoc={artifact.content}
        className="h-full w-full border-0 bg-white"
      />
    );
  }

  if (artifact.type === "react") {
    return (
      <iframe
        title={artifact.title}
        sandbox="allow-scripts allow-forms"
        srcDoc={buildReactSrcDoc(artifact.content, themeMode)}
        className="h-full w-full border-0"
      />
    );
  }

  if (artifact.type === "svg") {
    return <SvgPreview svgContent={artifact.content} />;
  }

  if (artifact.type === "mermaid") {
    return (
      <iframe
        title={artifact.title}
        sandbox="allow-scripts"
        srcDoc={buildMermaidSrcDoc(artifact.content, themeMode)}
        className="h-full w-full border-0"
      />
    );
  }

  if (artifact.type === "csv") {
    return <CsvTablePreview content={artifact.content} />;
  }

  return (
    <div className="p-5">
      <RichMessageBody content={artifact.content} />
    </div>
  );
}
