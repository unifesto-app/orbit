// What the flow bar's Close does besides going back, set by the page under it: Close is the layout's, so a slot being
// held (h/[slug]/book) says here that closing lets it go. Nothing set, Close is only its link.
let go: (() => void) | null = null;

/** Sets it until the returned function is called. */
export function onLeave(f: () => void) {
  go = f;
  return () => {
    if (go === f) go = null;
  };
}
export const leaving = () => go;
