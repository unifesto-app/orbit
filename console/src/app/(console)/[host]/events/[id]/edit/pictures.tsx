"use client";

import { useRef, useState } from "react";
import { PICTURE_TYPES, pictureProblem } from "../../../../../../hostpage";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import { useArm } from "../../../venue/arm";
import { removeWide, uploadEventPicture } from "../../actions";
import styles from "./edit.module.css";
import { tryIt, useWrite } from "./try";

// Pictures (EditEvent.dc.html): the 4:3 first, as drawn, then the 3:4 poster. The API needs the poster to publish and takes
// the 4:3 as optional (routes.ts missingOf, plan call 1), so the notes say that. Each goes at once, no Save; refused, the
// API's words under its tile. `locked`: cancelled or ended.
export function Pictures({ host, id, wide, poster, locked }: { host: string; id: string; wide: string | null; poster: string | null; locked: boolean }) {
  return (
    <section className={styles.section} aria-labelledby={`pics-${id}`}>
      <h2 id={`pics-${id}`} className={home.h2}>
        Pictures
      </h2>
      <div className={styles.tiles}>
        <Tile host={host} id={id} which="wide" src={wide} locked={locked} />
        <Tile host={host} id={id} which="poster" src={poster} locked={locked} />
      </div>
      <span className={home.small}>Orbit never crops: a picture in another shape is turned away.</span>
    </section>
  );
}

function Tile({ host, id, which, src, locked }: { host: string; id: string; which: "wide" | "poster"; src: string | null; locked: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const up = useWrite();
  const rm = useWrite();
  const busy = up.busy || rm.busy;
  const arm = useArm();
  const wide = which === "wide";
  const name = wide ? "Picture" : "Poster";

  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again after a refusal
    if (!file || busy) return;
    const problem = pictureProblem(file.size, file.type);
    setError(problem ?? "");
    if (problem) return;
    const form = new FormData();
    form.set("image", file);
    up.run(async () => {
      const r = await tryIt(() => uploadEventPicture(host, id, which, form), "Couldn't upload. Try again.");
      if (!r.ok) setError(r.message);
    });
  };
  // Remove takes two clicks; once gone, focus goes to the tile's Add.
  const remove = () => {
    if (busy) return;
    setError("");
    if (!arm.click()) return;
    rm.run(async () => {
      const r = await tryIt(() => removeWide(host, id));
      if (r.ok) add.current?.focus();
      else setError(r.message);
    });
  };

  const word = up.busy ? "Uploading…" : src ? "Change" : wide ? "Add picture" : "Add poster";
  return (
    <div className={styles.tile}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
        <img src={src} alt="" className={wide ? styles.wide : styles.poster} />
      ) : (
        <div aria-hidden="true" className={wide ? styles.wide : styles.poster} />
      )}
      <span className={styles.tileName}>{name}</span>
      <span className={`${home.small} ${styles.tileNote}`}>
        <Figs text={wide ? "4:3 · optional, what the web shows" : "3:4 · needed to publish"} />
      </span>
      {!locked && (
        <span className={home.btns}>
          <button
            ref={add}
            type="button"
            aria-label={src ? `Change ${name.toLowerCase()}` : undefined}
            aria-disabled={busy}
            className={`${home.btn} ${home.glass} ${t.go} ${styles.off}`}
            onClick={() => !busy && input.current?.click()}
          >
            {word}
          </button>
          {wide && src && (
            <button type="button" aria-label={arm.armed ? undefined : "Remove picture"} aria-disabled={busy} className={`${home.btn} ${t.go} ${styles.off}`} onClick={remove}>
              {rm.busy ? "Removing…" : arm.armed ? "Remove? Click again" : "Remove"}
            </button>
          )}
        </span>
      )}
      <input ref={input} type="file" hidden accept={PICTURE_TYPES.join(",")} onChange={picked} />
      {error && (
        <p role="alert" className={styles.warn}>
          <Figs text={error} />
        </p>
      )}
    </div>
  );
}
