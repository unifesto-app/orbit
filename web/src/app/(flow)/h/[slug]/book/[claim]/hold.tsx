"use client";

import { formatPrice, type MySlot } from "@orbit/contract";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { Line, Status } from "../../../../event/[slug]/book/book";
import b from "../../../../event/[slug]/book/book.module.css";
import { onLeave } from "../../../../leave";
import { Qr } from "../../../../t/[link]/qr";
import t from "../../../../t/[link]/ticket.module.css";
import { book, letGo, mySlot } from "./actions";
import { Down } from "./down";
import s from "./hold.module.css";
import { canHoldAgain, canLetGo, clock, ended, leftMs, spoken, stateOf, STATUS } from "./slot.ts";

// A slot held for 10 minutes, then booked (WEB52). Everything here is what the API last said (slot.ts); the page only
// counts down between its answers, and asks again whenever that could be out of date: on showing, on coming back to the
// front, after the laptop slept, and at zero, before it says the hold ran out.

// A moment, on both of the device's clocks. The monotonic one stops while a Mac sleeps and the other can be set back, so
// the time since is the larger: wrong, it only makes us ask the API early.
type Mark = { date: number; mono: number };
const mark = (): Mark => ({ date: Date.now(), mono: performance.now() });
const since = (m: Mark | null) => (m ? Math.max(Date.now() - m.date, performance.now() - m.mono, 0) : 0);

type Props = {
  host: { id: string; slug: string; name: string };
  where: { area: string; address: string; lat: number; lng: number } | null;
  me: { name: string | null; reach: string | null };
  drawn: MySlot; // as the server read it
};

