"use server";

import type { ActivityPage, ActivityView } from "@orbit/contract";
import { galaxy } from "../../../api";

// Activity's Show more: the rows older than `before`. The API logs the opening only, never these.
export async function olderActivity(view: ActivityView, before: string): Promise<ActivityPage | { error: string }> {
  const r = await galaxy<ActivityPage>("GET", `/galaxy/activity?view=${view === "reads" ? "reads" : "changes"}&before=${encodeURIComponent(before)}`);
  return r.ok ? r.data : { error: r.error.message };
}
