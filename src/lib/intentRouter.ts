export type MediaIntentKind = "image" | "video" | "chat";

export interface MediaIntentResult {
  kind: MediaIntentKind;
  prompt: string;
}

export interface ImageIntentResult {
  isImageRequest: boolean;
  imagePrompt: string;
}

const EXPLICIT_IMAGE_PREFIX = /^\/(?:img|image|draw)\s+/i;
const EXPLICIT_VIDEO_PREFIX = /^\/(?:video|vid)\s+/i;
const SLASH_GENERATE_PREFIX = /^\/(?:generate|gen|create|make|render)\b\s*/i;

const ACTION_VERBS =
  /\b(draw|generate|create|make|render|paint|illustrate|design|sketch|produce|show\s+me|give\s+me)\b/i;

const IMAGE_NOUNS =
  /\b(image|images|img|picture|pictures|pic|pics|photo|photos|photograph|artwork|wallpaper|logo|icon|poster|banner|avatar|illustration|portrait|thumbnail|mockup|painting|sketch|art)\b/i;

const VIDEO_NOUNS =
  /\b(video|videos|clip|clips|animation|animations|reel|reels|footage|movie\s+clip)\b/i;

// Prevent coding / explanation / tutorial prompts from accidentally triggering media generation
const CODE_OR_TEXT_GUARD =
  /\b(code|coding|script|python|javascript|typescript|react|next\.?js|html|css|svg\s+code|api|sql|regex|tutorial|how\s+to|how\s+do\s+i|explain|compare|vs\b|player|component|library|package|function|algorithm|prompt\s+for|prompts\s+for|caption|copy|article|essay|blog|summary|summarize|pdf|table|chart|flowchart|mermaid|bug|error|fix)\b/i;

/**
 * Strips leading conversational / command boilerplate ("hey doom", "can you please",
 * "/img", "/generate me an image for", "generate an image of") while keeping stylistic
 * nouns (logo, wallpaper, poster, portrait) and multi-subject descriptions completely intact.
 */
export function cleanImagePrompt(raw: string): string {
  let s = raw.trim();
  s = s.replace(EXPLICIT_IMAGE_PREFIX, "").trim();
  s = s.replace(SLASH_GENERATE_PREFIX, "").trim();

  // Strip polite/conversational lead-ins
  s = s.replace(
    /^(?:hey\s+doom[,\s]+|doom[,\s]+|can\s+you\s+|could\s+you\s+|would\s+you\s+|please\s+|plz\s+|kindly\s+|i\s+want\s+(?:you\s+to\s+)?|i\s+need\s+(?:you\s+to\s+)?)+/i,
    ""
  );

  // Strip generic image wrapper phrases ("generate an image of ", "make me a photo for ")
  // Note: preserves specific style nouns like "logo", "wallpaper", "poster", "portrait"
  s = s.replace(
    /^(?:(?:generate|create|make|draw|render|paint|illustrate|design|sketch|produce|show|give)\s+)?(?:me\s+)?(?:an?\s+|the\s+|some\s+)?(?:image|images|img|picture|pictures|pic|pics|photo|photos|photograph|graphic)\s+(?:of|for|about|showing|with|depicting)\s+/i,
    ""
  );

  // If still starts with bare verb + "me " before a direct subject (e.g. "draw me lord shiv" or "make a logo for X")
  s = s.replace(
    /^(?:generate|create|make|draw|render|paint|illustrate|sketch|produce)\s+(?:me\s+)?/i,
    ""
  );

  // Strip trailing polite filler
  s = s.replace(/\s+(?:please|plz|for me|thanks|thank you)[.!]*$/i, "");

  const cleaned = s.trim();
  return cleaned.length >= 2
    ? cleaned
    : raw.replace(EXPLICIT_IMAGE_PREFIX, "").replace(SLASH_GENERATE_PREFIX, "").trim();
}

