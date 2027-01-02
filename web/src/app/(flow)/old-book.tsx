"use client";

import { type Answer, ANSWER_MAX, formatPrice, MAX_NAME } from "@orbit/contract";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Figures } from "../(home)/figures";
import f from "../(home)/account/code.module.css";
import type { review } from "../(new)/_book/fee";
import { answerTo, type Asked, choicesOf, withAnswer } from "../(new)/_book/names";
import type { Said } from "../(new)/_book/next";
import s from "./old-book.module.css";

// What the Door's page (door/[link]) and a held slot's (h/[slug]/book/[claim]) still draw with, from the Book page before
// this one. They go with its stylesheet when those two are rebuilt (docs/design/website/build-order.md).

type Me = { name: string | null; email: string | null; phone: string | null };

// One of the host's questions (EVENT18): a field, or its choices as pills, where the picked one again clears it. The
// choices are real radios, so arrow keys (a click too, to a browser) and screen readers work as on any. All on click: one
// picked before the page woke up is checked already, so it never changes again.
function Ask({ q, answer, onChange, off }: { q: Asked; answer: string; onChange: (to: string) => void; off: boolean }) {
  const choices = choicesOf(q);
  if (!choices)
    return (
      <label className={f.label}>
        <span className={s.ask}>{q.ask}</span>
        <input className={f.input} value={answer} onChange={(e) => onChange(e.target.value)} maxLength={ANSWER_MAX} placeholder={q.must ? undefined : "Optional"} autoComplete="off" required={q.must} readOnly={off} />
      </label>
    );
  return (
    <div role="radiogroup" aria-labelledby={`ask-${q.id}`} aria-required={q.must} className={f.label}>
      <span id={`ask-${q.id}`} className={s.ask}>
        {q.ask}
        {!q.must && <span className={s.optional}> Optional</span>}
      </span>
      <div className={s.choices}>
        {choices.map((c) => (
          <label key={c} className={`button ${s.choice}`}>
            <input type="radio" className="sr-only" name={q.id} checked={c === answer} onChange={() => {}} onClick={() => onChange(c === answer ? "" : c)} disabled={off} />
            {q.kind === "yesno" ? (c === "yes" ? "Yes" : "No") : c}
          </label>
        ))}
      </div>
    </div>
  );
}

// A statement line: what, its maths (amounts, so .num) or a note under it, and the amount.
export function Line({ label, math, note, amount, mute }: { label: string; math?: string; note?: React.ReactNode; amount: string; mute?: boolean }) {
  return (
    <div className={mute ? `${s.row} ${s.mute}` : s.row}>
      <span>
        {label}
        {(math || note) && <span className={math ? `num ${s.math}` : s.math}>{math ?? note}</span>}
      </span>
      <span className={amount.includes("₹") ? `num ${s.amount}` : s.amount}>{amount}</span>
    </div>
  );
}

// The status line (W29): the bold line, the quiet one under it, and a ticket they already hold. Always in the page, so a
// screen reader hears each new line; empty, it takes no space. New words come into view if they're off screen (on a
// phone the line is above the steps, and Pay is in the bar at the bottom); the copy CSS hides has no box and stays put.
export function Status({ className, text, link }: { className: string; text?: Said; link?: string }) {
  const [bold, quiet] = typeof text === "string" ? [text] : (text ?? []);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bold && ref.current?.offsetParent) ref.current.scrollIntoView({ block: "nearest" });
  }, [bold, quiet]);
  return (
    <div ref={ref} role="status" className={className}>
      {bold && <p className={s.bold}>{bold}</p>}
      {(quiet || link) && (
        <p className={s.quiet}>
          {quiet}
          {quiet && link && " "}
          {link && (
            <Link href={`/t/${link}`} prefetch={false} className={s.u}>
              See your ticket
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

/** Who's booking, or paying (`as`), and the way out when it isn't them. */
export const Who = ({ me, as }: { me: Me; as: "Booking" | "Paying" }) => (
  <li className={s.fact}>
    <span className={s.name}>{me.name ?? "You"}</span>
    <span className={s.line}>
      {as} as you{me.email || me.phone ? ` · ${me.email ?? me.phone}` : ""} ·{" "}
      <Link href="/account" prefetch={false} className={s.u}>
        Not you?
      </Link>
    </span>
  </li>
);

/** A field for each of the `count` others in a fest's group (APP18); nothing when none are asked for. */
export const People = ({ count, typed, onType, off }: { count: number; typed: string[]; onType: (to: string[]) => void; off: boolean }) =>
  count > 0 && (
    <div role="group" aria-label="Who’s coming with you" aria-describedby="names-note" className={s.names}>
      {Array.from({ length: count }, (_, i) => (
        <label key={i} className={f.label}>
          <span>
            Person <span className="num">{i + 2}</span>
          </span>
          <input
            className={f.input}
            value={typed[i] ?? ""}
            onChange={(e) => onType(Array.from({ length: Math.max(typed.length, i + 1) }, (_, k) => (k === i ? e.target.value : (typed[k] ?? ""))))}
            maxLength={MAX_NAME}
            autoComplete="off"
            required
            readOnly={off}
          />
        </label>
      ))}
      <p id="names-note" className={s.line}>
        <Figures text="The host sees these names. They’re deleted 30 days after the event." />
      </p>
    </div>
  );

/** The host's questions (EVENT18); nothing when there are none. */
export const Asks = ({ host, asked, told, onTell, off }: { host: string; asked: Asked[]; told: Answer[]; onTell: (to: (all: Answer[]) => Answer[]) => void; off: boolean }) =>
  asked.length > 0 && (
    <div role="group" aria-label={`${host}’s questions`} aria-describedby="asks-note" className={s.names}>
      {asked.map((q) => (
        <Ask key={q.id} q={q} answer={answerTo(q, told)} onChange={(to) => onTell((all) => withAnswer(all, q, to))} off={off} />
      ))}
      <p id="asks-note" className={s.line}>
        <Figures text={`Only ${host}’s team sees this. Deleted 30 days after the event.`} />
      </p>
    </div>
  );

/** The sums that add up (fee.ts review): the tickets, a coupon, the fee, the total. `included`: whether the fee is in the
 * price; null leaves its line out, as nothing's being paid. */
export const Statement = ({ n, sums, included, free = false }: { n: number; sums: ReturnType<typeof review>; included: boolean | null; free?: boolean }) => (
  <div className={s.statement}>
    <Line label="Tickets" math={free ? undefined : `${n} × ${formatPrice(sums.unit)}`} amount={formatPrice(sums.full)} />
    {sums.coupon && <Line label={sums.coupon.code} note={sums.coupon.math && <Figures text={sums.coupon.math} />} amount={`− ${formatPrice(sums.coupon.offPaise)}`} />}
    {included !== null &&
      (included ? (
        <Line label="Booking fee" note="Nothing on top" amount="Included" mute />
      ) : (
        sums.fee !== null && <Line label="Booking fee" math={sums.pct !== null ? `${sums.pct}% of ${formatPrice(sums.price)}` : undefined} amount={formatPrice(sums.fee)} mute />
      ))}
    <div className={s.total} aria-live="polite">
      <span>Total</span>
      <span className="num">{formatPrice(sums.total)}</span>
    </div>
  </div>
);
