import type { EventCard } from "@orbit/contract";
import s from "./cards.module.css";

// An event's picture (heyorbit.in redesign, 7 Dec 2026: the Event artboard's "More this weekend", and later Explore,
// Home and the detail pages).

// Only the API's own #rrggbb reaches a style.
const hex = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** 4:3 at a 6px corner: the 4:3 image if there is one, else the 3:4 poster whole on its colour, else the colour alone.
 * `alt` names the picture (the event's title); a card's picture is beside its title, so it passes "". `lazy` for
 * pictures below the fold or in hidden panels, which a plain <img> would still fetch at once; `first` for the one picture
 * a page opens on, `sync` for one that's shown all at once later, so it's never a flat colour first. */
export function Art({ e, alt, className, lazy, first, sync }: { e: Pick<EventCard, "wide" | "poster" | "tone">; alt: string; className?: string; lazy?: boolean; first?: boolean; sync?: boolean }) {
  const src = e.wide ?? e.poster;
  return (
    <div className={`${s.art} ${className ?? ""}`} style={{ "--tone": hex(e.tone) } as React.CSSProperties}>
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={alt} className={e.wide ? s.cover : s.contain} loading={lazy ? "lazy" : undefined} fetchPriority={first ? "high" : undefined} decoding={sync ? "sync" : undefined} />}
    </div>
  );
}

