export async function extractTextFromPdfFile(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();

  try {
    // Load pdf.js cleanly on-demand in browser via CDN so Vercel server bundle stays tiny
    const pdfjsUrl = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfjs: any = await (Function("u", "return import(u)")(pdfjsUrl));
    pdfjs.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";

    const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise;
    const maxPages = Math.min(doc.numPages, 40);
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((item: any) => (typeof item.str === "string" ? item.str : ""))
        .filter(Boolean);
      if (strings.length > 0) {
        pages.push(`--- Page ${pageNum} ---\n${strings.join(" ")}`);
      }
    }

    const joined = pages.join("\n\n").trim();
    if (joined) return joined.slice(0, 60000);
  } catch {
    // Fall back to basic readable ASCII stream extraction if offline
  }

  const raw = new TextDecoder("latin1").decode(arrayBuffer);
  const readable = raw.match(/[A-Za-z0-9 ,.;:()\-_/'"%$₹?!]{12,}/g) || [];
  const fallback = readable
    .filter((chunk) => !/^(obj|endobj|stream|endstream|xref|trailer)/i.test(chunk.trim()))
    .slice(0, 300)
    .join("\n");

  return fallback || `[PDF uploaded: ${file.name} — unable to extract selectable text; it may be a scanned image PDF.]`;
}

export async function resizeImageToDataUrl(file: File, maxDim = 1024): Promise<string> {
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
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
