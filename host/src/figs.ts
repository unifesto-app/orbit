// The numbers in a short line made of numbers and fixed words, for Station's `figs()` (station/ui.tsx) and Launch's
// `nums()` (launch/ui.tsx) to set in figures. Pure, so figs.test.ts runs it on Node. Never give it a name or other text
// people typed: a station called "Court 2" would have its 2 set in figures.

/**
 * An amount whole ("₹1,23,456.50"), a time with its AM or PM ("7:30 PM", "10 PM", "6:00"), or another number ("3%",
 * "3:4", "10,00,000", a count). Never a digit from inside a word ("PS5"), and a full stop or comma after a number stays
 * out. An amount masked by Hide amounts is one too. A line split on it has its numbers at the odd places.
 */
const FIG = /(₹••,•••|₹\d+(?:,\d+)*(?:\.\d+)?|(?<![A-Za-z\d])\d{1,2}:\d{2}(?: [AP]M\b)?|(?<![A-Za-z\d])\d{1,2} [AP]M\b|(?<![A-Za-z\d])\d+(?:[,.:]\d+)*%?)/;

/** The line's pieces, its numbers at the odd places. */
export const figParts = (line: string) => line.split(FIG);
