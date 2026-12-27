import JSZip from "jszip";

export const OFFICE_EXT = /\.(docx|xlsx|pptx)$/i;

const MAX_CHARS = 120000;
const MAX_PART_BYTES = 8_000_000;

function decodeXml(s: string): string {
  return s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (whole, e: string) => {
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    if (e === "amp") return "&";
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

async function readPart(zip: JSZip, path: string): Promise<string> {
  const entry = zip.file(path);
  if (!entry) return "";
  // Skip absurdly large parts so a crafted file cannot freeze the tab.
  const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (size && size > MAX_PART_BYTES) return "";
  return entry.async("string");
}

function byNumber(a: string, b: string): number {
  return Number(a.match(/(\d+)\.xml$/)?.[1] || 0) - Number(b.match(/(\d+)\.xml$/)?.[1] || 0);
}

function textRuns(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  return Array.from(xml.matchAll(re), (m) => decodeXml(m[1])).join("");
}

export async function extractOfficeText(data: ArrayBuffer | Uint8Array, name: string): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(data);
    const lower = name.toLowerCase();
    let out = "";

    if (lower.endsWith(".docx")) {
      const xml = await readPart(zip, "word/document.xml");
      out = xml
        .split("</w:p>")
        .map((p) => textRuns(p.replace(/<w:tab\/>/g, "<w:t>\t</w:t>"), "w:t"))
        .filter(Boolean)
        .join("\n");
    } else if (lower.endsWith(".pptx")) {
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort(byNumber);
      for (let i = 0; i < slides.length && out.length < MAX_CHARS; i++) {
        const xml = await readPart(zip, slides[i]);
        const lines = xml.split("</a:p>").map((p) => textRuns(p, "a:t")).filter(Boolean);
        out += `[Slide ${i + 1}]\n${lines.join("\n")}\n\n`;
      }
    } else {
      const sharedXml = await readPart(zip, "xl/sharedStrings.xml");
      const shared = Array.from(sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => textRuns(m[1], "t"));
      const sheets = Object.keys(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort(byNumber);
      for (let i = 0; i < sheets.length && out.length < MAX_CHARS; i++) {
        const xml = await readPart(zip, sheets[i]);
        out += `[Sheet ${i + 1}]\n`;
        for (const row of Array.from(xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g))) {
          const cells: string[] = [];
          for (const c of Array.from(row[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))) {
            const attrs = c[1];
            const body = c[2] || "";
            const ref = attrs.match(/r="([A-Z]+)\d+"/)?.[1] || "";
            const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] || "";
            let value = decodeXml(v);
            if (/t="s"/.test(attrs)) value = shared[Number(v)] || "";
            else if (/t="inlineStr"/.test(attrs)) value = textRuns(body, "t");
            if (value) cells.push(ref ? `${ref}: ${value}` : value);
          }
          if (cells.length) out += cells.join(" | ") + "\n";
        }
        out += "\n";
      }
    }

    return out.trim().slice(0, MAX_CHARS) || `[${name}: no readable text found]`;
  } catch {
    return `[${name}: could not read this file. It may be damaged or password protected.]`;
  }
}
