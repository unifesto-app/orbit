// Where an Orbit HQ page opens from the app: Galaxy's web path (contract's hqNav hrefs and Galaxy's detail pages under
// galaxy/src/app/(console)/) to its screen under src/app/(in)/(staff)/. Every page has its line, built or not; a page
// opens here only once its slice adds it to BUILT, and on hq.heyorbit.in until then. Pure, so node:test runs it
// (routes.test.ts); page.tsx does the opening and the No access state.
import { hasPage, type NavItem, opens, sections, type Staff, type StaffPage } from '@orbit/contract';

export const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, for every page not built here yet

// Galaxy's path → the app's route. The same path, but for Galaxy's Notifications: the app's /notifications is the
// person's inbox, so the kinds, broadcasts, log and wording go under /notify. My papers' paper is the invite's signing
// screen, (in)/paper/[id], which every account reaches. Left out, so they stay on the web: / (Home is the app's own
// tab), /onboarding (the staff gate's invite), /tickets/connect and /tokens (not in the app's plan).
export const NATIVE: Record<string, string> = {
  '/analytics': '/analytics',
  '/website': '/website',
  '/users': '/users',
  '/users/[id]': '/users/[id]',
  '/support': '/support',
  '/support/[id]': '/support/[id]',
  '/reports': '/reports',
  '/reports/[id]': '/reports/[id]',
  '/rooms': '/rooms',
  '/rooms/[id]': '/rooms/[id]',
  '/requests': '/requests',
  '/requests/[id]': '/requests/[id]',
  '/hosts': '/hosts',
  '/hosts/[id]': '/hosts/[id]',
  '/teams': '/teams',
  '/events': '/events',
  '/events/[id]': '/events/[id]',
  '/check-in': '/check-in',
  '/check-in/[id]': '/check-in/[id]',
  '/venues': '/venues',
  '/slot-holds': '/slot-holds',
  '/money/payments': '/money/payments',
  '/money/payments/[id]': '/money/payments/[id]',
  '/money/bookings': '/money/bookings',
  '/money/refunds': '/money/refunds',
  '/money/payouts': '/money/payouts',
  '/money/payout-accounts': '/money/payout-accounts',
  '/money/fees': '/money/fees',
  '/money/failed-webhooks': '/money/failed-webhooks',
  '/app-content': '/app-content',
  '/notifications': '/notify',
  '/notifications/broadcasts': '/notify/broadcasts',
  '/notifications/broadcasts/new': '/notify/broadcasts/new',
  '/notifications/broadcasts/[id]': '/notify/broadcasts/[id]',
  '/notifications/log': '/notify/log',
  '/notifications/wording': '/notify/wording',
  '/notifications/wording/[kind]': '/notify/wording/[kind]',
  '/staff': '/staff',
  '/documents': '/documents',
  '/documents/[slug]': '/documents/[slug]',
  '/careers': '/careers',
  '/careers/new': '/careers/new',
  '/careers/[id]': '/careers/[id]',
  '/activity': '/activity', // HQ46: the web page only for now
  '/tickets': '/tickets',
  '/tickets/activity': '/tickets/activity',
  '/papers': '/papers',
  '/papers/[id]': '/paper/[id]',
};

// The pages that open here, by Galaxy path: each slice adds its pages' lines.
export const BUILT: ReadonlySet<string> = new Set([
  '/papers/[id]', // the invite's signing screen (HQ build plan PR 21)
  '/staff', // HQ41b
  '/papers', // HQ41b
  '/check-in', // HQ39
  '/check-in/[id]',
  '/documents', // HQ42a
  '/documents/[slug]', // HQ42a
  '/slot-holds',
  '/users', // HQ36a
  '/users/[id]', // HQ36a
  '/careers', // HQ42b
  '/careers/[id]', // HQ42b
  '/careers/new', // HQ42b
  '/support', // HQ36a
  '/support/[id]', // HQ36a
  '/teams', // HQ44
  '/venues', // HQ44
  '/money/failed-webhooks', // HQ44
  '/analytics', // HQ44
  '/website', // HQ44
  '/requests', // HQ37
  '/requests/[id]', // HQ37
  '/hosts', // HQ37
  '/hosts/[id]', // HQ37
  '/notifications', // HQ43c
  '/notifications/log', // HQ43c
  '/notifications/wording', // HQ43c
  '/notifications/wording/[kind]', // HQ43c
  '/notifications/broadcasts', // HQ43d
  '/notifications/broadcasts/new',
  '/notifications/broadcasts/[id]',
  '/reports', // HQ36b
  '/reports/[id]',
  '/rooms',
  '/rooms/[id]',
  '/app-content', // HQ43a: Featured slides, Promoted, Ad strips; HQ43b: Help, chips, Knowledge, Interests, Ask Orbit
  '/events', // HQ38a
  '/events/[id]', // HQ38a
  '/money/payments', // HQ40a
  '/money/payments/[id]',
  '/money/bookings',
  '/money/refunds', // HQ40b
  '/money/payouts',
  '/tickets', // HQ41a
  '/tickets/activity', // HQ41a
  '/money/payout-accounts', // HQ40c
  '/money/fees',
]);

