// Notifications for staff (NotifKinds3, Wording3, DeliveryLog3), pure for Node's tests (notify.test.ts); the screens are
// app/(in)/(staff)/notify/. Rules, words, limits and bodies are Galaxy's (galaxy/src/app/(console)/notifications/) and
// the API's (api/src/galaxy-notifications.ts): holders of Notifications get the kinds, their switches and wording;
// holders of Users get the delivery log only. The app's own inbox is inbox.ts, not this.
import {
  type ApiError,
  type Channel,
  CHANNEL_WORDS,
  type DeliveryRow,
  fillVars,
  type GalaxyKind,
  type GalaxyKinds,
  hasPage,
  type KillSwitch,
  kindName,
  PUSH_BODY_MAX,
  type Staff,
  unknownVars,
  type WordingChannel,
} from '@orbit/contract';

import { when } from './format.ts';
import type { Tone } from './status.ts';

// ---------- Gates ----------
/** Kinds, switches and wording (and Broadcasts, HQ43d) are Notifications'; a holder of Users alone opens the log only. */
export const notifyAll = (staff: Staff | null) => hasPage(staff, 'notifications');

/** The chips across Kinds and the Delivery log, as the boards draw them, each a Galaxy path for openPage (Broadcasts
 * opens on the web until HQ43d builds it). None for a holder of the log alone: one page, no tabs. */
export const notifyTabs = (staff: Staff | null) =>
  notifyAll(staff)
    ? [
        { key: 'kinds', label: 'Kinds', href: '/notifications' },
        { key: 'log', label: 'Delivery log', href: '/notifications/log' },
        { key: 'broadcasts', label: 'Broadcasts', href: '/notifications/broadcasts' },
      ]
    : [];

// ---------- Kinds and switches ----------
/** The boards' channel order: Push, Email, Inbox. */
export const BOARD_CHANNELS: readonly Channel[] = ['push', 'email', 'inbox'];
const ordered = (chs: readonly Channel[]) => BOARD_CHANNELS.filter((c) => chs.includes(c));
export const kindChannels = (k: GalaxyKind) => ordered(k.channels);

// Staff emails always try, whatever the whole-channel switch (api/src/notifications.ts, stops).
const wholeOff = (k: GalaxyKind, ch: Channel, all: GalaxyKinds['all']) => !!all[ch] && !(ch === 'email' && k.group === 'staff');

/** One kind's channel as Galaxy's Kinds tab shows it: off for the whole channel, Always on (a Must kind), or its own
 * switch, on unless switched off. */
export type SwitchState = { fixed: 'Off (whole channel)' | 'Always on' } | { on: boolean; off?: KillSwitch };
export function switchOf(k: GalaxyKind, ch: Channel, all: GalaxyKinds['all']): SwitchState {
  if (wholeOff(k, ch, all)) return { fixed: 'Off (whole channel)' };
  if (k.level === 'must') return { fixed: 'Always on' };
  return { on: !k.off[ch], off: k.off[ch] };
}

/** A kind's line under its name (NotifKinds3): its channels, then each one that's off ("Push · Email · Inbox · email off"). */
export const kindCaption = (k: GalaxyKind, all: GalaxyKinds['all']) =>
  [
    ...kindChannels(k).map((c) => CHANNEL_WORDS[c]),
    ...kindChannels(k)
      .filter((c) => wholeOff(k, c, all) || (k.level !== 'must' && !!k.off[c]))
      .map((c) => `${CHANNEL_WORDS[c].toLowerCase()} off`),
  ].join(' · ');

/** Who switched it off, when and why, as Galaxy's switch: "Karthik M. · Sat 21 Nov · 6:00 PM · SES down". */
export const offLine = (off: KillSwitch | undefined) => (off ? `${off.by ?? 'Staff'} · ${when(off.at)} · ${off.reason}` : undefined);

