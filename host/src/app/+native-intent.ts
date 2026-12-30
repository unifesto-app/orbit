import { ask, home, readLink } from '../links';
import { thisApp } from '../variant';

/** A widget's link goes to LinkHost, not the router: a launch lands as usual and it opens over that. Others go as before.
 * The app's own bare link, from a signed-out widget, only brings an open app to the front. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const go = readLink(thisApp.word, path);
  if (!go) return !initial && path.replace(/\/+$/, '') === home(thisApp.word).replace(/\/+$/, '') ? null : path;
  ask(go);
  return initial ? '/' : null;
}
