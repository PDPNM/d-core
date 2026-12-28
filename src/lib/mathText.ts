/** Models write maths as \[ \] and \( \); the renderer reads $$ and $. Inline code is left alone. */
export function normalizeMath(segment: string): string {
  return segment
    .split(/(`[^`\n]*`)/)
    .map((part) =>
      part.startsWith("`")
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex: string) => `\n$$\n${tex.trim()}\n$$\n`)
            .replace(/\\\(([^\n]+?)\\\)/g, (_, tex: string) => `$${tex.trim()}$`)
    )
    .join("");
}
