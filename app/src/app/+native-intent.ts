// expo-router asks here where the app opens, before any screen is drawn: a phone's first plain open starts on the
// first-open screen, with the tabs already under it (`anchor` in _layout.tsx), so Home never shows first and nothing
// moves while the splash fades. Every other open, and every link while the app runs, goes where it was going.
import { unwrapDevLaunchURL } from 'expo-linking';

import { welcomeNow } from '../welcomed';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  // The Live Activity of a slot being paid for: the app comes to the front as it was, on its checkout, and no second
  // sheet opens over it. Closed since, its hold is out of reach, so Tickets, which has the slot once it's paid.
  if (path.startsWith('heyorbit://held/')) return initial ? '/account/tickets' : null;
  try {
    return initial && welcomeNow(unwrapDevLaunchURL(path)) ? '/welcome' : path;
  } catch {
    return path; // the app opens whatever happens here
  }
}
