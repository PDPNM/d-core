export interface ExtractedPdfResult {
  text: string;
  pageCount: number;
  warning?: string;
}

export async function extractTextFromPdfFile(file: File): Promise<ExtractedPdfResult> {
  const arrayBuffer = await file.arrayBuffer();

  try {
    const pdfjsUrl = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfjs: any = await Function("u", "return import(u)")(pdfjsUrl);
    pdfjs.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";

    const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise;
    const totalPages: number = doc.numPages || 0;
    const maxPages = Math.min(totalPages, 60);
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((item: any) => (typeof item.str === "string" ? item.str : ""))
        .filter(Boolean);
      const pageText = strings.join(" ").trim();
      if (pageText) {
        pages.push(`--- Page ${pageNum} ---\n${pageText}`);
      }
    }

    const joined = pages.join("\n\n").trim();
    if (joined.length >= 20) {
      return {
        text: joined.slice(0, 120000),
        pageCount: totalPages,
        warning:
          totalPages > maxPages
            ? `Extracted first ${maxPages} of ${totalPages} pages.`
            : undefined,
      };
    }

    return {
      text: `[PDF uploaded: ${file.name} (${totalPages} pages) — No selectable text found. This appears to be a scanned image PDF. Take screenshots of key pages and paste them with Ctrl+V for vision reading.]`,
      pageCount: totalPages,
      warning: "Scanned PDF detected (no selectable text). Paste page screenshots with Ctrl+V for vision OCR.",
    };
  } catch {
    const raw = new TextDecoder("latin1").decode(arrayBuffer);
    const readable = raw.match(/[A-Za-z0-9 ,.;:()\-_/'"%$₹?!]{14,}/g) || [];
    const fallback = readable
      .filter((chunk) => !/^(obj|endobj|stream|endstream|xref|trailer)/i.test(chunk.trim()))
      .slice(0, 350)
      .join("\n");

    if (fallback.length >= 25) {
      return { text: fallback, pageCount: 1 };
    }
    return {
      text: `[PDF uploaded: ${file.name} — Could not extract text automatically. If scanned, paste page screenshots with Ctrl+V.]`,
      pageCount: 0,
      warning: "Could not read selectable text from this PDF.",
    };
  }
}

export async function resizeImageToDataUrl(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
