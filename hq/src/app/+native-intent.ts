// Every link that opens the app comes through here first. A widget's names its page and is held until the app is unlocked
// (widgets/host.tsx); any other goes on to the router as it always has.
import { openOutside } from '../widgets/host';
import { linkedPage } from '../widgetPlan';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const page = linkedPage(path);
  if (!page) return path;
  openOutside(page);
  return initial ? '/' : null; // null: the app only comes to the front
}
