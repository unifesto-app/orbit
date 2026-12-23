// The HQ app's tone for each status, as the take-3 boards draw their tags (hq-canvas/take3): `act` filled Lilac for
// what waits on staff (Open, Asked, To check, Waiting), `bad` red for what ended badly (Cancelled, Suspended, Failed),
// `plain` outlined for the rest. Tones only: the words are contract's (contract/src/words.ts); Galaxy keeps its own colours.
import type { BookingStatus, BroadcastStatus, EventStatus, HostStatus, PaymentStatus, REFUND_STATUSES, ReportStatus, RequestStatus, SupportStatus } from '@orbit/contract';

export type Tone = 'act' | 'bad' | 'plain';

export const EVENT_TONES: Record<EventStatus, Tone> = { draft: 'plain', published: 'plain', cancelled: 'bad' };
export const HOST_TONES: Record<HostStatus, Tone> = { live: 'plain', paused: 'plain', suspended: 'bad', archived: 'plain' };
export const REPORT_TONES: Record<ReportStatus, Tone> = { open: 'act', resolved: 'plain', dismissed: 'plain' };
export const REQUEST_TONES: Record<RequestStatus, Tone> = { open: 'act', changes: 'plain', approved: 'plain', declined: 'bad', withdrawn: 'plain' };
export const SUPPORT_TONES: Record<SupportStatus, Tone> = { open: 'act', answered: 'plain', closed: 'plain' };
export const PAYMENT_TONES: Record<PaymentStatus, Tone> = { created: 'plain', paid: 'plain', refundPending: 'plain', refunded: 'plain', expired: 'plain', failed: 'bad' };
export const REFUND_TONES: Record<(typeof REFUND_STATUSES)[number], Tone> = { requested: 'act', sent: 'plain', processed: 'plain', failed: 'bad' };
export const BOOKING_TONES: Record<BookingStatus, Tone> = { confirmed: 'plain', cancelled: 'bad', cancelledByHost: 'bad' };
export const BROADCAST_TONES: Record<BroadcastStatus, Tone> = { waiting: 'act', scheduled: 'plain', sending: 'plain', sent: 'plain', cancelled: 'bad' };
