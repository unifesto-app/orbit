import type { NextRequest } from "next/server";
import { passFile } from "../../../../../file";

// The signer's own signed copy (API: GET /me/papers/:id/pdf).
export async function GET(req: NextRequest, ctx: RouteContext<"/papers/[id]/pdf">) {
  const { id } = await ctx.params;
  return passFile(req, `/me/papers/${encodeURIComponent(id)}/pdf`);
}
