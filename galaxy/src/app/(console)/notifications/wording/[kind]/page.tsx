import type { GalaxyWording } from "@orbit/contract";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me, read } from "../../../../../api";
import { Container, LoadingPage, PageHeader, Refused, ui } from "../../../../ui";
import { CHANNEL_NAMES, kindName } from "../../tabs";
import { CodeOnly, WordingEditor } from "../editor";

// One kind's wording (API: GET /galaxy/notifications/templates/:kind), for holders of Platform: a side block per channel with
// the wording in code, Galaxy's editor, a preview filled with samples, a test send and the way back to the code's.
export const metadata: Metadata = { title: "Wording" };

export default function KindWordingPage({ params }: PageProps<"/notifications/wording/[kind]">) {
  return (
    <Suspense fallback={<LoadingPage back="/notifications/wording" sections={["text"]} />}>
      <Body params={params} />
    </Suspense>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

async function Body({ params }: Pick<PageProps<"/notifications/wording/[kind]">, "params">) {
  const { kind } = await params;
  // Nothing here without Platform, nor for a kind the catalog doesn't know, as the API answers.
  const who = await me();
  if (!(who.ok && who.data.staff?.pages.includes("notifications"))) notFound();
  const r = await read<GalaxyWording>(`/galaxy/notifications/templates/${encodeURIComponent(kind)}`);
  if (!r.ok) return <Refused title="Wording" back="/notifications/wording">{r.error.message}</Refused>;
  const { vars, subjectOff, channels } = r.data;
  return (
    <div className={ui.page}>
      <PageHeader title={kindName(kind)} back="/notifications/wording" />
      {channels.map((c) => (
        <Container key={c.channel} side title={CHANNEL_NAMES[c.channel]}>
          {c.editable ? (
            <>
              <p className={ui.secondary}>
                {c.saved ? (
                  <>
                    HQ’s wording, saved <span className="num">{when(c.saved.updatedAt)}</span>
                    {c.saved.by ? ` by ${c.saved.by}` : ""}.
                  </>
                ) : (
                  "The wording in code goes out."
                )}
              </p>
              <WordingEditor kind={kind} channel={c.channel} vars={vars} code={c.code} saved={c.saved} subjectOff={subjectOff} />
            </>
          ) : (
            <CodeOnly channel={c.channel} code={c.code} />
          )}
        </Container>
      ))}
    </div>
  );
}
