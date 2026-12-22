"use client";

import { popularCities, searchCities } from "@orbit/contract";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { cityNamed } from "./(home)/explore/params";
import s from "./city.module.css";
import { Icon } from "./icons";

// The city picker (owner, 7 Dec 2026: nothing on the web knows where you are, so it picks a city, not "Near you"),
// shared by the tab bar and the new Home. The pick is kept in this browser.

const KEY = "orbit.city";
const CHANGED = "orbit-city"; // this tab's own writes; "storage" only tells the other tabs

const subscribe = (on: () => void) => {
  addEventListener("storage", on);
  addEventListener(CHANGED, on);
  return () => {
    removeEventListener("storage", on);
    removeEventListener(CHANGED, on);
  };
};
const readKept = () => {
  try {
    return cityNamed(localStorage.getItem(KEY)) ?? null;
  } catch {
    return null; // storage off
  }
};
const keep = (city: string | undefined) => {
  try {
    if (city) localStorage.setItem(KEY, city);
    else localStorage.removeItem(KEY);
  } catch {}
  dispatchEvent(new Event(CHANGED));
};

/** The kept city. The server and the first render have none (no storage there), so the page hydrates as drawn. */
export const useKeptCity = () => useSyncExternalStore(subscribe, readKept, () => null);

/** The button (its look and contents are the caller's) and the sheet it opens. A pick is kept, the sheet closes, then
 * onPick runs. A new shutOn (the address) shuts the sheet. */
export function CityPicker({ city, onPick, shutOn, className, children }: { city: string | undefined; onPick: (name: string | undefined) => void; shutOn?: string; className: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const title = useId(); // Home has two pickers (the hero, the week)
  const pressed = useRef(false); // the press began on the backdrop, not in the sheet (a text selection can end outside it)

  useEffect(() => dialog.current?.close(), [shutOn]);

  const close = () => {
    dialog.current?.close();
    setQ("");
  };
  const pick = (name: string | undefined) => {
    keep(name);
    close();
    onPick(name);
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
        onClose={() => setQ("")}
      >
        <div className={s.inner}>
          <div className={s.head}>
            <h2 id={title}>Choose a city</h2>
            <button type="button" className={`button ${s.close}`} aria-label="Close" onClick={close}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className={s.field}>
            <Icon name="search" size={20} />
            <input ref={field} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} aria-label="Search cities" placeholder="Search cities" />
          </div>
          <div className={s.cities}>
            {!q.trim() && (
              <button type="button" className="button" aria-pressed={!city} onClick={() => pick(undefined)}>
                Any city
              </button>
            )}
            {list.map((c) => (
              <button key={c.name} type="button" className="button" aria-pressed={c.name === city} onClick={() => pick(c.name)}>
                {c.name}
              </button>
            ))}
            {!list.length && <p className={s.none}>No city by that name yet.</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}
