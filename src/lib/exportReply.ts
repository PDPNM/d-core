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
  w.document.write(buildPrintHtml(markdown, "Leander reply"));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
  return true;
}

const OFFICE = "application/vnd.openxmlformats-officedocument";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (list: Array<[string, string]>) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`)
    .join("")}</Relationships>`;
const types = (parts: Array<[string, string]>) =>
  `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts
    .map(([name, type]) => `<Override PartName="${name}" ContentType="${OFFICE}.${type}+xml"/>`)
    .join("")}</Types>`;

/** Every table in the reply becomes its own sheet. Values are stored as text or numbers, never formulas. */
export function buildXlsx(markdown: string): JSZip | null {
  const tables = parseBlocks(markdown).filter((b): b is Extract<Block, { kind: "table" }> => b.kind === "table");
  if (!tables.length) return null;
  const zip = new JSZip();
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
  tables.forEach((t, n) => {
    const rows = t.rows
      .map((r, y) =>
        `<row r="${y + 1}">${r
          .map((v, x) => {
            const ref = `${col(x)}${y + 1}`;
            return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v)
              ? `<c r="${ref}"><v>${v}</v></c>`
              : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
          })
          .join("")}</row>`
      )
      .join("");
    zip.file(`xl/worksheets/sheet${n + 1}.xml`, `${XML}<worksheet xmlns="${ns}"><sheetData>${rows}</sheetData></worksheet>`);
  });
  zip.file("xl/workbook.xml", `${XML}<workbook xmlns="${ns}" xmlns:r="${REL}"><sheets>${tables.map((_, n) => `<sheet name="Table ${n + 1}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join("")}</sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", rels(tables.map((_, n) => ["worksheet", `worksheets/sheet${n + 1}.xml`])));
  zip.file("_rels/.rels", rels([["officeDocument", "xl/workbook.xml"]]));
  zip.file("[Content_Types].xml", types([["/xl/workbook.xml", "spreadsheetml.sheet.main"], ...tables.map((_, n): [string, string] => [`/xl/worksheets/sheet${n + 1}.xml`, "spreadsheetml.worksheet"])]));
  return zip;
}

/** One slide per heading; long sections continue on the next slide. */
export function buildPptx(markdown: string): JSZip {
  const slides: Array<{ title: string; lines: string[] }> = [];
  let current = { title: "Leander", lines: [] as string[] };
  const push = () => {
    for (let i = 0; i === 0 || i < current.lines.length; i += 8)
      if (current.lines.length || current.title !== "Leander") slides.push({ title: current.title, lines: current.lines.slice(i, i + 8) });
  };
  for (const b of parseBlocks(markdown)) {
    if (b.kind === "heading") {
      push();
      current = { title: b.text, lines: [] };
    } else if (b.kind === "table") current.lines.push(...b.rows.map((r) => r.join("  |  ")));
    else current.lines.push(...(b.text.match(/[\s\S]{1,180}(\s|$)|[\s\S]{1,180}/g) || []));
  }
  push();
  if (!slides.length) slides.push({ title: "Leander", lines: [] });

  const zip = new JSZip();
  const ns = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
  const tree = (shapes: string) => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld>`;
  const box = (id: number, y: number, h: number, size: number, lines: string[]) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="${y}"/><a:ext cx="8229600" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${(lines.length ? lines : [""]).map((l) => `<a:p><a:r><a:rPr lang="en-US" sz="${size}"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;

  slides.forEach((s, i) => {
    zip.file(`ppt/slides/slide${i + 1}.xml`, `${XML}<p:sld ${ns}>${tree(box(2, 300000, 900000, 3000, [s.title]) + box(3, 1350000, 3400000, 1600, s.lines))}</p:sld>`);
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels([["slideLayout", "../slideLayouts/slideLayout1.xml"]]));
  });
  zip.file("ppt/presentation.xml", `${XML}<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", rels([["slideMaster", "slideMasters/slideMaster1.xml"], ["theme", "theme/theme1.xml"], ...slides.map((_, i): [string, string] => ["slide", `slides/slide${i + 1}.xml`])]));
  zip.file("ppt/slideMasters/slideMaster1.xml", `${XML}<p:sldMaster ${ns}>${tree("")}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["slideLayout", "../slideLayouts/slideLayout1.xml"], ["theme", "../theme/theme1.xml"]]));
  zip.file("ppt/slideLayouts/slideLayout1.xml", `${XML}<p:sldLayout ${ns} type="blank">${tree("")}</p:sldLayout>`);
  zip.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["slideMaster", "../slideMasters/slideMaster1.xml"]]));
  const colors = ["dk1:000000", "lt1:FFFFFF", "dk2:0B1429", "lt2:EDF4FF", "accent1:2563EB", "accent2:38BDF8", "accent3:6366F1", "accent4:0EA5E9", "accent5:1D4ED8", "accent6:93C5FD", "hlink:2563EB", "folHlink:6366F1"]
    .map((c) => c.split(":"))
    .map(([n, v]) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`)
    .join("");
  const font = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  zip.file("ppt/theme/theme1.xml", `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Leander"><a:themeElements><a:clrScheme name="Leander">${colors}</a:clrScheme><a:fontScheme name="Leander"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Leander"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln>${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  zip.file("_rels/.rels", rels([["officeDocument", "ppt/presentation.xml"]]));
  zip.file("[Content_Types].xml", types([["/ppt/presentation.xml", "presentationml.presentation.main"], ["/ppt/slideMasters/slideMaster1.xml", "presentationml.slideMaster"], ["/ppt/slideLayouts/slideLayout1.xml", "presentationml.slideLayout"], ["/ppt/theme/theme1.xml", "theme"], ...slides.map((_, i): [string, string] => [`/ppt/slides/slide${i + 1}.xml`, "presentationml.slide"])]));
  return zip;
}

export async function downloadXlsx(markdown: string) {
  const zip = buildXlsx(markdown);
  if (zip) save(await zip.generateAsync({ type: "blob", mimeType: `${OFFICE}.spreadsheetml.sheet` }), `doom-${Date.now()}.xlsx`);
}

export async function downloadPptx(markdown: string) {
  const zip = buildPptx(markdown);
  save(await zip.generateAsync({ type: "blob", mimeType: `${OFFICE}.presentationml.presentation` }), `doom-${Date.now()}.pptx`);
}

/** A whole chat as one self-contained page. All text is escaped, so nothing in it can run. */
export function downloadChatPage(messages: Array<{ role: string; content: string }>) {
  const body = messages
    .filter((m) => m.content)
    .map((m) => `<h3>${m.role === "user" ? "You" : "Leander"}</h3><div>${esc(m.content)}</div>`)
    .join("");
  const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Leander chat</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 16px;line-height:1.5}div{white-space:pre-wrap}</style>${body}`;
  save(new Blob([page], { type: "text/html" }), `doom-chat-${Date.now()}.html`);
}
