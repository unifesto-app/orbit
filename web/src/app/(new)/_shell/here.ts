/** Which navbar link a page sits under: an event, a host, a venue and a performer are part of Explore, as their drawings
 * show. Home, and a page with no link
 * of its own, sit under none. Pure, so here.test.ts runs it on Node. */
export function hereOf(path: string): "/explore" | "/for-hosts" | null {
  if (path === "/explore" || /^\/(?:event|h|p)\//.test(path)) return "/explore";
  return path === "/for-hosts" ? path : null;
}
