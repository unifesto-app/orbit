// Push's small decisions, pure for Node's tests; the rest is push.tsx.

/** Push on, the phone's prompt still able to come up, or neither (turned off in Settings, or no module). */
export type PushStatus = 'on' | 'ask' | 'off';

/** The one ask, once per install: to staff only, and only while the phone can still show its prompt. */
export const shouldAsk = (staff: boolean, asked: boolean, status: PushStatus) => staff && !asked && status === 'ask';

/** Account's Notifications row: never asked counts as Off. */
export const pushLabel = (status: PushStatus) => (status === 'on' ? 'On' : 'Off');

/** The inbox item a push names (`data.id`), or null when its data has none. */
export function pushId(data: unknown): string | null {
  const id = data && typeof data === 'object' ? (data as { id?: unknown }).id : undefined;
  return typeof id === 'string' && id ? id : null;
}
