import type { ClaimOffer } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { oneDay, day, days, timeUp } from "../../../format";
import { apiFetch } from "../../../../session";
import { Band } from "../../../(home)/band";
import { Fact } from "../../../(home)/detail";
import t from "../../t/[link]/ticket.module.css";
import { isLink } from "./link";
import { ClaimButton } from "./button";
import s from "./claim.module.css";

// A claim link someone sent, heyorbit.in/claim/<link> (APP16): who has a ticket for you, for what, and one button that
// makes it yours, by way of sign-in when signed out; a seat on a hackathon team says which team (APP23). On an Android phone with Orbit the link opens there
// instead (app.json's intent filter). Whoever has the link can take the ticket, so the page stays out of search and the link out of logs.

export const metadata: Metadata = { title: "A ticket for you", robots: { index: false, follow: false }, referrer: "same-origin" };

export default function ClaimScreen({ params }: PageProps<"/claim/[link]">) {
  return (
    <Suspense fallback={<div className={t.space} />}>
      <ClaimPage params={params} />
    </Suspense>
  );
}

// What the link gives; "gone" when it's closed, used up or cut short; null when the API can't be reached. The link goes in
// the body, so no log there holds it.
async function read(link: string): Promise<ClaimOffer | "gone" | null> {
  await connection();
  if (!isLink(link)) return "gone";
  const r = await apiFetch<ClaimOffer>("POST", "/public/claim", { body: { link } });
  return r.ok ? r.data : r.status === 404 ? "gone" : null;
}

async function ClaimPage({ params }: { params: PageProps<"/claim/[link]">["params"] }) {
  const { link } = await params;
  const o = await read(link);
  if (!o || o === "gone")
    return (
      <>
        <Band title={o ? "This link isn’t open any more" : "This page can’t load right now"} className={t.gone}>
          <p className={t.say}>{o ? "Someone may have claimed it already. Ask your friend for a new one." : "Try again in a minute."}</p>
          <div className={t.then}>
            <a href={o ? "/explore" : `/claim/${link}`} className={`button ${t.act}`}>
              {o ? "See what’s on" : "Try again"}
            </a>
          </div>
        </Band>
        <div aria-hidden="true" className={t.after} />
      </>
    );
  const e = o.event;
  const who = o.from ?? "A friend";
  return (
    <>
      <Band title={o.team ? `Join ${o.team}` : `${who} has a ${o.whole ? "ticket" : "seat"} for you`} className={t.gone}>
        <p className={t.say}>
          {e.title}, by {e.host.name}
        </p>
      </Band>
      <section aria-label="The ticket" className={s.body}>
        <div className={s.facts}>
          <Fact big value={timeUp(e.startsAt)} label={oneDay(e.startsAt, e.endsAt) ? day(e.startsAt) : days(e.startsAt, e.endsAt)} />
          <Fact value={e.place?.venue ?? "Online"} label={e.place?.address} />
          <Fact value={o.ticketType.name} label={o.minAge ? <span className="num">{o.minAge}+ only</span> : undefined} />
        </div>
        <ClaimButton link={link} team={!!o.team} />
        <p className={s.note}>{who}{o.team ? " and the team" : ""} will see your name.</p>
      </section>
    </>
  );
}
