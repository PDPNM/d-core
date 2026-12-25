export interface ExtractedPdfResult {
  text: string;
  pages: number;
  warning?: string;
}

export async function extractTextFromPdfFile(file: File): Promise<ExtractedPdfResult> {
  const arrayBuffer = await file.arrayBuffer();

  try {
    const pdfjsUrl = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfjs: any = await Function("u", "return import(u)")(pdfjsUrl);
    if (pdfjs?.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";
    }

    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;
    const totalPages = Math.min(pdf.numPages || 0, 80);
    const pageTexts: string[] = [];

    for (let i = 1; i <= totalPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const line = (content.items || [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((item: any) => (typeof item.str === "string" ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (line) {
        pageTexts.push(`[Page ${i}]\n${line}`);
      }
    }

    const combined = pageTexts.join("\n\n").slice(0, 120000);
    if (combined.length > 20) {
      return {
        text: combined,
        pages: totalPages,
        warning:
          pdf.numPages > 80
            ? `Extracted first 80 of ${pdf.numPages} pages to keep responses fast.`
            : undefined,
      };
    }

    return {
      text: `[PDF attached: ${file.name} (${totalPages} pages). No selectable text found — may be scanned images.]`,
      pages: totalPages,
      warning: "This PDF appears scanned. Take a screenshot of a page and paste it for Vision OCR.",
    };
  } catch {
    const raw = new TextDecoder("latin1").decode(arrayBuffer);
    const matches = raw.match(/\(([^()\\]{3,200})\)/g) || [];
    const text = matches
      .map((m) => m.slice(1, -1))
      .filter((c) => !/^(obj|endobj|stream|endstream|xref|trailer)/i.test(c.trim()))
      .join(" ")
      .replace(/\s+/g, " ")
      .slice(0, 60000);

    return {
      text: text || `[PDF attached: ${file.name}]`,
      pages: 1,
      warning: text ? undefined : "Could not load PDF parser; limited text extracted.",
    };
  }
}

export async function resizeImageToDataUrl(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.84));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
