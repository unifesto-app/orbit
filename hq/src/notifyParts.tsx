// What Notifications' pages (app/(in)/(staff)/notify/) share: the Kinds · Delivery log · Broadcasts chips and the sheet
// a switch opens (Galaxy's Act: a reason, 3 to 500, which everyone with Notifications is emailed). Rules in notify.ts.
import { type ApiError, type Channel, CHANNEL_WORDS, kindName } from '@orbit/contract';
import { router } from 'expo-router';

import { Chips } from './edit';
import { switchBody, switchPath, notifyTabs } from './notify';
import { openPage } from './page';
import { target } from './routes';
import { api, useSession } from './session';
import { ReasonSheet } from './sheet';

/** The tabs across Notifications' pages, for holders of Notifications; nothing for a holder of the log alone. A built
 * tab replaces this page; Broadcasts opens where openPage sends it (the web until HQ43d). */
export function NotifyTabs({ current }: { current: 'kinds' | 'log' | 'broadcasts' }) {
  const tabs = notifyTabs(useSession()?.me.staff ?? null);
  if (!tabs.length) return null;
  const go = (key: string) => {
    const href = tabs.find((t) => t.key === key)?.href;
    if (!href || key === current) return;
    const to = target(href);
    if ('native' in to) router.replace(to.native);
    else openPage(href);
  };
  return <Chips options={tabs} value={current} onChange={go} spoken="Notifications" />;
}

/** A switch to flip: a kind's channel, or kind * for the whole channel; `off` is what it becomes. */
export type Flip = { kind: string; channel: Channel; off: boolean };

/** Switch off or on with a reason (PUT …/switches/:kind/:channel {off, reason}); `onDone` reads the kinds again. */
export function SwitchSheet({ flip, onClose, onDone }: { flip: Flip; onClose: () => void; onDone: () => void }) {
  const all = flip.kind === '*';
  const confirm = flip.off ? 'Switch off' : 'Switch on';
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title={confirm}
      line={all ? `${CHANNEL_WORDS[flip.channel]} · whole channel. Stops every kind on it, Must kinds too, but never HQ staff emails.` : `${kindName(flip.kind)} · ${CHANNEL_WORDS[flip.channel]}`}
      placeholder="Reason · everyone with Notifications sees this"
      confirm={confirm}
      bad={flip.off}
      onConfirm={async (reason): Promise<ApiError | null> => {
        const r = await api.authed('PUT', switchPath(flip.kind, flip.channel), switchBody(flip.off, reason));
        if (!r.ok) return r.error;
        onDone();
        return null;
      }}
    />
  );
}
