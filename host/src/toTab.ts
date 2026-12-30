import { type Href, router } from 'expo-router';

const TABS = ['/events', '/earnings', '/team', '/today', '/money', '/venue']; // both apps' ((launch) and (station))

/** Only the app's first tab was asked for, on the host or venue they're on, with a page open over it: the app comes forward
 * as it was, so nothing typed there is lost. */
export const staysPut = (to: { href: { pathname: string }; host?: string }, at: string | null | undefined, path: string) =>
  ['/events', '/today'].includes(to.href.pathname) && (!to.host || to.host === at) && !TABS.includes(path);

/** Goes to a tab already there, closing what's over it. `path`: where they are now. Between tabs dismissTo does nothing, as
 * a tab bar doesn't take it; from a page over them navigate would open a second set of tabs. */
export function toTab(href: Href, path: string) {
  const to = typeof href === 'string' ? href : href.pathname;
  if (TABS.includes(path) && TABS.includes(to)) router.navigate(href);
  else router.dismissTo(href);
}
