"use client";

import { type Answer, formatPrice, type PayOrder } from "@orbit/contract";
import Link from "next/link";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { day, timeUp } from "../../../format";
import { Band } from "../../../(home)/band";
import { barGo, BuyBar } from "../../../(home)/detail";
import { Figures } from "../../../(home)/figures";
import { PAYING, payingNote } from "../../../words";
import { CHECKOUT_JS, openCheckout, type Paid } from "../../checkout";
import { Asks, letsIn, People, Statement, Status, Who } from "../../event/[slug]/book/book";
import s from "../../event/[slug]/book/book.module.css";
import { review } from "../../event/[slug]/book/fee";
import { answersOf, namesOf, others, unanswered } from "../../event/[slug]/book/names";
import { CONFIRMING, RELOAD, type Said, UNREACHED } from "../../event/[slug]/book/next";
import { book, check, order, still } from "./actions";
import d from "./door.module.css";
import { CHECKING, type Did, goSays, keepAfter, keepOrder, keptOrder, mayHaveRead, noRefund, type On, onOf, openKept, pacer, payNow, shownOf, shutOf, type View, waitOf } from "./door.ts";

// The Door's QR page as it's drawn (EVENT15, Take 28), in Book's Review layout and with its pieces: every state's words
// are door.ts's. Pay makes the order on the tap, checks its amount is the total shown, and opens Razorpay's checkout on
// it. While that money may still land there's no Pay, only Check again, and the page checks by itself too, as they're
// standing at the door.

const login = (link: string) => `/login?next=${encodeURIComponent(`/door/${link}`)}`;

// Words, not a control: focused so they're read out and Tab goes on from there, with no ring.
const focusOn = (el: HTMLElement) => {
  el.tabIndex = -1;
  el.style.outline = "none";
  el.focus();
};

export function Door({ link, v }: { link: string; v: View }) {
  const shut = shutOf(v);
  const [kept, setKept] = useState<boolean | null>(null); // run out: whether an order from here may still be paid; null until this tab is asked
  const me = v.me?.id;
  const ended = v.screen === "ended" && !!me;
  useEffect(() => {
    if (!ended) return;
    const soon = setTimeout(() => setKept(keptOrder(me, link) !== null));
    return () => (clearTimeout(soon), setKept(null));
  }, [ended, me, link]);
  const shown = shownOf(v.screen, !!me, kept);
  // Straight on to a ticket paid for here: loaded whole, for its no-referrer header, and not a step to come back to.
  useEffect(() => {
    if (v.ticket) location.replace(new URL(`/t/${v.ticket}`, location.origin));
  }, [v.ticket]);
  // Read again after a tap and it's over: its heading takes the focus the button had.
  const root = useRef<HTMLDivElement>(null);
  const was = useRef<typeof shown>(null);
  useEffect(() => {
    if (!shown || was.current === shown) return;
    const first = !was.current;
    was.current = shown;
    if (first) return;
    const h = root.current?.querySelector<HTMLElement>("#shut") ?? root.current?.querySelector<HTMLElement>("h1");
    if (h) focusOn(h);
  }, [shown]);
  return <div ref={root}>{!shown ? <div className={s.space} /> : shut && shown !== "open" ? <Shut link={link} shut={shut} v={v} /> : <Open link={link} v={v} onOver={ended ? () => setKept(false) : undefined} />}</div>;
}

const When = ({ v: { page: { event: e } } }: { v: View }) => (
  <Band title={e.title}>
    <p className={s.when}>
      <Figures text={day(e.startsAt)} /> · <span className="num">{timeUp(e.startsAt)}</span> · {e.place ? e.place.venue || e.place.area : "Online"}
    </p>
  </Band>
);

