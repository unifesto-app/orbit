"use client";

import { categories, categoriesFor, HOST_KINDS, MAX_QUERY } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Art } from "../../cards";
import { initials, when } from "../../format";
import { under21 } from "../age";
import { Tag21 } from "../age-tag";
import { exploreHref, type Params, query } from "./params";
import { suggest } from "./actions";
import { latest } from "./latest";
import s from "./explore.module.css";
import t from "./typing.module.css";

// Explore's field and what it suggests as you type (plan F48 W17; ExploreTyping boards, approved 11 Dec 2026). The form
// works as before without JS; with it, from 2 characters and 250ms after the last key, a panel under the field shows the
// kinds the words name (worked out here), then up to 3 events and 2 hosts (the suggest action). Every link in it is a
// plain URL, the last the one Enter makes.

const PANEL = "explore-suggest";
const FIELD = "explore-q";

type Found = NonNullable<Awaited<ReturnType<typeof suggest>>>;
type Shown = { kinds: (typeof categories)[number][]; events: Found["events"]; hosts: Found["hosts"] };

/** The kinds any word of 2+ characters names, in the kinds' own order. */
const kindsIn = (words: string) => {
  const slugs = new Set(words.split(/\s+/).filter((w) => w.length >= 2).flatMap(categoriesFor));
  return categories.filter((c) => slugs.has(c.slug));
};

