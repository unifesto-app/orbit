import Link from "next/link";
import { initials } from "../format";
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

/** A section: its name in a 320 column, the content beside it; stacked on a phone. */
export const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className={d.part}>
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

/** The phone's Book bar: a glass pill along the bottom with the price, when, and the button. Hidden from 768. */
export const BuyBar = ({ price, when, label, href }: { price: string; when: string; label: string; href: string }) => (
  <div className={d.bar} role="region" aria-label="Book">
    <span className={d.what}>
      <span className="num">{price}</span>
      <span>{when}</span>
    </span>
    <Link href={href} prefetch={false} className={`button ${d.go}`}>
      {label}
    </Link>
  </div>
);
