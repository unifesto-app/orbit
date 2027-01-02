"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useShare } from "../../(home)/event/[slug]/share";
import { letters } from "../_event/rules";
import { tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { leaveJust } from "../_ticket/just";
import { Words } from "../_ticket/nothing";
import { claim } from "./actions";
import s from "./claim.module.css";
import { type Answer, type Offer, sayOf, type Way, whyOf } from "./rules";
import { GONE, MAYBE_YOURS } from "./words";

const OFFLINE = "Can’t reach Orbit right now. Try again in a minute."; // session.ts's, for a tap that never got there

/** A claim link's page: a friend's ticket comes apart, and one piece of it says You. */
export function Claim({ link, offer: o, signedIn }: { link: string; offer: Offer; signedIn: boolean }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [no, setNo] = useState<Extract<Answer, { no: unknown }> | null>(null);
  const going = useRef(false); // two taps in one tick are one
  const title = useRef<HTMLHeadingElement>(null);

  // The browser kept the page as it was left, on its way to the ticket or to sign in
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      going.current = false;
      setBusy(false);
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  // What's in the way is said in the title first
  useEffect(() => {
    if (no) title.current?.focus();
  }, [no]);

  const take = async () => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    setSaid(null);
    const r: Answer | null = await claim(link, o.event.id).catch((e) => {
      if (!unstable_isUnrecognizedActionError(e)) return { said: OFFLINE };
      location.reload(); // a page from before a deploy
      return null;
    });
    // A full load, not the router: the ticket's no-referrer header (next.config.ts) holds from the start
    if (r && "go" in r) {
      if (r.go && !r.before) leaveJust(r.go, { as: "claimed", from: o.from });
      return location.assign(new URL(r.go ? `/t/${r.go}` : "/account", location.origin));
    }
    if (!r || "out" in r) return r && location.assign(new URL(`/login?next=${encodeURIComponent(`/claim/${link}`)}`, location.origin));
    going.current = false;
    setBusy(false);
    if ("said" in r) setSaid(r.said);
    else setNo(r);
  };

  if (no?.no === "notFound")
    return (
      <Words title={GONE.title} line={no.mine ? MAYBE_YOURS : GONE.line} ref={title}>
        <a href={no.mine ? `/t/${no.mine}` : "/explore"} className={`${glass.btn} ${glass.bright}`}>
          {no.mine ? "See my ticket" : "See what’s on"}
        </a>
      </Words>
    );

  const offer = sayOf(o, signedIn);
  const why = no && whyOf(o, { ...no, no: no.no as Exclude<typeof no.no, "notFound"> });
  const { photo } = o.event;
  const friend = o.from && (why ? !why.own : !!o.team);
  return (
    <div className={s.claim} data-whole={o.whole && !why ? "" : undefined}>
      <div className={s.head}>
        {!why && offer.letters && (
          <span aria-hidden="true" className={s.disc}>
            {offer.letters}
          </span>
        )}
        <h1 ref={title} tabIndex={-1} {...tall(why?.title ?? offer.title)}>
          {why?.title ?? offer.title}
        </h1>
      </div>
      <div className={s.pieces}>
        <section aria-label="The event" className={s.theirs} data-bare={photo ? undefined : ""}>
          {photo && (
            <div className={s.photo}>
              {/* The API's /media link, already sized; next/image would fetch it again through this server. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="" fetchPriority="high" />
            </div>
          )}
          <div className={s.what}>
            <h2 {...tall(o.event.title)}>{o.event.title}</h2>
            <p>{o.event.when}</p>
          </div>
          <div className={s.where}>
            <p className={s.venue}>{o.event.venue}</p>
            {o.event.address && <p>{o.event.address}</p>}
            {friend && (
              <div className={s.friend}>
                <span aria-hidden="true">{letters(o.from!)}</span>
                <p>{o.from}’s ticket</p>
              </div>
            )}
          </div>
        </section>
        <section aria-label="Your ticket" className={s.yours} data-no={why ? "" : undefined}>
          {why ? (
            <>
              <p className={s.why}>{why.line}</p>
              <div>
                <On way={why.way} title={o.event.title} link={link} />
              </div>
            </>
          ) : (
            <>
              <div>
                <p className={s.you}>You</p>
                <p className={s.type}>{o.type}</p>
                {o.minAge && <p className={s.small}>{o.minAge}+ only. Bring a photo ID.</p>}
              </div>
              <div className={s.act}>
                {said && (
                  <p role="alert" className={s.said}>
                    {said}
                  </p>
                )}
                <button type="button" onClick={() => void take()} disabled={busy} className={`${glass.btn} ${glass.ink} ${s.go}`}>
                  {o.team ? (busy ? "Joining…" : "Join the team") : busy ? "Claiming…" : "Claim my ticket"}
                </button>
                <p className={`${s.small} ${s.note}`}>{offer.note}</p>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** The way on. Share it is for a link of their own, and the one place a claim link is ever shared from. */
function On({ way, title, link }: { way: Way; title: string; link: string }) {
  const { note, share } = useShare(title, `/claim/${link}`);
  const look = `${glass.btn} ${glass.ink}`;
  if ("href" in way)
    return (
      <a href={way.href} className={look}>
        {way.label}
      </a>
    );
  return (
    <>
      <button type="button" onClick={share} className={look}>
        {note || way.label}
      </button>
      <span role="status" className="sr-only">
        {note}
      </span>
    </>
  );
}
