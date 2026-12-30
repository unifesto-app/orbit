import type { StaffSupportThread } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { Container, Facts, LoadingPage, PageHeader, phone, Refused, ui } from "../../../ui";
import { time } from "../../requests/status";
import { Reply, SetStatus } from "../forms";
import { appLabel, SupportBadge, who } from "../status";
import styles from "../support.module.css";

// One support thread (X16; API: GET /galaxy/support/:id): every message in order, the reply box, and Close or Reopen.
export const metadata: Metadata = { title: "Support thread" };

export default function ThreadPage({ params }: PageProps<"/support/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/support" sub facts={4} sections={["text", "text"]} />}>
      <Thread params={params} />
    </Suspense>
  );
}

async function Thread({ params }: Pick<PageProps<"/support/[id]">, "params">) {
  const { id } = await params;
  const [r, viewer] = await Promise.all([read<StaffSupportThread>(`/galaxy/support/${encodeURIComponent(id)}`), me()]);
  if (!r.ok) return <Refused title="Support thread" back="/support">{r.error.message}</Refused>;
  const t = r.data;
  // A person's page is People's; holders of Queues alone see the name.
  const people = viewer.ok && !!viewer.data.staff?.pages.includes("users");
  const name = who(t.person);

  return (
    <div className={ui.page}>
      <PageHeader
        title={name}
        back="/support"
        description={
          <>
            {people && (
              <>
                <Link href={`/users/${t.person.id}`} prefetch={false}>
                  Their account
                </Link>{" "}
                ·{" "}
              </>
            )}
            {appLabel(t.app)} · last message {time(t.updatedAt)}
          </>
        }
      />

      <Facts
        facts={[
          ["Status", <SupportBadge key="s" status={t.status} />],
          ["App", appLabel(t.app)],
          ["Phone", t.person.phone && phone(t.person.phone)],
          ["Email", t.person.email],
          ["Started", time(t.createdAt)],
        ]}
      />

      <Container side title="Messages" count={t.messages.length}>
        <ol className={styles.messages}>
          {t.messages.map((m) => (
            <li key={m.id} className={m.from === "staff" ? styles.staff : undefined}>
              <p className={ui.secondary}>
                {m.from === "person" ? name : `${m.name ?? "Orbit"}, staff`} · <span className="num">{time(m.at)}</span>
              </p>
              <p className={styles.body}>{m.body}</p>
            </li>
          ))}
        </ol>
      </Container>

      <Container side title="Reply">
        {t.status === "closed" && (
          <p className={ui.secondary}>
            Replying opens this thread again as answered. If they&apos;ve written since from {appLabel(t.app)}, that&apos;s a newer thread: answer them there.
          </p>
        )}
        <div className={styles.reply}>
          <Reply id={t.id} />
          <SetStatus id={t.id} closed={t.status === "closed"} />
        </div>
      </Container>
    </div>
  );
}
