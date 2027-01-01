"use client";

import type { ReactNode, Ref } from "react";
import { indiaDate } from "../../(home)/slots";
import s from "./field.module.css";
import { bornShown } from "./rules";

// What sign-in's one field holds (sign-in.tsx): a line to type in, the code's six places over that same line, a date, a
// person, or words that can't be changed.

type LineProps = {
  ref: Ref<HTMLInputElement>;
  label: string;
  value: string;
  on: (value: string) => void;
  /** the code's: six places drawn under the line, a refused code still in them on its way out, and the cursor's place lit */
  places?: { wrong: string; ring: boolean };
} & Omit<React.ComponentProps<"input">, "ref" | "value" | "onChange">;

/** The line: one real field, and the same one from question to question, so a phone's keyboard stays up, and typing,
 * pasting and the browser's own offers work. It has no name, so a submit before the page is ready sends nothing typed. */
export function Line({ ref, label, value, on, places, ...rest }: LineProps) {
  return (
    <>
      {places && (
        <span key="places" aria-hidden="true" className={s.places}>
          {Array.from({ length: 6 }, (_, i) => {
            const digit = (value || places.wrong)[i];
            return (
              <span key={i} className={s.place}>
                {digit ? <b key={digit}>{digit}</b> : <i data-here={(places.ring && !places.wrong && i === value.length) || undefined} />}
              </span>
            );
          })}
        </span>
      )}
      <input key="line" ref={ref} aria-label={label} placeholder={places ? undefined : label} value={value} onChange={(e) => on(e.target.value)} className={`${s.line} ${places ? s.under : ""}`} data-long={value.length > 34 ? "all" : value.length > 20 ? "phone" : undefined} {...rest} />
    </>
  );
}

/** The browser's own date field, so a phone opens its own picker. A finger gets the value drawn in Orbit's way, with the
 * real field over it, unseen; a mouse types in the real one. `bad`: what's typed isn't a date, half-typed or never one. */
export function Born({ ref, value, on, onCome, onLeave, now }: { ref: Ref<HTMLInputElement>; value: string; on: (value: string, bad: boolean) => void; onCome: () => void; onLeave: (bad: boolean) => void; now: number }) {
  return (
    <>
      <span aria-hidden="true" className={s.drawn} data-empty={!value || undefined}>
        {bornShown(value)}
      </span>
      <input
        ref={ref}
        type="date"
        aria-label="Date of birth"
        value={value}
        min="1900-01-01"
        max={indiaDate(now)}
        autoComplete="bday"
        onChange={(e) => on(e.target.value, e.target.validity.badInput)}
        onFocus={onCome}
        onBlur={(e) => onLeave(e.target.validity.badInput)}
        onKeyDown={(e) => e.key === "Enter" && onLeave(e.currentTarget.validity.badInput)}
        className={`${s.line} ${s.date}`}
        data-empty={!value || undefined}
      />
    </>
  );
}

/** Someone's account: their letters, their name and a line under it. `lit`: on Pearl, signed in. */
export const Person = ({ letters, name, line, lit }: { letters: string; name: string; line: ReactNode; lit?: boolean }) => (
  <span className={s.person} data-lit={lit || undefined}>
    <span aria-hidden="true" className={s.disc}>
      {letters}
    </span>
    <span className={s.who}>
      {/* A long name is a size down, and on a phone it takes more lines */}
      <b data-long={name.length > 26 ? "all" : name.length > 13 ? "phone" : undefined}>{name}</b>
      {line && <small>{line}</small>}
    </span>
    {lit && (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={s.tick}>
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    )}
  </span>
);

/** What can't be changed here: an email to add, or what was typed for an account that can't be signed in to. */
export const Still = ({ label, children }: { label: string; children: ReactNode }) => (
  <span role="group" aria-label={label} className={s.still}>
    {children}
  </span>
);
