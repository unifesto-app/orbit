// Numbers, money, dates and times in a line of text set in Inverter (`.num`), as the boards mark them. No directive: the
// server parts and the client rows both use it. It is also the one place a ₹ amount is drawn, so "Hide amounts"
// (amounts.ts) hides it here: from sight and from a screen reader. `show`: never hidden, for the words of a money action
// being confirmed, a price being set and the fee plans. `big`: a head's figure, its paise small and grey (pattern 33).
const M = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const FIG = new RegExp(
  `(?<![A-Za-z0-9])((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d{1,2}(?: ${M})?|\\d{1,2} ${M}|₹?\\d+(?:[,.:]\\d+)*(?: ?(?:AM|PM))?[%+]?)(?![A-Za-z0-9])`,
);

export function Figs({ text, show, big }: { text: string; show?: boolean; big?: boolean }) {
  return text.split(FIG).map((t, i) => {
    if (i % 2 === 0) return t;
    if (!t.startsWith("₹")) return <span key={i} className="num">{t}</span>;
    const [rupees, paise] = big ? t.split(".") : [t];
    const amount = paise ? <>{rupees}<span className="paise">.{paise}</span></> : t;
    if (show) return <span key={i} className="num">{amount}</span>;
    return (
      <span key={i} className="num">
        <span className="amount">{amount}</span>
        <span className="amountOff">
          <span aria-hidden="true">₹••,•••</span>
          <span className="said">hidden amount</span>
        </span>
      </span>
    );
  });
}
