import { qr, qrPath } from "@orbit/contract";
import s from "./old-ticket.module.css";

// The QR, Charcoal on Pearl, with the standard's four modules of quiet zone so any scanner reads it (call 10: the board
// drew 3). Once everyone is in it fades to 16%. For a booked slot's page (h/[slug]/book), till that is rebuilt: a ticket's
// own is (new)/_ticket/qr.tsx.
export function Qr({ value, used, of = "Ticket" }: { value: string; used: boolean; of?: "Ticket" | "Booking" }) {
  const m = qr(value);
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
