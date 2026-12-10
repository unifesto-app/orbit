import { type EventCard, formatPrice } from "@orbit/contract";
import Link from "next/link";
import s from "./cards.module.css";
import { cardWhen } from "./format";

// An event's picture and its poster card (heyorbit.in redesign, 7 Dec 2026: the Event artboard's "More this weekend",
// and later Explore and Home).

// Only the API's own #rrggbb reaches a style.
const hex = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** 4:3 at a 6px corner: the 4:3 image if there is one, else the 3:4 poster whole on its colour, else the colour alone.
 * `alt` names the picture (the event's title); a card's picture is beside its title, so it passes "". `lazy` for
 * pictures below the fold or in hidden panels, which a plain <img> would still fetch at once. */
export function Art({ e, alt, className, lazy }: { e: Pick<EventCard, "wide" | "poster" | "tone">; alt: string; className?: string; lazy?: boolean }) {
  const src = e.wide ?? e.poster;
  return (
    <div className={`${s.art} ${className ?? ""}`} style={{ "--tone": hex(e.tone) } as React.CSSProperties}>
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={alt} className={e.wide ? s.cover : s.contain} loading={lazy ? "lazy" : undefined} />}
    </div>
  );
}

/** A poster card: its picture, title, when and where (or `line` in their place), and its lowest price. */
export function PosterCard({ e, line }: { e: EventCard; line?: string }) {
  return (
    <Link href={`/event/${e.slug}`} className={s.card}>
      <Art e={e} alt="" />
      <span className={s.title}>{e.title}</span>
      <span className={s.meta}>{line ?? [cardWhen(e.startsAt, e.endsAt), e.place ? e.place.venue : "Online"].join(" · ")}</span>
      <span className={s.price}>{formatPrice(e.pricePaise ?? 0)}</span>
    </Link>
  );
}
