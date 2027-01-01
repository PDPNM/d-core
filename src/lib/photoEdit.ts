import type { PersistedAttachment } from "./types";

const ASKS = /^(?:edit|retouch|restore|colou?ri[sz]e|brighten|darken|sharpen|blur|unblur|enhance|upscale|cartoonify)\b/i;
const CHANGES = /^(?:remove|erase|replace|swap|change|add|put|make|turn|give|cut out|fix|convert)\b/i;
const SEEN = /\b(?:background|backdrop|sky|photo|picture|image|pic|colou?rs?|light(?:ing)?|person|people|man|woman|face|hair|eyes|smile|shirt|jacket|suit|dress|hat|cap|glasses|shadows?|reflection|wall|sunset|night|brighter|darker|sharper|blurry|black and white|cartoon|anime|painting|sketch|watercolou?r|poster|passport|look)\b/i;
/** Asks about what is written in the picture, which is for chat. */
const READS = /\b(?:text|table|list|notes?|summary|excel|sheet|word|pdf|csv|json|code|html|website|app|quiz|questions?|answers?|caption|email|message|letter|essay|story|translat\w*|numbers?|total|sum|recipe|plan|prompt)\b/i;

/** True when words sent with a photo ask to change the photo, not to talk about it. When unsure, it is chat. */
export function isPhotoEdit(text: string): boolean {
  const ask = text.trim().replace(/^(?:(?:hey|ok|please|plz|can you|could you|leander)[,\s]+)+/i, "");
  if (!ask || ask.length > 400 || READS.test(ask)) return false;
  return ASKS.test(ask) || (CHANGES.test(ask) && SEEN.test(ask));
}

export const onlyPhotos = (a: PersistedAttachment[]) => a.length > 0 && a.length <= 3 && a.every((x) => x.kind === "image" && x.dataUrl);

/** Small enough to send together, and always a type the editor reads. The size keeps the first photo's shape. */
export async function readyPhotos(urls: string[]): Promise<{ photos: string[]; size: string }> {
  let size = "1024x1024";
  const photos = await Promise.all(urls.map(async (url, i) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    if (i === 0) size = c.width / c.height > 1.2 ? "1536x1024" : c.height / c.width > 1.2 ? "1024x1536" : size;
    return c.toDataURL("image/jpeg", 0.9);
  }));
  return { photos, size };
}
