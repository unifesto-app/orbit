import type { DocAudience } from "@orbit/contract";

// Who signs a document, in the list's and its page's words. Not in forms.tsx: that's the browser's.
export const AUDIENCE: Record<DocAudience, string> = { staff: "Staff", host: "Hosts" };
