// Orbit's brand and design tokens: the one place the web, the app, Galaxy and the brand kit take their look from.
// Values come from the brand guidelines canvas (https://claude.ai/artifact/R9S2HUVQ9q4PAHC9YPPBQ2) and the owner's
// calls of 15 to 18 Nov 2026. Change a value here, run `pnpm --filter @orbit/tokens build`, and every surface follows.

// The owner's rubber-plant palette (18 Nov 2026), plus Charcoal from the posters.
export const palette = {
  charcoal: '#121215', // every background (owner, 18 Nov 2026: "the bg should be always #121215 only")
  stone: '#dfdad7', // all text
  // Take 4, "from the dress" (owner, 10 Dec 2026), on every surface since 15 Dec 2026 (plan F50).
  ink: '#2a2342', // raised fills; the darkest end of the lit symbols
  indigo: '#493f6f', // the logo's dress indigo; fills, never text (about 2:1 on Charcoal)
  iris: '#8e7ecf', // the mid tone of the lit symbols
  lilac: '#beb6e8', // the accent, on elements only
  pearl: '#f5eee0', // the lit symbols' highlight
  shade: '#090811', // shadows only, never a background
  // The old greens: retired 15 Dec 2026, kept for stored ad colours (app/src/orbitAd.tsx maps them).
  forest: '#1d372a',
  moss: '#515f46',
  sage: '#869381',
  night: '#081b17',
} as const;

// Functional colours, not brand: each means one thing.
export const functional = {
  love: '#ff453a', // a loved event's filled heart in the app (Loved it)
  galaxy: '#7598ff', // staff: Galaxy's glow and lock
  amber: '#ff9f0a', // the partner apps' warnings: no signal, a failed load, Already in at the door
} as const;

// What each colour is for. Surfaces read these, not the palette.
export const role = {
  ground: palette.charcoal, // page, panel, card, poster and sign backgrounds
  text: palette.stone,
  text2: alpha(palette.stone, 0.64), // secondary text
  hairline: alpha(palette.stone, 0.08), // dividers inside a panel
  border: alpha(palette.stone, 0.12), // a panel's outline: panels are Charcoal too, set apart by this line
  track: alpha(palette.stone, 0.12), // the empty part of a progress bar or switch
  accent: palette.lilac, // progress, switches, selection, live dots; never a button, never body text
  onAccent: palette.charcoal, // a tick or label on a Lilac fill (Stone on Lilac is too faint)
  fill: palette.ink, // raised fills
  warn: functional.amber, // a failed action's line; text only
  shadow: palette.shade,
  pearl2: alpha(palette.pearl, 0.76), // muted words on Indigo and Ink (Take 3)
  ink2: alpha(palette.ink, 0.74), // muted words on Pearl
  paper2: alpha(palette.charcoal, 0.64), // muted words on the Pearl ticket
  line: alpha(palette.stone, 0.22), // hairlines on Charcoal in the Take 3 look (hairline stays 8% for the other surfaces)
  inkLine: alpha(palette.ink, 0.16), // hairlines on Pearl
  pearlLine: alpha(palette.pearl, 0.16), // hairlines on Ink
  veil: alpha(palette.charcoal, 0.3), // the flat veil between a photo and its words; never a gradient
  paperLine: alpha(palette.charcoal, 0.22), // the Pearl ticket's dashed tear line
  photoShade: alpha(palette.shade, 0.45), // the soft shadow under words on a photo; the board's SHADE
} as const;

// One corner (owner, 15 Nov 2026), and pills for every button, chip and search field: never squared buttons.
export const radius = { corner: 6, pill: 999 } as const;

// Two gaps (owner, 15 Nov 2026): small inside a card, big between cards, rows and sections. The thin rim on cards.
export const space = { small: 8, big: 24, rim: 2 } as const;

// The four fonts (owner, 16 Dec 2026, plan F55), on every surface:
// Inverter (Bold 700 only) for titles, display lines, buttons and every number, price, date and time, with tabular
// figures (tnum) wherever numbers line up. DM Sans for body text, labels, details and meta (small labels 600).
// Resolution for the wordmark and Home's big display lines, never numbers. Sacramento for short asides only
// (psst…, coming soon, see you soon, revealing on).
// Inverter is one face, Bold 700, in tokens/fonts/: the OTF for the apps (expo-font), the WOFF2 for the Next.js sites.
export const font = {
  num: 'Inverter',
  title: 'Inverter',
  display: 'Inverter',
  text: 'DM Sans',
  script: 'Sacramento',
  weight: {
    inverter: 700, // Inverter's one weight
    text: 400, // DM Sans
    medium: 500, // DM Sans
    label: 600, // DM Sans, small labels
  },
  tracking: { display: '-0.045em' }, // display on posters and pages
} as const;

