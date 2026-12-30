import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { initials } from "../format";
import { Icon } from "../icons";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import d from "./detail.module.css";

// The detail and flow pages' parts (plan F51 W24, reworked to Take 3 in WEB62: web_take3.py fact, rows, money and total,
// status_dot, said, down, pills, field, stepper, round_btn, mono). The Event page makes them; Book, the ticket, the Host,
// Performer and account pages reuse them. On a Plane (band.tsx) their muted words and hairlines are its --mute and --rule.

/** The thing itself big, what it means under it (content first, no label above), on a hairline. `big`: the value in .num
 * at 48, as a count. */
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

/** Open rows on hairlines: the label muted at the left, the value at the right (a value with a digit in it is .num). */
export const Rows = ({ items, last }: { items: [React.ReactNode, React.ReactNode][]; last?: boolean }) => (
  <dl className={last ? `${d.rows} ${d.last}` : d.rows}>
    {items.map(([a, b], i) => (
      <div key={i}>
        <dt>{a}</dt>
        <dd className={typeof b === "string" && /\d/.test(b) ? "num" : undefined}>{b}</dd>
      </div>
    ))}
  </dl>
);

/** Money: each line as what, the maths and the amount, then the total under a firmer rule, so the sum reads at a glance. */
export const Statement = ({ items, total }: { items: [React.ReactNode, React.ReactNode, React.ReactNode][]; total: React.ReactNode }) => (
  <div className={d.statement}>
    {items.map(([what, maths, amount], i) => (
      <div key={i} className={d.money}>
        <span>{what}</span>
        <span className={`num ${d.maths}`}>{maths}</span>
        <span className={`num ${d.amount}`}>{amount}</span>
      </div>
    ))}
    <div className={d.total}>
      <span>Total</span>
      <span className="num">{total}</span>
    </div>
  </div>
);

/** A status: the Lilac dot, softly lit, then its words. */
export const Status = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p className={className ? `${d.status} ${className}` : d.status}>
    <span aria-hidden="true" className={d.dot} />
    {children}
  </p>
);

/** What happened, as Book says it: the first sentence bold, the rest quiet; never an error colour. */
export const Said = ({ bold, quiet }: { bold: React.ReactNode; quiet?: React.ReactNode }) => (
  <div className={d.said}>
    <span>{bold}</span>
    {quiet && <span>{quiet}</span>}
  </div>
);

/** A monogram, `size` px across or sized by `className`: a person round on Indigo, a host a squircle on Ink (`ground`
 * swaps them, for one drawn on Ink); Pearl initials in Inverter at 36% of its width. Hidden from screen readers: the
 * name is beside it. */
export const Mono = ({ name, round, ground, size, className }: { name: string; round?: boolean; ground?: "ink" | "indigo"; size?: number; className?: string }) => (
  <span
    aria-hidden="true"
    className={`${d.mono} ${round ? d.person : d.host} ${d[ground ?? (round ? "indigo" : "ink")]} ${className ?? ""}`}
    style={size ? { width: size } : undefined}
  >
    <span>{initials(name)}</span>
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

/** A page with nothing to show (down(); HostDown, not found): the message as the page's h1, one muted line, one glass
 * link (Iris on not found). Can't load links back to its own address; not found opens Explore. `bare` drops the page's
 * own room above it and at its sides, for the states page. */
export const Down = ({ title, lead, href, label, tint, bare }: { title: string; lead: string; href: string; label: string; tint?: "iris"; bare?: boolean }) => (
  <section className={bare ? d.down : `${d.down} ${d.page}`}>
    <h1>{title}</h1>
    <p>{lead}</p>
    <Link href={href} prefetch={false} className={`button ${d.again}`} data-tint={tint}>
      {label}
    </Link>
  </section>
);

type Choice = { label: React.ReactNode; on?: boolean } & ({ href: string; onClick?: never } | { onClick?: () => void; href?: never });

/** Glass pills (filters, days, an answer): the picked one Iris. Links say so with aria-current, buttons with aria-pressed.
 * A row that scrolls across, or wraps with `wrap`. */
export const Pills = ({ items, wrap, className }: { items: Choice[]; wrap?: boolean; className?: string }) => (
  <div className={`${d.pills} ${wrap ? d.wrap : ""} ${className ?? ""}`}>
    {items.map(({ label, on, href, onClick }, i) =>
      href !== undefined ? (
        <Link key={i} href={href} prefetch={false} className={`button ${d.pill}`} data-pill="" data-tint={on ? "iris" : undefined} aria-current={on ? "true" : undefined}>
          {label}
        </Link>
      ) : (
        <button key={i} type="button" onClick={onClick} className={`button ${d.pill}`} data-pill="" data-tint={on ? "iris" : undefined} aria-pressed={!!on}>
          {label}
        </button>
      ),
    )}
  </div>
);

/** Squircle glass day tiles: the day's number over its word, the picked one Iris. A row that scrolls across. */
export const Tiles = ({ items, className }: { items: (Omit<Choice, "label"> & { n: React.ReactNode; word: string })[]; className?: string }) => (
  <div className={`${d.pills} ${className ?? ""}`}>
    {items.map(({ n, word, on, href, onClick }, i) => {
      const inner = (
        <>
          <span className="num">{n}</span>
          <span className={d.word}>{word}</span>
        </>
      );
      const props = { className: `lq sq ${d.tile}`, "data-tile": "", "data-tint": on ? "iris" : undefined };
      return href !== undefined ? (
        <Link key={i} href={href} prefetch={false} {...props} aria-current={on ? "true" : undefined}>
          {inner}
        </Link>
      ) : (
        <button key={i} type="button" onClick={onClick} {...props} aria-pressed={!!on}>
          {inner}
        </button>
      );
    })}
  </div>
);

/** A round glass field with its label over it (a form label, not an eyebrow); the input's own props pass through. */
export const Field = ({ label, className, ...input }: { label?: React.ReactNode; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className={className ? `${d.field} ${className}` : d.field}>
    {label && <span>{label}</span>}
    <span className={`lq ${d.box}`}>
      <input {...input} />
    </span>
  </label>
);

/** A glass circle, `size` px across (48 by default), holding an icon; `label` names it. A link with `href`, else a button.
 * `disabled` dims it and ignores presses but keeps it focusable (aria-disabled), so focus stays when a stepper reaches its end. */
export const RoundButton = ({
  label,
  children,
  size = 48,
  href,
  onClick,
  disabled,
  className,
}: { label: string; children: React.ReactNode; size?: number; href?: string; onClick?: () => void; disabled?: boolean; className?: string }) => {
  const props = { "aria-label": label, className: `button ${d.round} ${className ?? ""}`, style: { width: size, minHeight: size } };
  return href !== undefined ? (
    <Link href={href} prefetch={false} {...props}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={disabled ? undefined : onClick} aria-disabled={disabled || undefined} {...props}>
      {children}
    </button>
  );
};
