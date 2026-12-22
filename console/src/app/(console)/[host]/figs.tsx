// Numbers, money, dates and times in a line of text set in Inverter (`.num`), as the boards mark them. No directive: the
// server parts and the client rows both use it.
const M = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const FIG = new RegExp(
  `(?<![A-Za-z0-9])((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d{1,2}(?: ${M})?|\\d{1,2} ${M}|₹?\\d+(?:[,.:]\\d+)*(?: ?(?:AM|PM))?[%+]?)(?![A-Za-z0-9])`,
);

export function Figs({ text }: { text: string }) {
  return text.split(FIG).map((t, i) => (i % 2 ? <span key={i} className="num">{t}</span> : t));
}
