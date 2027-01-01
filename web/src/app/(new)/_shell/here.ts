/** Which navbar link a page sits under: an event is part of Explore, as its drawings show. Home, and a page with no link
 * of its own, sit under none. Pure, so here.test.ts runs it on Node. */
export function hereOf(path: string): "/explore" | "/for-hosts" | null {
  if (path === "/explore" || path.startsWith("/event/") || path.startsWith("/event-next/")) return "/explore";
  return path === "/for-hosts" ? path : null;
}
