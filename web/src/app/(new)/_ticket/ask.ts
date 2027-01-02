import type { LinkedTicket } from "@orbit/contract";
import type { Result } from "../../../session.ts";
import { isLink } from "../_claim/link.ts";
import { type Again, type Shown, shownOf } from "./rules.ts";

// What a ticket's page asks the API, and what it makes of the answer. The page and the route hand in `post`, so
// ticket.test.ts runs every case here on Node.

type Post = (path: string, body: { link: string }) => Promise<Result<LinkedTicket>>;

/** "gone": no such ticket (unknown, cut short, or cancelled or passed on, which takes the link away); null: the API can't be
 * read. */
export async function ticketOf(post: Post, link: unknown): Promise<Shown | "gone" | null> {
  if (!isLink(link)) return "gone";
  const r = await post("/public/ticket", { link });
  if (!r.ok) return r.status === 404 ? "gone" : null;
  return r.data.event.status === "cancelled" ? "gone" : shownOf(r.data);
}

/** The answer to a page reading its ticket again. What isn't a question is refused, and never "gone": that takes the ticket off
 * the page that asked, and only the API may say it. */
export async function againOf(body: unknown, read: (link: string) => Promise<Shown | "gone" | null>, now: () => number): Promise<{ status: 200; say: Again } | { status: 400 | 503 }> {
  const link = (body as { link?: unknown } | null)?.link;
  if (!isLink(link)) return { status: 400 };
  const ticket = await read(link);
  if (!ticket) return { status: 503 };
  return { status: 200, say: ticket === "gone" ? { gone: true } : { now: now(), ticket } };
}
