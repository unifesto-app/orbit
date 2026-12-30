import { type Broadcast, BROADCAST_STATUS_WORDS, BROADCAST_TYPE_WORDS, REPEAT } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../../api";
import { Badge, Container, Facts, LoadingPage, PageHeader, Pairs, Refused, ui } from "../../../../ui";
import { Act, Actions } from "../../../act";
import { time } from "../../../requests/status";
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
    <Suspense fallback={<LoadingPage back="/notifications/broadcasts" facts={5} sections={["text", "pairs"]} />}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const repeat = (await searchParams).repeat === "1"; // shown only while it waits: once confirmed, it was sent
  const r = await read<Broadcast>(`/galaxy/notifications/broadcasts/${encodeURIComponent(id)}`);
  if (!r.ok) return <Refused title="Broadcast" back="/notifications/broadcasts">{r.error.message}</Refused>;
  const b = r.data;
  const open = b.status === "waiting" || b.status === "scheduled" || b.status === "sending";
  return (
    <div className={ui.page}>
      <PageHeader title={b.title} back="/notifications/broadcasts" />
      {repeat && b.status === "waiting" && (
        <p role="status" className={ui.secondary}>
          {REPEAT}
        </p>
      )}

      <Facts
        facts={[
          ["Status", <Badge key="s" tone={STATUS_TONES[b.status]}>{BROADCAST_STATUS_WORDS[b.status]}</Badge>],
          ["Type", BROADCAST_TYPE_WORDS[b.type]],
          ["To", segmentName(b.segment)],
          ["Audience when written", b.audienceCount.toLocaleString("en-IN")],
          ["Sent", b.sent.toLocaleString("en-IN")],
        ]}
      />

      {open && (
        <Actions>
          {b.canConfirm && <Confirm id={b.id} preview={preview(b)} />}
          {b.status === "waiting" && !b.canConfirm && <p className={ui.secondary}>Someone else with Platform has to confirm it.</p>}
          <Act label="Cancel broadcast" action={cancelBroadcast} hidden={{ id: b.id }} who="Everyone with Platform sees this in the audit log" />
        </Actions>
      )}

      <Container side title="Message">
        <p>{b.text}</p>
      </Container>

      <Container side title="Details">
        <Pairs
          pairs={[
            ...(b.reason ? [["Why cancelled", b.reason, true] as [string, string, boolean]] : []),
            ["Channels", channelNames(b)],
            ["Failed", b.failed.toLocaleString("en-IN")],
            ["Send", b.sendAt ? time(b.sendAt) : "Once confirmed"],
            ["Written by", `${b.author.name ?? "–"}, ${time(b.createdAt)}`],
            ["Confirmed by", b.confirmer ? (b.confirmer.name ?? "–") : b.autoSent ? "Sent after the 24 h wait" : "–"],
          ]}
        />
      </Container>
    </div>
  );
}
