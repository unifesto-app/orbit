import type { Again } from "../../../(new)/_ticket/rules";
import { readTicket } from "../../../(new)/_ticket/read";

// The ticket's page reading its ticket again while it's open (_ticket/ticket.tsx). A route and not a Server Action, as the
// page has to give up on one with no answer, and an action is checked by an Origin its no-referrer may blank. The link comes
// in the body, as it goes on to the API, so no log has it; and it's all that's asked for: whoever has it has the ticket.
export async function POST(req: Request) {
  const size = Number(req.headers.get("content-length"));
  const body: unknown = size > 0 && size < 1024 ? await req.json().catch(() => null) : null;
  const ticket = await readTicket((body as { link?: unknown } | null)?.link);
  const headers = { "cache-control": "no-store" };
  if (!ticket) return new Response(null, { status: 503, headers });
  return Response.json((ticket === "gone" ? { gone: true } : { now: Date.now(), ticket }) satisfies Again, { headers });
}
