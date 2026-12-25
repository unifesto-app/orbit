// What an event's card says in the Orbit app (WEB48), from what's typed in Edit: Home's card under All events
// (app/src/app/(tabs)/index.tsx GridCard, app/src/events.ts toEvent), its poster, when, title and lowest price. A part
// with nothing yet is named plainly, `empty`, so the card never shows "undefined" or a broken date.
import { formatPrice, indiaDay, indiaWhen, type TeamEvent, type TicketType } from "@orbit/contract";
import { type Form, startsOf } from "./edit.ts";

type Line = { text: string; empty?: true };
export type Preview = { poster: string | null; when: Line; title: Line; price: Line };

const line = (text: string | null, name: string): Line => (text ? { text } : { text: name, empty: true });

export function previewOf(
  f: Pick<Form, "title" | "day" | "time">,
  e: Pick<TeamEvent, "poster">,
  tickets: readonly Pick<TicketType, "pricePaise">[] | null,
): Preview {
  const start = startsOf(f);
  const day = startsOf({ day: f.day, time: "00:00" }); // the day alone, till a time is picked
  return {
    poster: e.poster, // the only picture that card draws; with none, its blank
    when: line(start ? indiaWhen(start) : day && indiaDay(day), "Day and time"),
    title: line(f.title.trim(), "Title"),
    price: line(tickets?.length ? formatPrice(Math.min(...tickets.map((t) => t.pricePaise))) : null, "Price"),
  };
}
