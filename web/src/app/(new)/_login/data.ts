import { type ClaimOffer, CLIENT_HEADER, type DoorPage, type EventCard, HOST_KINDS, TicketLink } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { readEvent } from "../../(home)/event/[slug]/event";
import { readHost } from "../../(home)/h/[slug]/host";
import { API_URL } from "../../api";
import { homeNext } from "../_home/data";
import { cameFor, CARRY_ON, onTonight, tonightsPick, whenLine } from "./rules";

// What sign-in shows of what someone came for: only what that page shows anyone signed out, read as nobody. The address
// is anyone's to make up, so a slug or a link is checked before it's asked for. Every read gives up in 3 seconds and
// fails quietly, and the field never waits for one.

export type Shown = { picture: string | null; poster: boolean; name: string; line: string };

/** A claim link's or the Door's QR's page. Whoever has the link can take the ticket, so it goes in the body, where no log
 * has it, and its answer is kept for this request alone. Looking takes nothing. */
const byLink = cache(async (path: "/public/claim" | "/public/door", link: string): Promise<unknown> => {
  if (!TicketLink.safeParse({ link }).success) return null;
  await connection();
  const res = await fetch(API_URL + path, {
    method: "POST",
    headers: { "content-type": "application/json", [CLIENT_HEADER]: "web" },
    body: JSON.stringify({ link }),
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  return res?.ok ? await res.json().catch(() => null) : null;
});
const claim = (link: string) => byLink("/public/claim", link) as Promise<ClaimOffer | null>;
const door = (link: string) => byLink("/public/door", link) as Promise<DoorPage | null>;

/** "Sign in to pay", once the Door's page says there's something to: a free ticket has nothing. */
export const doorTitle = async (link: string, pay: string) => ((await door(link))?.breakdown ? pay : CARRY_ON);

const ofEvent = (e: Pick<EventCard, "title" | "wide" | "poster">, line: string): Shown => ({ picture: e.wide ?? e.poster, poster: !e.wide && !!e.poster, name: e.title, line });

async function theirs(next: string): Promise<Shown | null> {
  const { kind, key } = cameFor(next);
  if (kind === "event") {
    const e = await readEvent(key);
    return e && e !== "missing" ? ofEvent(e, whenLine(e, Date.now())) : null;
  }
  if (kind === "host") {
    const h = await readHost(key);
    return h && h !== "missing" ? { picture: h.banner, poster: false, name: h.name, line: `${HOST_KINDS[h.kind]} in ${h.city}` } : null;
  }
  if (kind === "claim") {
    const c = await claim(key);
    return c && ofEvent(c.event, `A ticket from ${c.from ?? "a friend"}`); // the giver's first name is all the API says
  }
  if (kind === "door") {
    const d = await door(key);
    return d && ofEvent(d.event, whenLine(d.event, Date.now()));
  }
  return null;
}

/** What they came for; with nothing to show of it, one event on tonight; and null with none on. */
export async function shown(next: string): Promise<Shown | null> {
  await connection();
  const x = await theirs(next).catch(() => null);
  if (x) return x;
  const home = await homeNext().catch(() => null);
  const now = Date.now();
  const e = tonightsPick(home?.week?.[0]?.events ?? [], now);
  return e ? ofEvent(e, onTonight(e, now)) : null;
}
