import { unstable_rethrow } from "next/navigation";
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