export function cleanVideoPrompt(raw: string): string {
  let s = raw.trim();
  s = s.replace(EXPLICIT_VIDEO_PREFIX, "").trim();
  s = s.replace(SLASH_GENERATE_PREFIX, "").trim();

  s = s.replace(
    /^(?:hey\s+doom[,\s]+|doom[,\s]+|can\s+you\s+|could\s+you\s+|would\s+you\s+|please\s+|plz\s+|kindly\s+|i\s+want\s+(?:you\s+to\s+)?|i\s+need\s+(?:you\s+to\s+)?)+/i,
    ""
  );

  s = s.replace(
    /^(?:(?:generate|create|make|render|produce|show|give)\s+)?(?:me\s+)?(?:an?\s+|the\s+|some\s+|short\s+)?(?:video|videos|clip|clips|animation|reel|footage)\s+(?:of|for|about|showing|with|depicting)\s+/i,
    ""
  );

  s = s.replace(
    /^(?:generate|create|make|render|produce)\s+(?:me\s+)?/i,
    ""
  );

  s = s.replace(/\s+(?:please|plz|for me|thanks|thank you)[.!]*$/i, "");

  const cleaned = s.trim();
  return cleaned.length >= 2
    ? cleaned
    : raw.replace(EXPLICIT_VIDEO_PREFIX, "").replace(SLASH_GENERATE_PREFIX, "").trim();
}

export function extractMediaIntent(input: string): MediaIntentResult {
  const trimmed = input.trim();
  if (!trimmed) return { kind: "chat", prompt: "" };

  // 1. Explicit slash commands (/img, /image, /draw, /video, /vid)
  if (EXPLICIT_IMAGE_PREFIX.test(trimmed)) {
    return { kind: "image", prompt: cleanImagePrompt(trimmed) };
  }
  if (EXPLICIT_VIDEO_PREFIX.test(trimmed)) {
    return { kind: "video", prompt: cleanVideoPrompt(trimmed) };
  }

  // 2. Slash-generate variants like "/generate me an image for lord shiv" or "/generate a video of..."
  const normalized = SLASH_GENERATE_PREFIX.test(trimmed)
    ? trimmed.replace(/^\//, "").trim()
    : trimmed;

  // Skip unknown slash commands (e.g. /help, /clear)
  if (trimmed.startsWith("/") && !SLASH_GENERATE_PREFIX.test(trimmed)) {
    return { kind: "chat", prompt: trimmed };
  }

  // Too long -> likely a multi-paragraph document/chat, not a media command
  if (normalized.length > 420) {
    return { kind: "chat", prompt: trimmed };
  }

  const isCodeOrText = CODE_OR_TEXT_GUARD.test(normalized);

  // 3. Natural Video Intent ("generate a video of...", "make me a short clip of...")
  const explicitVideoPhrase =
    /\b(?:generate|create|make|render|produce)\s+(?:me\s+)?(?:an?\s+|a\s+short\s+)?(?:video|clip|animation|reel|footage)\b/i.test(
      normalized
    );
  const looksLikeVideo = ACTION_VERBS.test(normalized) && VIDEO_NOUNS.test(normalized);
  if ((explicitVideoPhrase || looksLikeVideo) && !isCodeOrText) {
    return { kind: "video", prompt: cleanVideoPrompt(normalized) };
  }

  // 4. Natural Image Intent ("generate an image of lord ram with mata sita and laxman", "draw...", "make a logo for...")
  const explicitImagePhrase =
    /\b(?:generate|create|make|draw|render|paint|illustrate|sketch|produce|show\s+me|give\s+me)\s+(?:me\s+)?(?:an?\s+|the\s+|some\s+)?(?:image|img|picture|pic|photo|photograph|wallpaper|poster|artwork|logo|illustration|portrait|banner|thumbnail|avatar|painting|sketch)\b/i.test(
      normalized
    );
  const startsWithDraw = /^(?:hey\s+doom[,\s]+|doom[,\s]+|please\s+|can\s+you\s+)*(?:draw|paint|sketch|illustrate)\s+/i.test(
    normalized
  );
  const looksLikeImage = ACTION_VERBS.test(normalized) && IMAGE_NOUNS.test(normalized);

  if ((explicitImagePhrase || startsWithDraw || looksLikeImage) && !isCodeOrText) {
    return { kind: "image", prompt: cleanImagePrompt(normalized) };
  }

  return { kind: "chat", prompt: trimmed };
}

// Backwards-compatible helper
export function extractImageIntent(input: string): ImageIntentResult {
  const res = extractMediaIntent(input);
  return {
    isImageRequest: res.kind === "image",
    imagePrompt: res.prompt,
  };
}
