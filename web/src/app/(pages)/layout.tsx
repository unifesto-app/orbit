import Link from "next/link";
import { Wordmark } from "../brand";
import { Foot } from "../foot";
import styles from "./legal.module.css";

// Sign in and Account, until they move to the redesign ((site)) like terms, privacy and careers did. Plain pages on
// Charcoal, the wordmark home, and the site's one footer.
export default function Legal({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <Link href="/" aria-label="Orbit home">
          <Wordmark className={styles.wordmark} />
        </Link>
      </header>
      <main className={styles.doc}>{children}</main>
      <Foot className={styles.foot} />
    </div>
  );
}
