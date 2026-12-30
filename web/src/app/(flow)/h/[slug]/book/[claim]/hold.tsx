"use client";

import { formatPrice, type MySlot, type PayOrder, type StationRow } from "@orbit/contract";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { calendarLink, day, directions, timeUp } from "../../../../../format";
import { Icon } from "../../../../../icons";
import { Band } from "../../../../../(home)/band";
import { barGo, BuyBar, Fact } from "../../../../../(home)/detail";
import { Figures } from "../../../../../(home)/figures";
import { hold } from "../../../../../(home)/h/[slug]/actions";
import { forget, remember, remembered } from "../../../../../(home)/h/[slug]/held.ts";
import { hoursOf, type Refusal, units, UNREACHED, whenLine } from "../../../../../(home)/h/[slug]/venue.ts";
import { CHECKOUT_JS, openCheckout, type Paid } from "../../../../checkout";
import { Line, Status } from "../../../../event/[slug]/book/book";
import b from "../../../../event/[slug]/book/book.module.css";
import { review } from "../../../../event/[slug]/book/fee";
import { onLeave } from "../../../../leave";
import { Qr } from "../../../../t/[link]/qr";
import t from "../../../../t/[link]/ticket.module.css";
import { book, cancel, letGo, look, paidFor } from "./actions";
import { Down } from "./down";
import s from "./hold.module.css";
import type { Look, Mine } from "./look";
import { cameBack, cancelLine, cancelSays, canLetGo, clock, doOf, hoursIn, isClear, leftMs, lineOf, mathOf, mineAfter, type Money, sameTerms, sentBack, spoken, stateOf, STATUS, WAITS } from "./slot.ts";

// A slot held for 10 minutes, then booked (WEB52). Everything here is what the API last said (slot.ts); the page only
// counts down between its answers, and asks again whenever that could be out of date: on showing, on coming back to the
// front, after the laptop slept, and at zero, before it says the hold ran out. A priced one is paid for here (WEB53): its
// statement is the API's order's, Pay asks where it all stands once more before Razorpay's checkout opens, and what
// checkout says is only a reason to ask again. While money may be on its way there's no Pay, Let go or Hold again. A booked
// one is cancelled here until the venue's cut-off (WEB54), on a second tap.

// A moment, on both of the device's clocks. The monotonic one stops while a Mac sleeps and the other can be set back, so
// the time since is the larger: wrong, it only makes us ask the API early.
type Mark = { date: number; mono: number };
const mark = (): Mark => ({ date: Date.now(), mono: performance.now() });
const since = (m: Mark | null) => (m ? Math.max(Date.now() - m.date, performance.now() - m.mono, 0) : 0);

type Props = {
  host: { id: string; slug: string; name: string };
  where: { area: string; address: string; lat: number; lng: number } | null;
  me: { name: string | null; email: string | null; phone: string | null };
  station?: StationRow; // its prices now, for the statement's maths
  drawn: MySlot; // as the server read it
};

