import { HOST_STATUS_WORDS } from "@orbit/contract";
import { Badge } from "../../ui";

const tones = { live: "success", paused: "neutral", archived: "neutral", suspended: "error" } as const;

export function HostStatus({ status }: { status: string }) {
  const tone = tones[status as keyof typeof tones] ?? "neutral";
  return <Badge tone={tone}>{HOST_STATUS_WORDS[status as keyof typeof HOST_STATUS_WORDS] ?? status[0]!.toUpperCase() + status.slice(1)}</Badge>;
}
