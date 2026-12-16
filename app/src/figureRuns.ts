// A line the app builds, cut so its numbers can be set in `figures` (F54): odd parts are numbers, even parts words,
// and joined they are the line again, character for character. A number is a run of digits with its ₹ and separators,
// and a time's am/pm or a % after it. `count` sets only the first few (Search's line ends in what was typed).
// Only for the app's own lines: a host's or the API's sentences stay in the text face (owner, 16 Dec 2026).
const NUM = /(₹?\d(?:[\d,.:]*\d)?(?:\s?[ap]m\b|%)?)/i;

export function figureRuns(line: string, count = Infinity): string[] {
  const out: string[] = [];
  let taken = 0;
  for (const [i, p] of line.split(NUM).entries()) {
    if (i % 2 && taken < count) {
      taken++;
      out.push(p);
    } else if (out.length % 2) out[out.length - 1] += p; // words, or a number past the count, join the words before
    else out.push(p);
  }
  return out;
}
