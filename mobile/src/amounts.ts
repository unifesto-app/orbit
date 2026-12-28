// Hide amounts (pattern 33, EVENT34), the apps' twin of the Console's amounts.ts: one switch that hides every ₹ amount an
// app draws, for a phone at a counter or a door. Off unless an app plugs in where it's kept (keepAmounts), so the people
// app and Orbit HQ never see it. Figures and Amount (parts.tsx) read it, so a line somebody forgets hides; what must
// always show says `show`. The words are pure, so amounts.test.ts runs them on Node.
import { useSyncExternalStore } from 'react';

// An amount whole: its digits with their commas and point, and a short form's k, L or Cr (they'd give its size away). A
// sign before it stays; a comma or full stop after it is the line's.
// ponytail: in text people type, a range's far end ("₹500-800") and an amount with no ₹ stay; a guess at them ate times and dates.
const AMOUNT = /₹\s*[\d.,]*\d(?:(?:k|l|cr)\b|\s(?:lakhs?|lacs?|crores?)\b)?/gi;

/** A head figure's rupees and its paise ("₹1,234", ".50"), or null with none to set small (parts.tsx Amount). */
export const paiseOf = (amount: string): [string, string] | null => {
  const m = /^(.*₹[\d,]+)(\.\d+)$/.exec(amount);
  return m && [m[1]!, m[2]!];
};

/** A line with every ₹ amount masked, the same whatever its size. Dates, counts and % stay. */
export const maskAmounts = (line: string) => line.replace(AMOUNT, '₹••,•••');
/** The same line for a screen reader, which would read the mask's dots out. */
export const sayAmounts = (line: string) => line.replace(AMOUNT, 'hidden amount');

type Kept = { get: () => boolean; set: (hidden: boolean) => void };
let hidden = false;
let kept: Kept | null = null;
const listeners = new Set<() => void>();

/** Where an app keeps the switch, read now: call it once at launch, before anything draws. A read that fails shows. */
export function keepAmounts(at: Kept) {
  kept = at;
  try {
    hidden = at.get();
  } catch {
    hidden = false;
  }
}
export function hideAmounts(on: boolean) {
  hidden = on;
  kept?.set(on);
  for (const heard of listeners) heard();
}
export const amountsHidden = () => hidden;
const listen = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};

/** The switch, and a line as it's drawn (`seen`) and as a label says it (`said`). `voice` is the label a Text or a button
 * needs only because its words are masked: undefined while they read right by themselves. */
export function useAmounts() {
  const off = useSyncExternalStore(listen, amountsHidden, amountsHidden);
  const said = (line: string) => (off ? sayAmounts(line) : line);
  return {
    hidden: off,
    seen: (line: string) => (off ? maskAmounts(line) : line),
    said,
    voice: (line: string) => (said(line) === line ? undefined : said(line)),
  };
}
