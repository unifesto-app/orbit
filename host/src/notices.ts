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

const leads = (app: Variant, to: unknown, event: unknown, led: readonly string[]) => app === 'launch' && to === 'event' && typeof event === 'string' && led.includes(event);

// Where a tapped push or inbox row goes. Event Partner opens Welcome on `{to: 'request'}` (eventRequestAnswered: Welcome
// shows the request where it stands, with Orbit's note and the pill that opens it in the right mode; a bare /request
// would be a blank new form whose autosave overwrites a half-done edit), and on one of the
// account's own hosts (`hosts`, its Admin seats; the caller picks that host first, so the tabs show it): the refund sheet
// on `{to: 'refund', host, event}`, the event on `{to: 'event', host, event}`, Money on `{to: 'money', host}`, Host on
// `{to: 'host', host}` and Events on `{to: 'shows', host}` (showUpdate: the shows the host is on). `led`: the events the
// account leads, which `{to: 'event'}` opens too (actLeft tells an Event lead). Play Partner opens its Today on `{to: 'today', host}` (slotBooked, slotCancelled), on that
// venue's seat (Today switches to it); both open Help and support on `{to: 'help'}` (supportReply). Anything else, a host
// the person no longer sits on, or no `hosts` given, opens the Inbox.
export function pushHref(app: Variant, opens: unknown, hosts: readonly string[] = [], led: readonly string[] = []): string {
  const { to, host, event } = opensOf(opens);
  if (app === 'launch' && to === 'request') return '/welcome';
  if (to === 'help') return '/help';
  if (app === 'station' && to === 'today') return id(host) ? `/today?host=${id(host)}` : '/today';
  if (app === 'launch' && typeof host === 'string' && hosts.includes(host)) {
    const h = id(host)!;
    const e = id(event);
    if (to === 'refund' && e) return `/refund?host=${h}&event=${e}`;
    if (to === 'event' && e) return `/event/${e}`;
    if (to === 'money') return '/earnings';
    if (to === 'host') return '/team';
    if (to === 'shows') return '/events';
  }
  if (leads(app, to, event, led)) return `/event/${id(event)}`;
  return '/inbox';
}

// What a tap on a push or an inbox row does (push.tsx and app/inbox.tsx both): where it goes, and in Event Partner the
// host to pick first (pickHost) so the tabs, Money and Host show the push's host, not the one last picked. `host` is
// null when nothing is to be picked: Play Partner, the Inbox, or a target with no host. `dismiss`: a tab or
// Welcome, reached with router.dismissTo (as cancel.tsx and event/[id].tsx do), never a second tab navigator pushed on
// the root stack; so is an event its lead opens, the page they land on. The rest are pushed.
const DISMISS = new Set(['/events', '/earnings', '/team', '/welcome']);
export function tapTarget(app: Variant, opens: unknown, hosts: readonly string[] = [], led: readonly string[] = []): { href: string; host: string | null; dismiss: boolean } {
  const href = pushHref(app, opens, hosts, led);
  const { to, host, event } = opensOf(opens);
  const onHost = app === 'launch' && href !== '/inbox' && ['refund', 'event', 'money', 'host', 'shows'].includes(to as string);
  const pick = onHost && typeof host === 'string' && hosts.includes(host) ? host : null;
  return { href, host: pick, dismiss: DISMISS.has(href) || (!pick && leads(app, to, event, led)) };
}
