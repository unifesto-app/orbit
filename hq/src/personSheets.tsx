// The reason sheets on a person (UserSuspend3, and the same sheet for Lift and Lift bar from rooms): each
// sends Galaxy's body and answers the API's own refusal. Who sees which is people.ts actionsOn; the screen gates them.
import type { ApiError } from '@orbit/contract';
import { useEffect, useState } from 'react';

import { Chips } from './edit';
import { ENDS, endsLine, suspendSend, suspendUntil } from './people';
import { api } from './session';
import { ReasonSheet, SheetLine } from './sheet';

const REASON = 'Reason · kept in their history';
const sent = async (path: string, body: unknown): Promise<ApiError | null> => {
  const r = await api.authed('POST', path, body);
  return r.ok ? null : r.error;
};

type Props = { id: string; name: string; open: boolean; onClose: () => void; onDone: () => void };

/** Suspend: 3, 7 or 30 days (to the end of that India day) or no end, and a reason. */
export function SuspendSheet({ id, name, open, onClose, onDone }: Props) {
  const [end, setEnd] = useState<string>(ENDS[0].key);
  const [at, setAt] = useState(Date.now); // when the end shown was worked out: on opening and on each chip
  useEffect(() => {
    if (open) setAt(Date.now());
  }, [open]);
  const days = ENDS.find((e) => e.key === end)!.days;
  const shown = suspendUntil(days, at);
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title={`Suspend ${name}`}
      line="They can’t sign in or book until it ends."
      placeholder={REASON}
      confirm="Suspend"
      bad
      onConfirm={async (reason) => {
        // Worked out again at the tap: past India's midnight the shown end is stale, so it's shown anew, not sent.
        const now = Date.now();
        const send = suspendSend(days, shown, now);
        if ('refuse' in send) {
          setAt(now);
          return { error: 'dayChanged', message: send.refuse };
        }
        const e = await sent(`/galaxy/people/${encodeURIComponent(id)}/suspend`, { reason, until: send.until });
        if (!e) onDone();
        return e;
      }}
    >
      <Chips
        options={ENDS}
        value={end}
        onChange={(k) => {
          setEnd(k);
          setAt(Date.now());
        }}
        wrap
        spoken="Ends"
      />
      <SheetLine>{endsLine(shown)}</SheetLine>
    </ReasonSheet>
  );
}

/** Lift a suspension. */
export function LiftSheet({ id, open, onClose, onDone }: Omit<Props, 'name'>) {
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title="Lift suspension"
      placeholder={REASON}
      confirm="Lift suspension"
      onConfirm={async (reason) => {
        const e = await sent(`/galaxy/people/${encodeURIComponent(id)}/lift`, { reason });
        if (!e) onDone();
        return e;
      }}
    />
  );
}

/** Lift a bar from rooms (holders of Rooms). */
export function UnbarSheet({ id, open, onClose, onDone }: Omit<Props, 'name'>) {
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title="Lift bar from rooms"
      line="Staff see this."
      placeholder={REASON}
      confirm="Lift bar"
      onConfirm={async (reason) => {
        const e = await sent(`/galaxy/rooms/unbar/${encodeURIComponent(id)}`, { reason });
        if (!e) onDone();
        return e;
      }}
    />
  );
}
