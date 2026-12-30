import { findSourceMap, type SourceMapping } from "node:module";
import * as Sentry from "@sentry/node";
import { clean } from "./sentry-clean";

// A frame in the built bundle, as our own file and line: from the maps the build leaves beside it (next.config.ts), so none
// is uploaded. The bundle's own source lines go: one is a whole file. Without --enable-source-maps it stays as it is.
function mapped(f: Sentry.StackFrame): Sentry.StackFrame {
  const at = (f.filename && f.lineno && f.colno ? findSourceMap(f.filename)?.findEntry(f.lineno - 1, f.colno - 1) : undefined) as SourceMapping | undefined;
  if (!at?.originalSource) return f; // none found is {}
  const filename = decodeURIComponent(at.originalSource).replace(/^.*?(?=galaxy\/src\/|node_modules\/)/, "");
  return {
    ...f,
    filename,
    in_app: !filename.startsWith("node_modules/"),
    module: undefined,
    lineno: at.originalLine + 1,
    colno: at.originalColumn + 1,
    context_line: undefined,
    pre_context: undefined,
    post_context: undefined,
  };
}

// Set up as the API's (api/src/instrument.ts): errors only, no tracing, and none of what the SDK sends by default. Here
// that would be session cookies, and staff's searches and reasons, which name people.
export function start(dsn: string) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV === "production" ? "production" : "development",
    beforeBreadcrumb: () => null, // the calls to the API carry searches in their addresses
    beforeSend: (event) => {
      for (const x of event.exception?.values ?? []) if (x.stacktrace?.frames) x.stacktrace.frames = x.stacktrace.frames.map(mapped);
      return clean(event);
    },
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
  });
}

// `routePath` is the file's, "/users/[id]", never whose page it was. The digest is the one Next writes in the server's log.
export async function report(error: unknown, { routePath, routeType }: { routePath: string; routeType: string }) {
  const digest = error && typeof error === "object" && "digest" in error ? String(error.digest) : undefined;
  Sentry.captureException(error, { tags: { route: routePath, kind: routeType, digest } });
  await Sentry.flush(2000);
}
