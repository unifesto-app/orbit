import type { EventCard } from "@orbit/contract";
import { under21 } from "./age";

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
