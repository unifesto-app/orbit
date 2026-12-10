import { exploreHref, type Params } from "../../(site)/explore/params";

/** Explore's links, kept on /explore-next while it's built.
 * ponytail: goes at the swap onto /explore (plan F48 W15's later slice); exploreHref is used as is then. */
export const href = (p: Params, change: Partial<Record<keyof Params, unknown>>) => exploreHref(p, change).replace(/^\/explore/, "/explore-next");
