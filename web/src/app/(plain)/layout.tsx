import Link from "next/link";
import { Slim } from "../foot";
import { Head } from "../head";
import { Icon } from "../icons";
import styles from "../shell.module.css";

// The redesign's plain frame (heyorbit.in redesign, 7 Dec 2026, Login artboard): the header with Close in place of
// Sign in, the page centred, and the slim footer.
export default function Plain({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <Head>
        <Link href="/" aria-label="Close" className={`button ${styles.close}`}>
          <Icon name="close" size={18} />
        </Link>
      </Head>
      <main className={`${styles.pad} ${styles.plain}`}>{children}</main>
      <Slim />
    </div>
  );
}
