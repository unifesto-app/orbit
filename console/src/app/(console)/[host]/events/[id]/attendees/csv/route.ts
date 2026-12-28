import type { DoorGuests, EventAnswers, TeamEvent } from "@orbit/contract";
import { call } from "../../../../../../../api";
import { csvAnswers, csvOf } from "../../../../../../../event";
import { isUuid } from "../../../../../../../home";

// Export CSV: the guest list read fresh, as a file (as Money's agreement PDF). GET /events/:id answers its host's
// Admins and its lead (never Crew), so it is the gate: anyone else, another host's event or a bad id is 404; a read failing is 502 with
// the API's line, the answers' (EVENT18) too on an event with questions: a file never goes out quietly without its columns. At most 500 bookings, by
// name: the API has no page to ask for more (B12's export will), so an answer on a booking past them isn't in the file.
const text = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store" } });

export async function GET(_: Request, { params }: RouteContext<"/[host]/events/[id]/attendees/csv">) {
  const { host, id } = await params;
  if (!isUuid(host) || !isUuid(id)) return text(404, "Not found");
  const e = await call<TeamEvent>("GET", `/events/${id}`);
  if (!e.ok) return e.status === 404 ? text(404, "Not found") : text(502, e.error.message);
  if (e.data.hostId !== host) return text(404, "Not found");
  const [g, a] = await Promise.all([call<DoorGuests>("GET", `/hosts/${host}/events/${id}/guests`), call<EventAnswers>("GET", `/events/${id}/answers`)]);
  if (!g.ok) return g.status === 404 ? text(404, "Not found") : text(502, g.error.message);
  const answers = csvAnswers(e.data, a.ok ? a.data : null);
  if (!answers) return text(502, a.ok ? "" : a.error.message);
  const slug = e.data.slug.toLowerCase().replace(/[^a-z0-9-]/g, "") || "event";
  return new Response(csvOf(g.data.guests, answers), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}-attendees.csv"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