// Pages Galaxy (and the API under them) gates tighter than their nav item: holders of Users read Notifications' kinds
// and delivery log, but its broadcasts and wording are for holders of Notifications; a holder of Staff alone searches
// Users but can't open a person (GET /galaxy/people/:id is for Users).
const TIGHTER: Partial<Record<string, StaffPage>> = {
  '/users/[id]': 'users',
  '/notifications/broadcasts': 'notifications',
  '/notifications/broadcasts/new': 'notifications',
  '/notifications/broadcasts/[id]': 'notifications',
  '/notifications/wording': 'notifications',
  '/notifications/wording/[kind]': 'notifications',
};

const segments = (path: string) => path.split('/').filter(Boolean);
const dynamic = (seg: string) => /^\[\w+\]$/.test(seg);

/** The line a path is on, and its [params]: a fixed segment wins over a [param] (/careers/new, not /careers/[id]). */
export function lineFor(path: string): { web: string; params: Record<string, string> } | null {
  const parts = segments(path);
  let best: { web: string; params: Record<string, string>; fixed: number } | null = null;
  for (const web of Object.keys(NATIVE)) {
    const pattern = segments(web);
    if (pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let fixed = 0;
    const fits = pattern.every((seg, i) => {
      if (!dynamic(seg)) {
        if (seg !== parts[i]) return false;
        fixed++;
        return true;
      }
      try {
        params[seg.slice(1, -1)] = decodeURIComponent(parts[i]!);
        return true;
      } catch {
        return false; // a broken %-escape: not a page
      }
    });
    if (fits && (!best || fixed > best.fixed)) best = { web, params, fixed };
  }
  return best && { web: best.web, params: best.params };
}

// By hand: React Native's URLSearchParams has been partial.
function query(q: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of q.split('&')) {
    if (!pair) continue;
    const at = pair.indexOf('=');
    const [k, v] = at < 0 ? [pair, ''] : [pair.slice(0, at), pair.slice(at + 1)];
    try {
      out[decodeURIComponent(k.replace(/\+/g, ' '))] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      // a broken %-escape: that one pair goes
    }
  }
  return out;
}

/** Where an HQ href opens: a built page's route with its [params] and query, else the web. Unknown paths go to the web. */
export function target(
  href: string,
  built: ReadonlySet<string> = BUILT,
): { native: { pathname: string; params: Record<string, string> } } | { web: string } {
  if (!href.startsWith('/')) return { web: WEB }; // never another host
  const [path = '', q = ''] = href.split('#')[0]!.split('?');
  const line = lineFor(path);
  if (!line || !built.has(line.web)) return { web: `${WEB}${href}` };
  return { native: { pathname: NATIVE[line.web]!, params: { ...query(q), ...line.params } } };
}

const items = sections.flatMap((s) => s.items);

/** The nav item a Galaxy path belongs to, as Galaxy's crumbFor: its href or an `also`, or a path under one (a detail
 * page is its list's). The longest wins. */
export const itemFor = (path: string): NavItem | undefined =>
  items
    .flatMap((item) => [item.href, ...(item.also ?? [])].map((href) => ({ item, href })))
    .filter(({ href }) => path === href || path.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.item;

/** Whether this person opens the page at a Galaxy path ("/users/[id]" or "/users/7"): its nav item's pages, and its own
 * page where Galaxy asks for more. A path in no section opens to nobody. */
export const allowed = (staff: Staff | null, path: string) => {
  const item = itemFor(path);
  const page = TIGHTER[lineFor(path)?.web ?? path];
  return !!item && opens(staff, item) && (!page || hasPage(staff, page));
};
