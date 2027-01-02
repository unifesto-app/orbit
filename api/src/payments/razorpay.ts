import { createHmac, timingSafeEqual } from "node:crypto";

// Razorpay over plain fetch with Basic auth (no SDK). Keys come only from the environment (server.ts): RAZORPAY_KEY_ID,
// RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Never logged; errors carry Razorpay's status and code, never the keys.
// `fetch` is injectable so tests answer for Razorpay and never reach the network.

export type RazorpayConfig = { keyId: string; keySecret: string; webhookSecret: string; fetch?: typeof fetch };
// `created_at`: when this try at paying began, in Unix seconds, not when it was captured.
export type RzPayment = { id: string; order_id: string; status: string; amount: number; fee?: number | null; tax?: number | null; created_at?: number };
export type RzRefund = { id: string; payment_id: string; amount: number; status: string; receipt?: string | null; notes?: Record<string, string> };
// A dispute, with the fields we keep. Times are Unix seconds. `lifecycle` is its history, the only place a parent id shows.
export type RzDispute = {
  id: string; payment_id: string; amount: number; amount_deducted?: number | null; reason_code?: string | null; reason_description?: string | null;
  respond_by?: number | null; status: string; phase?: string | null; created_at: number; resolved_at?: number | null;
  fee?: { phase: string; amount: number; currency: string; reversed: boolean } | null;
  evidence?: { submitted_at?: number | null } | null;
  lifecycle?: { change?: { new?: { parent_id?: string | null } | null } | null }[] | null;
};

const API = "https://api.razorpay.com/v1";

// HMAC-SHA256 of `data`, compared in constant time with the hex `signature`.
const signed = (secret: string, data: string, signature: string) => {
  const want = createHmac("sha256", secret).update(data).digest();
  const got = Buffer.from(signature, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
};

export function razorpay(cfg: RazorpayConfig) {
  const f = cfg.fetch ?? fetch;
  const auth = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`;
  const call = async <T>(method: "GET" | "POST", path: string, body?: unknown, wait = 15_000): Promise<T> => {
    const res = await f(`${API}${path}`, {
      method,
      headers: { authorization: auth, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(wait),
    });
    const json = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    if (!res.ok) throw new Error(`razorpay ${method} ${path.split(/[/?]/)[1]}: ${res.status} ${json?.error?.code ?? ""}`.trim());
    return json as T;
  };
  return {
    keyId: cfg.keyId,
    // An order for `amount` paise; `receipt` is our payment id. Razorpay orders don't lapse on their own: ours do after
    // 30 minutes (the poller), and money landing on one after that is late money (settle).
    // Captured on its own as soon as it's authorized (payment_capture 1), so no payment sits authorized but not ours.
    createOrder: (amount: number, receipt: string) => call<{ id: string }>("POST", "/orders", { amount, currency: "INR", receipt, payment_capture: 1 }),
    payment: (paymentId: string) => call<RzPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`),
    // `wait`: how long to give Razorpay, in ms, when someone's request can't take the usual 15 seconds.
    orderPayments: async (orderId: string, wait?: number) => (await call<{ items: RzPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`, undefined, wait)).items,
    // `receipt` is our refund id: refundsOf finds it again, so a retry never sends twice.
    refund: (paymentId: string, amount: number, receipt: string) =>
      call<RzRefund>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, speed: "normal", receipt, notes: { refund_id: receipt } }),
    refundsOf: async (paymentId: string) => (await call<{ items: RzRefund[] }>("GET", `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`)).items,
    dispute: (id: string) => call<RzDispute>("GET", `/disputes/${encodeURIComponent(id)}`),
    // Up to 100 disputes between two times (ms), `skip` in. It can't be asked for one status, and leaves `items` out when empty.
    disputes: async (from: number, to: number, skip = 0) =>
      (await call<{ items?: RzDispute[] }>("GET", `/disputes?from=${Math.floor(from / 1000)}&to=${Math.ceil(to / 1000)}&count=100&skip=${skip}`)).items ?? [],
    // Checkout's answer: HMAC of "order_id|payment_id" with the key secret.
    paymentSigned: (orderId: string, paymentId: string, signature: string) => signed(cfg.keySecret, `${orderId}|${paymentId}`, signature),
    // A webhook: HMAC of the raw body with the webhook secret.
    webhookSigned: (body: string, signature: string) => signed(cfg.webhookSecret, body, signature),
  };
}
export type Razorpay = ReturnType<typeof razorpay>;

// The first of these orders money may still land on, or "no": an attempt open at Razorpay (a UPI request unanswered), or taken
// and not settled yet. An order alone says nothing: checkout closed unpaid leaves one too. No answer on any is "unknown".
// 5 seconds: the app gives up on a request at 15, and what's made after that is something it never sees.
export const stillOpen = async (rz: Razorpay, orderIds: string[], what: string): Promise<{ open: string } | "no" | "unknown"> => {
  const tried = await Promise.all(orderIds.map((id) => rz.orderPayments(id, 5_000))).catch((e: Error) => (console.error(what, e.message), null));
  if (!tried) return "unknown";
  const open = orderIds.find((_, i) => tried[i]!.some((x) => x.status === "created" || x.status === "authorized" || x.status === "captured"));
  return open ? { open } : "no";
};
