"use client";

import { MAX_QUERY } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { tall, whenShort } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { CloseIcon, SearchIcon } from "../_shell/icons";
import { suggest } from "./actions";
import s from "./find.module.css";
import { latest } from "./latest";
import { exploreHref, kindLabel, type Params, query, searching } from "./params";
import { Face } from "./people";
import { kindNamed } from "./view";

// Explore's field and what it suggests as you type (docs/design/website/explore/explore-typing.html). The form works
// without JS; with it, from 2 characters and 250ms after the last key, a panel under the field has the kind the words name,
// two events, and the hosts and performers. Every link in it is a plain URL, the last the one Enter makes.

const PANEL = "explore-suggest";
const FIELD = "explore-q";

type Found = NonNullable<Awaited<ReturnType<typeof suggest>>>;
type Shown = { kind: ReturnType<typeof kindNamed>; n: number | null; now: number; events: Found["events"]; who: Found["who"] };

export function Find({ p }: { p: Params }) {
  const [words, setWords] = useState(p.q ?? "");
  const [shown, setShown] = useState<Shown | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Only the newest answer shows; a failed one leaves just the kind. A link that had the focus and goes with the old rows
  // hands it back to the field, so the keys still work.
  const [ask] = useState(() =>
    latest(
      (w: string, rest: Record<string, string | undefined>) =>
        suggest({ ...rest, q: w })
          .catch((reason) => (console.error("Explore: suggestions failed", reason), null))
          .then((r) => ({ w, r })),
      (a) => {
        if (document.getElementById(PANEL)?.contains(document.activeElement)) document.getElementById(FIELD)?.focus();
        const { w, r } = a!;
        // Filtered here, not hidden by globals.css, so the arrow keys and the count skip a 21+ event too
        const young = document.documentElement.hasAttribute("data-young");
        const n = r?.kind ? (young ? r.kind.young : r.kind.n) : null;
        const next = { kind: n === 0 ? null : kindNamed(w), n, now: r?.now ?? 0, events: (r?.events ?? []).filter((e) => !young || e.minAge !== 21).slice(0, 2), who: r?.who ?? [] };
        setShown(next.kind || next.events.length || next.who.length ? next : null);
      },
    ),
  );
  const open = !!shown;
  const keeps = searching(p);

  // A new URL shuts the panel, and the words are its own when they've changed there; words still being typed stay (the kept
  // city comes into the URL a moment after the page, kept.tsx). Set while rendering, not by a remount, so the field keeps
  // the focus.
  const url = query(p);
  const [was, setWas] = useState({ url, q: p.q });
  if (was.url !== url) {
    setWas({ url, q: p.q });
    if (was.q !== p.q) setWords(p.q ?? "");
    setShown(null);
  }

  // Closing drops the wait and any answer in flight, so a late one can't open it again.
  const close = () => {
    clearTimeout(timer.current);
    ask.drop();
    setShown(null);
  };

  const type = (v: string) => {
    setWords(v);
    const w = v.trim();
    // What's shown stays till the new answer comes; a newer key drops the one in flight.
    if (w.length < 2) return close();
    clearTimeout(timer.current);
    ask.drop();
    timer.current = setTimeout(() => ask.run(w, { in: keeps.in, when: keeps.when, day: keeps.day, free: keeps.free ? "1" : undefined, category: keeps.category, language: keeps.language }), 250);
  };

  // A new URL or leaving drops the wait and any answer in flight
  useEffect(() => () => close(), [url]); // eslint-disable-line react-hooks/exhaustive-deps

  // A press anywhere outside the field and the panel shuts it, and so does the focus leaving them
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // A link followed shuts the panel (not one opened in a new tab). One that stays on Explore, picked from the keyboard (no
  // pointer, so detail 0), leaves the focus waiting in the field rather than going with the link.
  const follow = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest("a");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    close();
    if (a.pathname !== location.pathname) return;
    if (!a.search.includes("q=")) setWords(""); // a kind, in the words' place
    if (e.detail === 0) field.current?.focus();
  };

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      // Also keeps a search field's own Escape from emptying it
      e.preventDefault();
      close();
      field.current?.focus();
      return;
    }
    if (!open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    const all = [...(panel.current?.querySelectorAll("a") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.target === field.current && e.key === "ArrowUp") return;
    e.preventDefault();
    if (e.key === "ArrowDown") all[Math.min(at + 1, all.length - 1)]?.focus();
    else if (at > 0) all[at - 1]!.focus();
    else field.current?.focus();
  };

  return (
    <div ref={wrap} className={s.find} onKeyDown={keys}>
      <form action="/explore" role="search" className={`${s.field} ${glass.blur} ${glass.paint} ${glass.clear}`} onSubmit={close}>
        <label htmlFor={FIELD} className={s.icon}>
          <SearchIcon />
          <span className="sr-only">Search events, hosts and places</span>
        </label>
        <input
          ref={field}
          id={FIELD}
          type="search"
          name="q"
          value={words}
          onChange={(e) => type(e.target.value)}
          maxLength={MAX_QUERY}
          placeholder=" " // the hint under it is shorter on a phone
          enterKeyHint="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={PANEL}
          aria-autocomplete="list"
          autoComplete="off"
        />
        <span aria-hidden="true" className={s.hint}>
          <span>Search events, hosts and places</span>
          <span>Search what’s on</span>
        </span>
        {words && (
          // A link, so it clears without JS too. Words only typed here (none in the URL) are emptied in place.
          <Link
            href={exploreHref(p, { q: undefined })}
            scroll={false}
            aria-label="Clear search"
            className={`${s.clear} ${glass.paint} ${glass.clear}`}
            onClick={(e) => {
              field.current?.focus(); // the × goes with the words, so the focus waits in the field
              if (p.q) return;
              e.preventDefault();
              setWords("");
              close();
            }}
          >
            <CloseIcon />
          </Link>
        )}
        {keeps.when && <input type="hidden" name="when" value={keeps.when} />}
        {keeps.day && <input type="hidden" name="day" value={keeps.day} />}
        {keeps.free && <input type="hidden" name="free" value="1" />}
        {keeps.category && <input type="hidden" name="category" value={keeps.category} />}
        {keeps.language && <input type="hidden" name="language" value={keeps.language} />}
        {keeps.in && <input type="hidden" name="in" value={keeps.in} />}
      </form>
      <div ref={panel} id={PANEL} role="region" aria-label={`Suggestions for “${words.trim()}”`} hidden={!shown} className={s.panel} onClick={follow}>
        {shown && (
          <>
            {shown.kind && (
              <Link href={exploreHref(p, { category: shown.kind, q: undefined, day: undefined, when: undefined })} prefetch={false} className={s.kind}>
                <span className={s.label}>{kindLabel(shown.kind)}</span>
                {shown.n !== null && <span className={s.line}>{shown.n} this week</span>}
              </Link>
            )}
            {(shown.events.length > 0 || shown.who.length > 0) && (
              <div className={s.rows}>
                {shown.events.length > 0 && (
                  <div>
                    {shown.events.map((e) => (
                      <Link key={e.id} href={`/event/${e.slug}`} prefetch={false} className={s.row}>
                        <span className={s.pic}>
                          {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {(e.wide ?? e.poster) && <img src={(e.wide ?? e.poster)!} alt="" />}
                        </span>
                        <span className={s.words}>
                          <span className={s.title} {...tall(e.title)}>{e.title}</span>
                          <span className={s.line}>
                            {whenShort(e.startsAt, shown.now)}, {e.venue}
                            {e.minAge === 21 && ", 21+"}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
                {shown.who.length > 0 && (
                  <div>
                    {shown.who.map((w) => (
                      <Link key={w.href} href={w.href} prefetch={false} className={s.row}>
                        <span className={s.face}>
                          <Face name={w.name} logo={w.logo} />
                        </span>
                        <span className={s.words}>
                          <span className={s.title} {...tall(w.name)}>{w.name}</span>
                          {w.line && <span className={s.line}>{w.line}</span>}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
            <Link href={exploreHref(keeps, { q: words.trim() })} prefetch={false} className={`${glass.btn} ${glass.bright} ${s.all}`}>
              <span>All results for “{words.trim()}”</span>
            </Link>
          </>
        )}
      </div>
      {/* Focus stays in the field while the panel fills, so say what came */}
      <p aria-live="polite" className="sr-only">
        {shown && `${(shown.kind ? 1 : 0) + shown.events.length + shown.who.length} suggestions`}
      </p>
    </div>
  );
}