export function Typing({ p }: { p: Params }) {
  const [words, setWords] = useState(p.q ?? "");
  const [shown, setShown] = useState<Shown | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Only the newest answer shows; a failed one (null or thrown) leaves just the kinds. A link that had the focus and goes
  // with the old rows hands it back to the field, so the keys still work.
  const [ask] = useState(() =>
    latest(
      (w: string, rest: Record<string, string | undefined>) =>
        suggest({ ...rest, q: w })
          .catch((reason) => (console.error("Explore: suggestions failed", reason), null))
          .then((r) => ({ w, r })),
      (a) => {
        if (document.getElementById(PANEL)?.contains(document.activeElement)) document.getElementById(FIELD)?.focus();
        const found = a!.r?.events ?? [];
        // Filtered here, not hidden by globals.css, so the arrow keys and the count skip a 21+ event too
        const next = { kinds: kindsIn(a!.w), events: (document.documentElement.hasAttribute("data-young") ? under21(found) : found).slice(0, 3), hosts: a!.r?.hosts ?? [] };
        setShown(next.kinds.length || next.events.length || next.hosts.length ? next : null);
      },
    ),
  );
  const open = !!shown;

  // A new URL (a kind or See all picked, the × with words in the URL, a filter) starts the field afresh from it. Set
  // while rendering, not by a remount, so the field keeps the focus.
  const url = query(p);
  const [was, setWas] = useState(url);
  if (was !== url) {
    setWas(url);
    setWords(p.q ?? "");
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
    timer.current = setTimeout(() => {
      // The kinds are worked out here, so they show at once (the rows shown stay till the answer replaces them)
      const kinds = kindsIn(w);
      setShown((prev) => (kinds.length || prev ? { kinds, events: prev?.events ?? [], hosts: prev?.hosts ?? [] } : null));
      ask.run(w, { in: p.in, when: p.when, day: p.day, free: p.free ? "1" : undefined, category: p.category, language: p.language });
    }, 250);
  };

  // A new URL or leaving drops the wait and any answer in flight
  useEffect(() => () => close(), [url]); // eslint-disable-line react-hooks/exhaustive-deps

  // A press anywhere outside the field and the panel shuts it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // A link followed shuts the panel (not one opened in a new tab). A kind or See all stays on Explore: picked from the
  // keyboard (no pointer, so detail 0), the focus waits in the field rather than going with the link.
  const follow = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest("a");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    close();
    if (e.detail === 0 && a.pathname === location.pathname) field.current?.focus();
  };

  const links = () => [...(panel.current?.querySelectorAll("a") ?? [])];

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Also keeps a search field's own Escape from emptying it
      e.preventDefault();
      close();
      field.current?.focus();
      return;
    }
    if (!open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    const all = links();
    const at = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.target === field.current && e.key === "ArrowUp") return;
    e.preventDefault();
    if (e.key === "ArrowDown") all[Math.min(at + 1, all.length - 1)]?.focus();
    else if (at > 0) all[at - 1]!.focus();
    else field.current?.focus();
  };

  return (
    <div ref={wrap} className={t.wrap} onKeyDown={keys}>
      <form action="/explore" role="search" className={s.search} onSubmit={close}>
        <label htmlFor={FIELD}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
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
          placeholder="Search events, hosts and places"
          role="combobox"
          aria-expanded={open}
          aria-controls={PANEL}
          aria-autocomplete="list"
          autoComplete="off"
        />
        {words && (
          // A link, so it clears without JS too. Words only typed here (none in the URL) are emptied in place.
          <Link
            href={exploreHref(p, { q: undefined })}
            aria-label="Clear search"
            className={t.clear}
            onClick={(e) => {
              field.current?.focus(); // the × goes with the words, so the focus waits in the field
              if (p.q) return;
              e.preventDefault();
              setWords("");
              close();
              field.current?.focus();
            }}
          >
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </Link>
        )}
        {p.when && <input type="hidden" name="when" value={p.when} />}
        {p.day && <input type="hidden" name="day" value={p.day} />}
        {p.free && <input type="hidden" name="free" value="1" />}
        {p.category && <input type="hidden" name="category" value={p.category} />}
        {p.language && <input type="hidden" name="language" value={p.language} />}
        {p.in && <input type="hidden" name="in" value={p.in} />}
      </form>
      <div ref={panel} id={PANEL} role="region" aria-label={`Suggestions for “${words.trim()}”`} hidden={!shown} className={t.panel} onClick={follow}>
        {shown && (
          <>
            {shown.kinds.length > 0 && (
              <div className={`${s.res} ${t.kinds}`}>
                {shown.kinds.map((c) => (
                  <Link key={c.slug} href={exploreHref(p, { category: c.slug, q: undefined })} prefetch={false}>
                    {c.label}
                  </Link>
                ))}
              </div>
            )}
            {(shown.events.length > 0 || shown.hosts.length > 0) && (
              <div className={t.found}>
                {shown.events.length > 0 && (
                  <div className={t.rows}>
                    {shown.events.map((e) => (
                      <Link key={e.id} href={`/event/${e.slug}`} prefetch={false} className={t.row}>
                        <Art e={e} alt="" className={t.thumb} />
                        <span className={t.words}>
                          <span className={t.title}>{e.title}</span>
                          <span className={t.line}>{`${when(e.startsAt)} · ${e.place ? e.place.venue : "Online"}`}<Tag21 e={e} /></span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
                {shown.hosts.length > 0 && (
                  <div className={t.rows}>
                    {shown.hosts.map((h, i) => {
                      const line = [HOST_KINDS[h.kind as keyof typeof HOST_KINDS], h.city].filter(Boolean).join(" · ");
                      return (
                        <Link key={h.id} href={`/h/${h.slug}`} prefetch={false} className={t.row}>
                          {h.logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={h.logo} alt="" width={56} height={56} className={t.logo} />
                          ) : (
                            <span aria-hidden="true" className={`${s.res} ${t.logo} ${i % 2 ? t.pearl : t.iris}`}>
                              {initials(h.name)}
                            </span>
                          )}
                          <span className={t.words}>
                            <span className={t.title}>{h.name}</span>
                            {line && <span className={t.line}>{line}</span>}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            <Link href={exploreHref(p, { q: words.trim() })} prefetch={false} className={t.all}>
              See all results for “{words.trim()}”
            </Link>
          </>
        )}
      </div>
      {/* Focus stays in the field while the panel fills, so say what came */}
      <p aria-live="polite" className="sr-only">
        {shown && `${shown.kinds.length + shown.events.length + shown.hosts.length} suggestions`}
      </p>
    </div>
  );
}
