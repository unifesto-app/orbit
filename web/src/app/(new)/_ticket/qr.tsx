import { qr, qrPath } from "@orbit/contract";
import { useMemo } from "react";

/** The code to be let in by: dark on the card's Pearl, always, with the four modules of room around it a scanner needs. */
export function Qr({ value, className }: { value: string; className?: string }) {
  const { n, d } = useMemo(() => {
    const m = qr(value);
    return { n: m.length, d: qrPath(m) };
  }, [value]);
  return (
    <svg role="img" aria-label="Ticket QR code" viewBox={`-4 -4 ${n + 8} ${n + 8}`} shapeRendering="crispEdges" fill="var(--orbit-charcoal)" className={className}>
      <path d={d} />
    </svg>
  );
}
