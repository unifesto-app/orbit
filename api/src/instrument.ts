import * as Sentry from "@sentry/node";
import { scrub } from "@orbit/contract";

export { scrub };

// Sentry (owner, 23 Nov 2026: "add sentry to orbit"): the API's errors. Loaded before anything else
// (`node --import ./src/instrument.ts`), so its hooks see Hono and http as they load. Off until SENTRY_DSN is set
// (api.env on the box).
// No tracing: Redis spans carry their keys, and ours hold phone numbers, emails and sign-in state.
const dsn = process.env.SENTRY_DSN?.trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV === "production" ? "production" : "development",
    // Every console.error in the API is something that failed: a 500 (app.ts), a sweep, an email or an S3 delete.
    integrations: [Sentry.captureConsoleIntegration({ levels: ["error"] })],
    // console.log lines ([notify] with a contact, even a deleted account's) would ride along on the next error.
    beforeBreadcrumb: (b) => (b.category === "console" ? null : b),
    // Also leans on the default normalizeDepth (3): deeper, a DrizzleQueryError's own `params` array would be sent whole.
    beforeSend: scrub,
    // The SDK sends bodies, headers, cookies, query strings and local variables by default. Here those hold sign-in
    // codes, phone numbers, emails, tokens and résumés, so none of it goes: only the error, its stack and the route.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent", "x-orbit-client"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
  });
}
