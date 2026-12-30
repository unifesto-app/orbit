// Asking Orbit to verify a host, as both Event Partner and the Console put it (EVENT23): the link's check before it's
// sent, and the link as people read it. The rules are the API's (hosts.ts, VerifyLink).
import { type HostVerification, VerifyLink } from "./hosts.ts";
import { indiaDay } from "./status.ts";

/** A link as shown and typed: no https://, and no lone slash after the site. */
export const shownLink = (link: string) => link.replace(/^https:\/\//i, "").replace(/^([^/?#]+)\/$/, "$1");

/** What the link field starts with: the last ask's while there is one (a decline), else the host's own website. */
export const linkDraft = (v: HostVerification, website: string | null) => shownLink(v.link ?? website ?? "");

/** The link to send, or why it can't go. */
export function checkLink(typed: string): { link: string; why?: undefined } | { link?: undefined; why: string } {
  const r = VerifyLink.safeParse(typed);
  if (r.success) return { link: r.data };
  const i = r.error.issues[0]!;
  return { why: i.code === "too_small" ? "Add your link first" : i.code === "too_big" ? "That link is too long. Use a shorter one" : i.message };
}

/** Withdrawing an ask that isn't open any more (the API's 404): Orbit answered it, or another Admin withdrew it. */
export const VERIFY_GONE = "That ask isn’t open any more.";

/** Since when a host is verified: "Wed 30 Dec 2026", in India time. */
export const sinceDay = (at: string) => `${indiaDay(at)} ${new Date(Date.parse(at) + 330 * 60_000).getUTCFullYear()}`;
/** What a verified host should know before a rename. */
export const TICK_GOES = "If you change your name, the tick goes and you can ask again.";
