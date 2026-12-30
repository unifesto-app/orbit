import Link from "next/link";
import { ownerNotice } from "../../../owner";
import { Figs } from "./figs";
import home from "./home.module.css";
import { hostPage } from "./host-page";
import styles from "./team/team.module.css";
import t from "./today.module.css";

// A change of the host's owner that waits on the reader (EVENT27), over Home and a venue's Today: it's answered on Team.
export async function OwnerWaits({ host }: { host: string }) {
  const r = await hostPage(host);
  const n = r.ok && r.data.ownership ? ownerNotice(r.data.ownership, r.data.name) : null;
  if (!n) return null;
  return (
    <section aria-labelledby="owner-waits" className={styles.notice}>
      <div className={styles.text}>
        <h2 id="owner-waits" className={home.h2}>
          {n.title}
        </h2>
        <p className={home.dim}>
          <Figs text={n.line} />
        </p>
      </div>
      <Link href={`/${host}/team`} className={`${home.btn} ${home.glass} ${t.go}`}>
        Open Team
      </Link>
    </section>
  );
}
