// A ticket's sums (APP53 S07), read off the drawings' 63 standing and lying ones, so every screen's tickets agree. Pure, so
// ticketSums.test.ts runs it on Node.
import { curve } from './sizes.ts';

/** How far down a standing ticket its tear is, unless a screen has another. */
export const TEAR = 306;
/** A lying ticket's height, and the taller one's on Home's opened deck. */
export const HEAD = { lying: 84, deck: 116 } as const;
/** The taller one holds four lines, so with large text it grows, all of it, with them. */
export const deckHeight = (grown: number) => HEAD.deck + Math.round(36 * grown);
/** How wide the stub at a lying ticket's right is: acct-tickets, and acct-big-text with large text. */
export const endWidth = (grown: number) => 72 + Math.round(12 * grown);
/** A stub's height: something bought, a person's name, and one that's been torn off. */
export const STUB = { bought: 56, name: 52, off: 64 } as const;
/** The stub that holds a QR this big: its Pearl box, the line under it and the room round them. */
export const qrStub = (qr: number) => qr + 88;

/** The corner for how tall a ticket is: the full one from 113 up, less on a short one so its sides stay straight. `most`
 * is a row's in a list, which is never as round. */
export const ticketCorner = (height: number, most = 52) => curve(Math.min(most, height * 0.46));

// The name is Inverter at 34, then at 26 once that would take a third line.
const NAME = { title: { size: 34, line: 36 }, big: { size: 26, line: 28 } } as const;
export type NameSize = keyof typeof NAME;
export const nameLine = (size: NameSize) => NAME[size].line;
const MOST = 2;
/** Whether the name has to go down to 26, from how many lines it took at 34. */
export const sizeFor = (lines: number): NameSize => (lines > MOST ? 'big' : 'title');

// How wide Inverter's letters run, in shares of the size, a little over what they measure.
const LETTER = 0.39;
/** A first guess at a name's size and lines, for the frame before the phone has measured it. */
export function guessName(name: string, width: number): { size: NameSize; lines: number } {
  const lines = (size: NameSize) => {
    const room = Math.floor(width / (NAME[size].size * LETTER));
    let n = 1;
    let used = 0;
    for (const word of name.trim().split(/\s+/)) {
      const wants = used ? used + 1 + word.length : word.length;
      if (wants <= room || !used) used = wants;
      else {
        n++;
        used = word.length;
      }
    }
    return n;
  };
  const size = sizeFor(lines('title'));
  return { size, lines: Math.min(3, lines(size)) };
}

const LARGE = 18; // the day and the place take this much more with large text
const LEAST = 72; // what's always left of the photo
/** The top part, down to the tear: how tall its photo is and where the words start on it. A long name and large text take
 * their room from the photo, so the tear never moves. `grown`: sizes.ts's grownBy. */
export function topOf(tear: number, name: { size: NameSize; lines: number }, grown = 0) {
  const words = 70 + name.lines * NAME[name.size].line + Math.round(LARGE * grown);
  const photo = Math.max(LEAST, tear - words);
  return { photo, words: photo - 4 };
}

/** Where a tear's holes go along `length`: as near 14 apart as fits it exactly. */
export function holes(length: number): number[] {
  const n = Math.max(1, Math.round(length / 14));
  return Array.from({ length: n }, (_, i) => ((i + 0.5) * length) / n);
}

/** The zigzag at a receipt's foot, `width` by 7: an odd number of cuts, each about 24 wide, as a path that's filled above. */
export function zigzag(width: number): string {
  const n = 2 * Math.round((width / 24.5 - 1) / 2) + 1;
  const points = Array.from({ length: n + 1 }, (_, i) => `L${+(width - (i * width) / n).toFixed(2)} ${i % 2 ? 0 : 7}`);
  return `M0 0H${width}${points.join('')}Z`;
}
