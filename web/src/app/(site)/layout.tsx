import { pearl } from "../brand";
import { Footer } from "../foot";
import { Head } from "../head";
import styles from "../shell.module.css";
import { TabBar } from "./bar";
import bar from "./bar.module.css";

// The redesigned site (heyorbit.in redesign, 7 Dec 2026), with the tab bar and the full footer. Sign-in is in (plain),
// without the bar.
export default function Site({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${styles.page} ${bar.frame}`} style={{ "--pearl": pearl } as React.CSSProperties}>
      <TabBar />
      <Head />
      <main className={`${styles.pad} ${styles.main}`}>{children}</main>
      <Footer />
    </div>
  );
}
