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
import { CHECKOUT_JS, openCheckout, type Paid } from "../../checkout";
import { Asks, letsIn, People, Statement, Status, Who } from "../../event/[slug]/book/book";
import s from "../../event/[slug]/book/book.module.css";
import { review } from "../../event/[slug]/book/fee";
import { answersOf, namesOf, others, unanswered } from "../../event/[slug]/book/names";
import { CONFIRMING, RELOAD, type Said, UNREACHED } from "../../event/[slug]/book/next";
import { book, check, order, still } from "./actions";
import d from "./door.module.css";
import { CHECKING, type Did, due, goSays, keepOrder, keptOrder, noRefund, type On, payNow, shutOf, tapWait, type View } from "./door.ts";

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
  // Straight on to a ticket paid for here: loaded whole, for its no-referrer header, and not a step to come back to.
  useEffect(() => {
    if (v.ticket) location.replace(new URL(`/t/${v.ticket}`, location.origin));
  }, [v.ticket]);
  // Read again after a tap and it's over: its heading takes the focus the button had.
  const root = useRef<HTMLDivElement>(null);
  const was = useRef(v.screen);
  useEffect(() => {
    if (was.current === v.screen) return;
    was.current = v.screen;
    const h = root.current?.querySelector<HTMLElement>("#shut") ?? root.current?.querySelector<HTMLElement>("h1");
    if (h) focusOn(h);
  }, [v.screen]);
  return <div ref={root}>{shut ? <Shut link={link} shut={shut} v={v} /> : <Open link={link} v={v} />}</div>;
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

function Open({ link, v: { page: p, me, started } }: { link: string; v: View }) {
  const router = useRouter();
  const [drawing, draw] = useTransition(); // the page being read again: no Pay until what it says now is up
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<Said | null>(null);
  const [off, setOff] = useState(false); // nothing more can be paid here: sold out, or the money went back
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
  const last = useRef(-Infinity); // when the last read of an order's status started
  const times = useRef(0); // how many the page has made by itself
  const asking = useRef(false); // one at a time
  const paidOn = useRef<string>(undefined); // the order checkout said was paid
  const tapped = useRef(false);

  const take = (r: Did) => {
    if ("go" in r) {
      // As Book: a full load, so Razorpay's checkout goes with this page and the ticket's no-referrer header holds. Stays
      // busy while it opens.
      if (me) keepOrder(me.id, link, null);
      return location.assign(new URL(`/t/${r.go}`, location.origin));
    }
    if ("out" in r && !("wait" in r)) return router.push(login(link));
    if ("other" in r) return location.reload(); // drawn for the last person: afresh, for who's here now
    if ("wait" in r) {
      const { wait: text, ...on } = r;
      if (me) keepOrder(me.id, link, on);
      setSay(null);
      setWait({ text, ...on });
    } else if ("say" in r) {
      if (me) keepOrder(me.id, link, null);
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
      order: () => order(me.id, want).catch((e): Did => ({ say: lost(e) })),
      still: () => still(me.id).catch((e): Did => ({ say: lost(e) })),
      here: () => visit.current === here,
      shown: sums.total,
      open: (o) => {
        paidOn.current = undefined; // a new try at the same order, whose closing counts again
        return openCheckout(o, p.event.title, me, { paid: (x) => void finish(o, x), closed: () => paidOn.current !== o.orderId && void finish(o) });
      },
    });
    if (r === "left") return setBusy(false);
    if (r !== "open" && "wait" in r) last.current = performance.now(); // its status was just read
    if (r !== "open") return take(r);
  };
  // Checkout is done: said paid, or closed. Kept before it's asked about, as the page can go at any moment.
  const finish = async (o: PayOrder, paid?: Paid) => {
    const on: On = { orderId: o.orderId, amountPaise: o.amountPaise, paid: !!paid };
    if (paid) paidOn.current = o.orderId;
    keepOrder(me!.id, link, on);
    setSay(null);
    setWait({ text: paid ? CONFIRMING : CHECKING, ...on });
    asking.current = true;
    last.current = performance.now();
    const r = await check(on, paid).catch(lostOn(on));
    asking.current = false;
    take(paidOn.current === o.orderId && !paid ? { wait: CONFIRMING, ...on, paid: true } : r); // it said paid while the close was asked about
  };

  // Where the waited-on order stands: by itself, or on Check again, which waits its turn (door.ts GAP).
  const follow = async (on: On, tap: boolean) => {
    if (tap) {
      tapped.current = true;
      setBusy(true); // until the answer, the one already on its way too
    }
    if (asking.current) return;
    asking.current = true;
    const here = visit.current;
    const ms = tap ? tapWait(last.current, performance.now()) : 0;
    if (ms) await new Promise((done) => setTimeout(done, ms));
    last.current = performance.now();
    const r = await check(on).catch(lostOn(on));
    asking.current = false;
    if (visit.current === here) take(r);
    else setBusy(false); // left meanwhile: asked again when it's back
  };

  // Back on a page the phone dropped, or Next kept, with an order still open: it's followed before anything else.
  const onShow = useEffectEvent(() => {
    const on = me && keptOrder(me.id, link);
    if (!on) return;
    setWait({ text: on.paid ? CONFIRMING : CHECKING, ...on });
    void follow(on, false);
  });
  useEffect(() => {
    const soon = setTimeout(() => onShow()); // so development's mount, unmount, mount is one showing
    return () => clearTimeout(soon);
  }, []);
  useEffect(() => () => void visit.current++, []);
  const following = !!wait && !wait.out;
  const onTick = useEffectEvent(() => {
    if (!wait || asking.current || !due(last.current, performance.now(), times.current, document.visibilityState === "visible")) return;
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

  const count = (
    <>
      <span className="num">{n}</span> {n === 1 ? "ticket" : "tickets"}
    </>
  );
  const total = formatPrice(sums?.total ?? 0);
  const said = (className: string) => <Status className={className} text={wait?.text ?? say ?? undefined} />;
  const button = (className: string, wide: boolean) =>
    !me || wait?.out ? (
      <Link href={login(link)} prefetch={false} data-go className={`button ${className}`}>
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
                {!off && <p className={d.refund}>{noRefund(started)}</p>}
              </>
            ) : (
              <div className={`num ${s.big} ${d.free}`}>Free</div>
            )}
            {missing && !wait && !off && <p className={`${s.sub} ${d.missing}`}>{missing}</p>}
            {!off && button(s.cta, true)}
            {!wait && !off && (
              <p className={`${s.terms} ${d.terms}`}>
                {free ? "By booking you agree to Orbit’s " : "Paid through Razorpay. By paying you agree to Orbit’s "}
                <Link href="/terms">Terms</Link>.
              </p>
            )}
          </aside>
        </div>
        {!off && (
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
