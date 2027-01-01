"use server";

import { type EventCard, hiddenFrom, type HostCard, type Me, type MyInterests } from "@orbit/contract";
import { ask, isOut } from "../../../account";
import { under21 } from "../../(home)/age";
import { read } from "../../(home)/data";
import { followedNext, followSays, kindSays, type Said } from "./banners";
import { homeNext } from "./data";
import { daysUnder21 } from "./rules";

/** Home's banner for whoever is signed in with no ticket today: a host they follow who's on this week, else the kind they
 * picked with most on. Asked once the page has drawn, so the page stays one for everyone; only the banner's own words go
 * to the browser, never whom they follow or what they picked. Null when there's neither, or it can't be read. */
export async function forYou(): Promise<Said | null> {
  const [who, follows, picked, { week, now }] = await Promise.all([ask<Me>("GET", "/me"), ask<Pick<HostCard, "id">[]>("GET", "/me/follows"), ask<MyInterests>("GET", "/me/interests"), homeNext()]);
  if (!who || isOut(who) || !week) return null;
  // Someone whose age couldn't be read is shown nothing 21+
  const young = !who.ok || hiddenFrom({ minAge: 21 }, who.data, now);
  const days = young ? daysUnder21(week) : week;
  const next = follows?.ok ? followedNext(follows.data, days.flatMap((d) => d.events), now) : null;
  if (next) {
    const dates = await read(`/public/hosts/${next.host.slug}/events`, (r: { upcoming?: EventCard[] }) => r.upcoming ?? []).catch(() => null);
    return followSays(next, dates && young ? under21(dates) : dates, now);
  }
  return kindSays((picked?.ok && picked.data.interests) || [], days, now);
}
