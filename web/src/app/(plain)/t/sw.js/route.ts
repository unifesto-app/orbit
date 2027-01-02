import { connection } from "next/server";
import { keepsTickets } from "../../../(new)/_ticket/read";
import { NO_WORKER, WORKER } from "../../../(new)/_ticket/worker";

// The worker behind a ticket's page without signal (_ticket/worker.ts). From here, and not a file in public/, so the switch
// turns it off with no build: a browser that has it asks for it again with the next ticket it opens. Never kept on the way,
// by Cloudflare or the browser, as an old one would outlive the switch.
export async function GET() {
  await connection();
  return new Response(keepsTickets() ? WORKER : NO_WORKER, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache, no-store, must-revalidate" } });
}
