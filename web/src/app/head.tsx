import Link from "next/link";
import { Wordmark } from "./brand";
import styles from "./shell.module.css";

// The redesign's header: the wordmark home, and Sign in (the same words signed in or out; /account sends a signed-out
// visitor to /login).
export function Head() {
  return (
    <header className={`${styles.pad} ${styles.header}`}>
      <Link href="/" aria-label="Orbit home">
        <Wordmark className={styles.headMark} />
      </Link>
      <Link href="/account" prefetch={false} className="button">
        Sign in
      </Link>
    </header>
  );
}
