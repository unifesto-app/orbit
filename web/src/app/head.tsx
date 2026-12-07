import Link from "next/link";
import { Wordmark } from "./brand";
import styles from "./shell.module.css";

// The redesign's header: the wordmark home, and Sign in (the same words signed in or out; /account sends a signed-out
// visitor to /login). A page group can put its own control there instead (sign-in's Close). On /account the page's
// own initial disc takes Sign in's place (account/controls.tsx, NoSignIn).
export function Head({ children }: { children?: React.ReactNode }) {
  return (
    <header className={`${styles.pad} ${styles.header}`}>
      <Link href="/" aria-label="Orbit home">
        <Wordmark className={styles.headMark} />
      </Link>
      {children ?? (
        <Link href="/account" prefetch={false} className={`button ${styles.signIn}`}>
          Sign in
        </Link>
      )}
    </header>
  );
}
