"use server";

import { type EventCard, hiddenFrom, type HostCard, type Me, type MyInterests } from "@orbit/contract";
import { ask, isOut } from "../../../account";
import { under21 } from "../../(home)/age";
import { read } from "../../(home)/data";
import { followedNext, followSays, inCity, kindSays, type Said } from "./banners";
import { homeNext } from "./data";
import { daysUnder21 } from "./rules";

/** Home's banner for whoever is signed in with no ticket today: a host they follow who's on this week, else the kind they
 * picked with most on, in the city they chose if they did. Asked once the page has drawn, so the page stays one for
 * everyone; only the banner's own words go to the browser, never whom they follow or what they picked. Null when there's
 * neither, undefined when it couldn't be read. `city` comes from the browser, so it may be anything. */
export async function forYou(city: string | null): Promise<Said | null | undefined> {
  const at = typeof city === "string" ? city : null;
  const [who, follows, picked, { week, now }] = await Promise.all([ask<Me>("GET", "/me"), ask<Pick<HostCard, "id">[]>("GET", "/me/follows"), ask<MyInterests>("GET", "/me/interests"), homeNext()]);
  if (!who || isOut(who)) return null;
  if (!week || !follows?.ok) return undefined; // not knowing whom they follow, a kind isn't shown in a host's place
  // Someone whose age couldn't be read is shown nothing 21+
  const young = !who.ok || hiddenFrom({ minAge: 21 }, who.data, now);
  const days = inCity(young ? daysUnder21(week) : week, at);
  const next = follows?.ok ? followedNext(follows.data, days.flatMap((d) => d.events), now) : null;
  if (next) {
    const dates = await read(`/public/hosts/${next.host.slug}/events`, (r: { upcoming?: EventCard[] }) => r.upcoming ?? []).catch(() => null);
    const there = dates?.filter((d) => !at || !d.place || d.place.city === at) ?? null;
    return followSays(next, there && young ? under21(there) : there, now);
  }
  return picked?.ok ? kindSays(picked.data.interests ?? [], days, now, at) : undefined;
}
