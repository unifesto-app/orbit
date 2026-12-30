// What a home or lock screen widget is given to draw (widgetLayout.tsx), the same few shapes in both host apps. Anyone
// who picks up the phone reads these, so the types are closed: words and counts made by launch/widgetPlan.ts and
// station/widgetPlan.ts, never an amount, a customer's name, a code, a QR, a phone or an email. Pure, for node:test.
import { dayLabel, indiaMidnight, MIN, timeLabel } from './station/day.ts';

export type Act = { label: string; link: string };
/** A row: its name and day, its number at the end, and a bar when it's a share of something. */
export type Line = { name: string; when: string; value: string; of: string; share?: number; link: string };
/** One kind's day (today.tsx's chart): a bar a step, each its parts from the bottom: booked, walk-in, blocked, free. */
export type Kind = { name: string; line: string; steps: { k: 'b' | 'w' | 'x' | 'f'; n: number }[][]; ticks: string[]; now: number };
export type Due = { at: string; what: string; line: string; on: boolean };
/** `old`: how old its numbers are, once that needs saying. `act` is where a small one's whole face goes, too. */
export type Card = { link: string; act?: Act; old?: string } & (
  | { is: 'load' }
  | { is: 'say'; title: string; line: string }
  | { is: 'big'; big: string; line: string; beside?: boolean; name: string; when: string }
  | { is: 'door'; big: string; line: string; name: string; share: number; find: Act }
  | { is: 'lines'; lines: Line[] }
  | { is: 'sales'; name: string; when: string; big: string; line: string; bars: number[]; days: string; today: string; lines: Line[] }
  | { is: 'day'; kinds: Kind[]; lines: Line[]; due?: Due[] } // `lines` in place of the charts, with more than two kinds
);
/** One host's or venue's widget at every size. `short`: Android's 2 x 1. */
export type Cards = {
  small: Card;
  medium: Card;
  large: Card;
  inline: string;
  rect: { title: string; line: string; share?: number };
  round: { big: string; small: string; share?: number };
  short: { title: string; line: string };
};
/** Every host's, as Edit Widget may pick any of them; else the one the app is on; else `none` (signed out, or which one?). */
export type Shown = { hosts: Record<string, Cards>; picked: string; none: Cards };
export type Look = { ground: string; ink: string; dim: string; fill: string; track: string; button: string; label: string; walkin: string; free: string; blocked: string; face: string };
/** `size` only on Android, whose layouts aren't told theirs. */
export type WidgetProps = Shown & { look: Look; size?: 'small' | 'medium' | 'short' };

/** A long-press menu line; `icon` is one of widgets.ts ICONS. */
export type MenuItem = { id: string; title: string; subtitle?: string; icon: string; link: string };

export const STALE = 15 * MIN;
/** "8 PM", "8:30 PM". */
export const hm = (at: number) => timeLabel(at).replace(':00', '');
/** "9 Jan". */
export const shortDate = (at: number) => dayLabel(at).slice(4);
/** An iPhone says it 15 minutes on, by its timeline; Android has none, so it always says when, with the day. */
export const oldLine = (at: number, t: number, android: boolean) =>
  android ? `as of ${timeLabel(at)}, ${shortDate(at)}` : t - at < STALE ? undefined : `as of ${indiaMidnight(at) === indiaMidnight(t) ? timeLabel(at) : shortDate(at)}`;

const NUMBERS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** "You’re on two teams". */
export const onTeams = (n: number) => `You’re on ${NUMBERS[n - 2] ?? n} teams`;

/** A state in words at every size; `short` and the round one say it in a word or two. */
export const said = (small: Extract<Card, { is: 'say' }>, round: Cards['round'], inline = small.title): Cards => ({
  small,
  medium: small,
  large: small,
  inline,
  rect: { title: small.title, line: small.line },
  round,
  short: { title: small.title, line: small.line },
});
export const loading = (app: string, link: string): Cards => ({ ...said({ is: 'say', title: '', line: '', link }, { big: '', small: '' }, app), small: { is: 'load', link }, medium: { is: 'load', link }, large: { is: 'load', link } });

/** A host or venue Edit Widget picked that the app hasn't opened: named, or it would look like loading for good. */
export const unread = (name: string, link: string): Cards => said({ is: 'say', title: name, line: 'Open the app to load it', link }, { big: '', small: 'Open' });

/** Times to draw again: now, and each of `more` still ahead, soonest first.
 * ponytail: the first 40; with more than that waiting, the last drawn stays till the app opens. */
export const momentsOf = (t: number, more: number[]) => [t, ...[...new Set(more)].filter((x) => x > t).sort((a, b) => a - b).slice(0, 39)];
