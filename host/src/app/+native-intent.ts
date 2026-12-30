import { ask, readLink } from '../links';
import { thisApp } from '../variant';

/** A widget's link goes to LinkHost, not the router: a launch lands as usual and it opens over that. Others go as before. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const go = readLink(thisApp.word, path);
  if (!go) return path;
  ask(go);
  return initial ? '/' : null;
}
