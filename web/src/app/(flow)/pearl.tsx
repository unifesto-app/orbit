import { qr as encode, qrPath } from "@orbit/contract";
import s from "./pearl.module.css";

// The Pearl ticket (web_take3.py pearl_ticket; WEB62), the ticket page's and a booked slot's: the QR first, for the gate,
// then how many it admits and the code to type, the hint, the tear, and what it is with what was paid. Charcoal words on
// Pearl; data-tone turns the navbar light over it (bar.tsx).

/** The QR, Charcoal on Pearl, with the standard's four modules of quiet zone so any scanner reads it (call 10: the board
 * drew 3). Once everyone is in it fades to 16%. */
export function Qr({ value, used, of = "Ticket" }: { value: string; used: boolean; of?: "Ticket" | "Booking" }) {
  const m = encode(value);
  return (
    <svg
      role="img"
      aria-label={`${of} QR code${used ? ", used" : ""}`}
      viewBox={`-4 -4 ${m.length + 8} ${m.length + 8}`}
      shapeRendering="crispEdges"
      className={used ? `${s.qr} ${s.used}` : s.qr}
    >
      <path d={qrPath(m)} />
    </svg>
  );
}

/** `qr`: the code to draw (none, none drawn); `used` fades it; `old` is the last one there was, faded and hidden from
 * screen readers (a booking that's over). `main`: "Admits 2" or "2 of 2 in"; `code`, read out letter by letter; `foot`:
 * what it is, and the amount. */
export function PearlTicket({
  qr,
  used = false,
  old,
  of = "Ticket",
  main,
  code,
  hint,
  foot,
}: {
  qr?: string | null;
  used?: boolean;
  old?: boolean;
  of?: "Ticket" | "Booking";
  main: string;
  code?: string;
  hint?: string;
  foot: [React.ReactNode, React.ReactNode];
}) {
  return (
    <section aria-label={of === "Ticket" ? "Your ticket" : "Your booking"} className={`sq ${s.pearl}`} data-tone="light">
      <div className={s.top}>
        {qr &&
          (old ? (
            <div aria-hidden="true" className={s.box}>
              <Qr value={qr} used />
            </div>
          ) : (
            <Qr value={qr} used={used} of={of} />
          ))}
        <span className={`num ${s.main}`}>{main}</span>
        {code && (
          <span className={`num ${s.code}`} aria-label={`${of} code ${[...code].join(" ")}`}>
            {code.slice(0, 4)} {code.slice(4)}
          </span>
        )}
        {hint && <p className={s.hint}>{hint}</p>}
      </div>
      <div aria-hidden="true" className={s.tear} />
      <div className={s.foot}>
        <span className={s.what}>{foot[0]}</span>
        <span className={`num ${s.paid}`}>{foot[1]}</span>
      </div>
    </section>
  );
}
