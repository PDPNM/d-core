"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type { ArtifactItem } from "@/lib/types";
import SyntaxCodeBlock from "./SyntaxCodeBlock";
import RichMessageBody from "./RichMessageBody";

interface ArtifactPreviewProps {
  artifact: ArtifactItem;
  artifacts: ArtifactItem[];
  onSelectArtifact: (id: string) => void;
  onUpdateArtifactCode: (id: string, newCode: string) => void;
  onClose?: () => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

const ERROR_WATCHDOG_SCRIPT = `<script>
(function(){
  function sendErr(msg){
    try { window.parent.postMessage({ type: "doom-forge-error", message: String(msg).slice(0, 600) }, "*"); } catch(e){}
  }
  window.addEventListener("error", function(e){
    sendErr((e.message || "Runtime error") + (e.lineno ? " (line " + e.lineno + ")" : ""));
  });
  window.addEventListener("unhandledrejection", function(e){
    sendErr("Unhandled Promise Rejection: " + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));
  });
  var origErr = console.error;
  console.error = function(){
    try {
      var joined = Array.prototype.slice.call(arguments).map(function(a){ return typeof a === "object" ? JSON.stringify(a) : String(a); }).join(" ");
      if (joined && !joined.includes("ReactDOM.render")) sendErr(joined);
    } catch(e){}
    if (origErr) origErr.apply(console, arguments);
  };
})();
</script>`;

function buildSandboxDocument(artifact: ArtifactItem): string {
  const { type, content } = artifact;
  if (type === "html") {
    if (/<head[^>]*>/i.test(content)) {
      return content.replace(/<head[^>]*>/i, (m) => `${m}\n${ERROR_WATCHDOG_SCRIPT}`);
    }
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>${ERROR_WATCHDOG_SCRIPT}</head><body>${content}</body></html>`;
  }
  if (type === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>${ERROR_WATCHDOG_SCRIPT}<style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#050811;overflow:auto;}svg{max-width:95%;max-height:95%;}</style></head><body>${content}</body></html>`;
  }
  if (type === "mermaid") {
    const safeGraph = content.replace(/<\/script>/gi, "<\\/script>");
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>${ERROR_WATCHDOG_SCRIPT}<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:24px;background:#050811;color:#edf4ff;display:flex;justify-content:center;font-family:system-ui,sans-serif;}</style></head><body><div class="mermaid">${safeGraph}</div><script>mermaid.initialize({ startOnLoad: true, theme: "dark" });</script></body></html>`;
  }
  if (type === "react") {
    const transformed = content
      .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
      .replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/, "function App")
      .replace(/export\s+default\s+/, "const App = ");

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${ERROR_WATCHDOG_SCRIPT}
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>body{margin:0;background:#050811;color:#edf4ff;font-family:system-ui,sans-serif;}</style>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel">
    const { useState, useEffect, useMemo, useRef, useCallback } = React;
    ${transformed}
    const rootEl = document.getElementById("root");
    if (typeof App !== "undefined") {
      ReactDOM.createRoot(rootEl).render(<App />);
    } else {
      throw new Error("React artifact must export a default component.");
    }
  </script>
</body>
</html>`;
  }
  return "";
}

function CsvTableView({ csv }: { csv: string }) {
  const rows = useMemo(() => {
    return csv
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
  }, [csv]);

  if (rows.length === 0) return <p className="p-4 text-sm text-[var(--text-muted)]">Empty CSV</p>;
  const headers = rows[0];
  const body = rows.slice(1);

  return (
    <div className="p-4 overflow-auto h-full">
      <table className="w-full text-sm text-left border-collapse border border-[var(--border-glass)] rounded-xl overflow-hidden">
        <thead>
          <tr className="bg-[var(--accent-soft)]">
            {headers.map((h, i) => (
              <th key={i} className="px-3 py-2 border-b border-[var(--border-glass)] font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, ri) => (
            <tr key={ri} className="border-b border-[var(--border-glass)] hover:bg-[var(--accent-soft)]">
              {headers.map((_, ci) => (
                <td key={ci} className="px-3 py-2 text-[var(--text-muted)]">{r[ci] || ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ArtifactPreview({
  artifact,
  artifacts,
  onSelectArtifact,
  onUpdateArtifactCode,
  onClose,
  getAuthHeaders,
}: ArtifactPreviewProps) {
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [copied, setCopied] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [healing, setHealing] = useState(false);

  const isIframeType =
    artifact.type === "html" ||
    artifact.type === "react" ||
    artifact.type === "svg" ||
    artifact.type === "mermaid";

  const srcDoc = useMemo(
    () => (isIframeType ? buildSandboxDocument(artifact) : ""),
    [artifact, isIframeType]
  );

  useEffect(() => {
    setRuntimeError(null);
  }, [artifact.id, artifact.content, reloadNonce]);

  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      // Only listen to our own sandboxed preview (its origin is "null").
      if (ev.origin !== "null") return;
      if (ev?.data?.type === "doom-forge-error" && typeof ev.data.message === "string") {
        setRuntimeError(ev.data.message);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: "html",
      react: "jsx",
      svg: "svg",
      mermaid: "mmd",
      csv: "csv",
      markdown: "md",
      code: artifact.language || "txt",
    };
    const ext = extMap[artifact.type] || "txt";
    const blob = new Blob([artifact.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenNewTab = () => {
    if (!srcDoc) return;
    // A blob page shares DOOM's origin, so generated code must stay inside a sandboxed frame
    // there too. Otherwise it could read the signed-in session from storage.
    const escaped = srcDoc.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const page = `<!DOCTYPE html><meta charset="utf-8"><title>DOOM Studio preview</title><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-scripts" srcdoc="${escaped}"></iframe>`;
    const blob = new Blob([page], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleAutoHeal = async () => {
    if (!runtimeError || healing) return;
    setHealing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/forge-heal", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          title: artifact.title,
          type: artifact.type,
          code: artifact.content,
          errorMessage: runtimeError,
        }),
      });
      const data = await res.json();
      if (res.ok && data.fixedCode) {
        onUpdateArtifactCode(artifact.id, data.fixedCode);
        setRuntimeError(null);
        setReloadNonce((n) => n + 1);
      } else {
        setRuntimeError(data.error || "Auto-Heal could not resolve this error.");
      }
    } catch {
      setRuntimeError("Network error while running Auto-Heal.");
    } finally {
      setHealing(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-glass-strong)] border-l border-[var(--border-glass)]">
      <div className="flex items-center justify-between gap-2 flex-wrap px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[var(--border-glass)]">
        <div className="min-w-0 flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)]">
            {artifact.type}
          </span>
          <h3 className="text-sm font-semibold truncate text-[var(--text-main)]">
            {artifact.title}
          </h3>
          {artifacts.length > 1 && (
            <select
              value={artifact.id}
              onChange={(e) => onSelectArtifact(e.target.value)}
              className="text-xs rounded-md bg-[var(--bg-elevated)] border border-[var(--border-glass)] px-1.5 py-0.5 text-[var(--text-muted)]"
            >
              {artifacts.map((a, idx) => (
                <option key={a.id} value={a.id} className="bg-[#081020]">
                  v{idx + 1} · {a.title.slice(0, 18)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex rounded-lg p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-glass)] mr-1">
            <button
              type="button"
              onClick={() => setTab("preview")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                tab === "preview"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setTab("code")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                tab === "code"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" /> Code
            </button>
          </div>

          {isIframeType && (
            <button type="button" onClick={() => setReloadNonce((n) => n + 1)} title="Reload Preview" className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)]">
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={handleCopy} title="Copy Code" className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)]">
            {copied ? <Check className="w-4 h-4 text-[var(--accent)]" /> : <Copy className="w-4 h-4" />}
          </button>
          <button type="button" onClick={handleDownload} title="Download File" className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)]">
            <Download className="w-4 h-4" />
          </button>
          {isIframeType && (
            <button type="button" onClick={handleOpenNewTab} title="Open in New Tab" className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)]">
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} title="Close Studio" className="p-1.5 rounded-lg hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {runtimeError && (
        <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 text-xs text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            <span className="truncate font-mono">{runtimeError}</span>
          </div>
          <button
            type="button"
            onClick={handleAutoHeal}
            disabled={healing}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--accent)] text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {healing ? "Healing..." : "Auto-Heal"}
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)]">
        {tab === "code" ? (
          <div className="h-full overflow-y-auto p-4">
            <SyntaxCodeBlock code={artifact.content} language={artifact.language || artifact.type} />
          </div>
        ) : isIframeType ? (
          <iframe
            key={`${artifact.id}-${reloadNonce}`}
            title={artifact.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            className="w-full h-full border-0 bg-[#050811]"
          />
        ) : artifact.type === "csv" ? (
          <CsvTableView csv={artifact.content} />
        ) : artifact.type === "markdown" ? (
          <div className="h-full overflow-y-auto p-6">
            <RichMessageBody content={artifact.content} />
          </div>
        ) : (
          <div className="h-full overflow-y-auto p-4">
            <SyntaxCodeBlock code={artifact.content} language={artifact.language || "code"} />
          </div>
        )}
      </div>
    </div>
  );
}
