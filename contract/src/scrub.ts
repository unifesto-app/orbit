// What the API and HQ web take out of an error before it goes to Sentry or a log.
// Error text can still name people after dataCollection below: drizzle puts a failed query's values after "\nparams: ",
// and SES and Meta errors can quote the address or number they refused. Every string in an event goes through this.
const PARAMS = /\nparams: [\s\S]*/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g; // a letter ending, so "drizzle-orm@0.45.4" paths stay
const PHONE = /\+\d{10,15}|\b91\d{10}\b/g; // +E.164, and Meta's "91…" without the plus
export const scrub = <T>(v: T): T =>
  (typeof v === "string"
    ? v.replace(PARAMS, "\nparams: [removed]").replace(EMAIL, "[email]").replace(PHONE, "[phone]")
    : Array.isArray(v)
      ? v.map(scrub)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)]))
        : v) as T;