/** A state with nothing to pay. About them or the ticket, the event stays above it, as Book's; else the band says it. */
export function Shut({ link, shut, v }: { link: string; shut: NonNullable<ReturnType<typeof shutOf>>; v?: View }) {
  const [label, to] = shut.go ?? [];
  const href = to === "login" ? login(link) : to === "account" ? "/account" : to === "again" ? `/door/${link}` : `/t/${v?.ticket ?? v?.held?.link}`;
  // A full load for a ticket's header and for Try again, so the page is read afresh.
  const way = (className: string) =>
    label && (to === "login" || to === "account" ? <Link href={href} prefetch={false} className={className}>{label}</Link> : <a href={href} className={className}>{label}</a>);
  if (v && (v.screen === "young" || v.screen === "held"))
    return (
      <>
        <When v={v} />
        <section aria-labelledby="shut" className={s.shut}>
          <h2 id="shut">
            <Figures text={shut.title} />
          </h2>
          {shut.line && <p>{shut.line}</p>}
          {way(`button ${s.back}`)}
        </section>
      </>
    );
  return (
    <>
      <Band title={shut.title} className={s.gone}>
        {shut.line && <p className={s.say}>{shut.line}</p>}
        {label && <div className={s.then}>{way(`button ${s.back}`)}</div>}
      </Band>
      <div aria-hidden="true" className={s.after} />
    </>
  );
}

