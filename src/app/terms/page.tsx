import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Terms of Use — ${BRAND.name}` };

const contact = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

const sections: Array<[string, string[]]> = [
  ["Using Leander", [
    "You need your own account. You are responsible for what is done with it, so keep your password to yourself.",
    "Leander can be wrong. Check anything important, above all about health, law, money and exams.",
    "What you write and make stays yours. Make sure you are allowed to use what you upload.",
  ]],
  ["What is not allowed", [
    "Using Leander to run, train or improve another AI, app or service, or selling or sharing access to it. Family and Team plans may be shared with the people you invite.",
    "Using scripts, bots or other tools to send requests or collect answers in bulk. Leander may only be used through its own website and apps.",
    "Making several accounts to get around the limits.",
    "Copying Leander's code, design, instructions, name or logo.",
    "Trying to break in, reach other people's data or overload the service.",
    "Anything illegal, harmful, or meant to cheat or harass other people.",
  ]],
  ["If these rules are broken", [
    "Requests may be slowed or blocked, and the account may be closed.",
  ]],
  ["Limits", [
    "Each account has daily limits. They may change, and some features may stop working when an outside service does.",
  ]],
];

export default function TermsPage() {
  return (
    <main className="h-screen overflow-y-auto">
      <div className="max-w-2xl mx-auto px-5 py-10 space-y-6 text-sm">
        <a href="/" className="underline">← Back to {BRAND.name}</a>
        <h1 className="text-2xl font-display font-semibold">{BRAND.name} Terms of Use</h1>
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
