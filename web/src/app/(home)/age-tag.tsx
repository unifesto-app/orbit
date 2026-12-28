import type { EventCard } from "@orbit/contract";
import { under21 } from "./age";
import s from "./week.module.css";

/** " · 21+" at the end of a card's line (APP17), in the status's Lilac. 18+ is on the event page only. */
export const Tag21 = ({ e }: { e: Pick<EventCard, "minAge"> }) =>
  e.minAge === 21 && (
    <>
      {" · "}
      <span className={`num ${s.age}`}>21+</span>
    </>
  );

/** What counts events or says there are none: drawn from them all, and again without the 21+ ones for someone under 21
 * (age.ts). Once when none is 21+. */
export function ByAge<E extends Pick<EventCard, "minAge">>({ events, children }: { events: E[]; children: (shown: E[]) => React.ReactNode }) {
  const young = under21(events);
  if (young.length === events.length) return children(events);
  return (
    <>
      <span data-21="" style={{ display: "contents" }}>{children(events)}</span>
      <span data-under21="" style={{ display: "contents" }}>{children(young)}</span>
    </>
  );
}
