"use client";

import Link from "next/link";
import { createContext, type RefObject, use, useEffect, useRef, useState } from "react";
import { savedNow, setSaved } from "../../(home)/event/[slug]/actions";
import { useShare } from "../../(home)/event/[slug]/share";
import { useWaits } from "../../(home)/event/[slug]/waits";
import { useToggle } from "../../toggle";
import glass from "../_shell/glass.module.css";
import { DownIcon, MinusIcon, PlusIcon, ShareIcon, StarIcon } from "../_shell/icons";
import s from "./mine.module.css";
import { priceParts } from "./price";
import type { Choice } from "./rules";

// What an event's page knows of whoever is looking, and what they've picked: the star, the waitlist, the ticket type. Mine
// holds the one state, as the page says each of them more than once (the ticket and the bar at its foot).
type Held = {
  picked: string | null;
  pick: (id: string) => void;
  saved: ReturnType<typeof useToggle>;
  waits: ReturnType<typeof useWaits>;
  pressedRef: RefObject<boolean>; // a waitlist button was pressed here, and what it said hasn't been read out yet
  least: number;
  most: number;
};
const Ctx = createContext<Held | null>(null);
export const useMine = () => use(Ctx)!;

/** `first`: the type the ticket opens on, and `open` all that are on sale. `least` and `most`: how many one person can wait
 * for. `waiting`: whether there's a waitlist to join. */
export function Mine({ eventId, first, open, waiting, least, most, children }: { eventId: string; first: string | null; open: string[]; waiting: boolean; least: number; most: number; children: React.ReactNode }) {
  const [chosen, pick] = useState<string | null>(null);
  const picked = chosen && open.includes(chosen) ? chosen : first; // one that has just sold out, or closed, lets go
  const saved = useToggle(eventId, savedNow, setSaved);
  const waits = useWaits(eventId, waiting);
  const pressedRef = useRef(false);
  return <Ctx value={{ picked, pick, saved, waits, pressedRef, least, most }}>{children}</Ctx>;
}

// ---------- Save and Share ----------

/** The star, beside Share. `words`: in Book's place, before booking opens. */
export function Save({ words }: { words?: boolean }) {
  const { on, ready, tap } = useMine().saved;
  if (words)
    return (
      <button type="button" className={`${glass.btn} ${on ? glass.pale : glass.ink}`} aria-pressed={on} disabled={!ready} onClick={tap}>
        {on ? "Saved" : "Save"}
      </button>
    );
  return (
    <button type="button" className={`${glass.btn} ${glass.clear} ${s.round}`} aria-label="Save" aria-pressed={on} disabled={!ready} onClick={tap}>
      <StarIcon />
      <StarIcon filled className={s.full} />
    </button>
  );
}

/** Why a save didn't go through, where the page has room for it. */
export function SaveError({ className }: { className: string }) {
  const { error } = useMine().saved;
  return error ? (
    <p role="alert" className={className}>
      {error}
    </p>
  ) : null;
}

/** The phone's share sheet where there is one, else the link copied: the button says so, in its own place. */
export function ShareLink({ title, path }: { title: string; path: string }) {
  const { note, share } = useShare(title, path);
  return (
    <>
      <button type="button" className={note ? `${glass.btn} ${glass.clear}` : `${glass.btn} ${glass.clear} ${s.round}`} aria-label={note ? undefined : "Share"} onClick={share}>
        {note === "Link copied" ? (
          <>
            <span className={s.wide}>Link copied</span>
            <span className={s.narrow}>Copied</span>
          </>
        ) : (
          note || <ShareIcon />
        )}
      </button>
      <span role="status" className="sr-only">
        {note}
      </span>
    </>
  );
}

// ---------- The waitlist ----------

const joined = (w: Held["waits"]) => (w.state?.out === false ? w.state.n : 0);
const turnedAway = (w: Held["waits"]) => w.state?.out === false && !!w.state.full && !w.state.n;

/** What the page shows once its waitlist has turned this person away as full, in place of `children`. */
export function IfFull({ full, children }: { full: React.ReactNode; children: React.ReactNode }) {
  return turnedAway(useMine().waits) ? full : children;
}

