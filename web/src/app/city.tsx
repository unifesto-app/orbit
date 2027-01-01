"use client";

import { popularCities, searchCities } from "@orbit/contract";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { cityNamed } from "./(new)/_explore/params";
import s from "./city.module.css";

// The city picker, in the navbar of every page. The city is picked, or found from the browser's location (owner, 24 Dec
// 2026): Home asks once, the sheet's "Near me" any time. Only the city's name is kept, in this browser; the
// position is never kept or sent (the privacy page says so).

const KEY = "orbit.city";
const ASKED = "orbit.asked"; // answered once, or picked a city: Home doesn't ask again
const CHANGED = "orbit-city"; // this tab's own writes; "storage" only tells the other tabs

const subscribe = (on: () => void) => {
  addEventListener("storage", on);
  addEventListener(CHANGED, on);
  return () => {
    removeEventListener("storage", on);
    removeEventListener(CHANGED, on);
  };
};
/** The kept city, as it's now: in the browser only. */
export const keptCity = () => {
  try {
    return cityNamed(localStorage.getItem(KEY)) ?? null;
  } catch {
    return null; // storage off
  }
};
const answer = () => {
  try {
    localStorage.setItem(ASKED, "1");
  } catch {}
};
/** Keeps a city for the next visit, or lets go of the one that's kept. */
export const keepCity = (city: string | undefined) => {
  try {
    if (city) localStorage.setItem(KEY, city);
    else localStorage.removeItem(KEY);
  } catch {}
  answer();
  dispatchEvent(new Event(CHANGED));
};

/** The kept city. The server and the first render have none (no storage there), so the page hydrates as drawn. */
export const useKeptCity = () => useSyncExternalStore(subscribe, keptCity, () => null);

/** The nearest city on the list, or why there's none. The browser asks the first time. */
const locate = () =>
  new Promise<{ city: string } | { no: "off" | "far" | "failed" }>((done) => {
    if (!navigator.geolocation) return done({ no: "failed" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        import("./near").then(
          ({ nearestCity }) => {
            const city = nearestCity(coords.latitude, coords.longitude);
            done(city ? { city } : { no: "far" });
          },
          () => done({ no: "failed" }),
        ),
      (e) => done({ no: e.code === e.PERMISSION_DENIED ? "off" : "failed" }),
      { timeout: 10_000, maximumAge: 3_600_000 },
    );
  });

const NO = {
  off: "Location is off for this site. Turn it on in your browser’s settings, or pick a city.",
  far: "No city on our list is near you yet. Pick one instead.",
  failed: "We couldn’t find where you are. Try again, or pick a city.",
};

let asking = false; // one ask a page load, however often Home mounts

/** Home's one ask, on no other page: only with no kept city and no earlier answer. A city picked while the browser asks wins. */
export function useAskCity() {
  useEffect(() => {
    const answered = () => {
      try {
        return !!localStorage.getItem(KEY) || !!localStorage.getItem(ASKED);
      } catch {
        return true; // storage off: nothing could be kept, so it would ask on every visit
      }
    };
    if (asking || answered()) return;
    asking = true;
    locate().then((r) => {
      if (answered()) return;
      if ("city" in r) keepCity(r.city);
      else if (r.no !== "failed") answer(); // a failed lookup may work next time
    });
  }, []);
}

/** The button (its look and contents are the caller's) and the sheet it opens. A pick is kept, the sheet closes, then
 * onPick runs. A new shutOn (the address) shuts the sheet. */
export function CityPicker({ city, onPick, shutOn, className, children }: { city: string | undefined; onPick: (name: string | undefined) => void; shutOn?: string; className: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [finding, setFinding] = useState(false);
  const [no, setNo] = useState<keyof typeof NO>();
  const look = useRef(0); // the current lookup; shutting the sheet drops it, so a late answer never beats a pick
  const title = useId(); // a page may have more than one picker
  const pressed = useRef(false); // the press began on the backdrop, not in the sheet (a text selection can end outside it)

  useEffect(() => dialog.current?.close(), [shutOn]);

  // Run by close() itself, so a pick drops a lookup at once, and by the dialog's own close (Esc, shutOn)
  const reset = () => {
    look.current++;
    setFinding(false); // some browsers never answer a dismissed prompt
    setNo(undefined);
    setQ("");
  };
  const close = () => {
    dialog.current?.close();
    reset();
  };
  const pick = (name: string | undefined) => {
    keepCity(name);
    close();
    onPick(name);
  };
  const find = async () => {
    if (finding) return;
    const mine = ++look.current;
    setFinding(true);
    setNo(undefined);
    const r = await locate();
    if (mine !== look.current) return; // the sheet shut, or a city was picked, while it looked
    setFinding(false);
    if ("city" in r) return pick(r.city);
    if (r.no === "off") answer();
    setNo(r.no);
  };
  const list = q.trim() ? searchCities(q).slice(0, 24) : popularCities; // ponytail: the first 24 matches; a longer list scrolls

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={`City: ${city ?? "Any city"}`}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          // Typing straight away where there's a keyboard; on a phone the keyboard would cover the cities.
          if (matchMedia("(hover: hover)").matches) field.current?.focus();
        }}
      >
        {children}
      </button>
      {/* A click on the backdrop lands on the dialog itself (its contents fill it), so it closes; Esc closes it natively. */}
      <dialog
        ref={dialog}
        className={s.dialog}
        aria-labelledby={title}
        onPointerDown={(e) => (pressed.current = e.target === e.currentTarget)}
        onClick={(e) => pressed.current && e.target === e.currentTarget && close()}
        onClose={() => !dialog.current?.open && reset()} // the event can land after a quick reopen
      >
        <div className={s.inner}>
          <div className={s.head}>
            <h2 id={title}>Choose a city</h2>
            <button type="button" className={`${s.glass} ${s.close}`} aria-label="Close" onClick={close}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className={`${s.glass} ${s.field}`}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <input ref={field} type="search" value={q} onChange={(e) => {
                setQ(e.target.value);
                setNo(undefined);
              }} maxLength={80} aria-label="Search cities" placeholder="Search cities" />
            <button type="button" className={`${s.glass} ${s.near}`} aria-disabled={finding} onClick={find}>
              {finding ? "Finding you…" : "Near me"}
            </button>
          </div>
          {/* always there, so screen readers hear it fill */}
          <p role="status" className={s.status}>
            {no ? NO[no] : !list.length && "No city by that name yet."}
          </p>
          <div className={s.cities}>
            {!q.trim() && (
              <button type="button" aria-pressed={!city} onClick={() => pick(undefined)}>
                Any city
              </button>
            )}
            {list.map((c) => (
              <button key={c.name} type="button" aria-pressed={c.name === city} onClick={() => pick(c.name)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
