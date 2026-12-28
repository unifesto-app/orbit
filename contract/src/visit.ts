import { z } from "zod";

// The site's own visit log (owner, 19 Nov 2026: "website and pages analytics in galaxy web", "Our own visit log"): one
// row per page view of heyorbit.in, no cookies. The browser sends a view when a page opens, and "leave" with the time
// the page was visible and its Core Web Vitals. A row keeps only what the sums use (page, source, app and system names,
// place, times), never the address, browser string or link. Each visitor is a code over the address's network and
// browser, keyed by a salt that is random each day and deleted after it, so a code can't be remade once its day is over.

// Every opening's page counts as one, "/careers/[slug]", and every event's as "/event/[slug]" (web visit.tsx), so the
// list stays short.
export const PAGES = ["/", "/terms", "/privacy", "/careers", "/careers/[slug]", "/for-hosts", "/explore", "/delete-account", "/event/[slug]", "/event/[slug]/book", "/h/[slug]", "/h/[slug]/book", "/p/[id]", "/t/[id]", "/claim/[id]"] as const;

// No NUL anywhere: Postgres refuses it in text and jsonb.
const text = (max: number) => z.string().trim().max(max).refine((v) => !v.includes("\0"));
const short = text(200);
const id = z.string().uuid();

const ms = (max: number) => z.number().int().min(0).max(max);

// POST /public/visit, from the web's own server (web /v), which adds what the request's headers say.
export const VisitHit = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("view"),
    id,
    path: z.enum(PAGES),
    // What the view says about itself; nothing here is proof of anything. From Cloudflare's headers on the web request:
    // country always, the rest only with its visitor location headers on.
    country: text(8).optional(),
    region: short.optional(),
    city: short.optional(),
    userAgent: text(500).optional(), // from the browser's request
    // From the page itself: where the visitor came from, how the link was tagged, and their device.
    referrer: text(1000).optional(),
    utm: z.record(text(40), short).refine((o) => Object.keys(o).length <= 10).optional(),
    timezone: text(64).optional(),
    language: text(35).optional(),
    screen: text(20).optional(), // "390x844@3"
  }),
  z.object({
    kind: z.literal("leave"),
    id,
    ms: ms(6 * 3600_000), // time the page was visible so far; sent each time it's hidden, the largest kept
    lcp: ms(120_000).optional(),
    inp: ms(120_000).optional(),
    ttfb: ms(120_000).optional(),
    cls: z.number().min(0).max(100).optional(),
  }),
]);
export type VisitHit = z.infer<typeof VisitHit>;

// GET /galaxy/website/stats: the last 30 days of visits, for People holders. Days are India's (IST). Every visitor is
// one visitor-day (the code changes daily), counted under the source of their first view that day.
export type SiteStats = {
  since: string | null; // the first logged day ("2026-11-19")
  visitors: number;
  views: number;
  today: { visitors: number; views: number };
  days: { day: string; visitors: number; views: number }[]; // 30, oldest first
  sources: { name: string; visitors: number }[]; // most visitors first, top 12 and "Others"
  pages: { name: string; views: number; visitors: number; seconds: number | null }[]; // median visible seconds a view
  seconds: number | null; // median visible seconds a view, all pages
  os: Tally; // visitors
  apps: Tally;
  countries: Tally;
  cities: Tally;
  vitals: { lcp: number | null; inp: number | null; cls: number | null; ttfb: number | null; samples: number }; // 75th percentile
};

// What a visit's user agent says, at a glance (owner, 18 Nov 2026: "need all available useful analytics"): the app or
// browser, and the system.
// ponytail: a few common names, not a parser.
export function deviceOf(ua?: string | null): { app: string | null; os: string | null } {
  if (!ua) return { app: null, os: null };
  const app = /Instagram/.test(ua)
    ? "Instagram"
    : /FBAN|FBAV/.test(ua)
      ? "Facebook"
      : /LinkedInApp/.test(ua)
        ? "LinkedIn"
        : /Twitter for|TwitterAndroid/.test(ua)
          ? "X"
          : /Edg\/|EdgiOS|EdgA\//.test(ua)
            ? "Edge"
            : /CriOS|Chrome\//.test(ua)
              ? "Chrome"
              : /FxiOS|Firefox\//.test(ua)
                ? "Firefox"
                : /Safari\//.test(ua)
                  ? "Safari"
                  : null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  return { app, os };
}

// Where a visit came from, as one name: the link's utm_source, else the referring site (heyorbit.in itself is none),
// else the app whose browser opened the page (in-app browsers often send no referrer), else Direct.
// The old waitlist's share button tagged its link utm_source=waitlist; those links are still about.
export const SHARED = "Shared by a member";
// A tag, a referring host, or an Android app's package (android-app://com.whatsapp/), each to one name.
const SOURCES: [RegExp, string][] = [
  [/^(ig|insta|instagram)$|(^|\.)instagram\.com$|^com\.instagram\.android$/, "Instagram"],
  [/^(li|linkedin)$|(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/, "LinkedIn"],
  [/^(x|tw|twitter)$|^t\.co$|(^|\.)(x|twitter)\.com$|^com\.twitter\.android$/, "X"],
  [/^(wa|whatsapp)$|(^|\.)whatsapp\.(com|net)$|^wa\.me$|^l\.wl\.co$|^com\.whatsapp(\.w4b)?$/, "WhatsApp"],
  [/^(fb|facebook)$|(^|\.)facebook\.com$|^fb\.me$|^com\.facebook\.(katana|lite)$/, "Facebook"],
  [/^waitlist$/, SHARED],
  [/^google$|(^|\.)google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$|^com\.google\.android\.[a-z.]+$/, "Google"],
  [/^direct$/, "Direct"],
];
const named = (s: string) => SOURCES.find(([re]) => re.test(s))?.[1];
export function sourceOf(r: { referrer?: string | null; utm?: Record<string, string> | null; userAgent?: string | null }): string {
  const tag = r.utm?.utm_source?.trim().toLowerCase();
  if (tag) return named(tag) ?? tag.slice(0, 40);
  let host: string | null = null;
  try {
    host = r.referrer ? new URL(r.referrer).hostname.replace(/^www\./, "").toLowerCase() : null;
  } catch {}
  if (host && host !== "heyorbit.in" && !host.endsWith(".heyorbit.in")) return named(host) ?? host.slice(0, 40); // our own pages are no source
  const app = deviceOf(r.userAgent).app;
  return app && ["Instagram", "Facebook", "LinkedIn", "X"].includes(app) ? app : "Direct";
}

// A count per name, most first.
export type Tally = { name: string; count: number }[];
