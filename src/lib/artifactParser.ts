import type { ArtifactItem, ArtifactType } from "./types";

const ALLOWED_TYPES: ArtifactType[] = [
  "html",
  "react",
  "svg",
  "mermaid",
  "csv",
  "markdown",
  "code",
];

function normalizeType(raw: string): ArtifactType {
  const lower = raw.toLowerCase().trim();
  if ((ALLOWED_TYPES as string[]).includes(lower)) return lower as ArtifactType;
  if (lower === "jsx" || lower === "tsx") return "react";
  if (lower === "md") return "markdown";
  return "code";
}

export function extractArtifactFromContent(text: string): {
  cleanText: string;
  artifact: Omit<ArtifactItem, "id" | "version"> | null;
} {
  if (!text) return { cleanText: "", artifact: null };

  const tagRegex =
    /<(?:forge_artifact|forge|doom_artifact)\s+([^>]+)>([\s\S]*?)<\/(?:forge_artifact|forge|doom_artifact)>/i;
  const match = text.match(tagRegex);

  if (match) {
    const attrs = match[1] || "";
    const body = (match[2] || "").trim();
    const titleMatch = attrs.match(/title="([^"]+)"/i);
    const typeMatch = attrs.match(/type="([^"]+)"/i);
    const langMatch = attrs.match(/language="([^"]+)"/i);

    const title = titleMatch ? titleMatch[1].trim() : "DOOM Forge Deliverable";
    const type = normalizeType(typeMatch ? typeMatch[1] : "html");
    const language = langMatch ? langMatch[1].trim() : undefined;

    const cleanText = text.replace(match[0], "").trim();
    return {
      cleanText:
        cleanText ||
        `Built **${title}** in the DOOM Forge Studio. Open the panel to preview, inspect code, or Auto-Heal.`,
      artifact: { title, type, language, content: body },
    };
  }

  const htmlFence = text.match(/```html\s*\n([\s\S]*?<!DOCTYPE html[\s\S]*?)```/i);
  if (htmlFence && htmlFence[1].split("\n").length >= 18) {
    return {
      cleanText: text,
      artifact: {
        title: "Interactive 3D / Web Preview",
        type: "html",
        language: "html",
        content: htmlFence[1].trim(),
      },
    };
  }

  return { cleanText: text, artifact: null };
}
