"use client";

import { formatPrice, type PublicSlots, slotPrice } from "@orbit/contract";
import { useEffect, useRef, useState } from "react";
import b from "../../../(flow)/event/[slug]/book/book.module.css";
import { timeUp } from "../../../format";
import { Icon } from "../../../icons";
import { barGo, BuyBar } from "../../detail";
import { Figures } from "../../figures";
import { slotsOn } from "./actions";
import h from "./host.module.css";
import s from "./venue.module.css";
import { ahead, noStarts, offWhy, pickedStart, type Picks, plural, railDays, settle, startOf, units, whenLine } from "./venue.ts";

const MAX_HOURS = 4;

/** Book a slot: what, which day, a start, how long and how many, then the total. `first`: the day the page was drawn
 * with; another day is read when it's picked. */
export function Booker({ hostId, first, now: drawnAt, share }: { hostId: string; first: PublicSlots; now: number; share: React.ReactNode }) {
  const [slots, setSlots] = useState(first); // the last day read: still drawn, but off, while another is on its way
  const [day, setDay] = useState(first.day);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picks, setPicks] = useState<Picks>({ station: first.stations[0]!.id, hours: 1, count: 1, start: null });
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
  const read = async (next: string) => {
    want.current = next;
    setDay(next);
    if (busy) return;
    setBusy(true);
    let asked: string;
    let got: PublicSlots | null;
    do {
      asked = want.current;
      got = await slotsOn(hostId, asked).catch(() => null);
    } while (asked !== want.current);
    const ok = got?.stations.length ? got : null;
    if (ok) {
      setSlots(ok);
      setPicks((p) => settle(p, ok, Date.now()));
    }
    setFailed(!ok);
    setBusy(false);
  };

  // A change keeps the start only while it can still be booked; with another day on its way, that day decides.
  const change = (to: Partial<Picks>) => {
    const next = { ...picks, ...to };
    setPicks({ ...settle(next, slots, now), ...((busy || failed) && { start: next.start }) });
  };

  const st = slots.stations.find((x) => x.id === picks.station) ?? slots.stations[0]!;
  const { hours, count } = picks;
  const late = slots.day !== day; // still the last day's: no reason, pick or price of it stands under the new one
  const says = failed ? { title: "Couldn’t load the times", line: "Try again in a minute." } : late ? null : noStarts(slots, st, hours, now);
  const picked = says || late ? null : pickedStart(picks, slots, now);
  const paise = picked && slotPrice(st, picked.at, hours, count);
  const total = paise === null ? "₹0" : formatPrice(paise);
  const when = picked ? whenLine(picked.at, hours, now, st.whole ? undefined : units(st.unit, count)) : "Pick a start";
  // Opens the app for now; WEB52 replaces it with the web's own hold and pay.
  const go = (label: string, className: string) =>
    picked && !busy ? (
      <a href="/app" aria-label="Book in the app" className={`button ${className}`}>
        {label}
      </a>
    ) : (
      <button type="button" disabled aria-label="Book in the app" className={`button ${s.off} ${className}`}>
        {label}
      </button>
    );

  return (
    <>
      <div role="group" aria-label="What to book" className={`${s.part} ${s.pills}`}>
        {slots.stations.map((x) => (
          <button key={x.id} type="button" className={`button ${s.pill}`} aria-pressed={x === st} onClick={() => change({ station: x.id })}>
            {x.name}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Day" className={`${s.part} ${s.days}`}>
        {railDays(first.day, now).map((x) => (
          <button key={x.day} type="button" className={s.day} aria-label={x.name} aria-pressed={x.day === day} onClick={() => (x.day !== day || failed) && read(x.day)}>
            <span>
              <span className={`num ${s.n}`}>{x.n}</span>
              <span className={s.label}>{x.label}</span>
            </span>
          </button>
        ))}
      </div>

      <div aria-busy={busy} className={s.part}>
        <div role="status">
          {says && (
            <>
              <p className={s.says}>
                <Figures text={says.title} />
              </p>
              <p className={s.then}>
                <Figures text={says.line} />
              </p>
            </>
          )}
        </div>
        {/* The whole page again: past midnight, or once the venue pauses, this day alone can never be read */}
        {failed && (
          <button type="button" className={`button ${s.again}`} onClick={() => location.reload()}>
            Try again
          </button>
        )}
        {!says && (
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

      {/* From 768; the phone's total and button are the bar's */}
      <div className={`${s.part} ${s.sum}`}>
        {!says && (
          <>
            <span className={picked ? `num ${s.total}` : `num ${s.total} ${s.mute}`}>{total}</span>
            <span className={s.when}>
              <Figures text={paise ? `${when} · booking fee shown at checkout` : when} />
            </span>
          </>
        )}
        <div className={s.acts}>
          {go("Book in the app", s.book!)}
          <span className={h.rounds}>{share}</span>
        </div>
      </div>
      {!says && <BuyBar price={<span className={picked ? s.fig : `${s.fig} ${s.mute}`}>{total}</span>} when={<Figures text={when} />} act={go("Book", barGo!)} />}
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
