import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import c from "./poster.module.css";

// The Take 3 cards (WEB62; home_take3.py week_card, poster_card, split_card, day_head): a photo card with its words on it,
// a card whose picture blends into Ink beside or over its words, and a day's head. Each card is a 4:3 picture, never
// cropped, a .sq corner and the glass rim; its title is the link and the whole card opens it. Sizes: a page sets the
// card's width (and a split card's height) with className, and the words' sizes with the custom properties in
// poster.module.css.

/** An event's picture (Art: the 4:3, else the 3:4 poster whole on its colour), or a local file. */
export type Picture = Pick<EventCard, "wide" | "poster" | "tone"> | string;

const Pic = ({ p }: { p: Picture }) =>
  typeof p === "string" ? (
    // A local file (the states page's fixtures): already 4:3
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p} alt="" loading="lazy" className={c.pic} />
  ) : (
    <Art e={p} alt="" lazy className={c.pic} />
  );

/** The time ("Tue 8 PM") or a rank: the # half size, raised (rank_html). */
const Label = ({ top, className }: { top: string | number; className: string }) => (
  <span className={`num ${className}`}>
    {typeof top === "number" ? (
      <>
        <span className={c.hash}>#</span>
        {top}
      </>
    ) : (
      top
    )}
  </span>
);

/** One line, or two on a narrow card (host, then the count). */
const Lines = ({ line }: { line: React.ReactNode | [React.ReactNode, React.ReactNode] }) =>
  Array.isArray(line) ? (
    <>
      <span className={c.line}>{line[0]}</span>
      <span className={c.line}>{line[1]}</span>
    </>
  ) : (
    <span className={c.line}>{line}</span>
  );

type Card = { href: string; pic: Picture; title: string; book?: string; className?: string; "data-21"?: "" };

/** Pattern 01: the photo fills the card under the flat veil; the time or rank at the top, the name and one line (or two)
 * at the foot, and Book at the foot's right when `book` is its link. */
export function PosterCard({ href, pic, top, title, line, book, className, ...rest }: Card & { top: string | number; line: React.ReactNode | [React.ReactNode, React.ReactNode] }) {
  return (
    <div className={`sq ${c.poster} ${book ? c.booked : ""} ${className ?? ""}`} {...rest}>
      <Pic p={pic} />
      <span aria-hidden="true" className={c.veil} />
      <Label top={top} className={c.top} />
      <div className={c.foot}>
        <div className={c.words}>
          <Link href={href} className={c.title}>
            {title}
          </Link>
          <Lines line={line} />
        </div>
        {book && (
          <Link href={book} prefetch={false} className={`button ${c.book}`}>
            Book
          </Link>
        )}
      </div>
      <span aria-hidden="true" className="rim" />
    </div>
  );
}

/** An Ink card with the 4:3 picture at its left (or on top, `top`), its inner 40% fading into the Ink; the time or rank on
 * the picture, the title, its lines and Book in the rest. */
export function SplitCard({ href, pic, label, title, lines, book, top, className, ...rest }: Card & { label?: string | number; lines: React.ReactNode[]; top?: boolean }) {
  return (
    <div className={`sq ${c.split} ${top ? c.onTop : ""} ${className ?? ""}`} {...rest}>
      <div className={c.side}>
        <div className={c.fade}>
          <Pic p={pic} />
        </div>
        {label !== undefined && label !== "" && <Label top={label} className={c.label} />}
      </div>
      <div className={c.text}>
        <Link href={href} className={c.title}>
          {title}
        </Link>
        {lines.map((l, i) => (
          <span key={i} className={c.line}>
            {l}
          </span>
        ))}
        {book && (
          <Link href={book} prefetch={false} className={`button ${c.book} ${c.under}`}>
            Book
          </Link>
        )}
      </div>
      <span aria-hidden="true" className="rim" />
    </div>
  );
}

/** A day's number big, its word after it; today's number on the Lilac chip, the same height as the others so every
 * column's cards line up. */
export function DayHead({ n, word, today, className }: { n: string | number; word: string; today?: boolean; className?: string }) {
  return (
    <div className={`${c.day} ${className ?? ""}`}>
      <span className={today ? `num sq ${c.n} ${c.today}` : `num ${c.n}`}>{n}</span>
      <span className={c.word}>{word}</span>
    </div>
  );
}
