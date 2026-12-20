export async function runBuiltInTools(userMessage: string): Promise<string> {
  const outputs: string[] = [];

  const nowIst = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "medium",
  });
  outputs.push(`Current IST Date & Time: ${nowIst}`);

  const mathMatch = userMessage.match(
    /(?:calculate|compute|eval|what is)\s+([0-9+\-*/().%\s^]{3,40})/i
  );
  if (mathMatch) {
    const expr = mathMatch[1].replace(/\^/g, "**").trim();
    if (/^[0-9+\-*/().%\s*]+$/.test(expr)) {
      try {
        const val = Function(`"use strict"; return (${expr});`)();
        if (typeof val === "number" && Number.isFinite(val)) {
          outputs.push(`Calculator Result (${mathMatch[1].trim()}): ${val}`);
        }
      } catch {
        // ignore invalid math expression
      }
    }
  }

  const urlMatch = userMessage.match(/https?:\/\/[^\s<>()]+/i);
  if (urlMatch) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(urlMatch[0], {
        signal: controller.signal,
        headers: { "User-Agent": "DOOM-Cloud-Core/1.0" },
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        const plain = html
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 3500);
        if (plain) {
          outputs.push(`Fetched URL Preview (${urlMatch[0]}):\n${plain}`);
        }
      }
    } catch {
      outputs.push(`Attempted to read ${urlMatch[0]}, but the page blocked direct fetching.`);
    }
  }

  return outputs.join("\n\n");
}
