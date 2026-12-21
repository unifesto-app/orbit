import { connection } from "next/server";
import { serve } from "../serve.ts";

// Link-preview images, /share/<kind>/<key>/<version>.jpg (plan NB25 WZ3): each page's metadata names its own, and
// serve.ts reads, draws and answers. Drawn per request, never at build time.
export async function GET(_req: Request, ctx: RouteContext<"/share/[...path]">) {
  await connection();
  return serve((await ctx.params).path);
}
