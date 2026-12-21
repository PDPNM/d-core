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

// Imperative action verbs only (NOT past-tense "generated" or "made" which appear in complaints!)
const ACTION_VERBS =
  /\b(draw|generate|create|make|render|paint|illustrate|design|sketch|produce|show\s+me|give\s+me)\b/i;

const IMAGE_NOUNS =
  /\b(image|images|img|picture|pictures|pic|pics|photo|photos|photograph|artwork|wallpaper|logo|icon|poster|banner|avatar|illustration|portrait|thumbnail|mockup|painting|sketch|art)\b/i;

const VIDEO_NOUNS =
  /\b(video|videos|clip|clips|animation|animations|reel|reels|footage|movie\s+clip)\b/i;

// Block complaints, past-tense commentary, or questions ABOUT a previously generated image
const COMPLAINT_OR_META_GUARD =
  /\b(wrong|nonsense|terrible|bad|ugly|weird|trash|shit|stupid|broken|failed|didn'?t|did\s+not|why\s+did|what\s+is\s+this|what\s+did\s+you|this\s+generated|you\s+generated|it\s+generated|it\s+made|you\s+made|not\s+what\s+i|try\s+again\s+why)\b/i;

// Prevent coding / explanation / prompt-writing / tutorial prompts from triggering image generation
const CODE_OR_TEXT_GUARD =
  /\b(code|coding|script|python|javascript|typescript|react|next\.?js|html|css|svg\s+code|api|sql|regex|tutorial|how\s+to|how\s+do\s+i|explain|tell\s+me\s+about|who\s+is|who\s+are|history\s+of|story\s+of|compare|vs\b|player|component|library|package|function|algorithm|write\s+a\s+prompt|give\s+me\s+a\s+prompt|prompt\s+for|prompts\s+for|caption|copy|article|essay|blog|summary|summarize|pdf|table|chart|flowchart|mermaid|bug|error|fix)\b/i;

export function cleanImagePrompt(raw: string): string {
  let s = raw.trim();
  s = s.replace(EXPLICIT_IMAGE_PREFIX, "").trim();
  s = s.replace(SLASH_GENERATE_PREFIX, "").trim();

  s = s.replace(
    /^(?:hey\s+doom[,\s]+|doom[,\s]+|can\s+you\s+|could\s+you\s+|would\s+you\s+|please\s+|plz\s+|kindly\s+|i\s+want\s+(?:you\s+to\s+)?|i\s+need\s+(?:you\s+to\s+)?)+/i,
    ""
  );

  s = s.replace(
    /^(?:(?:generate|create|make|draw|render|paint|illustrate|design|sketch|produce|show|give)\s+)?(?:me\s+)?(?:an?\s+|the\s+|some\s+|another\s+|better\s+|real\s+)?(?:image|images|img|picture|pictures|pic|pics|photo|photos|photograph|graphic)\s+(?:of|for|about|showing|with|depicting)\s+/i,
    ""
  );

  s = s.replace(
    /^(?:generate|create|make|draw|render|paint|illustrate|sketch|produce)\s+(?:me\s+)?/i,
    ""
  );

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

  // 1. Explicit slash commands always win
  if (EXPLICIT_IMAGE_PREFIX.test(trimmed)) {
    return { kind: "image", prompt: cleanImagePrompt(trimmed) };
  }
  if (EXPLICIT_VIDEO_PREFIX.test(trimmed)) {
    return { kind: "video", prompt: cleanVideoPrompt(trimmed) };
  }

  const normalized = SLASH_GENERATE_PREFIX.test(trimmed)
    ? trimmed.replace(/^\//, "").trim()
    : trimmed;

  if (trimmed.startsWith("/") && !SLASH_GENERATE_PREFIX.test(trimmed)) {
    return { kind: "chat", prompt: trimmed };
  }

  if (normalized.length > 420) {
    return { kind: "chat", prompt: trimmed };
  }

  // Never misroute complaints ("this generated wrong image...") or questions ("why did it make...") into FLUX
  if (COMPLAINT_OR_META_GUARD.test(normalized) || normalized.endsWith("?")) {
    // Allow polite questions ONLY if they start with "can you / could you generate an image..."
    const politeImageAsk =
      /^(?:hey\s+doom[,\s]+|doom[,\s]+)?(?:can|could|would)\s+you\s+(?:please\s+)?(?:generate|create|make|draw|render|paint|sketch)\s+/i.test(
        normalized
      );
    if (!politeImageAsk || COMPLAINT_OR_META_GUARD.test(normalized)) {
      return { kind: "chat", prompt: trimmed };
    }
  }

  const isCodeOrText = CODE_OR_TEXT_GUARD.test(normalized);

  // 2. Natural Video Intent
  const explicitVideoPhrase =
    /\b(?:generate|create|make|render|produce)\s+(?:me\s+)?(?:an?\s+|a\s+short\s+)?(?:video|clip|animation|reel|footage)\b/i.test(
      normalized
    );
  const looksLikeVideo = ACTION_VERBS.test(normalized) && VIDEO_NOUNS.test(normalized);
  if ((explicitVideoPhrase || looksLikeVideo) && !isCodeOrText) {
    return { kind: "video", prompt: cleanVideoPrompt(normalized) };
  }

  // 3. Natural Image Intent
  const explicitImagePhrase =
    /\b(?:generate|create|make|draw|render|paint|illustrate|sketch|produce|show\s+me|give\s+me)\s+(?:me\s+)?(?:an?\s+|the\s+|some\s+|another\s+|better\s+|real\s+)?(?:image|img|picture|pic|photo|photograph|wallpaper|poster|artwork|logo|illustration|portrait|banner|thumbnail|avatar|painting|sketch)\b/i.test(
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

export function extractImageIntent(input: string): ImageIntentResult {
  const res = extractMediaIntent(input);
  return {
    isImageRequest: res.kind === "image",
    imagePrompt: res.prompt,
  };
}
