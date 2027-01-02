import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Privacy Policy — ${BRAND.name}` };

const contact = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

const sections: Array<[string, string[]]> = [
  ["What Leander stores", [
    "Your email and sign-in details (handled by Supabase).",
    "Your chats, projects, uploaded file text, canvas boards, memories, reminders, exam plans and any reports you send.",
    "What Auto-learn picks up about how you talk and facts you state. You can edit it, delete it or turn it off in Settings. Incognito chats are not saved or learned from.",
    "Some preferences in your browser's local storage on your device.",
    "Your user ID and IP address for short periods, to limit abuse.",
    "How many requests you made and what they cost. The owner can see this next to your email and plan, and can block an account that breaks the terms.",
  ]],
  ["Who receives your data", [
    "Leander uses outside services to work. Only the ones the owner has set up are used.",
    "Sign-in: Cloudflare may check that you are human, and sees your IP address and browser details for it.",
    "Hosting and database: Vercel and Supabase. Rate limits: Upstash. Media storage: Cloudflare.",
    "AI answers, titles and learning: Anthropic (Claude), OpenAI (code questions only), Groq, Google Gemini, DeepSeek and OpenRouter. This includes your messages, relevant memories and attached files, and your reminders when you ask about your day or plans. If you added your calendar to the day brief, today&apos;s event names and times are included then too. Exam quizzes send the exam name, the topic and the questions you missed.",
    "Web search: Serper, Tavily, Firecrawl, SerpApi and DuckDuckGo receive your search queries.",
    "Jobs: your task and files go to a separate computer at Anthropic, made for that job. They stay there until you delete the job or your account. Files you sent without starting a job are deleted after a day.",
    "Private GitHub projects: your GitHub key goes to GitHub and to Anthropic for that one job. Leander does not save it.",
    "Images and video: OpenAI, Cloudflare, fal and Pollinations receive your prompts. Photos you ask Leander to change go to OpenAI only.",
    "Voice: Google Gemini, Groq and ElevenLabs receive audio or text. Your browser's own speech recognition may also send audio to its maker.",
    "Reminder alerts: if you allow notifications, Google, Apple, Mozilla or Microsoft deliver them to your device. The text is encrypted, so they cannot read it.",
    "The Android app checks your reminders in the background, so it knows what you finished elsewhere. Its key can only read reminders and stops working when you sign out.",
    "Screen Pilot: when you run it, screenshots or on-screen text are sent to an AI service.",
    "Free AI tiers may use what they receive to train their models. Do not share anything sensitive.",
  ]],
  ["Google account (optional)", [
    "If you connect Google, your browser reads Gmail, Calendar and Drive directly. The access token is kept in memory only and is not sent to Leander's server.",
    "Mail, events or file text that you ask Leander about is sent to the AI services above to write the answer. You can revoke access in your Google account at any time.",
  ]],
  ["Notion and Slack (optional)", [
    "If you connect one, Leander can read the Notion pages you choose, or search the Slack channels you are in. It can't change anything and does not search direct messages.",
    "The key is locked and kept in a cookie on your device, not in Leander's database. What Leander reads is sent to Anthropic or OpenAI to answer you and is not saved with the chat, though the answer is.",
    "Disconnect in Tools at any time.",
  ]],
  ["Shared plans", [
    "The person who pays for a Family or Team plan sees the email of everyone on it and how much each has used. Nobody sees another person's chats.",
  ]],
  ["Your choices", [
    "Export your data with Export Backup in Settings.",
    "Delete your account and its data in Settings, under Memory & Learning, then Delete account.",
    "Data already sent to outside services is kept under their own policies.",
  ]],
];

export default function PrivacyPage() {
  return (
    <main className="h-screen overflow-y-auto">
      <div className="max-w-2xl mx-auto px-5 py-10 space-y-6 text-sm">
        <a href="/" className="underline">← Back to {BRAND.name}</a>
        <h1 className="text-2xl font-display font-semibold">{BRAND.name} Privacy Policy</h1>
        <p>Last updated 1 January 2027. {BRAND.name} is run by {BRAND.creator}.</p>
        {sections.map(([title, items]) => (
          <section key={title} className="space-y-2">
            <h2 className="text-base font-semibold">{title}</h2>
            <ul className="list-disc pl-5 space-y-1">
              {items.map((i) => <li key={i}>{i}</li>)}
            </ul>
          </section>
        ))}
        <section className="space-y-2">
          <h2 className="text-base font-semibold">Contact</h2>
          {contact ? (
            <p><a className="underline" href={`mailto:${contact}`}>{contact}</a></p>
          ) : (
            <p>Open an issue at <a className="underline" href="https://github.com/PDPNM/d-core/issues">github.com/PDPNM/d-core</a>. Do not include private details.</p>
          )}
        </section>
      </div>
    </main>
  );
}
