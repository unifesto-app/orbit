"use client";

import { formatPrice, type PublicSlots, slotPrice } from "@orbit/contract";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import b from "../../../(flow)/event/[slug]/book/book.module.css";
import { mySlot } from "../../../(flow)/h/[slug]/book/[claim]/actions";
import { leftMs, stateOf } from "../../../(flow)/h/[slug]/book/[claim]/slot.ts";
import { timeUp } from "../../../format";
import { Icon } from "../../../icons";
import { barGo, BuyBar } from "../../detail";
import { Figures } from "../../figures";
import { hold, slotsOn } from "./actions";
import { forget, remember, remembered } from "./held.ts";
import h from "./host.module.css";
import s from "./venue.module.css";
import { ahead, GONE, isGone, MAX_HOURS, noStarts, offWhy, overlap, pickedStart, pickOf, pickQuery, type Picks, plural, railDays, type Refusal, settle, startOf, units, UNREACHED, whenLine, withPick } from "./venue.ts";

/** Book a slot: what, which day, a start, how long and how many, then the total. `first`: the day the page was drawn
 * with; another day is read when it's picked. The pick rides in the address. A slot is held here, on the tap of Book slot
 * and never otherwise (WEB52); a priced one is paid for on the page that opens (WEB53). */
export function Booker({ hostId, slug, first, now: drawnAt, share }: { hostId: string; slug: string; first: PublicSlots; now: number; share: React.ReactNode }) {
  const [slots, setSlots] = useState(first); // the last day read: still drawn, but off, while another is on its way
  // The address's pick, on a day that can be booked; the server draws with it too.
  const router = useRouter();
  const params = useSearchParams();
  const bookable = (day: string) => railDays(first.day, drawnAt).some((d) => d.day === day);
  const [came] = useState(() => {
    const p = pickOf(params);
    return p && bookable(p.day) ? p : null;
  });
  const [day, setDay] = useState(came?.day ?? first.day);
  const [busy, setBusy] = useState(day !== first.day); // until its day is read, on showing
  const [failed, setFailed] = useState(false);
  const [picks, setPicks] = useState<Picks>(() =>
    !came ? { station: first.stations[0]!.id, hours: 1, count: 1, start: null } : came.day === first.day ? settle(came.picks, first, drawnAt) : came.picks,
  );
  const [holding, setHolding] = useState(false);
  const [said, setSaid] = useState<Refusal | null>(null); // why the last tap held nothing, or that the address's time has gone
  const [mine, setMine] = useState<{ claim: string; start: string; left: number } | null>(null); // their live hold here
  // The server's clock on the first render, so it matches; then this one's, so a page left open drops starts gone by.
  const [now, setNow] = useState(drawnAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const soon = setTimeout(tick);
    const every = setInterval(tick, 30_000);
    return () => {
      clearTimeout(soon);
      clearInterval(every);
    };
  }, []);

  // One read at a time (Next queues them anyway): a day picked meanwhile is read next, and only the last one's drawn.
  const want = useRef(day);
  // `afresh`: a new read whatever's on its way, whose answer is then dropped (it may be from before a hold, or a visit ago).
  const reading = useRef(false);
  const turn = useRef(0);
  const linked = useRef<ReturnType<typeof pickOf>>(null); // the address's pick, until the read that says if it's still free
  const read = async (next: string, afresh = false) => {
    want.current = next;
    setDay(next);
    if (reading.current && !afresh) return;
    const my = ++turn.current;
    reading.current = true;
    setBusy(true);
    let asked: string;
    let got: PublicSlots | null;
    do {
      asked = want.current;
      got = await slotsOn(hostId, asked).catch(() => null);
      if (my !== turn.current) return;
    } while (asked !== want.current);
    const ok = got?.stations.length ? got : null;
    if (ok) {
      setSlots(ok);
      setPicks((p) => settle(p, ok, Date.now()));
      if (linked.current && isGone(linked.current, ok, Date.now())) setSaid(GONE);
    }
    linked.current = null;
    setFailed(!ok);
    setBusy(false);
    reading.current = false;
  };

  // A hold they made here and left (the browser's back button): asked of the API, never taken from the memory of it.
  const asks = useRef(0);
  const check = async () => {
    const my = ++asks.current;
    const had = remembered(slug);
    if (!had) return setMine(null);
    const sent = Date.now();
    const r = await mySlot(hostId, had.claim).catch(() => null);
    const live = r && "slot" in r && stateOf(r.slot) === "held" ? r.slot : null;
    if (r && !live) forget(slug, had.claim); // unreachable keeps it, for the next time
    if (my === asks.current) setMine(live && { claim: had.claim, start: live.start, left: leftMs(live, Date.now() - sent) });
  };

  // Next keeps a page you leave, hidden with its state, and runs its effects again when it's back: whatever was on its way
  // is dropped, an address that came with a pick is taken up, and the day is read again, as others book meanwhile.
  const visit = useRef(0);
  const shown = useRef(false);
  const acting = useRef(false);
  const asking = useRef(false); // a hold not answered yet, whatever was left and come back to since: only its answer ends it
  const onShow = useEffectEvent(() => {
    const again = visit.current > 0;
    visit.current++;
    shown.current = true;
    acting.current = false;
    setHolding(asking.current);
    setSaid(null); // from a visit ago: a venue closed then may be open now
    const p = pickOf(new URLSearchParams(location.search));
    const to = p && bookable(p.day) ? p : null;
    if (p && again) setPicks((was) => to?.picks ?? { ...was, start: null });
    // Not a time in the slot they held or booked here: it's Full because of them.
    const held = remembered(slug);
    const own = held && pickOf(new URLSearchParams(held.back));
    linked.current = p && !(own && overlap(own, p)) ? p : null;
    if (p || again || held) void read(to?.day ?? want.current, true);
    void check();
  });
  const onHide = useEffectEvent(() => {
    visit.current++;
    shown.current = false;
  });
  const onSeen = useEffectEvent(() => {
    if (document.visibilityState === "visible" && remembered(slug)) void check();
  });
  useEffect(() => {
    const soon = setTimeout(() => onShow());
    const kept = (e: PageTransitionEvent) => e.persisted && onShow(); // the browser's own kept page
    const seen = () => onSeen();
    window.addEventListener("pageshow", kept);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(soon);
      onHide();
      window.removeEventListener("pageshow", kept);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
  // Their hold's time is up: the line goes once the API says so, and the start it kept Full is read again.
  const onUp = useEffectEvent(() => void check().then(() => read(want.current, true)));
  useEffect(() => {
    if (!mine) return;
    const up = setTimeout(() => onUp(), Math.max(mine.left, 1000));
    return () => clearTimeout(up);
  }, [mine]);

  // A change keeps the start only while it can still be booked; with another day on its way, that day decides.
  const change = (to: Partial<Picks>) => {
    if (acting.current) return; // that pick is being held
    setSaid(null);
    linked.current = null;
    const next = { ...picks, ...to };
    const can = settle(next, slots, now);
    setPicks({ ...can, ...((busy || failed) && can.station === next.station && { start: next.start }) });
  };

  const pickDay = (d: string) => {
    if (acting.current || (d === day && !failed)) return;
    setSaid(null);
    linked.current = null;
    void read(d);
  };

  const st = slots.stations.find((x) => x.id === picks.station) ?? slots.stations[0]!;
  const { hours, count } = picks;
  const late = slots.day !== day; // still the last day's: no reason, pick or price of it stands under the new one
  const says = failed ? { title: "Couldn’t load the times", line: "Try again in a minute." } : late ? null : noStarts(slots, st, hours, now);
  const picked = says || late ? null : pickedStart(picks, slots, now);
  const paise = picked && slotPrice(st, picked.at, hours, count);
  const total = paise === null ? "₹0" : formatPrice(paise);
  const when = picked ? whenLine(picked.at, hours, now, st.whole ? undefined : units(st.unit, count)) : "Pick a start";

  // The address says the pick once it's settled, and says none when there's none; never while a day is on its way, or before
  // onShow has read it, or the pick someone came with would go before it's drawn.
  const query = picked ? pickQuery(picks, day) : "";
  const settled = !busy && !failed && !late;
  useEffect(() => {
    if (!settled || reading.current || !shown.current) return;
    const to = withPick(location.search, query);
    if (to !== location.search) history.replaceState(null, "", location.pathname + to + location.hash);
  }, [settled, query]);

  const book = async () => {
    if (!picked || busy || acting.current || asking.current) return;
    const here = visit.current;
    acting.current = asking.current = true;
    setHolding(true);
    setSaid(null);
    const r = await hold(hostId, { stationId: st.id, start: new Date(picked.at).toISOString(), hours, count }).catch(() => UNREACHED);
    asking.current = false;
    if ("claim" in r) remember({ slug, claim: r.claim, back: query });
    // They left while it was asked: nothing opens over the page they went to; the hold is offered when they're back here.
    if (here !== visit.current) {
      setHolding(false);
      return void check();
    }
    // Off until the next page shows, so a second tap can't hold again.
    if ("claim" in r) return router.push(`/h/${slug}/book/${r.claim}`);
    if ("out" in r) return router.push(`/login?next=${encodeURIComponent(`/h/${slug}${query}`)}`);
    acting.current = false;
    setHolding(false);
    setSaid(r.no === "full" ? { ...r, line: "Pick another start." } : r);
    if (r.no === "full") setPicks((p) => ({ ...p, start: null }));
    if (r.no === "full" || r.no === "again") void read(day, true);
  };

  // Why nothing was held, in view on a phone too, where the button is in the bar at the bottom.
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said) line.current?.scrollIntoView({ block: "nearest" });
  }, [said]);

  const go = (label: string, className: string) => (
    <button type="button" disabled={!picked || busy || holding} aria-label="Book slot" className={`button ${holding ? "" : s.off} ${className}`} onClick={() => void book()}>
      {label}
    </button>
  );

  // Closed while they were on the page (state 5): only that, where the picker was.
  const shut = said?.no === "closed";
  const tell = shut ? said : (says ?? said);
  return (
    <>
      <div role="status" className={mine && !shut ? s.part : undefined}>
        {mine && !shut && (
          <>
            <p className={s.says}>
              You’re holding <span className="num">{timeUp(mine.start)}</span>
            </p>
            <p className={s.then}>
              <Link href={`/h/${slug}/book/${mine.claim}`} prefetch={false} className={b.u}>
                Back to your slot
              </Link>
            </p>
          </>
        )}
      </div>

      {!shut && (
        <div role="group" aria-label="What to book" className={`${s.part} ${s.pills}`}>
          {slots.stations.map((x) => (
            <button key={x.id} type="button" className={`button ${s.pill}`} aria-pressed={x === st} onClick={() => change({ station: x.id })}>
              {x.name}
            </button>
          ))}
        </div>
      )}

      {!shut && (
        <div role="group" aria-label="Day" className={`${s.part} ${s.days}`}>
          {railDays(first.day, now).map((x) => (
            <button key={x.day} type="button" className={s.day} aria-label={x.name} aria-pressed={x.day === day} onClick={() => pickDay(x.day)}>
              <span>
                <span className={`num ${s.n}`}>{x.n}</span>
                <span className={s.label}>{x.label}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div aria-busy={busy} className={s.part}>
        <div ref={line} role="status" className={tell && !says && !shut ? s.said : undefined}>
          {tell && (
            <>
              <p className={s.says}>
                <Figures text={tell.title} />
              </p>
              {tell.line && (
                <p className={s.then}>
                  <Figures text={tell.line} />
                </p>
              )}
            </>
          )}
        </div>
        {/* The whole page again: past midnight, or once the venue pauses, this day alone can never be read */}
        {failed && (
          <button type="button" className={`button ${s.again}`} onClick={() => location.reload()}>
            Try again
          </button>
        )}
        {!says && !shut && (
          <div role="group" aria-label="Start" className={s.starts}>
            {ahead(st, hours, now).map(({ at, free }) => {
              const time = timeUp(new Date(at).toISOString());
              const why = offWhy(free, count);
              return (
                <button
                  key={at}
                  type="button"
                  disabled={busy || !!why}
                  aria-label={why ? `${time}, ${why.toLowerCase()}` : undefined}
                  aria-pressed={why ? undefined : at === picked?.at}
                  className={`button ${s.start} ${s.off}`}
                  onClick={() => change({ start: startOf(slots, at) })}
                >
                  <span className="num">{time}</span>
                  {why && (
                    <span className={s.why}>
                      <Figures text={why} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!shut && (
        <div className={`${s.part} ${s.steps}`}>
          <Step
            title="Hours"
            line={st.whole ? "Booked whole for your group" : st.step === 30 ? "Starts every 30 minutes" : "Starts on the hour"}
            one="hour"
            n={hours}
            max={MAX_HOURS}
            onSet={(n) => change({ hours: n })}
          />
          {!st.whole && (
            <Step
              title={plural(st.unit) ?? st.unit}
              line={picked ? `${picked.free} free at ${timeUp(new Date(picked.at).toISOString())}` : ""}
              one={st.unit}
              n={count}
              max={st.count}
              onSet={(n) => change({ count: n })}
            />
          )}
        </div>
      )}

      {/* From 768; the phone's total and button are the bar's */}
      <div className={`${s.part} ${s.sum}`}>
        {!says && !shut && (
          <>
            <span className={picked ? `num ${s.total}` : `num ${s.total} ${s.mute}`}>{total}</span>
            <span className={s.when}>
              <Figures text={paise ? `${when} · booking fee shown at checkout` : when} />
            </span>
          </>
        )}
        <div className={s.acts}>
          {!shut && go("Book slot", s.book!)}
          <span className={h.rounds}>{share}</span>
        </div>
      </div>
      {!says && !shut && <BuyBar price={<span className={picked ? s.fig : `${s.fig} ${s.mute}`}>{total}</span>} when={<Figures text={when} />} act={go("Book", barGo!)} />}
    </>
  );
}

function Step({ title, line, one, n, max, onSet }: { title: string; line: string; one: string; n: number; max: number; onSet: (n: number) => void }) {
  return (
    <div className={s.step}>
      <div>
        <span className={s.stepName}>{title}</span>
        <span className={s.stepLine}>
          <Figures text={line} />
        </span>
      </div>
      <div role="group" aria-label={title} className={b.stepper}>
        <button type="button" className={`button ${b.round}`} aria-label={`One ${one} less`} disabled={n <= 1} onClick={() => onSet(n - 1)}>
          <Icon name="minus" size={18} />
        </button>
        <span className={`num ${b.n} ${b.has}`} aria-live="polite">
          {n}
        </span>
        <button type="button" className={`button ${b.round}`} aria-label={`One ${one} more`} disabled={n >= max} onClick={() => onSet(n + 1)}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  );
}
