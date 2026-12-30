import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { initials } from "../format";
import { Icon } from "../icons";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import { Band } from "./band";
import d from "./detail.module.css";

// The detail pages' parts (plan F51 W24; Event boards, Take 1, 16 Dec 2026): the Event page makes them, Book, Ticket and
// the Host and Performer pages reuse them.

/** A value over its label. `big`: the value in .num, as a time or a price. */
export const Fact = ({ value, label, big }: { value: React.ReactNode; label?: React.ReactNode; big?: boolean }) => (
  <div className={big ? `${d.fact} ${d.big}` : d.fact}>
    <span className={big ? `num ${d.value}` : d.value}>{value}</span>
    {label && <span className={d.label}>{label}</span>}
  </div>
);

/** A section: its name in a 400 column, the content beside it; stacked on a phone. */
export const Part = ({ title, children, ...rest }: { title: string; children: React.ReactNode; "data-21"?: "" }) => (
  <section className={d.part} {...rest}>
    <h2>{title}</h2>
    <div>{children}</div>
  </section>
);

/** A monogram on Ink, `size` px across, or sized by `className` where it changes at 768. */
export const Disc = ({ name, size, className }: { name: string; size?: number; className?: string }) => (
  <span aria-hidden="true" className={className ? `${d.disc} ${className}` : d.disc} style={size ? { width: size, height: size, fontSize: Math.round(size * 0.36) } : undefined}>
    {initials(name)}
  </span>
);

/** The phone's bar: a squircle of dark glass along the bottom with the price over when (or `what`, any words: Follow's count), and
 * the button (a link to `href`, or the page's own button as `act`, styled by `barGo`). Hidden from 768. */
export const BuyBar = ({
  price,
  when,
  what,
  label,
  href,
  act,
  region = "Book",
}: { region?: string } & ({ price: React.ReactNode; when: React.ReactNode; what?: never } | { what: React.ReactNode; price?: never; when?: never }) &
  ({ label: string; href: string; act?: never } | { act: React.ReactNode; label?: never; href?: never })) => (
  <div className={`lq sq ${d.bar}`} data-tint="dark" role="region" aria-label={region}>
    <span className={d.what}>
      {what ?? (
        <>
          <span className="num">{price}</span>
          <span>{when}</span>
        </>
      )}
    </span>
    {act ?? (
      <Link href={href!} prefetch={false} className={`button ${d.go}`}>
        {label}
      </Link>
    )}
  </div>
);

/** The bar's button class, for a button passed as BuyBar's `act`. */
export const barGo = d.go;

/** A host's logo stand-in (Pearl, a 6px corner) or a performer's (Ink, round): the initials in Resolution, the only
 * Resolution on these pages (numbers.test.ts). Sized by `className`. Hidden from screen readers: the name is beside it. */
export const Mono = ({ name, round, className }: { name: string; round?: boolean; className?: string }) => (
  <span aria-hidden="true" className={`${d.mono} ${round ? d.person : d.host} ${className ?? ""}`}>
    <span>{initials(name)}</span>
  </span>
);

/** A glass pill that leaves Orbit, with the arrow; opens in a new tab. Only ever given an https link. */
export const Out = ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={`button ${d.out} ${className ?? ""}`}>
    {children}
    <Icon name="external" size={16} />
  </a>
);

/** Rows of ended events: a small 4:3 picture, the title, and `line` (the day, or the day and whose). */
export const Past = ({ events, line }: { events: EventCard[]; line: (e: EventCard) => React.ReactNode }) => (
  <ul role="list" className={d.past}>
    {events.map((e) => (
      <li key={e.id} {...from21(e)}>
        <Link href={`/event/${e.slug}`} className={d.row}>
          <Art e={e} alt="" lazy className={d.thumb} />
          <span className={d.rowText}>
            <span className={d.rowTitle}>{e.title}</span>
            <span className={d.label}>{line(e)}<Tag21 e={e} /></span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
);

/** A page with nothing to show (W37; HostDown, HostGone): the message as the band's h1, one grey line, one glass link,
 * and room under it. Can't load links back to its own address; not found opens Explore. */
export const Down = ({ title, lead, href, label }: { title: string; lead: string; href: string; label: string }) => (
  <Band title={title} lead={lead} className={d.down}>
    <Link href={href} prefetch={false} className={`button ${d.again}`}>
      {label}
    </Link>
  </Band>
);
