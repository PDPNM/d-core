"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "switch", "case",
  "break", "continue", "class", "extends", "new", "import", "export", "from", "default", "async",
  "await", "try", "catch", "finally", "throw", "interface", "type", "enum", "public", "private",
  "protected", "static", "void", "null", "undefined", "true", "false", "def", "lambda", "pass",
  "with", "as", "in", "not", "and", "or", "elif", "None", "True", "False", "yield", "struct",
  "include", "using", "namespace", "int", "float", "double", "char", "bool", "string", "auto",
  "SELECT", "FROM", "WHERE", "INSERT", "UPDATE", "DELETE", "CREATE", "TABLE", "JOIN", "GROUP",
  "ORDER", "BY", "LIMIT", "VALUES", "INTO", "fn", "mut", "pub", "match", "impl", "package", "go",
]);

function highlightLine(line: string): React.ReactNode[] {
  const tokenRegex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(<React.Fragment key={key++}>{line.slice(lastIdx, match.index)}</React.Fragment>);
    }
    const tok = match[0];
    if (tok.startsWith("//") || (tok.startsWith("#") && !tok.startsWith("#include"))) {
      nodes.push(
        <span key={key++} className="italic text-[#7A8490]">
          {tok}
        </span>
      );
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      nodes.push(
        <span key={key++} className="text-[#86EFAC]">
          {tok}
        </span>
      );
    } else if (/^\d/.test(tok)) {
      nodes.push(
        <span key={key++} className="text-[#FDBA74]">
          {tok}
        </span>
      );
    } else if (KEYWORDS.has(tok) || KEYWORDS.has(tok.toUpperCase())) {
      nodes.push(
        <span key={key++} className="font-medium text-[#F29C7E]">
          {tok}
        </span>
      );
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      nodes.push(
        <span key={key++} className="text-[#93C5FD]">
          {tok}
        </span>
      );
    } else {
      nodes.push(<React.Fragment key={key++}>{tok}</React.Fragment>);
    }
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < line.length) {
    nodes.push(<React.Fragment key={key++}>{line.slice(lastIdx)}</React.Fragment>);
  }
  return nodes;
}

const FOLD_THRESHOLD = 22;
const FOLD_PREVIEW_LINES = 16;

export function SyntaxCodeBlock({
  language,
  code,
  compact = false,
}: {
  language?: string;
  code: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const lines = code.replace(/\n$/, "").split("\n");
  const isFoldable = !compact && lines.length > FOLD_THRESHOLD;
  const visibleLines = isFoldable && !expanded ? lines.slice(0, FOLD_PREVIEW_LINES) : lines;

  return (
    <div
      className={`${
        compact ? "" : "my-3"
      } overflow-hidden rounded-xl border border-[#333331] bg-[#161615] text-[#ECEBE4] shadow-sm`}
    >
      <div className="flex items-center justify-between border-b border-[#2C2C2A] bg-[#1E1E1D] px-3.5 py-2 text-[11px] text-[#A3A19B]">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold uppercase tracking-wider text-[#E58667]">
            {language || "code"}
          </span>
          <span className="text-[10px] opacity-65">{lines.length} lines</span>
        </div>
        <div className="flex items-center gap-1.5">
          {isFoldable && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[#C9C6BE] transition hover:bg-white/10 hover:text-white"
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>{expanded ? "Collapse" : "Expand"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
            className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[#D8D6CF] transition hover:bg-white/10 hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      <div className="relative overflow-x-auto p-3.5 font-mono text-xs leading-relaxed">
        {visibleLines.map((line, i) => (
          <div key={i} className="flex">
            <span className="mr-4 inline-block w-7 shrink-0 select-none text-right text-[11px] text-[#5C5B57]">
              {i + 1}
            </span>
            <span className="whitespace-pre">{highlightLine(line)}</span>
          </div>
        ))}

        {isFoldable && !expanded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#161615] to-transparent" />
        )}
      </div>

      {isFoldable && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-[#2C2C2A] bg-[#1C1C1B] py-1.5 text-[11px] font-medium text-[#C9C6BE] transition hover:bg-[#242422] hover:text-white"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Collapse code
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Show remaining {lines.length - FOLD_PREVIEW_LINES} lines
            </>
          )}
        </button>
      )}
    </div>
  );
}