// The glass on every button and floating control: dark frost with a Stone label, never tinted with the accent.
export const glass = {
  background: `linear-gradient(180deg, ${alpha(palette.stone, 0.08)}, ${alpha(palette.stone, 0)} 45%), linear-gradient(180deg, ${alpha(palette.charcoal, 0.5)}, ${alpha(palette.charcoal, 0.72)})`,
  border: alpha(palette.stone, 0.22),
  highlight: `inset 0 1px 0 ${alpha(palette.stone, 0.22)}`,
  label: palette.stone,
} as const;

// The six glass grounds of Take 3 (plan NB35, WEB59); WEB60's liquid glass reads them.
// From the approved generator docs/context/artifacts/orbit-patterns/home_take3.py (TINT).
export const glassTint = {
  clear: alpha('#1e1e22', 0.5), // the default dark frost; #1e1e22 is the boards' frost, not a palette colour
  iris: alpha(palette.iris, 0.56), // the main action
  ink: alpha(palette.ink, 0.92),
  pearl: alpha(palette.ink, 0.05), // glass on a Pearl band (an Ink film; Ink words)
  // The navbar over dark ground; denser than clear so its Stone labels clear 4.5:1 over a white picture (WEB61; 50% gave
  // 2.34:1). Over Charcoal it looks the same. The flow bar and the phone's bottom bar use it too.
  dark: alpha('#1e1e22', 0.72),
  light: alpha(palette.pearl, 0.72), // the navbar over Pearl (Ink words)
} as const;

// The liquid glass rim (WEB60), from the owner's two reference buttons (29 Dec 2026) as home_take3.py draws it: a 1px
// ring lit at the top and bottom edge and dark at the sides, and a glow about 10px in from both edges; no drop shadow.
// White and black are the light itself, not palette colours. Light glass (the pearl and light tints) has Ink sides.
const glow = (a: number) => `inset 0 10px 12px -8px ${alpha('#ffffff', a)}, inset 0 -10px 12px -8px ${alpha('#ffffff', a)}`;
export const glassRim = {
  lit: alpha('#ffffff', 0.36),
  side: alpha('#000000', 0.6),
  glow: glow(0.12),
  litLight: alpha('#ffffff', 0.95),
  sideLight: alpha(palette.ink, 0.26),
  glowLight: glow(0.7),
} as const;

// The 3D look shared by the wordmark, the symbols (heart, star, spark, pearl) and one line of type per piece:
// a body shaded from the top-left, a raw gloss (never smoothed) and a soft shadow (role.shadow).
export const depth = {
  light: { azimuth: 225, elevation: 44 }, // top-left
  // The logo's body (Take 4, approved 9 Dec 2026): Pearl through Iris to Ink, also used on the one 3D line of type.
  wordmark: [[0, palette.pearl], [0.1, '#efe8e1'], [0.2, '#ded7e3'], [0.3, '#c5bee7'], [0.4, '#aa9fde'], [0.5, palette.iris], [0.6, '#655996'], [0.7, '#453b69'], [0.8, '#372f55'], [0.9, '#2d2647'], [1, palette.ink]],
  // The lit symbols' body (Take 3 board, approved 10 Dec 2026).
  symbol: [[0, palette.pearl], [0.22, palette.lilac], [0.5, palette.iris], [0.78, palette.indigo], [1, palette.ink]],
  // On screen, for a wordmark 650 px wide (the 2027 launch posters): gloss blur, drop and shadow blur, in px.
  // Scale them with the wordmark. Under 48 px tall the wordmark goes flat.
  wordmarkFilter: { gloss: 5, drop: 8, blur: 7, minHeight: 48 },
  shadowOpacity: 0.75,
} as const;

/** `#rrggbb` at an opacity, as `rgba(r, g, b, a)`. */
export function alpha(hex: string, a: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** The three 0-255 channels of a `#rrggbb` colour. */
export function channels(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = channels(hex).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
