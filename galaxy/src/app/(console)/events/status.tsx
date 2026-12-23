import { EVENT_STATUS_WORDS, type EventStatus } from "@orbit/contract";
import { Badge } from "../../ui";

export { EVENT_STATUS_WORDS as STATUS_LABELS };
const tones = { draft: "neutral", published: "success", cancelled: "error" } as const;

export function EventBadge({ status }: { status: EventStatus }) {
  return <Badge tone={tones[status]}>{EVENT_STATUS_WORDS[status]}</Badge>;
}
