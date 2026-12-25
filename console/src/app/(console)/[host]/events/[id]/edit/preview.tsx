import type { Preview as Card } from "../../../../../../preview";
import home from "../../../home.module.css";
import styles from "./edit.module.css";

// The event's card as the Orbit app's Home draws it under All events (WEB48; app/src/app/(tabs)/index.tsx GridCard), at a
// phone's size, beside the form as it's typed. Hidden from screen readers: every part is a field's own value.
export function Preview({ card: { poster, when, title, price } }: { card: Card }) {
  return (
    <figure aria-hidden="true" className={styles.preview}>
      <div className={styles.card}>
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
          <img src={poster} alt="" className={styles.cardPic} />
        ) : (
          <div className={styles.cardPic} />
        )}
        <div className={styles.cardWords}>
        <span className={when.empty ? styles.cardWhen : `num ${styles.cardWhen}`}>{when.text}</span>
        <span className={styles.cardTitle} data-empty={title.empty}>
          {title.text}
        </span>
        <span className={price.empty ? styles.cardNone : `num ${styles.cardPrice}`}>{price.text}</span>
        </div>
      </div>
      <figcaption className={home.small}>How it shows in the app</figcaption>
    </figure>
  );
}