/** Join waitlist, in Book's place. Nothing once they're on it: their place on the ticket says so. */
export function Join({ tint }: { tint: "ink" | "bright" }) {
  const { waits, pressedRef, least } = useMine();
  const { state, busy, set } = waits;
  if (joined(waits) || turnedAway(waits)) return null;
  const off = !state || (!state.out && state.unread);
  const join = () => {
    pressedRef.current = !state?.out; // signed out, it goes to sign in
    set(least);
  };
  return (
    <button type="button" className={`${glass.btn} ${glass[tint]} ${s.join}`} data-unread={state?.out === false && state.unread ? "" : undefined} disabled={off} aria-disabled={busy || undefined} onClick={join}>
      Join waitlist
    </button>
  );
}

/** A sold-out event's side of the ticket, as it stands for whoever is looking: to join, on it, or full. `next` is the
 * date a full one points to instead. */
export function Waitlist({ note, free, next }: { note: string; free: boolean; next: { line: React.ReactNode; go: React.ReactNode } | null }) {
  const { waits, pressedRef, least, most } = useMine();
  const { state, busy, set } = waits;
  const n = joined(waits);
  const error = state?.out === false ? state.error : undefined;
  const full = turnedAway(waits);
  // Joining, leaving and a full list each take away the button that was pressed: on to what the ticket says now. Only
  // after a press, never as the page finds them already on it.
  const place = useRef<HTMLParagraphElement>(null);
  const on = n > 0;
  useEffect(() => {
    if (busy) return;
    if (pressedRef.current && document.activeElement === document.body) place.current?.focus();
    pressedRef.current = false;
  }, [on, full, busy, pressedRef]);
  const change = (to: number) => {
    if (to < least || (to > most && to > n)) return;
    set(to > most ? most : to);
  };

  if (n)
    return (
      <div className={s.on}>
        <div className={s.line}>
          <p ref={place} tabIndex={-1} className={s.place}>
            On the waitlist for <span className="num">{n}</span> {n === 1 ? "ticket" : "tickets"}
          </p>
        </div>
        <p className={s.small}>
          {state?.out === false && state.reach === null ? (
            <>
              We can’t reach you yet. <Link href="/app">Get the app</Link>, and it’ll tell you when a seat frees.
            </>
          ) : (
            `We’ll tell you when a seat frees. First to ${free ? "book" : "pay"} gets it.`
          )}
        </p>
        <div className={s.row}>
          {(most > 1 || n > 1) && (
            <div role="group" aria-label="How many tickets" className={s.count} data-busy={busy ? "" : undefined}>
              <button type="button" aria-label="One fewer" className={`${glass.btn} ${glass.pale} ${s.round}`} aria-disabled={busy || n <= least || undefined} onClick={() => change(n - 1)}>
                <MinusIcon />
              </button>
              <span aria-live="polite" className="num">
                {n}
              </span>
              <button type="button" aria-label="One more" className={`${glass.btn} ${glass.pale} ${s.round}`} aria-disabled={busy || n >= most || undefined} onClick={() => change(n + 1)}>
                <PlusIcon />
              </button>
            </div>
          )}
          <button
            type="button"
            className={`${glass.btn} ${glass.pale}`}
            aria-disabled={busy || undefined}
            onClick={() => {
              pressedRef.current = true;
              set(0);
            }}
          >
            Leave waitlist
          </button>
        </div>
        {error && (
          <p role="alert" className={s.small}>
            {error}
          </p>
        )}
      </div>
    );
  return (
    <div>
      <div className={s.line}>
        <p ref={place} tabIndex={-1} className={full ? s.place : s.words}>
          {full ? "This waitlist is full" : "Sold out"}
        </p>
        {full ? next?.go : <Join tint="ink" />}
      </div>
      {/* The API's own sentence says what "full" already does, so it isn't said twice */}
      <p role={error && !full ? "alert" : undefined} className={s.small}>
        {full ? next?.line : (error ?? note)}
      </p>
    </div>
  );
}

// ---------- The ticket type ----------