/** The switch sheet's line: a kind's channel, or the whole channel, warned of what switching it off stops. */
export const switchLine = (f: { kind: string; channel: Channel; off: boolean }) =>
  f.kind !== '*'
    ? `${kindName(f.kind)} · ${CHANNEL_WORDS[f.channel]}`
    : `${CHANNEL_WORDS[f.channel]} · whole channel${f.off ? '. Stops every kind on it, Must kinds too, but never HQ staff emails.' : ''}`;

/** PUT /galaxy/notifications/switches/:kind/:channel; kind * is the whole channel. */
export const switchPath = (kind: string, ch: Channel) => `/galaxy/notifications/switches/${encodeURIComponent(kind)}/${encodeURIComponent(ch)}`;
export const switchBody = (off: boolean, reason: string) => ({ off, reason });

/** A kind from a route param, as the catalog names them ("bookingConfirmed"), before it goes into a path. */
export const kindOk = (kind: string | undefined): kind is string => !!kind && /^\w{1,64}$/.test(kind);

// ---------- Wording ----------
export type Field = 'subject' | 'title' | 'body';
/** Each channel's fields with Galaxy's labels and limits (editor.tsx). */
export const FIELDS: Record<Channel, [Field, string, number][]> = {
  email: [
    ['subject', 'Subject', 120],
    ['body', 'Line', 1000],
  ],
  push: [
    ['title', 'Title', 80],
    ['body', 'Words', PUSH_BODY_MAX],
  ],
  inbox: [['body', 'Text', 1000]],
};
export type Draft = Record<Field, string>;
export const BLANK: Draft = { subject: '', title: '', body: '' };

/** The editor as it opens: HQ's saved wording, or empty with nothing saved (the code's is filled with samples, so saving
 * it as is would fix them in). `readAt` is the saved row's time as read: a save over someone else's since is refused. */
export const editorOf = (c: WordingChannel): { draft: Draft; readAt: string | null } => ({
  draft: c.saved ? { subject: c.saved.subject ?? '', title: c.saved.title ?? '', body: c.saved.body } : BLANK,
  readAt: c.saved?.updatedAt ?? null,
});

/** One channel's editor: what's typed and the saved row's time as read. */
export type Ed = { draft: Draft; readAt: string | null };
/** After a save, readAt moves to the saved time, so the next save is guarded by it. */
export const afterSave = (draft: Draft, updatedAt: string): Ed => ({ draft, readAt: updatedAt });
/** After Use default: nothing saved, readAt clears (the next save inserts). */
export const afterReset = (): Ed => ({ draft: BLANK, readAt: null });
/** Reload after a stale save: that channel's editor from the wording read again, or null if it's gone. */
export const reloaded = (channels: readonly WordingChannel[], ch: Channel): Ed | null => {
  const c = channels.find((x) => x.channel === ch);
  return c ? editorOf(c) : null;
};

/** The channel's own fields of the draft, as sent. */
export const sentOf = (ch: Channel, d: Draft) => Object.fromEntries(FIELDS[ch].map(([f]) => [f, d[f]])) as Partial<Draft>;
/** PUT …/templates/:kind/:channel, with `readAt`. */
export const saveBody = (ch: Channel, d: Draft, readAt: string | null) => ({ ...sentOf(ch, d), readAt });
/** Save and the test send stay off while any field is empty. */
export const emptyDraft = (ch: Channel, d: Draft) => FIELDS[ch].some(([f]) => !d[f].trim());

/** Placeholders the kind doesn't have (or the subject may not use), once each, as Galaxy warns. */
export function unknownOf(ch: Channel, d: Draft, vars: Record<string, string>, subjectOff: readonly string[]) {
  const names = Object.keys(vars);
  return [
    ...new Set([
      ...unknownVars(d.subject, names.filter((n) => !subjectOff.includes(n))),
      ...unknownVars(FIELDS[ch].map(([f]) => d[f]).join('\n'), names),
    ]),
  ];
}
export const unknownLine = (names: readonly string[]) => (names.length ? `Not a variable for this message: ${names.map((n) => `{${n}}`).join(', ')}.` : null);

