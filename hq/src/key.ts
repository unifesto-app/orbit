// A write's idempotency key (API28), kept by what it's for (`refund:<payment>:<left>`, `payout:<event or host>:<paise>:
// <left>`, `left` being what the page read as left, so a read after one landed unseen makes a new key: API33) till
// it's spent, so a press after a lost answer gets the first answer back instead of doing it twice: even from the sheet
// opened again, or the page left and come back to (a module's Map outlives the page while the app runs). Pure for
// Node's tests (key.test.ts).

/** A v4 uuid from Math.random (Hermes has no crypto.randomUUID): the key is one person's, not a secret. */
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

const waiting = new Map<string, string>(); // target → the key still waiting on an answer that spends it

/** The target's waiting key, or a new one kept for it. */
export const keyFor = (target: string) => {
  let k = waiting.get(target);
  if (!k) waiting.set(target, (k = uuid()));
  return k;
};

/** A refund's target: the payment and what the page read as left (not the amount: another after a lost one is keyUsed). */
export const refundTarget = (paymentId: string, leftPaise: number) => `refund:${paymentId}:${leftPaise}`;
/** A New payout's target: its event or host, the amount and what the page read as left. */
export const payoutTarget = (potId: string, amountPaise: number, leftPaise: number) => `payout:${potId}:${amountPaise}:${leftPaise}`;

/** The target's key is spent: its next press makes a new one. */
export const done = (target: string) => void waiting.delete(target);

/** Whether an answer spends the key, so the next press makes a new one: a 2xx that read, or keyUsed (it went on other
 * details). A refusal, no answer, a server error or a 2xx whose body didn't read keeps it: the next press is then
 * answered by the first, never done twice (the payout sheet, which closes on that 2xx as made, drops it too). Never on
 * closing, reopening or leaving: the key lives by its target. */
export const spent = (r: { ok: true } | { ok: false; error: { error: string } }) => r.ok || r.error.error === 'keyUsed';