export function Hold({ host, where, me, drawn }: Props) {
  const router = useRouter();
  const [slot, setSlot] = useState(drawn);
  const [left, setLeft] = useState(() => leftMs(drawn, 0)); // whole seconds, so it draws once a second
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<Refusal | null>(null); // what the last tap came to, when nothing
  const [failed, setFailed] = useState(false); // at zero, and the API can't be asked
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
  const take = (next: MySlot, sent: Mark | null) => {
    at.current = { slot: next, sent };
    setSlot(next);
    count();
  };
  const login = `/login?next=${encodeURIComponent(`${venue}/book/${claim}`)}`;

  // Asks the API where it stands. One at a time and a second apart, unless they tapped or the page has just been shown. A
  // read that fails changes nothing, but for a tap that asked, a page not sure whose it is, or once the time's up.
  const check = async (why?: "show" | "tap") => {
    if (reading.current || acting.current || leaving.current) return;
    if (!why && asked.current !== null && performance.now() - asked.current < 1000) return;
    const my = ++turn.current;
    const sent = mark();
    reading.current = true;
    asked.current = sent.mono;
    const r = await mySlot(host.id, claim).catch(() => null);
    if (my !== turn.current) return;
    reading.current = false;
    if (r && "slot" in r) {
      if (stateOf(r.slot) !== stateOf(at.current.slot)) setSay(null);
      take(r.slot, sent);
      setFailed(false);
      setUnsure(null);
      return;
    }
    if (r) {
      leaving.current = true;
      setUnsure("asking");
      if ("gone" in r) return router.refresh(); // someone else signed in: the server answers it
      return router.replace(login); // not a step to go back to: this page would only send them on again
    }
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
  const again = () =>
    act(
      () => {
        holding.current = true;
        return hold(host.id, { stationId: slot.stationId, start: slot.start, hours: hours(slot), count: slot.count });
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
    if (shown.current) setUnsure("asking"); // here, so nothing old is ever painted when it's back
    shown.current = false;
  });
  const onSeen = useEffectEvent(() => {
    if (document.visibilityState === "visible") void check();
  });
  const onTick = useEffectEvent(() => {
    const slept = since(last.current) > 10_000;
    last.current = mark();
    if (unsure || stateOf(at.current.slot) !== "held" || document.visibilityState === "hidden") return;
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

  // The corner's X lets the slot go too, only while that's safe.
  const loose = !unsure && canLetGo(slot);
  const onX = useEffectEvent(() => void drop());
  useEffect(() => (loose ? onLeave(() => onX()) : undefined), [loose]);

  // Booked: the button they tapped is gone, so the band's word is read out and takes the focus.
  const word = STATUS[state];
  const status = useRef<HTMLParagraphElement>(null);
  const had = useRef(word);
  useEffect(() => {
    if (word && !had.current) status.current?.focus();
    had.current = word;
  }, [word]);

  if (unsure) return unsure === "down" ? <Down href={`${venue}/book/${claim}`} /> : <div className={b.space} />;

  const { unit, whole, name } = slot.station;
  const howMany = units(unit, slot.count);
  const long = hoursOf(hours(slot));
  const when = whenLine(Date.parse(slot.start), hours(slot), Date.parse(slot.now), whole ? undefined : howMany);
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
    const place = where && { venue: host.name, address: where.address, lat: where.lat, lng: where.lng };
    return (
      <>
        {band}
        <div className={t.tk}>
          <section aria-label="Your booking" className={t.pearl}>
            {/* A group is checked in once the first of them is, and the API doesn't say how many are: the rest still need it
                sharp */}
            {live && <Qr value={live.qr} used={state === "in" && (whole || slot.count === 1)} of="Booking" />}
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
          </div>
        </div>
      </>
    );
  }

  const live = state === "held";
  const to = free ? "left to confirm" : "left to pay";
  const total = formatPrice(slot.totalPaise);
  // One thing to do: ask again, book it, pay in the app (until WEB53), or hold it again; else pick another time.
  const over = say && say.no !== "kept"; // no use trying this one again
  const does = failed
    ? { label: "Try again", go: retry }
    : over
      ? null
      : live
        ? free && { label: "Book slot", short: "Book", go: confirm }
        : canHoldAgain(slot) && { label: "Hold again", go: again };
  const button = (className: string, short?: boolean) =>
    does ? (
      <button type="button" disabled={busy} aria-label={does.label} className={`button ${className}`} onClick={() => void does.go()}>
        {short && "short" in does ? does.short : does.label}
      </button>
    ) : live && !over ? (
      <a href="/app" aria-label="Book in the app" className={`button ${className}`}>
        {short ? "Book" : "Book in the app"}
      </a>
    ) : null;
  const line = failed ? { title: "Couldn’t check your hold", line: "Try again in a minute." } : (say ?? (live ? (free ? null : { title: "This slot needs paying for." }) : ended(slot)));
  const act1 = button(b.cta!);
  return (
    <>
      {band}
      <div className={b.bk}>
        <div role="timer" aria-label={`${live ? spoken(left) : "No time"} ${to}`} className={live ? `${b.step} ${b.on}` : b.step}>
          <span className="num">{live ? clock(left) : "0:00"}</span>
          <span>{to}</span>
        </div>
        <div className={b.grid}>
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
                  Booking as you{me.reach ? ` · ${me.reach}` : ""} ·{" "}
                  <Link href="/account" prefetch={false} className={b.u}>
                    Not you?
                  </Link>
                </span>
              </li>
            </ul>
          </section>

          <aside aria-label="Your order" className={b.col}>
            {!free && <Line label="Slot" amount={total} />}
            <div className={free ? `${b.total} ${s.only}` : b.total}>
              <span>Total</span>
              <span className="num">{total}</span>
            </div>
            <Status className={s.said!} text={line ? (line.line ? [line.title, line.line] : line.title) : undefined} />
            {act1}
            {!act1 && say?.no !== "closed" && another}
            {does && does.go === confirm && (
              <p className={b.terms}>
                By booking you agree to Orbit’s <Link href="/terms">Terms</Link>.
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
      {act1 && (
        <BuyBar
          region="Order total"
          price={<span className={s.fig}>{total}</span>}
          when={live ? <>Total · <span className="num">{clock(left)}</span> left</> : state === "lapsed" ? "Total · hold ran out" : "Total · let go"}
          act={button(barGo!, true)}
        />
      )}
    </>
  );
}

const hours = (s: MySlot) => (Date.parse(s.end) - Date.parse(s.start)) / 3_600_000;
