"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { PICTURE_TYPES, pictureProblem, type Which } from "../../../../hostpage";
import { Figs } from "../figs";
import home from "../home.module.css";
import { uploadPicture } from "./actions";
import styles from "./page.module.css";

// Banner and logo (HostPage.dc.html). Replace (or Add) opens the file picker and the picture goes at once, no Save: done,
// the page reads again with the new one; refused, the API's words show under its row.
// `off`: an archived or suspended host, whose pictures the API won't change.
export function Pictures({ host, name, logo, banner, off }: { host: string; name: string; logo: string | null; banner: string | null; off: boolean }) {
  return (
    <section className={home.section}>
      <h2 className={home.h2}>Pictures</h2>
      <div className={styles.pics}>
        <Pick off={off} host={host} which="banner" src={banner} label="Banner" note="4:3, at least 1200 × 900" empty={null} />
        <Pick off={off} host={host} which="logo" src={logo} label="Logo" note="1:1" empty={[...name.trim()][0]?.toUpperCase() ?? ""} />
      </div>
      <span className={home.small}>Orbit never crops: a picture in another shape is turned away.</span>
    </section>
  );
}

function Pick({ off, host, which, src, label, note, empty }: { off: boolean; host: string; which: Which; src: string | null; label: string; note: string; empty: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const logo = which === "logo";

  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again after a refusal
    if (!file) return;
    const problem = pictureProblem(file.size, file.type);
    setError(problem ?? "");
    if (problem) return;
    const form = new FormData();
    form.set("image", file);
    start(async () => {
      try {
        const r = await uploadPicture(host, which, form);
        if (!r.ok) setError(r.message);
      } catch (x) {
        unstable_rethrow(x);
        setError("Couldn't upload. Try again.");
      }
    });
  };

  const word = busy ? "Uploading" : src ? "Replace" : "Add";
  const button = (
    <button type="button" className={`${home.btn} ${home.glass}`} disabled={busy || off} aria-label={`${word} ${label.toLowerCase()}`} onClick={() => input.current?.click()}>
      {word}
    </button>
  );
  const text = (
    <span className={styles.picText}>
      <span className={styles.label}>{label}</span>
      <span className={home.small}>
        <Figs text={note} />
      </span>
    </span>
  );

  return (
    <div className={logo ? styles.logoCol : styles.bannerCol}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
        <img src={src} alt="" className={logo ? styles.logo : styles.banner} />
      ) : (
        <div aria-hidden="true" className={logo ? styles.logo : styles.banner}>
          {empty}
        </div>
      )}
      {logo ? (
        <>
          {text}
          {button}
        </>
      ) : (
        <span className={styles.picRow}>
          {text}
          {button}
        </span>
      )}
      <input ref={input} type="file" hidden accept={PICTURE_TYPES.join(",")} onChange={picked} />
      {error && (
        <p role="alert" className={home.warn}>
          {error}
        </p>
      )}
    </div>
  );
}
