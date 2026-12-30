import { scrub } from "@orbit/contract";

// An event as it leaves: no request, user, breadcrumbs or page address (`transaction`) whatever the SDK adds, no query string in any address, and no
// contact in any words. Apart from sentry.ts, so its test runs without the SDK.
const QUERY = /\?[^\s"#]*=[^\s"#]*/g; // an apostrophe is part of it: "?q=D'Souza"
const noQueries = <T>(v: T): T =>
  (typeof v === "string"
    ? v.replace(QUERY, "")
    : Array.isArray(v)
      ? v.map(noQueries)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, noQueries(x)]))
        : v) as T;

export const clean = <E extends { request?: unknown; user?: unknown; breadcrumbs?: unknown; transaction?: unknown }>(event: E): E =>
  scrub(noQueries({ ...event, request: undefined, user: undefined, breadcrumbs: undefined, transaction: undefined }));
