// The numbers in a short line made of numbers and fixed words, for `nums()` (launch/ui.tsx) to set in figures. Pure, so
// figs.test.ts runs it on Node.
// ponytail: Station's FIG (I9, station/day.ts) does the same for Station's lines; one shared splitter once both land.

/**
 * An amount whole ("₹1,23,456.50"), a time with its AM or PM ("7:30 PM", "10 PM"), or another number ("3%", "3:4",
 * "10,00,000"). Never a digit from inside a word ("PS5"), and a full stop after a number stays out. A line split on it
 * has its numbers at the odd places.
 */
export const NUM = /(₹\d+(?:,\d+)*(?:\.\d+)?|(?<![A-Za-z\d])\d{1,2}:\d{2}(?: [AP]M\b)?|(?<![A-Za-z\d])\d{1,2} [AP]M\b|(?<![A-Za-z\d])\d+(?:[,.:]\d+)*%?)/;

/** The line's pieces, its numbers at the odd places. */
export const figParts = (line: string) => line.split(NUM);
