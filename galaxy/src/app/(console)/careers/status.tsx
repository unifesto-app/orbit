import { OPENING_STATUSES, type OpeningStatus } from "@orbit/contract";
import { Badge } from "../../ui";

// An opening's status, the same in the list and on its page.
const TONE = { draft: "neutral", open: "success", closed: "neutral" } as const;
export const OpeningBadge = ({ status }: { status: OpeningStatus }) => <Badge tone={TONE[status]}>{OPENING_STATUSES[status]}</Badge>;
