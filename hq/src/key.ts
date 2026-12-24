// A write's idempotency key (API28): made once when its sheet or form opens and sent on every press of it, so a press
// after a lost answer gets the first answer back instead of doing it twice. Pure for Node's tests (key.test.ts).

/** A v4 uuid from Math.random (Hermes has no crypto.randomUUID): the key is one person's, not a secret. */
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
