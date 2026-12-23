import { CLIENT_HEADER, type HostAgreement } from "@orbit/contract";
import { cookies } from "next/headers";
import { call } from "../../../../../../api";
import { isUuid } from "../../../../../../home";
import { ACCESS, API_URL } from "../../../../../../session";
import { signedPaper } from "../paper";

// The owner's signed host agreement as a PDF: GET /me/papers/:id/pdf's bytes, shown in the browser. Anyone else, or
// with none signed: 404.
const none = () => new Response("Not found", { status: 404 });

export async function GET(_: Request, { params }: RouteContext<"/[host]/money/agreement/pdf">) {
  const { host } = await params;
  if (!isUuid(host)) return none();
  const ag = await call<HostAgreement>("GET", `/hosts/${host}/agreement`);
  if (!ag.ok || !ag.data.owner) return none();
  const paper = await signedPaper(host);
  if (!paper || !isUuid(paper.id)) return none();
  // call() reads JSON; the PDF is bytes, so this one fetch is by hand. call() above has already sent a signed-out
  // visitor to sign-in, so the cookie is there.
  const access = (await cookies()).get(ACCESS)?.value;
  const res = await fetch(`${API_URL}/me/papers/${paper.id}/pdf`, {
    headers: { authorization: `Bearer ${access}`, [CLIENT_HEADER]: "web" },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) return none();
  return new Response(await res.arrayBuffer(), {
    headers: { "content-type": "application/pdf", "content-disposition": "inline", "cache-control": "private, no-store" },
  });
}
