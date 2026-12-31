export interface MediaIntentResult {
  kind: "image" | "video" | "chat";
  prompt: string;
}

const EXPLICIT_IMG_PREFIX = /^\/(img|image)\s+/i;
const EXPLICIT_VID_PREFIX = /^\/(video|vid)\s+/i;

const CODE_OR_TEXT_GUARD =
  /\b(code|python|javascript|typescript|react|html|css|sql|algorithm|script|function|api|library|how\s+do\s+i|how\s+to|tutorial|explain|player|component|svg\s+code|mermaid|flowchart|diagram|table|chart|pdf)\b/i;

const COMPLAINT_OR_META_GUARD =
  /\b(why\s+did|wrong\s+image|nonsense|didn'?t\s+work|not\s+working|bad\s+image|generated\s+wrong|what\s+is\s+this|fix\s+this|who\s+made|who\s+built|who\s+are\s+you|when\s+were\s+you)\b/i;

export function cleanMediaPrompt(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^\/(img|image|video|vid|generate|create)\s+/i, "").trim();
  s = s.replace(
    /^(?:hey\s+(?:leander|leandre|leanda|liander|lee\s+ander|doom)[,\s]+|(?:leander|doom)[,\s]+|can\s+you\s+|could\s+you\s+|please\s+|plz\s+|kindly\s+|i\s+want\s+(?:you\s+to\s+)?|i\s+need\s+(?:you\s+to\s+)?)+/i,
    ""
  );
  s = s.replace(
    /^(?:generate|create|make|draw|render|paint|illustrate|design|sketch|produce|show\s+me)\s+(?:me\s+)?(?:an?\s+|the\s+|some\s+)?(?:(?:realistic|4k|hd|cinematic|short)\s+)*(?:(?:image|img|picture|pic|photo|photograph|artwork|wallpaper|illustration|portrait|video|clip|animation|reel)\s+(?:of|for|about|showing|with)\s+)?/i,
    ""
  );
  s = s.replace(/\s+(?:please|plz|for me|thanks|thank you)[.!]*$/i, "");
  const cleaned = s.trim();
  return cleaned.length >= 2 ? cleaned : raw.replace(/^\/(img|image|video|vid)\s+/i, "").trim();
}

export function extractMediaIntent(input: string): MediaIntentResult {
  const trimmed = input.trim();
  if (!trimmed) return { kind: "chat", prompt: "" };

  if (EXPLICIT_IMG_PREFIX.test(trimmed)) {
    return { kind: "image", prompt: cleanMediaPrompt(trimmed) };
  }

  if (EXPLICIT_VID_PREFIX.test(trimmed)) {
    return { kind: "video", prompt: cleanMediaPrompt(trimmed) };
  }

  // A clear image request wins even if its subject has a code word ("cricket player").
  const ask = trimmed
    .replace(/^(?:hey\s+(?:leander|leandre|leanda|liander|lee\s+ander|doom)[,\s]+|(?:leander|doom)[,\s]+|please\s+|plz\s+|can\s+you\s+|could\s+you\s+)+/i, "")
    .replace(/[.!?\s]+$/, "");
  const start =
    "^(?:generate|create|make|draw|paint|render)\\s+(?:me\\s+)?(?:(?:an?|the)\\s+)?(?:(?:realistic|cinematic|4k|hd)\\s+)*";
  const noun = "(?:image|img|picture|pic|photo|photograph|wallpaper|poster)";
  const imageOf = new RegExp(`${start}${noun}\\s+of\\s+\\S`, "i"); // "... an image of X"
  const xImage = new RegExp(`${start}.+\\s${noun}$`, "i"); // "... a X image"
  const notAPicture = /\b(docker|disk|iso|system|backup|component|code|script)\b/i;
  if (
    (imageOf.test(ask) || (xImage.test(ask) && !notAPicture.test(ask))) &&
    !COMPLAINT_OR_META_GUARD.test(trimmed) &&
    trimmed.length <= 360
  ) {
    return { kind: "image", prompt: cleanMediaPrompt(ask) };
  }

  if (CODE_OR_TEXT_GUARD.test(trimmed) || COMPLAINT_OR_META_GUARD.test(trimmed)) {
    return { kind: "chat", prompt: trimmed };
  }

  const videoNatural =
    /^(?:\/?(?:please\s+|can\s+you\s+)?(?:generate|create|make|render|produce))\s+(?:me\s+)?(?:an?\s+)?(?:short\s+|cinematic\s+|hd\s+|4k\s+)?(?:video|clip|animation|reel)\s+(?:of|for|about|showing)?\s*(.+)$/i;
  const vidMatch = trimmed.match(videoNatural);
  if (vidMatch && vidMatch[1]?.trim().length >= 3 && trimmed.length <= 360) {
    return { kind: "video", prompt: cleanMediaPrompt(trimmed) };
  }

  const imageNatural =
    /^(?:\/?(?:please\s+|can\s+you\s+)?(?:generate|create|make|draw|paint|render|design|sketch|produce))\s+(?:me\s+)?(?:an?\s+)?(?:realistic\s+|4k\s+|hd\s+|cinematic\s+)?(?:image|img|picture|pic|photo|photograph|illustration|artwork|poster|wallpaper|logo|portrait|avatar|banner|sketch)\s*(?:of|for|about|showing)?\s*(.+)$/i;
  const imgMatch = trimmed.match(imageNatural);
  if (imgMatch && imgMatch[1]?.trim().length >= 3 && trimmed.length <= 360) {
    return { kind: "image", prompt: cleanMediaPrompt(trimmed) };
  }

  const directDraw = trimmed.match(/^(?:please\s+)?draw\s+(?:me\s+)?(.+)$/i);
  if (directDraw && directDraw[1]?.trim().length >= 4 && trimmed.length <= 320) {
    return { kind: "image", prompt: cleanMediaPrompt(trimmed) };
  }

  return { kind: "chat", prompt: trimmed };
}