export function Hold({ host, where, me, station, drawn }: Props) {
  const router = useRouter();
  const [slot, setSlot] = useState(drawn);
  const [left, setLeft] = useState(() => leftMs(drawn, 0)); // whole seconds, so it draws once a second
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<Refusal | null>(null); // what the last tap came to, when nothing
  const [money, setMoney] = useState<Money>(drawn.order ? "asking" : "clear");
  const [order, setOrder] = useState<PayOrder | null>(null); // the statement, and what Pay opens
  const [asking, setAsking] = useState(true); // until the first answer about the order
  const [no, setNo] = useState<Refusal | null>(null); // why the API gave no order, as of its last answer
  const [on, setOn] = useState<string>(); // the order whose money isn't clear
  const [twice, setTwice] = useState(false); // booked, and this page's payment was a second one: it went back
  const [why, setWhy] = useState<string>(); // why the money went back, when the API says
  const [failed, setFailed] = useState(false); // at zero, and the API can't be asked
  const [sure, setSure] = useState(false); // Cancel booking was tapped: asked once more
  const [cancelled, setCancelled] = useState(false); // by them, here
  const [qr, setQr] = useState(drawn.qr); // the last there was: the API sends none once it's over, and it stays, faded
  const [back, setBack] = useState(""); // the pick to go back to the venue with
  // A page Next or the browser kept, shown again: whose it is isn't known until the API answers, as someone else may have
  // signed in since. Until then nothing of it is drawn, and "down" is no answer. Never on the first showing, nor on a tab
  // coming back to the front.
  const [unsure, setUnsure] = useState<"asking" | "down" | null>(null);
  const claim = slot.id;
  const state = stateOf(slot);
  const free = slot.totalPaise === 0;
  const venue = `/h/${host.slug}`;

  // The slot with when its read was sent (a slow answer never adds time), changed together, so a tick can't count one from
  // the other's time.
  const at = useRef<{ slot: MySlot; sent: Mark | null }>({ slot: drawn, sent: null });
  const turn = useRef(0); // the newest read or tap: an answer to an older one is dropped
  const reading = useRef(false);
  const acting = useRef(false);
  const holding = useRef(false); // a Hold again not answered yet, whatever was left and come back to since
  const shown = useRef(false);
  const leaving = useRef(false); // off to sign-in, or drawn again by the server: once is enough
  const asked = useRef<number | null>(null);
  const last = useRef<Mark | null>(null); // the last tick, so a gap says it slept

  const msLeft = () => leftMs(at.current.slot, since(at.current.sent));
  const count = () => {
    const ms = msLeft();
    setLeft(Math.floor(ms / 1000) * 1000);
    return ms;
  };
  const lost = useRef<number | null>(null); // when a cancel was sent whose answer never came
  const status = useRef<HTMLParagraphElement>(null); // the band's word
  const asks = useRef<HTMLDivElement>(null); // Cancel this booking?
  const stops = useRef<HTMLElement>(null); // all about cancelling
  const mine = useRef<Mine | null>(null); // the order checkout was opened on, until the API says nothing was taken
  const take = (next: MySlot, sent: Mark | null) => {
    at.current = { slot: next, sent };
    setSlot(next);
    if (next.qr) setQr(next.qr);
    count();
  };
  // An answer about the slot and its money, all of it at once.
  const draw = (r: Look, sent: Mark | null) => {
    // Asked once more on other terms than these: asked again
    const was = at.current.slot;
    if (was.cancelUntil !== r.slot.cancelUntil || was.paid?.backPaise !== r.slot.paid?.backPaise) setSure(false);
    take(r.slot, sent);
    setMoney(r.money);
    mine.current = mineAfter(mine.current, r);
    setOn(r.on);
    setNo(r.no ?? null);
    if (r.order) setOrder(r.order);
    if (r.back !== undefined) {
      setWhy(r.back);
      setTwice(r.back === "booked");
    }
    setAsking(false);
    setFailed(false);
    setUnsure(null);
  };
  const login = `/login?next=${encodeURIComponent(`${venue}/book/${claim}`)}`;

  // Asks the API where it stands. One at a time and a second apart, unless they tapped or the page has just been shown. A
  // read that fails changes nothing, but for a tap that asked, a page not sure whose it is, money not asked about yet, or
  // once the time's up. Signed out after paying, only a tap or a new showing asks: the line that says so stays till then.
  const check = async (why?: "show" | "tap") => {
    if (reading.current || acting.current || leaving.current || (!why && money === "signedOut")) return;
    if (!why && asked.current !== null && performance.now() - asked.current < 1000) return;
    const my = ++turn.current;
    const sent = mark();
    reading.current = true;
    asked.current = sent.mono;
    const r = await look(host.id, claim, mine.current).catch(() => null);
    if (my !== turn.current) return;
    reading.current = false;
    if (r && "slot" in r) {
      // What was said last stays while nothing has changed, but not over an answer they asked for.
      // How a payment waited for ended is said; one that couldn't be checked may never have been made, unless this page did.
      const paidHere = mine.current || money !== "unknown";
      if (r.tried && paidHere && WAITS[money] && stateOf(r.slot) === "held") setSay({ no: "kept", title: r.tried[0]!, line: r.tried[1] });
      else if (why === "tap" || r.no || stateOf(r.slot) !== stateOf(at.current.slot) || !isClear(r.money)) setSay(null);
      const open = asks.current;
      if (lost.current === null && !open) return draw(r, sent);
      // Still booked can be a read that passed the cancel on its way, so it's asked about till that can't be
      const found = lost.current !== null && stateOf(r.slot) !== "booked";
      if (found || (lost.current !== null && sent.mono - lost.current > 60_000)) lost.current = null;
      flushSync(() => draw(r, sent));
      if (found) status.current?.focus();
      else if (open && !asks.current) (stops.current ?? status.current)?.focus(); // the question closed: its terms changed
      return;
    }
    // Never over a booking: someone signed out sees no ticket.
    if (r && "out" in r && why !== "show" && mine.current?.paid && !isClear(money)) {
      setSay(null);
      setFailed(false);
      return setMoney("signedOut");
    }
    if (r) {
      leaving.current = true;
      setUnsure("asking");
      if ("gone" in r) return router.refresh(); // someone else signed in: the server answers it
      return router.replace(login); // not a step to go back to: this page would only send them on again
    }
    setAsking(false);
    setMoney((m) => (m === "asking" ? "unknown" : m));
    if (unsure) setUnsure("down");
    else if (stateOf(at.current.slot) === "held" && msLeft() <= 0) setFailed(true);
    else if (why === "tap") setSay(UNREACHED);
  };

  // A tap's call: one at a time, and no read started before it can answer over it. Off until it's answered, and still off
  // when `then` says another page is opening. `here`: the page is still the one on screen.
  const act = async <T,>(call: () => Promise<T | Refusal>, then: (r: T | Refusal, here: boolean) => "opening" | "read" | void) => {
    if (acting.current || holding.current || leaving.current) return;
    acting.current = true;
    reading.current = false;
    const my = ++turn.current;
    setBusy(true);
    setSay(null);
    setFailed(false);
    const r = await call().catch(() => UNREACHED);
    const here = my === turn.current;
    const next = then(r, here);
    if (!here || next === "opening") return;
    acting.current = false;
    setBusy(false);
    setAsking(next === "read"); // a first read this tap cut short
    if (next === "read") void check("tap");
  };
  const open = (href: string) => {
    router.replace(href);
    return "opening" as const;
  };
  const out = () => {
    leaving.current = true;
    router.push(login);
    return "opening" as const;
  };

  const confirm = () =>
    act(
      () => book(host.id, claim),
      (r, here) => {
        if (!here) return;
        if ("slot" in r) return take({ ...slot, ...r.slot, letGo: false, noShow: false }, at.current.sent);
        if ("out" in r) return out();
        if ("stale" in r) return "read";
        setSay(r);
      },
    );
  // Pay: where it all stands first. The hold may have run out or been made again in another tab, a payment may be open
  // there, and the price may have changed; checkout opens only on what the page shows. Everything stays off until it's
  // closed and its answer is in.
  const pay = () => {
    const sent = mark();
    return act(
      () => look(host.id, claim, mine.current).then((r) => r ?? UNREACHED),
      (r, here) => {
        if (!here) return;
        if ("out" in r) return out();
        if ("gone" in r) return "read";
        if (!("slot" in r)) return setSay(r);
        const was = order && { order, cancelUntil: slot.cancelUntil };
        draw(r, sent);
        if (!r.order || !was) return;
        const now = { order: r.order, cancelUntil: r.slot.cancelUntil };
        if (!sameTerms(was, now))
          return setSay({ no: "kept", title: was.cancelUntil === now.cancelUntil ? "The price just changed" : "When you can cancel just changed", line: "Check it, then pay." });
        const o = r.order;
        mine.current = { orderId: o.orderId, paid: false };
        const not = openCheckout(o, `${slot.station.name}, ${host.name}`, me, { paid: (p) => void finish(o.orderId, p), closed: () => void finish(o.orderId, null) });
        if (!not) return "opening";
        mine.current = null;
        setSay({ no: "kept", title: not[0]!, line: not[1] });
      },
    );
  };
  // Checkout is done: the API's word on it. Never dropped for a read or a tap on its way, as this is the one that counts.
  const finish = async (orderId: string, paid: Paid | null) => {
    if (!paid && mine.current?.paid && mine.current.orderId === orderId) return; // it said paid first
    mine.current = { orderId, paid: !!paid };
    const my = ++turn.current;
    const sent = mark();
    reading.current = false;
    acting.current = true;
    setBusy(true);
    setSay(null);
    if (paid) {
      setMoney("confirming");
      setOn(orderId);
    }
    const r = await paidFor(host.id, claim, orderId, paid).catch(() => null);
    if (my !== turn.current) return;
    acting.current = false;
    setBusy(false);
    if (!shown.current) return; // they've left: it's read when they're back
    if (r && "slot" in r) {
      draw(r, sent);
      if (r.tried && stateOf(r.slot) === "held") setSay({ no: "kept", title: r.tried[0]!, line: r.tried[1] });
    } else if (r && "out" in r) out();
    else if (r && "gone" in r) router.refresh();
    else {
      if (r) mine.current = mineAfter(mine.current, r);
      setMoney(r ? r.money : paid ? "confirming" : "unknown");
      setOn(orderId);
      setUnsure((u) => u && "down"); // back again before this answered, and whose page it is still isn't known
    }
  };
  const again = () =>
    act(
      () => {
        holding.current = true;
        return hold(host.id, { stationId: slot.stationId, start: slot.start, hours: hoursIn(slot), count: slot.count });
      },
      (r, here) => {
        holding.current = false;
        if ("claim" in r) {
          remember({ slug: host.slug, claim: r.claim, back }); // left meanwhile: the venue page still offers it
          if (shown.current) return open(`${venue}/book/${r.claim}`); // left and back again too
        }
        if (!here) return setBusy(false); // it stayed off while they were away
        if ("claim" in r) return;
        if ("out" in r) return out();
        setSay(r);
      },
    );
  const drop = () =>
    act(
      () => letGo(host.id, claim),
      (r, here) => {
        if ("gone" in r) {
          forget(host.slug, claim);
          return here ? open(venue + back) : undefined;
        }
        if (!here) return;
        if ("out" in r) return out();
        if ("stale" in r) return "read";
        setSay(r);
      },
    );

  // Cancel booking, then once more. The second can't be the first one's double tap, wherever its button lands.
  const askedAt = useRef(0);
  const stop = useRef<HTMLButtonElement>(null);
  const askSure = () => {
    askedAt.current = performance.now();
    flushSync(() => {
      setSay(null);
      setSure(true);
    });
    asks.current?.focus();
  };
  const keep = () => {
    flushSync(() => setSure(false));
    stop.current?.focus();
  };
  const cancelIt = async () => {
    if (performance.now() - askedAt.current < 600) return;
    const sent = mark();
    lost.current = null;
    await act(
      () => cancel(host.id, claim, mine.current, slot.paid?.backPaise ?? 0).then((r) => r ?? UNREACHED),
      (r, here) => {
        if (!here) return;
        if ("out" in r) return out();
        if ("gone" in r) return "read";
        // Drawn at once, so the focus has somewhere to go: the button they tapped is gone.
        flushSync(() => {
          setSure(false);
          if ("slot" in r) draw(r, sent);
          if ("slot" in r && r.cancelled) setCancelled(true);
          setSay("slot" in r ? (r.no ?? null) : r);
          setBusy(false);
        });
        // It may have gone through, or still: what was said stays unless it did
        if (!("slot" in r) || r.no?.title === UNREACHED.title) lost.current = sent.mono;
        // The button, else why there's none, else the band's word for how it ended
        (stop.current ?? stops.current ?? status.current)?.focus();
      },
    );
    if (lost.current !== null) void check();
  };

  // Try again at zero: the line stays until there's an answer.
  const retry = async () => {
    setBusy(true);
    await check("tap");
    setBusy(false);
  };

  // Next keeps a page you leave, hidden, and runs this again when it's back: what was on its way is dropped, and it's read
  // afresh. The first time too, as the server's copy is as old as the page took to get here.
  const onShow = useEffectEvent(() => {
    turn.current++;
    shown.current = true;
    reading.current = false;
    acting.current = false;
    leaving.current = false;
    at.current.sent ??= mark();
    setBusy(holding.current);
    setFailed(false);
    setSay(null);
    const had = remembered(host.slug);
    if (had?.claim === claim) setBack(had.back);
    void check("show");
  });
  const onHide = useEffectEvent(() => {
    turn.current++;
    last.current = null;
    if (shown.current) {
      setUnsure("asking"); // here, so nothing old is ever painted when it's back
      setSure(false);
    }
    shown.current = false;
  });
  const onSeen = useEffectEvent(() => {
    if (document.visibilityState === "visible") void check();
  });
  const onTick = useEffectEvent(() => {
    const slept = since(last.current) > 10_000;
    last.current = mark();
    if (unsure || document.visibilityState === "hidden") return;
    if (lost.current !== null && performance.now() - (asked.current ?? 0) > 3000) void check();
    if (stateOf(at.current.slot) !== "held") return;
    const up = count() <= 0;
    if (slept || (up && !failed)) void check();
  });
  useEffect(() => {
    const soon = setTimeout(() => onShow()); // so development's mount, unmount, mount is one showing
    // The browser's own kept page, emptied before it's frozen
    const left = (e: PageTransitionEvent) => e.persisted && flushSync(() => onHide());
    const kept = (e: PageTransitionEvent) => e.persisted && onShow();
    const seen = () => onSeen();
    const tick = setInterval(() => onTick(), 250);
    window.addEventListener("pagehide", left);
    window.addEventListener("pageshow", kept);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(soon);
      onHide();
      clearInterval(tick);
      window.removeEventListener("pagehide", left);
      window.removeEventListener("pageshow", kept);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);

  // The flow bar's Close lets the slot go too, only while that's safe.
  const loose = !unsure && canLetGo(slot, money);
  const onX = useEffectEvent(() => void drop());
  useEffect(() => (loose ? onLeave(() => onX()) : undefined), [loose]);

  // Booked: the button they tapped is gone, so the band's word is read out and takes the focus.
  const word = STATUS[cancelled && state === "refunded" ? "cancelled" : state];
  const had = useRef(word);
  useEffect(() => {
    if (word && !had.current) status.current?.focus();
    had.current = word;
  }, [word]);

  if (unsure) return unsure === "down" ? <Down href={`${venue}/book/${claim}`} /> : <div className={b.space} />;

  const { unit, whole, name } = slot.station;
  const howMany = units(unit, slot.count);
  const long = hoursOf(hoursIn(slot));
  const when = whenLine(Date.parse(slot.start), hoursIn(slot), Date.parse(slot.now), whole ? undefined : howMany);
  const band = (
    <Band title={host.name}>
      <p className={b.when}>
        <Figures text={when} />
        {where && ` · ${where.area}`}
      </p>
      {word && (
        <p ref={status} tabIndex={-1} className={state === "booked" || state === "in" ? s.status : `${s.status} ${s.past}`}>
          {word}
        </p>
      )}
    </Band>
  );
  const another = (
    <Link href={venue + back} prefetch={false} className={`button ${s.another}`}>
      Pick another time
    </Link>
  );

  if (word) {
    const live = slot.qr && slot.code ? { qr: slot.qr, code: slot.code } : null;
    const cut = cancelSays(slot);
    const refund = cameBack(slot);
    const askedOnce = sure && cut?.sum !== undefined;
    const place = where && { venue: host.name, address: where.address, lat: where.lat, lng: where.lng };
    return (
      <>
        {band}
        <div className={t.tk}>
          <section aria-label="Your booking" className={t.pearl}>
            {/* A group is checked in once the first of them is, and the API doesn't say how many are: the rest still need it
                sharp */}
            {live && <Qr value={live.qr} used={state === "in" && (whole || slot.count === 1)} of="Booking" />}
            {!live && qr && (
              <div aria-hidden="true">
                <Qr value={qr} used />
              </div>
            )}
            <div className={t.row}>
              <span className={`num ${t.admits}`}>{howMany}</span>
              {live && (
                <span className={`num ${t.code}`} aria-label={`Booking code ${[...live.code].join(" ")}`}>
                  {live.code.slice(0, 4)} {live.code.slice(4)}
                </span>
              )}
            </div>
            {live && <p className={t.hint}>Show it at the desk. The code works if the QR won’t scan.</p>}
            <div aria-hidden="true" className={t.tear} />
            <div className={t.row}>
              <span className={t.type}>{name}</span>
              <span className={slot.paid ? `num ${t.paid}` : t.paid}>{slot.paid ? `${formatPrice(slot.paid.amountPaise)} · paid` : "Free"}</span>
            </div>
          </section>
          <div className={t.rest}>
            <Status className={s.refund!} text={refund ?? undefined} />
            {twice && order && <Status className="" text={sentBack(order.amountPaise, "booked")} />}
            <div className={t.facts}>
              <Fact big value={timeUp(slot.start)} label={<Figures text={`${day(slot.start)} · till ${timeUp(slot.end)}`} />} />
              <Fact value={host.name} label={where?.address} />
            </div>
            {live ? (
              <div className={t.rounds}>
                {place && (
                  <a className={`button ${t.pill}`} href={directions(place)} target="_blank" rel="noopener noreferrer">
                    Directions
                    <Icon name="external" size={16} />
                  </a>
                )}
                <a
                  className={`button ${t.pill}`}
                  href={calendarLink({ title: `${name}, ${host.name}`, startsAt: slot.start, endsAt: slot.end, place })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Add to calendar
                  <Icon name="external" size={16} />
                </a>
              </div>
            ) : (
              <div>{another}</div>
            )}
            {live && (cut || say) && (
              <section ref={stops} tabIndex={-1} aria-label="Cancel booking" className={`${t.notes} ${s.stops}`}>
                {askedOnce ? (
                  // Focused as one, so what comes back is read out with the question
                  <div ref={asks} tabIndex={-1} className={s.asks}>
                    <p className={s.sure}>Cancel this booking?</p>
                    {cut.sum && (
                      <p>
                        <Figures text={cut.sum} />
                      </p>
                    )}
                  </div>
                ) : (
                  // Closed since: the API's own line says so, and when
                  cut && (cut.sum !== undefined || !say) && (
                    <p>
                      <Figures text={cut.line} />
                    </p>
                  )
                )}
                <Status className={s.why!} text={say ? (say.line ? [say.title, say.line] : say.title) : undefined} />
                {cut?.sum !== undefined && (
                  <div className={`${t.rounds} ${s.stop}`}>
                    {askedOnce ? (
                      <>
                        <button key="keep" type="button" disabled={busy} className={`button ${t.pill}`} onClick={keep}>
                          Keep it
                        </button>
                        <button key="yes" type="button" disabled={busy} className={`button ${t.pill}`} onClick={() => void cancelIt()}>
                          {busy ? "Cancelling…" : "Yes, cancel"}
                        </button>
                      </>
                    ) : (
                      <button key="stop" ref={stop} type="button" disabled={busy} className={`button ${t.pill}`} onClick={askSure}>
                        Cancel booking
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </>
    );
  }

  const live = state === "held";
  const gone = state === "sentBack"; // the money is back: only that, and another time
  const waits = !gone && !!WAITS[money];
  const to = free ? "left to confirm" : "left to pay";
  // The order's own statement, unless the one that may still be paid is another: then that one's amount alone. Else the
  // slot's price.
  const bill = !free && order && !gone && (!waits || !on || on === order.orderId) ? review(order, 1) : null;
  const sum = free ? 0 : (bill?.total ?? (waits && slot.order ? slot.order.amountPaise : null));
  const shows = { slot, money, say, no, failed, order: !!order, asking, why };
  const what = doOf(shows);
  const line = lineOf(shows);
  const paying = what === "pay";
  const DOES = {
    retry: { label: "Try again", go: retry },
    check: { label: "Check again", go: retry },
    signIn: { label: "Sign in", go: out },
    book: { label: "Book slot", go: confirm },
    pay: { label: order ? `Pay ${formatPrice(order.amountPaise)}` : "Pay", go: pay },
    again: { label: "Hold again", go: again },
  };
  const does = what && what !== "another" ? DOES[what] : null;
  const button = (className: string, short?: boolean) =>
    does && (
      <button type="button" disabled={busy || (paying && (!order || money === "asking"))} aria-label={does.label} className={`button ${className}`} onClick={() => void does.go()}>
        {short && what === "book" ? "Book" : paying ? short || !order ? "Pay" : <span>Pay <span className="num">{formatPrice(order.amountPaise)}</span></span> : does.label}
      </button>
    );
  const action = button(b.cta!);
  const paidUp = money === "confirming" || money === "signedOut";
  const math = bill ? mathOf(slot, station, bill.price) : undefined;
  const reach = me.email ?? me.phone;
  return (
    <>
      {band}
      <div className={b.bk}>
        {/* None once it's paid for, or the money is back */}
        {!gone && !paidUp && (
          <div role="timer" aria-label={`${live ? spoken(left) : "No time"} ${to}`} className={live ? `${b.step} ${b.on}` : b.step}>
            <span className="num">{live ? clock(left) : "0:00"}</span>
            <span>{to}</span>
          </div>
        )}
        {!free && live && <Script src={CHECKOUT_JS} strategy="lazyOnload" />}
        <div className={gone || paidUp ? `${b.grid} ${b.flat}` : b.grid}>
          <section aria-label="Your booking" className={b.main}>
            <ul role="list" className={`${b.list} ${s.rows}`}>
              <li className={b.fact}>
                <span className={b.name}>
                  {name}, <Figures text={long} />
                </span>
                <span className={b.line}>
                  <Figures text={howMany} />
                  {whole && ", booked whole for your group"}
                </span>
              </li>
              <li className={b.fact}>
                <span className={b.name}>{me.name ?? "You"}</span>
                <span className={b.line}>
                  Booking as you{reach ? ` · ${reach}` : ""} ·{" "}
                  <Link href="/account" prefetch={false} className={b.u}>
                    Not you?
                  </Link>
                </span>
              </li>
            </ul>
          </section>

          <aside aria-label="Your order" className={b.col}>
            {!free && !gone && (bill || sum === null) && (
              <Line label="Slot" note={bill && math ? <Figures text={math} /> : undefined} amount={formatPrice(bill?.price ?? slot.totalPaise)} />
            )}
            {bill &&
              (order!.breakdown.feeIncluded ? (
                <Line label="Booking fee" note="Nothing on top" amount="Included" mute />
              ) : (
                bill.fee !== null && <Line label="Booking fee" math={bill.pct !== null ? `${bill.pct}% of ${formatPrice(bill.price)}` : undefined} amount={formatPrice(bill.fee)} mute />
              ))}
            {sum !== null && !gone && (
              <div className={bill ? b.total : `${b.total} ${s.only}`}>
                <span>Total</span>
                <span className="num">{formatPrice(sum)}</span>
              </div>
            )}
            {paying && order && (
              <p className={b.terms}>
                <Figures text={cancelLine(slot, order)} />
              </p>
            )}
            <Status className={gone ? "" : s.said!} text={line ? (line.line ? [line.title, line.line] : line.title) : undefined} />
            {action}
            {what === "another" && another}
            {(paying || what === "book") && (
              <p className={b.terms}>
                {paying ? "Paid through Razorpay. By paying you agree" : "By booking you agree"} to Orbit’s <Link href="/terms">Terms</Link>.
              </p>
            )}
            {loose && (
              <button type="button" disabled={busy} className={`${s.letGo} ${b.u}`} onClick={() => void drop()}>
                Let the slot go
              </button>
            )}
          </aside>
        </div>
      </div>
      {action && (
        <BuyBar
          region="Order total"
          price={<span className={s.fig}>{formatPrice(sum ?? slot.totalPaise)}</span>}
          when={
            <>
              {sum === null ? "Slot" : "Total"}
              {paidUp ? null : live ? <> · <span className="num">{clock(left)}</span> left</> : state === "lapsed" ? " · hold ran out" : " · let go"}
            </>
          }
          act={button(barGo!, true)}
        />
      )}
    </>
  );
}

