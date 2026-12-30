// The widgets' pictures, one after another, with the phone's part handed in, so photos.test.ts runs it on Node.
/** Makes each and puts it where the widgets read; true once any is there. `still` is asked after each is made: signed out,
 * or drawn anew, meanwhile, it's dropped and nothing more is made or put. `put` is done when it returns, so nothing comes
 * between the asking and the writing. */
export async function getPhotos<P, F>(wanted: readonly P[], o: { make: (p: P) => Promise<F | null>; put: (p: P, file: F) => void; drop: (file: F) => void; still: () => boolean }): Promise<boolean> {
  let got = false;
  for (const p of wanted) {
    const file = await o.make(p);
    const on = o.still();
    if (file !== null) {
      try {
        if (on) {
          o.put(p, file);
          got = true;
        }
      } finally {
        o.drop(file);
      }
    }
    if (!on) return got;
  }
  return got;
}
