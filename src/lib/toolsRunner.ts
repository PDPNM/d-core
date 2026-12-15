export interface ToolRunResult {
  toolsUsed: string[];
  contextBlock: string;
}

function trySafeMath(text: string): string | null {
  const match = text.match(/(?:calculate|compute|solve|what is|eval)\s+([0-9+\-*/().%\s^]{3,60})/i);
  if (!match) return null;
  const expr = match[1].trim().replace(/\^/g, "**");
  if (!/^[0-9+\-*/().%\s*]+$/.test(expr)) return null;
  try {
    const val = Function(`"use strict"; return (${expr});`)();
    if (typeof val === "number" && Number.isFinite(val)) {
      return `${match[1].trim()} = ${val}`;
    }
  } catch {
    return null;
  }
  return null;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function tryFetchUrl(userPrompt: string): Promise<string | null> {
  const urlMatch = userPrompt.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (!urlMatch) return null;
  const targetUrl = urlMatch[0];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(targetUrl, {
      headers: { "User-Agent": "V.I.R.U.S.-Hybrid-Core/3.1" },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const raw = await res.text();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripTags(titleMatch[1]).slice(0, 120) : targetUrl;
    const excerpt = stripTags(raw).slice(0, 1800);
    return `URL: ${targetUrl}\nTitle: ${title}\nExcerpt: ${excerpt}`;
  } catch {
    return null;
  }
}

export async function runExternalTools(userPrompt: string): Promise<ToolRunResult> {
  const toolsUsed: string[] = [];
  const blocks: string[] = [];

  // 1. Live IST Clock & Date tool
  const now = new Date();
  const nowIst = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "medium",
  }).format(now);
  toolsUsed.push("Clock (IST)");
  blocks.push(`[Tool: Live Clock] Current date & time (IST): ${nowIst} (ISO: ${now.toISOString()})`);

  // 2. Safe Calculator tool
  const mathResult = trySafeMath(userPrompt);
  if (mathResult) {
    toolsUsed.push("Calculator");
    blocks.push(`[Tool: Calculator] Exact computed result: ${mathResult}`);
  }

  // 3. Direct URL Reader tool (if user pasted an http/https link)
  const urlSummary = await tryFetchUrl(userPrompt);
  if (urlSummary) {
    toolsUsed.push("URL Reader");
    blocks.push(`[Tool: URL Reader]\n${urlSummary}`);
  }

  // 4. Composio MCP Bridge (Google Calendar & External Workflows)
  const composioUrl = (process.env.COMPOSIO_MCP_URL || "").trim();
  const composioKey = (process.env.COMPOSIO_API_KEY || "").trim();

  if (composioUrl) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (composioKey) headers["x-api-key"] = composioKey;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const listRes = await fetch(composioUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "virus-tools-list",
          method: "tools/list",
          params: {},
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (listRes.ok) {
        const data = await listRes.json();
        const mcpTools: { name?: string }[] = Array.isArray(data?.result?.tools)
          ? data.result.tools
          : [];
        const toolNames = mcpTools
          .slice(0, 15)
          .map((t) => t.name)
          .filter((n): n is string => Boolean(n));

        toolsUsed.push("Composio MCP");
        blocks.push(
          `[Tool: Composio MCP Connected] Available external tools: ${
            toolNames.length ? toolNames.join(", ") : "Connected and ready"
          }`
        );

        // If user asked to check calendar/schedule/meetings and a list-events tool exists, invoke it live
        const wantsCalendarRead =
          /\b(calendar|schedule|events|meetings|agenda|free time|busy)\b/i.test(userPrompt) &&
          !/\b(create|add|book|delete|cancel)\b/i.test(userPrompt);
        const listEventsTool = toolNames.find((name) =>
          /GOOGLECALENDAR_(LIST_EVENTS|FIND_EVENT|EVENTS_LIST)/i.test(name)
        );

        if (wantsCalendarRead && listEventsTool) {
          try {
            const callCtrl = new AbortController();
            const callTimer = setTimeout(() => callCtrl.abort(), 4500);
            const timeMin = now.toISOString();
            const timeMax = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
            const callRes = await fetch(composioUrl, {
              method: "POST",
              headers,
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: "virus-calendar-read",
                method: "tools/call",
                params: {
                  name: listEventsTool,
                  arguments: {
                    calendarId: "primary",
                    timeMin,
                    timeMax,
                    singleEvents: true,
                    orderBy: "startTime",
                    maxResults: 10,
                  },
                },
              }),
              signal: callCtrl.signal,
            });
            clearTimeout(callTimer);

            if (callRes.ok) {
              const callJson = await callRes.json();
              const snippet = JSON.stringify(callJson?.result || callJson).slice(0, 3000);
              toolsUsed.push("Google Calendar");
              blocks.push(`[Tool: ${listEventsTool} Live Output]\n${snippet}`);
            }
          } catch {
            // keep discovery block if invocation times out
          }
        }
      }
    } catch {
      blocks.push("[Tool: Composio MCP] Endpoint configured but did not respond within timeout.");
    }
  } else if (/\b(calendar|schedule|meeting|event|remind)\b/i.test(userPrompt)) {
    blocks.push(
      "[Tool Note] User mentioned calendar/scheduling. COMPOSIO_MCP_URL is not yet added in Vercel Environment Variables—draft the exact event details cleanly and mention they can add COMPOSIO_MCP_URL in Vercel for live Google Calendar sync."
    );
  }

  return {
    toolsUsed,
    contextBlock: blocks.join("\n"),
  };
}
