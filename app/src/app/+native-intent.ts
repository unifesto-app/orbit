// expo-router asks here where the app opens, before any screen is drawn: a phone's first plain open starts on the
// first-open screen, with the tabs already under it (`anchor` in _layout.tsx), so Home never shows first and nothing
// moves while the splash fades. Every other open, and every link while the app runs, goes where it was going.
import { unwrapDevLaunchURL } from 'expo-linking';

import { welcomeNow } from '../welcomed';
import { heldOpen } from '../widgets/plan';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    const held = heldOpen(path, initial); // the Live Activity of a slot being paid for
    if (held !== undefined) return held;
    return initial && welcomeNow(unwrapDevLaunchURL(path)) ? '/welcome' : path;
  } catch {
    return path; // the app opens whatever happens here
  }
}