// `onOver`: the QR has run out, so this only follows an order made on it, then hands back.
function Open({ link, v: { page: p, me, started }, onOver }: { link: string; v: View; onOver?: () => void }) {
  const router = useRouter();
  const [drawing, draw] = useTransition(); // the page being read again: no Pay until what it says now is up
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<Said | null>(null);
  const [off, setOff] = useState(!!onOver); // nothing more can be paid here: sold out, or the money went back
  const [wait, setWait] = useState<({ text: Said; out?: true } & On) | null>(null); // an order whose money may still land
  const [typed, setTyped] = useState<string[]>([]);
  const [told, setTold] = useState<Answer[]>([]);
  const n = p.quantity;
  const sums = p.breakdown && review({ amountPaise: p.breakdown.amountPaise, breakdown: p.breakdown }, n);
  const free = !sums;
  const asks = me ? others(p.askNames, n) : 0;
  const names = namesOf(typed, asks);
  const asked = me ? p.questions : [];
  const open = unanswered(asked, told);
  const missing = !names ? "Add everyone’s name" : open ? `Answer ${open.ask}` : null;

  const visit = useRef(0); // up by one each time the page goes off screen, even when Next keeps it
  const [pace] = useState(() => pacer()); // when an order's status may be read again
  const times = useRef(0); // how many the page has made by itself
  const asking = useRef(false); // one at a time
  const paidOn = useRef<string>(undefined); // the order checkout said was paid
  const up = useRef(false); // checkout is open
  const tapped = useRef(false);

  const take = (r: Did) => {
    if (me) keepAfter(me.id, link, r);
    if ("go" in r) {
      // As Book: a full load, so Razorpay's checkout goes with this page and the ticket's no-referrer header holds. Stays
      // busy while it opens.
      return location.assign(new URL(`/t/${r.go}`, location.origin));
    }
    if ("out" in r && !("wait" in r)) {
      setBusy(false); // Next keeps this page, and they come back to it
      return router.push(login(link));
    }
    if ("other" in r) return location.reload(); // drawn for the last person: afresh, for who's here now
    if ("wait" in r) {
      setSay(null);
      setWait(waitOf(r));
    } else if ("say" in r) {
      if (onOver && !r.off) return onOver(); // nothing was taken, and there's no more paying here
      setWait(null);
      setSay(r.say);
      if (r.off) setOff(true);
      if (r.reread) draw(() => router.refresh());
    }
    setBusy(false);
  };
  // Lost on the way: before an order that's only said; about one, it's still waited on. A page from before a deploy has
  // to be loaded again, which finds the order it kept.
  const lost = (e: unknown): Said => (unstable_isUnrecognizedActionError(e) ? RELOAD : UNREACHED);
  const lostOn = (on: On) => (e: unknown): Did => ({ wait: !on.paid ? lost(e) : unstable_isUnrecognizedActionError(e) ? [CONFIRMING[0], "Reload the page to see your ticket."] : CONFIRMING, ...on });

  const go = async () => {
    if (!me || busy || drawing || wait || off || missing || !names) return;
    tapped.current = true;
    const want = { link, eventId: p.event.id, ticketTypeId: p.ticketType.id, quantity: n, names: p.askNames ? names : undefined, answers: answersOf(asked, told) };
    setSay(null);
    if (free) {
      setBusy(true);
      return take(await book(me.id, want).catch((e): Did => ({ say: lost(e) })));
    }
    if (!window.Razorpay) return setSay(["Razorpay’s checkout hasn’t loaded", "Check your connection and try again."]); // before an order takes the QR
    setBusy(true);
    const here = visit.current;
    const r = await payNow({
      // It reads an order that's open already, so it waits its turn too.
      order: async () => {
        await pace.turn(() => setSay(CHECKING)); // seconds, just after another read: said, as Pay is off
        setSay(null);
        if (visit.current !== here) return { say: UNREACHED }; // left: none is made, and this isn't said
        const r = await order(me.id, want).catch((e): Did => ({ say: lost(e) }));
        if (mayHaveRead(r)) pace.read();
        return r;
      },
      still: () => still(me.id).catch((e): Did => ({ say: lost(e) })),
      here: () => visit.current === here,
      shown: sums.total,
      open: (o) => {
        paidOn.current = undefined; // a new try at the same order, whose closing counts again
        const not = openKept(me.id, link, o, () => openCheckout(o, p.event.title, me, { paid: (x) => void finish(o, x), closed: () => paidOn.current !== o.orderId && void finish(o) }));
        up.current = !not;
        return not;
      },
    });
    if (r === "left") return; // what shows it again starts it afresh
    if (r !== "open") return take(r);
  };
  // Checkout is done: said paid, or closed. Kept before it's asked about, as the page can go at any moment. Said paid, it's
  // verified at once, which isn't a read of its status.
  const finish = async (o: PayOrder, paid?: Paid) => {
    up.current = false;
    const on = onOf(o, !!paid);
    if (paid) paidOn.current = o.orderId;
    keepOrder(me!.id, link, on);
    setSay(null);
    setWait({ text: paid ? CONFIRMING : CHECKING, ...on });
    asking.current = true;
    if (!paid) await pace.turn();
    if (!paid && paidOn.current === o.orderId) return; // it said paid meanwhile
    const r = await check(me!.id, on, paid).catch(lostOn(on));
    pace.read();
    asking.current = false;
    take(paidOn.current === o.orderId && !paid ? { wait: CONFIRMING, ...on, paid: true } : r); // it said paid while the close was asked about
  };

  // Where the waited-on order stands: by itself, or on Check again, which waits its turn (door.ts GAP).
  const follow = async (on: On, tap: boolean) => {
    if (tap) {
      tapped.current = true;
      setBusy(true); // until the answer, the one already on its way too
    }
    if (asking.current || !me) return;
    asking.current = true;
    const here = visit.current;
    await pace.turn();
    if (visit.current !== here) return; // left: asked again when it's back
    const r = await check(me.id, on).catch(lostOn(on));
    pace.read();
    if (visit.current !== here) return;
    asking.current = false;
    take(r);
  };

  // On screen, for the first time or again (the phone dropped it, or Next or the browser kept it): what was on its way is
  // over, and an order still open is followed before anything else.
  const onShow = useEffectEvent(() => {
    asking.current = false;
    setBusy(false);
    const on = (me && keptOrder(me.id, link)) || wait; // where storage is blocked, the one still up
    setWait(on ? { text: on.paid ? CONFIRMING : CHECKING, ...on } : null);
    if (on) void follow(on, false);
  });
  const onKept = useEffectEvent(() => {
    if (up.current) return; // checkout came back with the page, and says how it ended
    visit.current++;
    onShow();
    draw(() => router.refresh()); // as old as when they left it: paid since, it opens their ticket
  });
  useEffect(() => {
    const soon = setTimeout(() => onShow()); // so development's mount, unmount, mount is one showing
    const kept = (e: PageTransitionEvent) => e.persisted && onKept();
    window.addEventListener("pageshow", kept);
    return () => {
      clearTimeout(soon);
      window.removeEventListener("pageshow", kept);
    };
  }, []);
  useEffect(() => () => void visit.current++, []);
  const following = !!wait && !wait.out;
  const onTick = useEffectEvent(() => {
    if (!wait || asking.current || !pace.due(times.current, document.visibilityState === "visible")) return;
    times.current++;
    void follow(wait, false);
  });
  useEffect(() => {
    if (!following) return;
    times.current = 0;
    const tick = setInterval(() => onTick(), 1000);
    return () => clearInterval(tick);
  }, [following]);

  // The button is off while busy, so a keyboard's focus falls to the page: once answered, it goes to the button there now
  // (the column's, or a phone's bar's), or to what was said when there's none.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy || drawing || !tapped.current) return;
    tapped.current = false;
    const at = document.activeElement;
    if (at && at !== document.body && !(at as HTMLButtonElement).disabled) return;
    const seen = (q: string) => [...(root.current?.querySelectorAll<HTMLElement>(q) ?? [])].find((x) => x.offsetParent && !(x as HTMLButtonElement).disabled);
    const go = seen("[data-go]"), words = seen("[role=status]");
    if (go) go.focus();
    else if (words) focusOn(words);
  }, [busy, drawing]);

  const over = off && !wait; // nothing to tap
  const count = (
    <>
      <span className="num">{n}</span> {n === 1 ? "ticket" : "tickets"}
    </>
  );
  const total = formatPrice(sums?.total ?? 0);
  const said = (className: string) => <Status className={className} text={wait?.text ?? say ?? undefined} />;
  const button = (className: string, wide: boolean) =>
    !me || wait?.out ? (
      <Link href={login(link)} prefetch={false} data-go className={`button ${className}`} onClick={() => wait?.paid && sessionStorage.setItem(PAYING, payingNote(`/door/${link}`, Date.now()))}>
        {me ? "Sign in" : goSays(free, false)}
      </Link>
    ) : wait ? (
      <button type="button" data-go className={`button ${className}`} disabled={busy} onClick={() => void follow(wait, true)}>
        Check again
      </button>
    ) : (
      <button type="button" data-go className={`button ${className}`} disabled={!!missing || busy || drawing} onClick={() => void go()}>
        {wide && !free ? <span>{goSays(false, true)} <span className="num">{total}</span></span> : goSays(free, true)}
      </button>
    );

  return (
    <>
      <When v={{ page: p, me, started, screen: "open" }} />
      <div ref={root} className={s.bk}>
        {me && !free && <Script src={CHECKOUT_JS} strategy="afterInteractive" />}
        {said(s.top)}
        <div className={`${s.grid} ${s.flat}`}>
          <section aria-label="Your tickets" className={s.main}>
            <ul className={`${s.list} ${d.list}`}>
              <li className={s.fact}>
                <span className={s.name}>
                  <span className="num">{n}</span> {p.ticketType.name} {n === 1 ? "ticket" : "tickets"}
                </span>
                <span className={s.line}>
                  <Figures text={letsIn(n)} />
                </span>
              </li>
              {me && <Who me={me} as={free ? "Booking" : "Paying"} />}
            </ul>
            <People count={asks} typed={typed} onType={setTyped} off={busy || !!wait || off} />
            <Asks host={p.event.host.name} asked={asked} told={told} onTell={setTold} off={busy || !!wait || off} />
          </section>

          <aside className={s.col} aria-label="What you pay">
            {said(s.said)}
            {sums ? (
              <>
                <Statement n={n} sums={sums} included={p.breakdown!.feeIncluded} />
                {!over && <p className={d.refund}>{noRefund(started)}</p>}
              </>
            ) : (
              <div className={`num ${s.big} ${d.free}`}>Free</div>
            )}
            {missing && !wait && !over && <p className={`${s.sub} ${d.missing}`}>{missing}</p>}
            {!over && button(s.cta, true)}
            {!wait && !over && (
              <p className={`${s.terms} ${d.terms}`}>
                {free ? "By booking you agree to Orbit’s " : "Paid through Razorpay. By paying you agree to Orbit’s "}
                <Link href="/terms">Terms</Link>.
              </p>
            )}
          </aside>
        </div>
        {!over && (
          <BuyBar
            region="Order total"
            price={total}
            when={missing && !wait ? <span className={s.why}>{missing}</span> : free ? count : <>Total · {count}</>}
            act={button(barGo, false)}
          />
        )}
      </div>
    </>
  );
}
