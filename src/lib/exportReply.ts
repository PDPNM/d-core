import JSZip from "jszip";

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "para"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "code"; text: string }
  | { kind: "table"; rows: string[][] };

export function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  const lines = markdown.replace(/\r/g, "").split("\n");
  let code: string[] | null = null;
  let table: string[][] | null = null;

  const closeTable = () => {
    if (table) blocks.push({ kind: "table", rows: table });
    table = null;
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeTable();
      if (code) {
        blocks.push({ kind: "code", text: code.join("\n") });
        code = null;
      } else code = [];
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const t = line.trim();
    if (t.startsWith("|") && t.endsWith("|")) {
      const cells = t.slice(1, -1).split(/(?<!\\)\|/).map((c) => clean(c.replace(/\\\|/g, "|").trim()));
      if (!cells.every((c) => /^:?-+:?$/.test(c))) (table ||= []).push(cells);
      continue;
    }
    closeTable();
    if (!t) continue;
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    const b = t.match(/^(?:[-*+]|\d+\.)\s+(.*)$/);
    if (h) blocks.push({ kind: "heading", level: Math.min(h[1].length, 3), text: clean(h[2]) });
    else if (b) blocks.push({ kind: "bullet", text: clean(b[1]) });
    else blocks.push({ kind: "para", text: clean(t) });
  }
  closeTable();
  if (code) blocks.push({ kind: "code", text: code.join("\n") });
  return blocks;
}

function clean(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 ($2)");
}

function esc(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function para(text: string, opts: { size?: number; bold?: boolean; mono?: boolean; indent?: boolean } = {}): string {
  const rPr =
    (opts.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : "") +
    (opts.bold ? "<w:b/>" : "") +
    `<w:sz w:val="${opts.size || 22}"/>`;
  const pPr = opts.indent ? '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>' : "";
  return `<w:p>${pPr}<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
}

export async function buildDocx(markdown: string): Promise<JSZip> {
  const body = parseBlocks(markdown)
    .map((b) => {
      if (b.kind === "heading") return para(b.text, { bold: true, size: 36 - (b.level - 1) * 6 });
      if (b.kind === "bullet") return para(`•  ${b.text}`, { indent: true });
      if (b.kind === "code") return b.text.split("\n").map((l) => para(l, { mono: true, size: 19 })).join("");
      if (b.kind === "table") {
        const cols = Math.max(...b.rows.map((r) => r.length));
        const border = ["top", "left", "bottom", "right", "insideH", "insideV"]
          .map((s) => `<w:${s} w:val="single" w:sz="4" w:color="808080"/>`)
          .join("");
        const rows = b.rows
          .map(
            (r, i) =>
              `<w:tr>${Array.from({ length: cols }, (_, c) => `<w:tc>${para(r[c] || "", { bold: i === 0 })}</w:tc>`).join("")}</w:tr>`
          )
          .join("");
        const grid = `<w:tblGrid>${`<w:gridCol w:w="${Math.floor(9000 / cols)}"/>`.repeat(cols)}</w:tblGrid>`;
        return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders></w:tblPr>${grid}${rows}</w:tbl>${para("")}`;
      }
      return para(b.text);
    })
    .join("");

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body || para("")}</w:body></w:document>`
  );
  return zip;
}

export function tableToCsv(markdown: string): string | null {
  const tables = parseBlocks(markdown).filter((b): b is Extract<Block, { kind: "table" }> => b.kind === "table");
  if (!tables.length) return null;
  const cell = (v: string) => {
    // Stop spreadsheet apps from running a cell as a formula.
    const safe = /^[=+\-@]/.test(v) && !/^[+-]?[\d.,]+%?$/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return tables.map((t) => t.rows.map((r) => r.map(cell).join(",")).join("\r\n")).join("\r\n\r\n");
}

export function buildPrintHtml(markdown: string, title: string): string {
  const body = parseBlocks(markdown)
    .map((b) => {
      if (b.kind === "heading") return `<h${b.level}>${esc(b.text)}</h${b.level}>`;
      if (b.kind === "bullet") return `<p style="margin-left:1.5em">• ${esc(b.text)}</p>`;
      if (b.kind === "code") return `<pre>${esc(b.text)}</pre>`;
      if (b.kind === "table")
        return `<table>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
      return `<p>${esc(b.text)}</p>`;
    })
    .join("");
  return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;line-height:1.5}pre{white-space:pre-wrap;background:#f3f4f6;padding:12px}table{border-collapse:collapse}td{border:1px solid #999;padding:4px 8px}</style>${body}`;
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDocx(markdown: string) {
  const zip = await buildDocx(markdown);
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  save(blob, `doom-${Date.now()}.docx`);
}

export function downloadCsv(csv: string) {
  save(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }), `doom-${Date.now()}.csv`);
}

/** Opens the print dialog, where the user picks "Save as PDF". Returns false if pop-ups are blocked. */
export function printAsPdf(markdown: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(buildPrintHtml(markdown, "DOOM reply"));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
  return true;
}
