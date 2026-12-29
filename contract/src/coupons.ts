import { z } from "zod";
import { When } from "./events.ts";
import { Line } from "./text.ts";

// Coupons (EVENT19): the host makes a code on an event, and a buyer applies one a booking (PayRequest.coupon). The
// discount is the host's: the fee and commission are worked out on the price after it.

export const MAX_COUPONS = 20; // on one event
export const MAX_FREE_BY_COUPON = 5; // tickets coupons can make free at one event, over all of them

/** What a coupon takes off each ticket: a percent, or an amount in paise. Exactly one is set. */
export type CouponTerms = { percent: number | null; offPaise: number | null };
/** One ticket's price after a coupon, for the API and the host's preview: the percent rounds half up, and it's free or at
 * least ₹1 (Razorpay's least), never between. */
export function couponPrice(pricePaise: number, c: CouponTerms): number {
  const left = pricePaise - (c.percent !== null ? Math.floor((pricePaise * c.percent + 50) / 100) : c.offPaise!);
  return left <= 0 ? 0 : Math.max(left, 100);
}

const Code = Line(4, 20).transform((s) => s.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{4,20}$/, "4 to 20 letters and numbers"));
const fields = {
  code: Code, // capitals don't matter; kept in capitals
  percent: z.number().int().min(1).max(100),
  offPaise: z.number().int().min(100).max(100_000_000).multipleOf(100), // whole rupees
  uses: z.number().int().min(1).max(100_000).nullable(), // tickets, not bookings; null: no limit
  endsAt: When.nullable(), // null: with sales
  tickets: z.array(z.uuid()).min(1).max(20).refine((l) => new Set(l).size === l.length, "Each ticket goes in once").nullable(), // null: every type
};
/** POST /events/:id/coupons. `later`: on every later date of its series too, each with its own uses and its end moved with
 * the date; one without the ticked tickets gets none, and one that has the code already refuses them all. */
export const NewCoupon = z
  .object({
    ...fields, percent: fields.percent.optional(), offPaise: fields.offPaise.optional(),
    uses: fields.uses.default(null), endsAt: fields.endsAt.default(null), tickets: fields.tickets.default(null), later: z.boolean().default(false),
  })
  .refine((b) => (b.percent === undefined) !== (b.offPaise === undefined), "A percent or an amount");
export type NewCoupon = z.infer<typeof NewCoupon>;
/** PATCH /events/:id/coupons/:couponId, on this date alone. A percent sent replaces an amount, and the other way round. */
export const EditCoupon = z
  .object(fields)
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing")
  .refine((b) => b.percent === undefined || b.offPaise === undefined, "A percent or an amount");
export type EditCoupon = z.infer<typeof EditCoupon>;
/** POST /events/:id/coupons/:couponId/stop. `later`: the same code on every later date of its series too. */
export const StopCoupon = z.object({ later: z.boolean().default(false) });

/** A coupon as the host's Admins and the event's lead read it. `used`: tickets held on it now, by someone paying too
 * ("12 of 50 used"). It can pass `uses`: a failed try and the order that replaced it
 * both count for up to 30 minutes, and money that lands late books even when the code is used up. `tookOffPaise`: off the tickets held now, the
 * whole price of one it made free. `locked`: a booking or an order was made on it, even an unpaid one, so its code and what it takes off are fixed, and it can't be deleted.
 * `tickets`: [] once every ticked type is gone, and it's stopped until others are ticked. */
export type TeamCoupon = CouponTerms & {
  id: string; code: string; uses: number | null; endsAt: string | null; tickets: string[] | null;
  stopped: boolean; used: number; tookOffPaise: number; locked: boolean; createdAt: string;
};