/** The types to pick from, in the host's order: radios in the form that Book sends, so the choice works before the page's
 * script does. Past four types, two and the rest behind "5 more tickets". */
export function Picks({ picks, more }: { picks: Choice[]; more: number }) {
  const { picked, pick } = useMine();
  const box = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false); // opened once, they stay, whatever's picked next
  // The form is what Book sends, so the price goes by it: a type picked before the page's script was ready, and the one
  // it falls back to when the picked one goes off sale with the page open.
  useEffect(() => {
    const all = [...(box.current?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    const on = all.find((x) => x.checked && !x.disabled) ?? all.find((x) => x.value === picked && !x.disabled);
    if (!on) return;
    on.checked = true;
    pick(on.value); // theirs now: an old one coming back on sale must not take the price and leave the form
  }, [picked, picks, pick]);
  const row = (p: Choice) => (
    <label key={p.id} className={s.pick} data-off={p.off ? "" : undefined}>
      <input type="radio" name="ticket" value={p.id} defaultChecked={p.id === picked} disabled={p.off} autoComplete="off" onChange={() => pick(p.id)} className="sr-only" />
      <i className={s.dot} />
      <span className={s.name}>
        {p.name}
        {p.note && <span>{p.note}</span>}
      </span>
      <span className={`num ${s.price}`}>{p.price}</span>
    </label>
  );
  const cut = more ? picks.length - more : picks.length;
  return (
    <div ref={box} role="radiogroup" aria-label="Tickets" className={s.picks}>
      {picks.slice(0, cut).map(row)}
      {more > 0 && (
        <details
          open={all || picks.findIndex((p) => p.id === picked) >= cut || undefined}
          className={s.more}
          onToggle={(x) => {
            // Opened by its own line, which then goes: on to the first ticket it showed
            const d = x.currentTarget;
            if (d.open) setAll(true);
            if (d.open && d.contains(document.activeElement)) d.querySelector<HTMLInputElement>("input:enabled")?.focus();
          }}
        >
          <MoreLine n={more} />
          <div className={s.rest}>{picks.slice(cut).map(row)}</div>
        </details>
      )}
    </div>
  );
}

const MoreLine = ({ n }: { n: number }) => (
  <summary>
    <span>
      <span className="num">{n}</span> more tickets
    </span>
    <DownIcon />
  </summary>
);

/** The types with nothing to pick, as they're all sold out or closed: the same rows without their circles. */
export function Types({ picks, more }: { picks: Choice[]; more: number }) {
  const row = (p: Choice) => (
    <li key={p.id} className={s.pick}>
      <span className={s.name}>
        {p.name}
        {p.note && <span>{p.note}</span>}
      </span>
      <span className={`num ${s.price}`}>{p.price}</span>
    </li>
  );
  const cut = more ? picks.length - more : picks.length;
  return (
    <div role="group" aria-label="Tickets" className={s.picks}>
      <ul role="list" className={s.rest}>
        {picks.slice(0, cut).map(row)}
      </ul>
      {more > 0 && (
        <details className={s.more}>
          <MoreLine n={more} />
          <ul role="list" className={s.rest}>
            {picks.slice(cut).map(row)}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The picked type's price, which rolls to the next one picked. */
export function Price({ picks, className, each }: { picks: Choice[]; className: string; each: string }) {
  const { picked } = useMine();
  const at = picks.findIndex((p) => p.id === picked);
  return (
    <span className={s.roll}>
      {picks.map((p, i) => {
        const [amount, per] = priceParts(p.price);
        return (
          <span key={p.id} aria-hidden={i !== at || undefined} data-at={i === at ? "on" : i < at ? "up" : "down"}>
            <span className={`num ${className}`}>{amount}</span>
            {per && <span className={each}> {per}</span>}
          </span>
        );
      })}
    </span>
  );
}

/** The line under the price: about the fee, unless what's picked has nothing to pay. */
export function FeeNote({ picks, note }: { picks: Choice[]; note: string }) {
  const { picked } = useMine();
  return picks.find((p) => p.id === picked)?.price === "Free" ? "Just register" : note;
}