/** The preview: each field filled with the samples, "–" while empty. */
export const preview = (ch: Channel, d: Draft, vars: Record<string, string>) =>
  Object.fromEntries(FIELDS[ch].map(([f]) => [f, fillVars(d[f], vars) || '–'])) as Partial<Draft>;

/** {name} put in where the cursor was (over what was selected), and where the cursor goes after it. */
export function insertVar(text: string, sel: { start: number; end: number } | null, name: string) {
  const i = sel ? Math.min(sel.start, text.length) : text.length;
  const j = sel ? Math.min(Math.max(sel.end, i), text.length) : text.length;
  const token = `{${name}}`;
  return { text: text.slice(0, i) + token + text.slice(j), at: i + token.length };
}

/** /galaxy/notifications/templates/:kind[/:channel]. */
export const templatePath = (kind: string, ch?: Channel) =>
  `/galaxy/notifications/templates/${encodeURIComponent(kind)}${ch ? `/${encodeURIComponent(ch)}` : ''}`;

export const SAVED = 'Saved. It goes out within a minute.';
export const RESET = 'Back to the wording in code.';
export const CODE_ONLY = 'This wording changes with the situation, so it’s edited in code.';
export const NO_VARS = 'This message has no variables.';
export const testNote = (sent: number) => `Sent to you${sent > 1 ? ` on ${sent} phones` : ''}.`;
/** A save refused as stale (409 changed): the typed text stays, and Reload reads it again. */
export const stale = (e: ApiError | null) => e?.error === 'changed';

// ---------- Delivery log ----------
/** GET /galaxy/notifications/deliveries[?q=]: the latest sends, or one person's by phone, email or account id. Each read
 * is written to the audit log, so it runs on open, on Return and on a pull only (PagedList), and what's typed is never
 * kept (no Recent) or logged here. */
export const logPath = (q: string) => (q ? `/galaxy/notifications/deliveries?q=${encodeURIComponent(q)}` : '/galaxy/notifications/deliveries');
export const logEmpty = (q: string) => (q ? 'Nothing sent to them in the last 180 days.' : 'Nothing sent in the last 180 days.');

// Why a send didn't go, in plain words (Galaxy's log/search.tsx; api/src/notifications.ts writes these reasons).
export const REASONS: Record<string, string> = {
  killSwitch: 'Switched off in HQ',
  switchOff: 'They switched it off',
  capReached: 'Over the daily limit',
  noDevice: 'No phone signed in',
  noEmail: 'No proved email',
  accountState: 'Account suspended or closing',
  optionalHeld: 'Optional email, not sent yet',
  notSetUp: 'Sending not set up',
  stale: 'Too late to send',
  gone: 'Phone or address no longer there',
  refused: 'Refused by the provider',
  throttled: 'Provider busy, trying again',
  unknown: 'Provider error',
  error: 'Our error',
};
const STATUS: Record<string, string> = { held: 'Held for quiet hours' };
const BAD_STATUS = ['failed', 'dropped'];
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** One send as DeliveryLog3's row: the message, then channel · to · why · tries · when, and its status. */
export const logRow = (d: DeliveryRow): { title: string; sub: string; tag: { text: string; tone: Tone } } => ({
  title: kindName(d.kind),
  sub: [
    CHANNEL_WORDS[d.channel] ?? cap(d.channel),
    d.to,
    d.reason ? (REASONS[d.reason] ?? d.reason) : null,
    d.tries > 1 ? `tried ${d.tries} times` : null,
    when(d.sentAt ?? d.createdAt),
  ]
    .filter(Boolean)
    .join(' · '),
  tag: { text: STATUS[d.status] ?? cap(d.status), tone: BAD_STATUS.includes(d.status) ? 'bad' : 'plain' },
});
