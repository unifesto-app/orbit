// A write's idempotency key (API28): made once per visit of its page (it outlives the sheet) and sent on every press
// till it's spent, so a press after a lost answer gets the first answer back instead of doing it twice. Pure for Node's
// tests (key.test.ts).

/** A v4 uuid from Math.random (Hermes has no crypto.randomUUID): the key is one person's, not a secret. */
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

/** Whether an answer spends the key, so the next press makes a new one: a 2xx that read, or keyUsed (it went on other
 * details). A refusal, no answer, a server error or a 2xx whose body didn't read keeps it: the next press is then
 * answered by the first, never done twice. Never on closing or reopening: the key lives on the page, not the sheet. */
export const spent = (r: { ok: true } | { ok: false; error: { error: string } }) => r.ok || r.error.error === 'keyUsed';
