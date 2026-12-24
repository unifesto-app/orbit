// The host apps' inbox and push, the pure parts (Notifications PR 5), so notices.test.ts runs them on Node. Every call
// names the app (`thisApp.word`): the API keeps one inbox per app (api/src/me-notifications.ts).
import type { Variant } from '../variants.ts';

export const inboxPath = (app: Variant) => `/me/inbox?app=${app}`;
// No ids: the whole inbox.
export const readBody = (app: Variant, ids?: readonly string[]) => ({ app, ...(ids && { ids }) });

// A push's or row's `opens`, read: the inbox's Opens shape; on Android FCM data values are strings, so it may come as
// JSON text. Anything that doesn't read is {}.
export function opensOf(opens: unknown): { to?: unknown; host?: unknown; event?: unknown } {
  let o = opens;
  if (typeof o === 'string') {
    try {
      o = JSON.parse(o);
    } catch {
      o = null;
    }
  }
  return o && typeof o === 'object' ? (o as { to?: unknown; host?: unknown; event?: unknown }) : {};
}

const id = (v: unknown) => (typeof v === 'string' && v ? encodeURIComponent(v) : null);

// Where a tapped push or inbox row goes. Event Partner opens its Event Request on `{to: 'request'}`, and on one of the
// account's own hosts (`hosts`, its Admin seats; the caller picks that host first, so the tabs show it): the refund sheet
// on `{to: 'refund', host, event}`, the event on `{to: 'event', host, event}`, Money on `{to: 'money', host}` and Host on
// `{to: 'host', host}`. Play Partner opens its Today on `{to: 'today', host}` (slotBooked, slotCancelled), on that
// venue's seat (Today switches to it); both open Help and support on `{to: 'help'}` (supportReply). Anything else, a host
// the person no longer sits on, or no `hosts` given, opens the Inbox.
export function pushHref(app: Variant, opens: unknown, hosts: readonly string[] = []): string {
  const { to, host, event } = opensOf(opens);
  if (app === 'launch' && to === 'request') return '/request';
  if (to === 'help' && app !== 'crew') return '/help';
  if (app === 'station' && to === 'today') return id(host) ? `/today?host=${id(host)}` : '/today';
  if (app === 'launch' && typeof host === 'string' && hosts.includes(host)) {
    const h = id(host)!;
    const e = id(event);
    if (to === 'refund' && e) return `/refund?host=${h}&event=${e}`;
    if (to === 'event' && e) return `/event/${e}`;
    if (to === 'money') return `/earnings?host=${h}`;
    if (to === 'host') return `/team?host=${h}`;
  }
  return '/inbox';
}
