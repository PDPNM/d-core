"use client";

import React, { useEffect, useState } from "react";
import { DoomLogo } from "./DoomLogo";
import type { ThemeMode } from "@/lib/types";

export interface Starter {
  label: string;
  Icon: React.ElementType;
  run: () => void;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Still up?";
  if (h < 12) return "Good morning.";
  if (h < 17) return "Good afternoon.";
  return "Good evening.";
}

export default function HomeHero({ theme, incognito, starters }: { theme: ThemeMode; incognito: boolean; starters: Starter[] }) {
  // Set after mount: the server does not know the visitor's local time.
  const [hello, setHello] = useState("Hello.");
  useEffect(() => setHello(greeting()), []);

  return (
    <div className="max-w-5xl mx-auto min-h-full flex flex-col justify-center lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center gap-2 lg:gap-6 py-2">
      <div className="self-end lg:self-center lg:order-2 mr-2 sm:mr-10 xl:mr-12">
        <div data-orbit-core className="hero-core relative w-[132px] h-[132px] [@media(max-height:700px)]:w-24 [@media(max-height:700px)]:h-24 sm:w-[190px] sm:h-[190px] lg:w-[210px] lg:h-[210px] xl:w-[270px] xl:h-[270px] min-[1400px]:w-[310px] min-[1400px]:h-[310px]">
          <DoomLogo size="100%" bare interactive theme={theme} />
        </div>
      </div>

      <div className="hero-copy lg:order-1">
        <h1 className="font-display font-semibold text-[2rem] leading-[1.08] sm:text-[2.6rem] lg:text-[2.3rem] xl:text-[3rem] min-[1400px]:text-[3.6rem] min-[1400px]:leading-[1.04]">
          {incognito ? "Off the record." : hello}
          <br />
          {incognito ? "Nothing is saved." : "What needs doing?"}
        </h1>
        <ul className="mt-4 [@media(max-height:700px)]:mt-2 lg:mt-8 -ml-3 max-w-sm">
          {starters.map(({ label, Icon, run }) => (
            <li key={label}>
              <button type="button" onClick={run} className="doom-btn w-full flex items-center gap-3 h-11 px-3 rounded-[10px] text-left text-base text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]">
                <Icon className="w-[18px] h-[18px] shrink-0 text-[var(--accent)]" /> {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
