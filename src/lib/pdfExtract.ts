"use client";

declare global {
  interface Window {
    pdfjsLib?: {
      GlobalWorkerOptions: { workerSrc: string };
      getDocument: (src: { data: ArrayBuffer }) => {
        promise: Promise<{
          numPages: number;
          getPage: (n: number) => Promise<{
            getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
          }>;
        }>;
      };
    };
  }
}

let pdfJsLoadPromise: Promise<void> | null = null;

function loadPdfJs(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.pdfjsLib) return Promise.resolve();
  if (pdfJsLoadPromise) return pdfJsLoadPromise;

  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.async = true;
    script.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve();
      } else {
        reject(new Error("pdf.js loaded but pdfjsLib was unavailable."));
      }
    };
    script.onerror = () => reject(new Error("Could not load PDF parser."));
    document.head.appendChild(script);
  });

  return pdfJsLoadPromise;
}

export async function extractPdfText(file: File, maxChars = 65000): Promise<string> {
  await loadPdfJs();
  if (!window.pdfjsLib) {
    throw new Error("PDF engine unavailable in this browser.");
  }

  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const pageCount = pdf.numPages;
  const parts: string[] = [`[PDF Document: ${file.name} | Total Pages: ${pageCount}]`];
  let charCount = parts[0].length;

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => item.str || "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (pageText) {
      const block = `\n--- Page ${p} ---\n${pageText}`;
      if (charCount + block.length > maxChars) {
        parts.push(block.slice(0, Math.max(0, maxChars - charCount)));
        parts.push(`\n[Truncated at ${maxChars} characters; ${pageCount - p} pages omitted]`);
        break;
      }
      parts.push(block);
      charCount += block.length;
    }
  }

  const result = parts.join("\n").trim();
  if (result.length < 40) {
    return `[PDF Document: ${file.name} (${pageCount} pages) appears to be a scanned image PDF without selectable text. Tip: paste a screenshot of key pages with Ctrl+V for Vision to read them.]`;
  }
  return result;
}

export async function resizeImageToDataUrl(
  file: File | Blob,
  maxDim = 1280,
  quality = 0.85
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ dataUrl: String(reader.result), mimeType: "image/jpeg" });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ dataUrl, mimeType: "image/jpeg" });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
