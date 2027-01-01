import { indiaDay } from "@orbit/contract";

// The host page's pure bits (plan F52 W34), so host.test.ts runs them on Node.

/** The website's name: "theatticcollective.in" for https://www.theatticcollective.in/, the host without www and the path
 * without its trailing slashes; no query, fragment or user:pw@. Null for anything not https, or with nothing left. */
export function siteLabel(url: string | null): string | null {
  if (!url || !/^https:\/\//i.test(url)) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").replace(/\.$/, "");
  return host ? `${host}${u.pathname.replace(/\/+$/, "")}` : null;
}

// India's month, as a number that only grows
const month = (t: number) => {
  const d = new Date(t + 330 * 60_000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/** A card's day: "Sat 12" this month, "Sat 14 Feb" in any other (owner, 16 Dec 2026, F52 question 3). */
export function cardDay(at: string, now: number): string {
  const d = indiaDay(at);
  return month(Date.parse(at)) === month(now) ? d.slice(0, d.lastIndexOf(" ")) : d;
}
