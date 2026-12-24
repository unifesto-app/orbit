import { unstable_rethrow } from "next/navigation";
import { useRef, useTransition } from "react";
import type { Said } from "../../actions";

// A write from the browser: a thrown action (the network dropped, a deploy changed the action's id) is a failure like
// any other; Next's redirect and navigation errors pass through.
export async function tryIt<T extends Said>(act: () => Promise<T>, failed = "Couldn't save. Try again."): Promise<T | { ok: false; message: string }> {
  try {
    return await act();
  } catch (x) {
    unstable_rethrow(x);
    return { ok: false, message: failed };
  }
}

// One write at a time: `busy` is the transition's, but two clicks in one tick both see it false, so a ref is set before
// the first await. `run` answers false when a write is already going.
export function useWrite() {
  const [busy, start] = useTransition();
  const going = useRef(false);
  const run = (act: () => Promise<void>) => {
    if (going.current) return false;
    going.current = true;
    start(async () => {
      try {
        await act();
      } finally {
        going.current = false;
      }
    });
    return true;
  };
  return { busy, run };
}
