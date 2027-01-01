// The redrawn app's sizes and colours (APP53, docs/design/app), read off its 497 drawings. Every new part and screen takes
// them from here. Pure, so sizes.test.ts runs it on Node.
import { alpha, palette, role } from '@orbit/tokens';

/** The text sizes. `large` is how far each grows with the phone's text size, from the big-text drawings; `page` is as
 * big as it gets already. `display` is the Event page's name and a booking step's question. */
export const text = {
  small: { size: 14, large: 20 },
  body: { size: 17, large: 24 },
  name: { size: 21, large: 28 },
  big: { size: 26, large: 34 },
  title: { size: 34, large: 42 },
  display: { size: 48, large: 52 },
  page: { size: 64, large: 64 },
} as const;
export type TextSize = keyof typeof text;

/** How large the phone's text is: 0 for ordinary, 1 from where the words stop growing. */
export const grownBy = (fontScale: number) => Math.min(1, Math.max(0, (fontScale - 1) / (text.body.large / text.body.size - 1)));

/** The steps between things: inside a part up to 16, between parts from 20. `section` is between Home's sections. */
export const gap = { hair: 4, small: 8, row: 12, part: 16, block: 20, wide: 24, far: 32, apart: 40, section: 112 } as const;

/** How far a page's things stand from the screen's side: a phone's, a tablet's, and a pass's, which is nearer. */
export const edge = { phone: 20, tablet: 40, pass: 12 } as const;

/** Anything tapped is at least this, both ways. */
export const TAP = 44;

// A drawn corner is a squircle that starts `drawn` from the corner. The iPhone's continuous curve lies closest to it
// (within 2 points, measured) at this share of that number. Android has the same number as a plain round corner.
const CURVE = 0.632;
export const curve = (drawn: number) => Math.round(drawn * CURVE);

/** Corners. The curved ones go with borderCurve 'continuous'; `photo` and the two small ones are plain. */
export const corner = { ticket: curve(52), pass: curve(52), panel: curve(50), qr: curve(26), photo: 6, lying: 10, deck: 12 } as const;
/** A lying ticket's corner, for how tall it is. */
export const lyingCorner = (height: number) => curve(Math.min(40, height * 0.46));

/** The five colours an hour gives a pass or a ticket, by name, as the API's live view will send them (S90). */
export type Hour = 'pearl' | 'lilac' | 'iris' | 'indigo' | 'ink';
export type Tone = Hour | 'over';

const light = { text: palette.pearl, main: alpha(palette.pearl, 0.94), onMain: palette.ink, other: alpha('#1e1e22', 0.55), onOther: palette.stone } as const;
const dark = { main: alpha(palette.ink, 0.92), onMain: palette.stone } as const;
const onPale = { text: palette.ink, ...dark, other: alpha(palette.ink, 0.06), onOther: palette.ink } as const;

/** What stands on each: its words, its quieter words, its one bright button and the others. `over` is a ticket that's
 * finished, cancelled or given back, which has no colour. */
export const tone = {
  pearl: { fill: palette.pearl, ...onPale, soft: alpha(palette.ink, 0.78) },
  lilac: { fill: palette.lilac, ...onPale, soft: alpha(palette.ink, 0.86) },
  iris: { fill: palette.iris, text: palette.charcoal, soft: alpha(palette.charcoal, 0.88), ...dark, other: alpha('#fcfaf7', 0.5), onOther: palette.charcoal },
  indigo: { fill: palette.indigo, ...light, soft: alpha(palette.pearl, 0.8) },
  ink: { fill: palette.ink, ...light, soft: alpha(palette.pearl, 0.78) },
  over: { fill: '#2b2a31', ...light, text: role.text, soft: alpha(palette.stone, 0.76) },
} as const satisfies Record<Tone, { fill: string; text: string; soft: string; main: string; onMain: string; other: string; onOther: string }>;

const IST = 330 * 60_000;
/** A pass's colour, from the hour it starts in India: Pearl from 5 AM, Lilac from 11, Iris from 5 PM, Indigo from 8 and
 * Ink from 10. */
export function hourOf(start: number): Hour {
  const h = new Date(start + IST).getUTCHours();
  if (h < 5 || h >= 22) return 'ink';
  if (h < 11) return 'pearl';
  if (h < 17) return 'lilac';
  return h < 20 ? 'iris' : 'indigo';
}

/** A gradient's stops from `from` to `to` in `steps`, easing in and out as the drawings' fades do, so no band shows where
 * it starts or ends. `at` turns 0 to 1 into the place along the gradient ("40%", "84px"). */
export function fade(hex: string, from: number, to: number, at: (t: number) => string, steps = 8): string {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const eased = t * t * t * (t * (t * 6 - 15) + 10);
    return `${alpha(hex, +(from + (to - from) * eased).toFixed(3))} ${at(t)}`;
  }).join(', ');
}

/** How a photo's own shape fills a `width` by `height` box: as big as it must be and no bigger, `focus` down the part
 * that's over (0 its top, 1 its foot). Its box's width, height, left and top. */
export function fill(width: number, height: number, ratio: number, focus = 0.5) {
  const w = Math.max(width, height * ratio);
  const h = w / ratio;
  return { width: w, height: h, left: (width - w) / 2, top: -(h - height) * focus || 0 };
}
