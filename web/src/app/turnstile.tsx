"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render(
        el: HTMLElement,
        options: {
          sitekey: string;
          appearance: "interaction-only";
          theme?: "dark";
          callback(token: string): void;
          "expired-callback"(): void;
          "error-callback"(): void;
          "before-interactive-callback"(): void;
          "after-interactive-callback"(): void;
        },
      ): string;
      reset(id: string): void;
      remove(id: string): void;
    };
  }
}

// Cloudflare Turnstile, as on Galaxy's login (galaxy/src/app/login/form.tsx): every job application carries one of its
// tokens and the API checks it, so a script can't fill the careers inbox through this site. It shows only when Cloudflare wants a click. A send waits for the token (up to 30 seconds; at once without one if the widget errs or its
// script can't load), and a token works once. Without a site key (a laptop) there's no widget, and sends go without one.
// `asking`: it's showing, and waits for that click, so the page can make room for it. `theme`: for a page that's always
// dark; else it goes by the visitor's own setting.
// ponytail: a copy of Galaxy's hook; one shared package if Galaxy and the site ever need to change it together.
export function useTurnstile(siteKey?: string, theme?: "dark") {
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiting = useRef<((t?: string) => void) | null>(null);
  const failed = useRef(false); // the script didn't load
  const draw = useCallback(() => {
    if (!siteKey || !box.current || !window.turnstile || id.current) return;
    id.current = window.turnstile.render(box.current, {
      sitekey: siteKey,
      appearance: "interaction-only",
      ...(theme && { theme }),
      callback: (t) => {
        setAsking(false);
        token.current = t;
        waiting.current?.(t);
      },
      "expired-callback": () => (token.current = null),
      "error-callback": () => {
        setAsking(false);
        waiting.current?.(); // send without one now; the API decides
      },
      "before-interactive-callback": () => setAsking(true),
      "after-interactive-callback": () => setAsking(false),
    });
  }, [siteKey, theme]);
  // Drawn here as well as when the script is ready: Next hides a page it leaves and shows it again on Back (React's
  // Activity), which runs this again but not the script's onReady. Hidden, the widget and any token it gave go.
  useEffect(() => {
    draw();
    return () => {
      if (id.current) window.turnstile?.remove(id.current);
      id.current = null;
      token.current = null;
      setAsking(false);
    };
  }, [draw]);
  const take = async () => {
    if (!siteKey || failed.current) return undefined;
    const t =
      token.current ??
      (await new Promise<string | undefined>((done) => {
        waiting.current = done;
        setTimeout(() => done(undefined), 30_000);
      }));
    waiting.current = null;
    token.current = null;
    if (t && id.current) window.turnstile?.reset(id.current);
    return t;
  };
  const widget = siteKey ? (
    <>
      <div ref={box} />
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={draw}
        onError={() => {
          failed.current = true;
          waiting.current?.();
        }}
      />
    </>
  ) : null;
  return { take, widget, asking };
}
