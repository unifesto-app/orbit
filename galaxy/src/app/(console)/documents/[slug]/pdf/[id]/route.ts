import type { NextRequest } from "next/server";
import { passFile } from "../../../../../../file";

// A signed copy (API: GET /galaxy/signatures/:id/pdf, for holders of the document's feature). Each download is in the
// audit log.
export async function GET(req: NextRequest, ctx: RouteContext<"/documents/[slug]/pdf/[id]">) {
  const { id } = await ctx.params;
  return passFile(req, `/galaxy/signatures/${encodeURIComponent(id)}/pdf`);
}
