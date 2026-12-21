"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Minimize2,
  Moon,
  Printer,
  Sun,
  X,
} from "lucide-react";
import { SyntaxCodeBlock } from "./SyntaxCodeBlock";
import type { ArtifactItem } from "@/lib/types";

function buildSrcDoc(artifact: ArtifactItem, canvasLight: boolean): string {
  const bg = canvasLight ? "#ffffff" : "#0b110f";
  const fg = canvasLight ? "#0f172a" : "#ecfdf5";

  if (artifact.type === "html") {
    return artifact.content;
  }

  if (artifact.type === "svg") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:${bg};padding:24px;box-sizing:border-box;}
      svg{max-width:100%;max-height:90vh;height:auto;}
    </style></head><body>${artifact.content}</body></html>`;
  }

  if (artifact.type === "mermaid") {
    const safeMermaid = artifact.content.replace(/<\/script>/gi, "<\\/script>");
    return `<!doctype html><html><head><meta charset="utf-8">
      <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>
      <style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:${bg};color:${fg};padding:24px;font-family:sans-serif;}</style>
    </head><body>
      <div class="mermaid">${safeMermaid}</div>
      <script>mermaid.initialize({startOnLoad:true,theme:"${canvasLight ? "default" : "dark"}"});</script>
    </body></html>`;
  }

  if (artifact.type === "react") {
    const cleaned = artifact.content
      .replace(/import\s+[\s\S]*?from\s+["'][^"']+["'];?/g, "")
      .replace(/export\s+default\s+function\s+(\w+)/g, "function $1")
      .replace(/export\s+default\s+/g, "const __DefaultExport__ = ");
    const fnMatch = artifact.content.match(/export\s+default\s+function\s+(\w+)/);
    const mountTarget = fnMatch ? fnMatch[1] : "(typeof App !== 'undefined' ? App : __DefaultExport__)";

    return `<!doctype html><html><head><meta charset="utf-8">
      <script src="https://cdn.tailwindcss.com"></script>
      <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
      <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
      <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
      <style>body{margin:0;background:${bg};color:${fg};font-family:Inter,sans-serif;}</style>
    </head><body>
      <div id="root"></div>
      <script type="text/babel">
        const { useState, useEffect, useMemo, useRef, useCallback } = React;
        ${cleaned}
        try {
          const Comp = ${mountTarget};
          ReactDOM.createRoot(document.getElementById("root")).render(<Comp />);
        } catch (e) {
          document.getElementById("root").innerHTML = '<pre style="padding:16px;color:#f87171">' + String(e) + '</pre>';
        }
      </script>
    </body></html>`;
  }

  return "";
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ArtifactPreview({
  artifacts,
  activeId,
  onSelect,
  onClose,
}: {
  artifacts: ArtifactItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [canvasLight, setCanvasLight] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  const current = useMemo(
    () => artifacts.find((a) => a.id === activeId) || artifacts[artifacts.length - 1] || null,
    [artifacts, activeId]
  );

  if (!current) return null;

  const isIframeType = ["html", "react", "svg", "mermaid"].includes(current.type);
  const srcDoc = isIframeType ? buildSrcDoc(current, canvasLight) : "";

  const csvRows =
    current.type === "csv"
      ? current.content
          .trim()
          .split("\n")
          .map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")))
      : [];

  const slug = current.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "doom-artifact";

  const openInNewTab = () => {
    const html = isIframeType
      ? srcDoc
      : `<!doctype html><html><head><title>${current.title}</title></head><body style="font-family:sans-serif;padding:32px;max-width:860px;margin:auto;white-space:pre-wrap;">${current.content}</body></html>`;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className={`${
        fullscreen
          ? "fixed inset-3 z-50"
          : "relative h-full w-full"
      } glass-strong flex flex-col overflow-hidden rounded-3xl shadow-2xl`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-glass)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              {current.type}
            </span>
            <h3 className="truncate text-sm font-semibold text-[var(--text-main)]">{current.title}</h3>
          </div>
          {artifacts.length > 1 && (
            <div className="mt-1.5 flex items-center gap-1 overflow-x-auto">
              {artifacts.map((art, idx) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => onSelect(art.id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] transition ${
                    art.id === current.id
                      ? "bg-emerald-500/20 font-medium text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:bg-emerald-500/10"
                  }`}
                >
                  v{idx + 1}: {art.title.slice(0, 18)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab("preview")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                tab === "preview"
                  ? "bg-emerald-500/20 font-medium text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setTab("code")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                tab === "code"
                  ? "bg-emerald-500/20 font-medium text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" /> Code
            </button>
          </div>

          {isIframeType && (
            <button
              type="button"
              title="Toggle Canvas Light/Dark"
              onClick={() => setCanvasLight((v) => !v)}
              className="rounded-xl border border-[var(--border-glass)] p-2 text-[var(--text-muted)] transition hover:text-[var(--text-main)]"
            >
              {canvasLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            title="Copy Code"
            onClick={() => {
              navigator.clipboard.writeText(current.content);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="rounded-xl border border-[var(--border-glass)] p-2 text-[var(--text-muted)] transition hover:text-[var(--text-main)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title="Open in New Tab"
            onClick={openInNewTab}
            className="rounded-xl border border-[var(--border-glass)] p-2 text-[var(--text-muted)] transition hover:text-[var(--text-main)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={fullscreen ? "Exit Fullscreen" : "Expand"}
            onClick={() => setFullscreen((v) => !v)}
            className="rounded-xl border border-[var(--border-glass)] p-2 text-[var(--text-muted)] transition hover:text-[var(--text-main)]"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title="Close Studio"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-glass)] p-2 text-[var(--text-muted)] transition hover:text-rose-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto p-3">
        {tab === "code" ? (
          <SyntaxCodeBlock language={current.language || current.type} code={current.content} compact />
        ) : isIframeType ? (
          <iframe
            title={current.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-forms allow-modals"
            className="h-full min-h-[420px] w-full rounded-2xl border border-[var(--border-glass)] bg-white"
          />
        ) : current.type === "csv" && csvRows.length > 0 ? (
          <div className="overflow-auto rounded-2xl border border-[var(--border-glass)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[var(--accent-soft)]">
                  {csvRows[0].map((h, i) => (
                    <th key={i} className="border-b border-[var(--border-glass)] px-3 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csvRows.slice(1).map((row, ri) => (
                  <tr key={ri} className="border-b border-[var(--border-glass)] last:border-0">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-5 text-sm leading-7 whitespace-pre-wrap">
            {current.content}
          </div>
        )}
      </div>

      {/* Export Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-glass)] px-4 py-2.5 text-[11px]">
        <span className="text-[var(--text-muted)]">Liquid Studio Export</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => downloadBlob(`${slug}.html`, isIframeType ? srcDoc : current.content, "text/html")}
            className="flex items-center gap-1 rounded-lg border border-[var(--border-glass)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
          >
            <Download className="h-3 w-3" /> .HTML
          </button>
          <button
            type="button"
            onClick={() =>
              downloadBlob(
                `${slug}.doc`,
                `<html><head><meta charset="utf-8"></head><body><pre style="font-family:Calibri,sans-serif;white-space:pre-wrap">${current.content}</pre></body></html>`,
                "application/msword"
              )
            }
            className="flex items-center gap-1 rounded-lg border border-[var(--border-glass)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
          >
            <FileText className="h-3 w-3" /> .DOC
          </button>
          {current.type === "csv" && (
            <button
              type="button"
              onClick={() => downloadBlob(`${slug}.csv`, current.content, "text/csv")}
              className="flex items-center gap-1 rounded-lg border border-[var(--border-glass)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
            >
              <FileSpreadsheet className="h-3 w-3" /> .CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadBlob(`${slug}.md`, current.content, "text/markdown")}
            className="flex items-center gap-1 rounded-lg border border-[var(--border-glass)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
          >
            <Download className="h-3 w-3" /> .MD
          </button>
          <button
            type="button"
            onClick={() => {
              const win = window.open("", "_blank");
              if (win) {
                win.document.write(
                  isIframeType
                    ? srcDoc
                    : `<html><body style="font-family:Georgia,serif;padding:32px;white-space:pre-wrap">${current.content}</body></html>`
                );
                win.document.close();
                win.focus();
                setTimeout(() => win.print(), 300);
              }
            }}
            className="flex items-center gap-1 rounded-lg border border-[var(--border-glass)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--accent-soft)]"
          >
            <Printer className="h-3 w-3" /> PDF
          </button>
        </div>
      </div>
    </div>
  );
}
