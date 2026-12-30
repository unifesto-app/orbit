import type { Instrumentation } from "next";

// Next's hooks for Sentry (owner, 30 Dec 2026: "Set up Sentry"): HQ web's errors on the server, from a page, a Server
// Action or a route (Next doesn't tell it of the proxy's; those are in the server's log). Off until SENTRY_DSN is set (galaxy.env on the box). Loaded only then, and only on
// Node.
const on = () => process.env.NEXT_RUNTIME === "nodejs" && !!process.env.SENTRY_DSN?.trim();

export async function register() {
  if (on()) (await import("./sentry")).start(process.env.SENTRY_DSN!.trim());
}

export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (on()) (await import("./sentry")).report(error, context);
};
