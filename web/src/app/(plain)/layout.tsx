import { Suspense } from "react";
import { Slim } from "../foot";
import { Head } from "../head";
import styles from "../shell.module.css";
import { Corner } from "./corner";

// The redesign's plain frame (heyorbit.in redesign, 7 Dec 2026: the Login and Book artboards): the header with its own
// corner (corner.tsx; it reads the path, which a prerender of a dynamic page doesn't know, so it comes after), the page,
// and the slim footer. The ticket moved to the new look's frame, (flow), in plan F51 W26.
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
