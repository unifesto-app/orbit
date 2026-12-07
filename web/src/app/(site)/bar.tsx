"use client";

import { popularCities, searchCities } from "@orbit/contract";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "../icons";
import s from "./bar.module.css";
import { cityNamed } from "./explore/params";

// The site's glass tab bar (heyorbit.in redesign, 7 Dec 2026: every full-frame artboard): Home, Search, and the city
// picker (owner, 7 Dec: nothing on the web knows where you are, so it picks a city, not "Near you"). The pick is kept
// in this browser; on /explore the URL's `in` says the city instead. Sticky at the top centre, pinned to the bottom on
// phones.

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

// The URL (path and params) isn't known while a page is prerendered, so until it is the bar draws with no tab lit.
export function TabBar() {
  return (
    <Suspense fallback={<Bar path={null} params={null} />}>
      <WithParams />
    </Suspense>
  );
}

function WithParams() {
  return <Bar path={usePathname()} params={useSearchParams()} />;
}

function Bar({ path, params }: { path: string | null; params: URLSearchParams | null }) {
  const router = useRouter();
  // The server and the first render have no kept city (no storage there), so the page hydrates as drawn.
  const kept = useSyncExternalStore(subscribe, readKept, () => null);
  const onExplore = path === "/explore";
  const city = onExplore ? cityNamed(params?.get("in")) : (kept ?? undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const pressed = useRef(false); // the press began on the backdrop, not in the sheet (a text selection can end outside it)

  // The bar outlives the page (it's in the layout), so going Back or anywhere else shuts the sheet.
  useEffect(() => dialog.current?.close(), [path, params]);

  const close = () => {
    dialog.current?.close();
    setQ("");
  };
  const pick = (name: string | undefined) => {
    keep(name);
    close();
    // On Explore the rest of the search stays; anywhere else it opens Explore in that city.
    const next = new URLSearchParams(onExplore ? (params ?? undefined) : undefined);
    if (name) next.set("in", name);
    else next.delete("in");
    const qs = next.toString();
    router.push(qs ? `/explore?${qs}` : "/explore");
  };
  const list = q.trim() ? searchCities(q).slice(0, 24) : popularCities; // ponytail: the first 24 matches; a longer list scrolls

  return (
    <nav className={s.bar} aria-label="Main">
      <div className={s.cap}>
        <Link href="/" className={path === "/" ? `${s.tab} ${s.on}` : s.tab} aria-current={path === "/" ? "page" : undefined}>
          <Icon name="home" />
          Home
        </Link>
        <Link
          href={kept ? `/explore?${new URLSearchParams({ in: kept })}` : "/explore"}
          className={onExplore ? `${s.tab} ${s.on}` : s.tab}
          aria-current={onExplore ? "page" : undefined}
        >
          <Icon name="search" filled />
          Search
        </Link>
      </div>
      <button
        type="button"
        className={s.loc}
        aria-label={`City: ${city ?? "Any city"}`}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          // Typing straight away where there's a keyboard; on a phone the keyboard would cover the cities.
          if (matchMedia("(hover: hover)").matches) field.current?.focus();
        }}
      >
        <Icon name="pin" filled />
        <span className={s.locl}>{city ?? "Any city"}</span>
      </button>
      {/* A click on the backdrop lands on the dialog itself (its contents fill it), so it closes; Esc closes it natively. */}
      <dialog
        ref={dialog}
        className={s.dialog}
        aria-labelledby="city-title"
        onPointerDown={(e) => (pressed.current = e.target === e.currentTarget)}
        onClick={(e) => pressed.current && e.target === e.currentTarget && close()}
        onClose={() => setQ("")}
      >
        <div className={s.inner}>
          <div className={s.head}>
            <h2 id="city-title">Choose a city</h2>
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
    </nav>
  );
}
