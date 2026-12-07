import { pearl } from "../brand";
import { Footer } from "../foot";
import { Head } from "../head";
import styles from "../shell.module.css";

// The redesigned site (heyorbit.in redesign, 7 Dec 2026), with the full footer. Sign-in is in (plain).
export default function Site({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page} style={{ "--pearl": pearl } as React.CSSProperties}>
      <Head />
      <main className={`${styles.pad} ${styles.main}`}>{children}</main>
      <Footer />
    </div>
  );
}
