import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 45;

export interface PilotActionStep {
  action:
    | "open_app"
    | "click"
    | "double_click"
    | "right_click"
    | "type"
    | "key"
    | "scroll"
    | "wait"
    | "done";
  x?: number; // Normalized 0..1000 horizontal screen coordinate
  y?: number; // Normalized 0..1000 vertical screen coordinate
  text?: string;
  key?: string;
  appName?: string;
  scrollDelta?: number; // positive = up, negative = down
  thought: string;
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
}

const PILOT_SYSTEM_PROMPT = `You are DOOM OS PILOT — an autonomous desktop & mobile UI navigator.
You receive a screenshot of the user's screen, the user's goal, and the previous steps already taken.
Output ONLY a single valid JSON object (no markdown fences, no commentary) describing the NEXT single UI action to take.

Coordinate system:
- x and y are normalized integers from 0 to 1000 (0,0 = top-left; 1000,1000 = bottom-right; 500,500 = exact center).
- Always aim for the visual center of buttons, icons, links, or text inputs.

Allowed JSON schema:
{
  "action": "open_app" | "click" | "double_click" | "right_click" | "type" | "key" | "scroll" | "wait" | "done",
  "x": 500,
  "y": 500,
  "text": "string (only for type)",
  "key": "enter | escape | tab | backspace | space | up | down | left | right | ctrl+c | ctrl+v | ctrl+l | alt+f4 | win",
  "appName": "chrome | vscode | notepad | calculator | spotify | explorer | settings | whatsapp | youtube",
  "scrollDelta": -5,
  "thought": "Short 1-sentence status of what you see and why you chose this step",
  "requiresConfirmation": false,
  "confirmationPrompt": "Only if sending a message, deleting files, making a payment, or submitting a form"
}

Safety rules:
- NEVER type passwords, OTPs, bank PINs, or payment details.
- Set requiresConfirmation=true before sending emails/messages, deleting data, or clicking Buy/Pay/Submit.
- Return action="done" as soon as the user's goal is visibly completed on screen.`;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "pilot", 30);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { goal, screenshotDataUrl, history = [], platform = "windows" } = (await req.json()) as {
      goal?: string;
      screenshotDataUrl?: string;
      history?: string[];
      platform?: string;
    };

    const cleanGoal = String(goal || "").trim().slice(0, 1200);
    if (!cleanGoal) {
      return NextResponse.json({ error: "Pilot goal is empty." }, { status: 400 });
    }

    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();

    const candidates = [
      geminiKey
        ? {
            url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            key: geminiKey,
            model: process.env.GEMINI_FAST_MODEL || "gemini-2.5-flash",
          }
        : null,
      openrouterKey
        ? {
            url: "https://openrouter.ai/api/v1/chat/completions",
            key: openrouterKey,
            model: process.env.OPENROUTER_FAST_MODEL || "openrouter/free",
          }
        : null,
    ].filter((c): c is { url: string; key: string; model: string } => c !== null);

    if (candidates.length === 0) {
      return NextResponse.json(
        { error: "Pilot Mode requires GEMINI_API_KEY (or OPENROUTER_API_KEY) in Vercel." },
        { status: 400 }
      );
    }

    const histText =
      history.length > 0
        ? `Previous steps already executed:\n${history.map((h, i) => `${i + 1}. ${h}`).join("\n")}`
        : "No steps executed yet.";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const userContent: any[] = [
      {
        type: "text",
        text: `Platform: ${platform}\nUser Goal: ${cleanGoal}\n${histText}\n\nAnalyze the current screen and return the exact next JSON step.`,
      },
    ];

    if (screenshotDataUrl && screenshotDataUrl.startsWith("data:image/")) {
      userContent.push({
        type: "image_url",
        image_url: { url: screenshotDataUrl },
      });
    }

    for (const c of candidates) {
      try {
        const res = await fetch(c.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${c.key}`,
          },
          body: JSON.stringify({
            model: c.model,
            messages: [
              { role: "system", content: PILOT_SYSTEM_PROMPT },
              { role: "user", content: userContent },
            ],
            temperature: 0.1,
            max_tokens: 512,
          }),
        });

        if (!res.ok) continue;
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "").trim();
        const jsonStr = raw.replace(/^```json\s*|\s*```$/gi, "").trim();
        const parsed = JSON.parse(jsonStr) as PilotActionStep;

        if (parsed && parsed.action) {
          return NextResponse.json({ step: parsed, model: c.model });
        }
      } catch {
        // try next vision provider
      }
    }

    return NextResponse.json(
      { error: "Vision Pilot could not plan the next action from this screenshot." },
      { status: 502 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Pilot request failed." },
      { status: 500 }
    );
  }
}
