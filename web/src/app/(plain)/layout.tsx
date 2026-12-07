import { Suspense } from "react";
import { Slim } from "../foot";
import { Head } from "../head";
import styles from "../shell.module.css";
import { Corner } from "./corner";

// The redesign's plain frame (heyorbit.in redesign, 7 Dec 2026: the Login, Book and Ticket artboards): the header with
// its own corner (corner.tsx; it reads the path, which a prerender of /t/<link> doesn't know, so it comes after), the
// page, and the slim footer.
export default function Plain({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <Head>
        <Suspense>
          <Corner />
        </Suspense>
      </Head>
      <main className={`${styles.pad} ${styles.plain}`}>{children}</main>
      <Slim />
    </div>
  );
}
