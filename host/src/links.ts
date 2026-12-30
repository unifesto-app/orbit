// Where a widget's tap and a long-press menu line go. Each only opens a screen: none of them checks in, releases or
// sends anything. A link is `<scheme>://go?to=scan&host=…&event=…`; +native-intent.ts hands it to LinkHost
// (linkHost.tsx), which opens it over the screen the person lands on, so a cold start has something under a sheet.
// Anything on the phone can open such a link, so `where` checks it against the account's own seats. Pure, for node:test.
import type { Me } from '@orbit/contract';

import { type Variant, variants } from '../variants.ts';
import { adminHosts, chosen, eventSeats } from './launch/hosts.ts';
import { seats } from './station/seats.ts';

const TO = {
  launch: ['scan', 'find', 'event', 'edit', 'messages', 'events', 'new', 'money', 'refund', 'inbox', 'pick'],
  station: ['today', 'checkin', 'walkin', 'block', 'week', 'venues'],
} as const;
export type Go = { to: (typeof TO)[Variant][number]; host?: string; event?: string };

export const home = (app: Variant) => `${variants[app].scheme}://`;
export const linkTo = (app: Variant, { to, host, event }: Go) =>
  `${home(app)}go?to=${to}${host ? `&host=${encodeURIComponent(host)}` : ''}${event ? `&event=${encodeURIComponent(event)}` : ''}`;

/** A link of ours, read; null for any other, which the router takes as before. */
export function readLink(app: Variant, url: string): Go | null {
  const query = new RegExp(`^${variants[app].scheme}:/{2,3}go\\?(.*)$`).exec(url)?.[1];
  if (query === undefined) return null;
  const q: Record<string, string> = {};
  for (const part of query.split('&')) {
    const [k, v = ''] = part.split('=');
    try {
      q[k!] = decodeURIComponent(v);
    } catch {
      return null;
    }
  }
  if (!(TO[app] as readonly string[]).includes(q.to ?? '')) return null;
  return { to: q.to as Go['to'], ...(q.host && { host: q.host }), ...(q.event && { event: q.event }) };
}

/** The screen, the host or venue to be on first, and whether it's a tab, gone back to rather than opened again. */
export type Where = { href: { pathname: string; params?: Record<string, string> }; host?: string; tab?: boolean };
/** Where a link goes for this account; null when that isn't theirs (any more): they stay where the app lands them. */
export function where(app: Variant, me: Pick<Me, 'teams'>, go: Go, picked: string | null): Where | null {
  if (app === 'station') {
    const mine = seats(me);
    if (go.to === 'venues') return mine.length ? { href: { pathname: '/you' } } : null;
    if (!mine.some((s) => s.hostId === go.host)) return null;
    const host = go.host!;
    if (go.to === 'today') return { href: { pathname: '/today' }, host, tab: true };
    if (go.to === 'walkin' || go.to === 'block') return { href: { pathname: '/walkin', ...(go.to === 'block' && { params: { mode: 'block' } }) }, host };
    return { href: { pathname: go.to === 'week' ? '/week' : '/checkin' }, host };
  }
  if (go.to === 'inbox') return { href: { pathname: '/inbox' } };
  const hosts = adminHosts(me);
  if (go.to === 'pick') return hosts.length ? { href: { pathname: '/pick' } } : null;
  const host = go.host ? hosts.find((h) => h.id === go.host)?.id : chosen(hosts, picked)?.id;
  if (go.event) {
    const id = go.event;
    const seat = eventSeats(me).find((s) => s.eventId === id && s.hostId === go.host);
    if (!host && !seat) return null;
    if (go.to === 'scan' || go.to === 'find') return { href: { pathname: '/scan', params: { hostId: (host ?? seat?.hostId)!, eventId: id, ...(go.to === 'find' && { find: '1' }) } }, host };
    if (!host && seat?.role !== 'lead') return null;
    if (go.to === 'event') return { href: { pathname: '/event/[id]', params: { id } }, host };
    if (go.to === 'edit' || go.to === 'messages') return { href: { pathname: `/${go.to}`, params: { id } }, host };
  }
  if (!host) return null;
  if (go.to === 'events') return { href: { pathname: '/events' }, host, tab: true };
  if (go.to === 'money') return { href: { pathname: '/earnings' }, host, tab: true };
  if (go.to === 'new') return { href: { pathname: '/new' }, host };
  if (go.to === 'refund') return { href: { pathname: '/refund', params: { host } }, host };
  return null;
}

// ---------- tabs ----------
const TABS = ['/events', '/earnings', '/team', '/today', '/money', '/venue']; // both apps' ((launch) and (station))

/** Only the app's first tab was asked for, on the host or venue they're on, with a page open over it: the app comes forward
 * as it was, so nothing typed there is lost. */
export const staysPut = (to: { href: { pathname: string }; host?: string }, at: string | null | undefined, path: string) =>
  ['/events', '/today'].includes(to.href.pathname) && (!to.host || to.host === at) && !TABS.includes(path);

/** How to get to `to` from `path`, where they are now. Between tabs dismissTo does nothing, as a tab bar doesn't take it;
 * from a page over them navigate would open a second set of tabs. */
export const tabMove = (to: string, path: string) => (TABS.includes(path) && TABS.includes(to) ? 'navigate' : 'dismissTo');

/** A push's or inbox row's href (notices.ts) for toTab: Today's on its venue, `ask` new each time, so Today moves to that
 * venue and reads it again even when the last one was for it too. */
export function tapHref(href: string, ask: number): string | { pathname: string; params: { host: string; ask: string } } {
  const host = /^\/today\?host=([^&]+)/.exec(href)?.[1];
  return host ? { pathname: '/today', params: { host: decodeURIComponent(host), ask: String(ask) } } : href;
}

// A link that comes before LinkHost is up (the splash is) waits for it; the last one wins.
let waiting: Go | null = null;
let open: ((go: Go) => void) | null = null;
export const ask = (go: Go) => (open ? open(go) : void (waiting = go));
export function onLink(f: (go: Go) => void) {
  open = f;
  if (waiting) f(waiting);
  waiting = null;
  return () => void (open = null);
}
