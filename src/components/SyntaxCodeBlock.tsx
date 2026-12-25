"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";

interface SyntaxCodeBlockProps {
  code: string;
  language?: string;
}

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "switch",
  "case", "break", "continue", "import", "export", "from", "default", "async", "await",
  "try", "catch", "finally", "throw", "new", "class", "extends", "interface", "type",
  "true", "false", "null", "undefined", "def", "lambda", "with", "as", "in", "not",
  "and", "or", "pass", "yield", "SELECT", "FROM", "WHERE", "INSERT", "UPDATE", "DELETE",
  "CREATE", "TABLE", "INDEX", "JOIN", "ON", "ORDER", "BY", "LIMIT", "public", "private",
  "static", "void", "int", "float", "string", "boolean", "number", "struct", "enum",
]);

function highlightLine(line: string): React.ReactNode[] {
  const tokenRegex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = "";
    if (token.startsWith("//") || token.startsWith("#")) {
      cls = "text-emerald-400/50 italic";
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      cls = "text-amber-300";
    } else if (/^\d/.test(token)) {
      cls = "text-sky-300";
    } else if (KEYWORDS.has(token) || KEYWORDS.has(token.toUpperCase())) {
      cls = "text-[var(--accent)] font-medium";
    }

    if (cls) {
      nodes.push(
        <span key={idx++} className={cls}>
          {token}
        </span>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export default function SyntaxCodeBlock({ code, language = "text" }: SyntaxCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  const isLong = lines.length > 28;
  const [collapsed, setCollapsed] = useState(isLong);

  const visibleLines = collapsed ? lines.slice(0, 18) : lines;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-[var(--border-glass)] bg-[#0b100e] text-[#e2efe8]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-[#101815] text-xs">
        <span className="font-mono uppercase tracking-wider text-[var(--accent)]">
          {language || "code"} · {lines.length} lines
        </span>
        <div className="flex items-center gap-2">
          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-white/80 transition"
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              {collapsed ? `Expand (${lines.length - 18} more)` : "Collapse"}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-white/90 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <pre className="m-0">
          <code>
            {visibleLines.map((line, i) => (
              <div key={i} className="table-row">
                <span className="table-cell pr-4 text-right select-none text-white/25 text-xs">
                  {i + 1}
                </span>
                <span className="table-cell whitespace-pre">{highlightLine(line)}</span>
              </div>
            ))}
          </code>
        </pre>
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="mt-2 w-full py-1.5 text-xs rounded-lg bg-[var(--accent-soft)] hover:brightness-110 text-[var(--accent)] border border-[var(--border-strong)] transition"
          >
            Show all {lines.length} lines
          </button>
        )}
      </div>
    </div>
  );
}
