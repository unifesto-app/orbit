import type { EventCard } from "@orbit/contract";
import s from "./week.module.css";

/** " · 21+" at the end of a card's line (APP17), in the status's Lilac. 18+ is on the event page only. */
export const Tag21 = ({ e }: { e: Pick<EventCard, "minAge"> }) =>
  e.minAge === 21 && (
    <>
      {" · "}
      <span className={`num ${s.age}`}>21+</span>
    </>
  );

export { ByAge } from "./by-age"; // apart from this file's styles, which the new Home doesn't need
