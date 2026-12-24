// The width rule (owner, 24 Dec 2026): by the window's width, never the device, so split view works. Under 600 is the
// phone, 600 to 999 a portrait tablet, 1000 and over a landscape one, where the tabs are a rail on the left. Pure, so
// window.test.ts runs it on Node; screens read it through useLayout.ts.
import { type Layout, RAIL } from './tabBar.ts';

/** `margin` is the page's margin each side; `content` the width a tab's screen has, its margins still in it. */
export function layoutOf(width: number): { layout: Layout; margin: number; content: number } {
  if (width < 600) return { layout: 'phone', margin: 20, content: width };
  if (width < 1000) return { layout: 'portrait', margin: 40, content: width };
  return { layout: 'landscape', margin: 40, content: width - RAIL };
}
