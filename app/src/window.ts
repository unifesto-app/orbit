// The width rule, the redraw's since APP53 (the owner's of 24 Dec 2026 before it): by the window's width, never the device,
// so split view works. Under 700 the bar is at the foot: phones, and an iPhone Duo shut (466) or open (669). From 700 the
// tabs stand on the left edge and their page starts at 128. From 1000 a page may have two columns. Pure, so window.test.ts
// runs it on Node; screens read it through useLayout.ts.
import { type Layout, RAIL, SIDE } from './tabBar.ts';

const RAILED = 700;
const PAIRED = 1000;
/** Where a tab's page starts beside the tabs on the left edge: 20, their 88, and 20 more. */
export const START = SIDE + RAIL + SIDE;

/** `margin` is a page's each side. `rail`: the tabs are on the left, and a tab's page starts at `start`; `columns` is how
 * many it may have. `layout` and `content` (the width a tab's screen has, its margins still in it) are the old screens',
 * and go with the last of them. */
export function layoutOf(width: number): { layout: Layout; margin: number; content: number; rail: boolean; start: number; columns: 1 | 2 } {
  if (width < RAILED) return { layout: 'phone', margin: 20, content: width, rail: false, start: 20, columns: 1 };
  if (width < PAIRED) return { layout: 'portrait', margin: 40, content: width - RAIL, rail: true, start: START, columns: 1 };
  return { layout: 'landscape', margin: 40, content: width - RAIL, rail: true, start: START, columns: 2 };
}
