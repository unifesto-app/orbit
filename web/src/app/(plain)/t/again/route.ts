import { now } from "../../../(home)/event/[slug]/event";
import { againOf } from "../../../(new)/_ticket/ask";
import { readTicket } from "../../../(new)/_ticket/read";

// The ticket's page reading its ticket again while it's open (_ticket/ticket.tsx). A route and not a Server Action, as the
// page has to give up on one with no answer, and an action is checked by an Origin its no-referrer may blank. The link comes
// in the body, as it goes on to the API, so no log has it; and it's all that's asked for: whoever has it has the ticket.
// Only as JSON, which another site's page can't send here without being refused first.
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
  const size = Number(req.headers.get("content-length"));
  const body: unknown = size > 0 && size < 1024 ? await req.json().catch(() => null) : null;
  const r = await againOf(body, readTicket, now);
  const headers = { "cache-control": "no-store" };
  return "say" in r ? Response.json(r.say, { headers }) : new Response(null, { status: r.status, headers });
}
