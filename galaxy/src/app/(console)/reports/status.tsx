import { REPORT_STATUS_WORDS, type ReportStatus } from "@orbit/contract";
import { Badge } from "../../ui";

// A report's status, as the tabs on the Reports page name them.
// What a report is about, as the list and a report's page name it.
export const KINDS = { event: "Event", host: "Host", person: "Person" } as const;

export { REPORT_STATUS_WORDS as STATUS_LABELS };
const tones = { open: "info", resolved: "success", dismissed: "neutral" } as const;

export function ReportBadge({ status }: { status: ReportStatus }) {
  return <Badge tone={tones[status]}>{REPORT_STATUS_WORDS[status]}</Badge>;
}
