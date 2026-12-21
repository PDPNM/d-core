export interface ImageIntentResult {
  isImageRequest: boolean;
  imagePrompt: string;
}

const EXPLICIT_IMAGE_PREFIX = /^\/img\s+/i;
const IMAGE_VERBS =
  /\b(draw|generate|create|make|render|paint|illustrate|design|sketch|produce|show me an?)\b/i;
const IMAGE_NOUNS =
  /\b(image|img|picture|pic|photo|photograph|artwork|wallpaper|logo|icon|poster|banner|avatar|illustration|portrait|thumbnail|mockup)\b/i;
const NON_IMAGE_GUARD =
  /\b(code|script|svg code|html|css|react|prompt|explain|how to|tutorial|api|sql|regex|compare|vs|plan|strategy|caption|copy|article|essay|pdf|table|chart|diagram|flowchart|mermaid)\b/i;

export function extractImageIntent(input: string): ImageIntentResult {
  const trimmed = input.trim();
  if (!trimmed) return { isImageRequest: false, imagePrompt: "" };

  if (EXPLICIT_IMAGE_PREFIX.test(trimmed)) {
    return {
      isImageRequest: true,
      imagePrompt: trimmed.replace(EXPLICIT_IMAGE_PREFIX, "").trim(),
    };
  }

  // Skip slash commands like /video
  if (trimmed.startsWith("/")) {
    return { isImageRequest: false, imagePrompt: trimmed };
  }

  const explicitPhrase =
    /\b(generate|create|make|draw|render)\s+(me\s+)?(an?\s+)?(image|picture|photo|wallpaper|poster|artwork|logo|illustration)\b/i.test(
      trimmed
    );
  const looksLikeImage = IMAGE_VERBS.test(trimmed) && IMAGE_NOUNS.test(trimmed);
  const looksLikeCodeOrText = NON_IMAGE_GUARD.test(trimmed) && !explicitPhrase;

  if ((explicitPhrase || looksLikeImage) && !looksLikeCodeOrText && trimmed.length <= 360) {
    return { isImageRequest: true, imagePrompt: trimmed };
  }

  return { isImageRequest: false, imagePrompt: trimmed };
}
