import type { Metadata } from "next";
import ui from "../../ui.module.css";
import { SignOut } from "../sign-out";
import styles from "./account.module.css";

export const metadata: Metadata = { title: "Account" };

// The account row's page, the only way to Sign out now. B46 builds the rest of Account (Account.dc.html).
export default function Account() {
  return (
    <div className={ui.page}>
      <header className={ui.pageHeader}>
        <h1 className={ui.h1}>Account</h1>
      </header>
      <section className={styles.block}>
        <h2 className={styles.h2}>This account</h2>
        <SignOut className={styles.glass} />
        <p className={styles.line}>Signs out of the Console on this browser.</p>
      </section>
    </div>
  );
}
