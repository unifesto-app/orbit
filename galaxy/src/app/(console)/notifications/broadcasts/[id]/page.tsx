import { type Broadcast, BROADCAST_STATUS_WORDS, BROADCAST_TYPE_WORDS, REPEAT } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../../api";
import { Alert, Badge, Container, Pairs, ui } from "../../../../ui";
import { Act } from "../../../act";
import { time } from "../../../requests/status";
import { NotificationsHeader } from "../../tabs";
import { cancelBroadcast } from "../actions";
import { Confirm } from "../forms";
import { channelNames, segmentName, STATUS_TONES } from "../shared";

// "Goes to 1,240 people by push and email"; the inbox always gets it.
const preview = (b: Broadcast) =>
  `Goes to ${b.audienceCount.toLocaleString("en-IN")} ${b.audienceCount === 1 ? "person" : "people"} ${b.channels.length ? `by ${b.channels.join(" and ")}` : "in their inbox only"}`;

// One broadcast: its wording and audience, Confirm for a second Platform holder (the author only while no one else holds
// Platform: the API says so in canConfirm), Cancel while it is waiting, scheduled or part sent, and how far it has got
// (API: GET /galaxy/notifications/broadcasts/:id). `?repeat=1`: New broadcast's Save was a repeat (API33).
export const metadata: Metadata = { title: "Broadcast" };

export default function BroadcastPage({ params, searchParams }: PageProps<"/notifications/broadcasts/[id]">) {
  return (
    <div className={ui.page}>
      <NotificationsHeader current="broadcasts" />
      <Suspense fallback={null}>
        <Body params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const repeat = (await searchParams).repeat === "1"; // shown only while it waits: once confirmed, it was sent
  const r = await read<Broadcast>(`/galaxy/notifications/broadcasts/${encodeURIComponent(id)}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const b = r.data;
  const open = b.status === "waiting" || b.status === "scheduled" || b.status === "sending";
  return (
    <>
      {repeat && b.status === "waiting" && (
        <p role="status" className={ui.secondary}>
          {REPEAT}
        </p>
      )}
      <Container title={b.title}>
        <p>{b.text}</p>
        <Pairs
          pairs={[
            ["Status", <Badge key="status" tone={STATUS_TONES[b.status]}>{BROADCAST_STATUS_WORDS[b.status]}</Badge>],
            ["Type", BROADCAST_TYPE_WORDS[b.type]],
            ["To", segmentName(b.segment)],
            ["Channels", channelNames(b)],
            [
              "Audience",
              <>
                <span className="num">{b.audienceCount.toLocaleString("en-IN")}</span> people when written
              </>,
            ],
            [
              "Progress",
              <>
                <span className="num">{b.sent.toLocaleString("en-IN")}</span> sent, <span className="num">{b.failed.toLocaleString("en-IN")}</span> failed
              </>,
            ],
            ["Send", b.sendAt ? <span key="s" className="num">{time(b.sendAt)}</span> : "Once confirmed"],
            [
              "Written by",
              <>
                {b.author.name ?? "–"}, <span className="num">{time(b.createdAt)}</span>
              </>,
            ],
            ["Confirmed by", b.confirmer ? (b.confirmer.name ?? "–") : b.autoSent ? "Sent after the 24 h wait" : "–"],
            ...(b.reason ? ([["Why cancelled", b.reason]] as [string, string][]) : []),
          ]}
        />
      </Container>
      {open && (
        <div className={ui.row}>
          {b.canConfirm && <Confirm id={b.id} preview={preview(b)} />}
          {b.status === "waiting" && !b.canConfirm && <span className={ui.secondary}>Someone else with Platform has to confirm it.</span>}
          <Act label="Cancel broadcast" action={cancelBroadcast} hidden={{ id: b.id }} who="Everyone with Platform sees this in the audit log" />
        </div>
      )}
    </>
  );
}
