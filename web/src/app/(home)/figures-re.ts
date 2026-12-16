// The runs Figures puts in .num (plan F54 I3, call 10), pure so numbers.test.ts runs it on Node. A run is a date
// (optional weekday, the day, optional month: "Sat 20", "20 Dec", "Sat 20 Dec"), a time with its am/pm ("7:30 pm",
// "8 PM"), or a figure ("₹1,200", "3%", "18+", "2.5"). Never a digit inside a word ("B2B", "5GHz"), never a trailing
// "." "," or ":".
const WD = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
const MON = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const NUM = String.raw`₹?\d+(?:[,.:]\d+)*`;
const RUN = String.raw`${WD} \d{1,2}(?: ${MON})?|\d{1,2} ${MON}|${NUM}(?: ?(?:am|pm|AM|PM))?[%+]?`;
const FIGURES = new RegExp(String.raw`(?<![\p{L}\d])(${RUN})(?![\p{L}\d])`, "u");

/** The text split so the odd parts are the runs; joined back, it is the text. */
export const figureParts = (text: string) => text.split(new RegExp(FIGURES.source, "gu"));
