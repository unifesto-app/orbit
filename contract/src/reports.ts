import { z } from "zod";
import type { StaffPhoto } from "./events.ts";
import { Text } from "./text.ts";

// Reports (orbit-pm X15): anyone signed in flags an event or a host from its page; staff with Queues work the queue in
// Galaxy, and act on the event or host from its own Galaxy page.

export const REPORT_REASONS = ["misleading", "scam", "unsafe", "offensive", "spam", "other"] as const;
// On an event's photo only (EVENT26): either one takes it off the page until staff decide.
export const PHOTO_ONLY_REASONS = ["inPhoto", "under18"] as const;
/** What a photo's report offers; everything else offers REPORT_REASONS. */
export const PHOTO_REPORT_REASONS = [...PHOTO_ONLY_REASONS, ...REPORT_REASONS] as const;
export const ReportReason = z.enum(PHOTO_REPORT_REASONS);
export type ReportReason = z.infer<typeof ReportReason>;

// What the app and Galaxy show for each reason.
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  inPhoto: "I'm in this photo",
  under18: "Someone under 18",
  misleading: "Misleading or wrong",
  scam: "Scam or fraud",
  unsafe: "Unsafe",
  offensive: "Offensive",
  spam: "Spam",
  other: "Something else",
};

export const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export const ReportStatus = z.enum(REPORT_STATUSES);
export type ReportStatus = z.infer<typeof ReportStatus>;

export const REPORT_NOTE_MAX = 1000;
export const REPORTS_PER_DAY = 10;

// POST /reports: exactly one of eventId and hostId. A person in a room (inRoom R2) is eventId (the room) and memberId,
// their room_members id as the room shows it; the app never knows anyone's account id. A photo on an ended event's page is eventId and photoId (EVENT26). Answers only {id}.
export const NewReport = z
  .object({
    eventId: z.uuid().optional(),
    hostId: z.uuid().optional(),
    memberId: z.uuid().optional(),
    photoId: z.uuid().optional(),
    reason: ReportReason,
    note: Text(0, REPORT_NOTE_MAX).optional(),
  })
  .refine((b) => (b.eventId === undefined) !== (b.hostId === undefined), { message: "Report one event or one host", path: ["eventId"] })
  .refine((b) => b.memberId === undefined || b.eventId !== undefined, { message: "A person is reported from their room", path: ["memberId"] })
  .refine((b) => b.photoId === undefined || (b.eventId !== undefined && b.memberId === undefined), { message: "A photo is reported from its event", path: ["photoId"] })
  .refine((b) => b.photoId !== undefined || !(PHOTO_ONLY_REASONS as readonly string[]).includes(b.reason), { message: "That reason is for photos", path: ["reason"] });
export type NewReport = z.infer<typeof NewReport>;

// POST /galaxy/reports/:id/resolve | dismiss. On a photo's report resolve removes the photo and dismiss keeps it, and
// either closes every open report on it; `photo` must say the same as the route, or it's a 409 choosePhoto and nothing
// changes. On any other report `photo` is refused. Keep also needs `seen`, the reasons on the photo as staff read them
// (StaffPhoto.reasons): an open report with another reason makes it a 409 newReason and nothing changes, as a reason
// that's dismissed can't hide the photo again.
export const DecideReport = z.object({ note: Text(0, REPORT_NOTE_MAX).optional(), photo: z.enum(["remove", "keep"]).optional(), seen: z.array(ReportReason).max(PHOTO_REPORT_REASONS.length).optional() });

// A person report's subject is the room's event (id, slug, name: its title) with the person in it. Their card is gone
// (memberId and line null) once their account is deleted.
export type ReportedPerson = { userId: string; name: string | null; memberId: string | null; line: string | null };
export type ReportSubject = { kind: "event" | "host"; id: string; slug: string; name: string } | { kind: "person"; id: string; slug: string; name: string; person: ReportedPerson };

// GET /galaxy/reports?status=&page=: newest first.
export type StaffReport = {
  id: string;
  status: ReportStatus;
  reason: ReportReason;
  note: string | null;
  createdAt: string;
  subject: ReportSubject;
  photo?: StaffPhoto; // EVENT26: the photo it's about, on the subject's page; the subject stays the event, as older HQ builds read it
  reporter: { id: string; name: string | null; phone: string | null; email: string | null };
  openOnSubject: number; // open reports on the same event, host, person or photo, this one included
};
// GET /galaxy/reports/:id
export type StaffReportDetail = StaffReport & { staffNote: string | null; decidedBy: { id: string; name: string | null } | null; decidedAt: string | null };
export type StaffReportList = { reports: StaffReport[]; total: number; page: number; pageSize: number };
