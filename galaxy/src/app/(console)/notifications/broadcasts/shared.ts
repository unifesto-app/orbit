import { type Broadcast, type BroadcastStatus, CHANNEL_WORDS } from "@orbit/contract";

// Broadcasts' badge tones and names, shared by the list and a broadcast's page. Words: BROADCAST_STATUS_WORDS and
// BROADCAST_TYPE_WORDS (@orbit/contract).
export const STATUS_TONES: Record<BroadcastStatus, "success" | "info" | "warning" | "error" | "neutral"> = {
  waiting: "warning",
  scheduled: "info",
  sending: "info",
  sent: "success",
  cancelled: "neutral",
};
export const segmentName = (s: Broadcast["segment"]) =>
  "city" in s ? `People in ${s.city}` : "hostId" in s ? `Followers of host ${s.hostId}` : "eventId" in s ? `Guests of event ${s.eventId}` : "Everyone";
export const channelNames = (b: Broadcast) => [CHANNEL_WORDS.inbox, ...b.channels.map((c) => CHANNEL_WORDS[c])].join(", ");
