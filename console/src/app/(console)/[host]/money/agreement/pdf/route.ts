import { CLIENT_HEADER, type Me } from "@orbit/contract";
import { cookies } from "next/headers";
import { call } from "../../../../../../api";
import { isUuid } from "../../../../../../home";
import { eventAdmin } from "../../../../../../nav";
import { ACCESS, API_URL } from "../../../../../../session";
import { signedPaper } from "../paper";

// The owner's signed host agreement as a PDF: GET /me/papers/:id/pdf's bytes, shown in the browser. Not the owner of this
// event host, or none signed: 404. Orbit not answering: 502. The owner check is /me's (a read that writes nothing; the
// agreement read can ask for a paper).
const answer = (status: 404 | 502) => new Response(status === 404 ? "Not found" : "Orbit didn't answer. Try again.", { status });

export async function GET(_: Request, { params }: RouteContext<"/[host]/money/agreement/pdf">) {
  const { host } = await params;
  if (!isUuid(host)) return answer(404);
  const me = await call<Me>("GET", "/me");
  if (!me.ok) return answer(me.status === 404 ? 404 : 502);
  const team = me.data.teams.find((t) => t.hostId === host);
  if (!team?.owner || !eventAdmin(team)) return answer(404);
  const got = await signedPaper(host);
  if (got.failed) return answer(502);
  if (!got.paper || !isUuid(got.paper.id)) return answer(404);
  // call() reads JSON; the PDF is bytes, so this one fetch is by hand. call() above has already sent a signed-out
  // visitor to sign-in, so the cookie is there.
  const access = (await cookies()).get(ACCESS)?.value;
  const res = await fetch(`${API_URL}/me/papers/${got.paper.id}/pdf`, {
    headers: { authorization: `Bearer ${access}`, [CLIENT_HEADER]: "web" },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) return answer(res?.status === 404 ? 404 : 502);
  return new Response(await res.arrayBuffer(), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": 'inline; filename="host-agreement.pdf"',
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
