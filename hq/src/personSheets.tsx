// The reason sheets on a person (UserSuspend3, and the same sheet for Lift, Give access and Lift bar from rooms): each
// sends Galaxy's body and answers the API's own refusal. Who sees which is people.ts actionsOn; the screen gates them.
import type { ApiError, StaffRole } from '@orbit/contract';
import { color } from '@orbit/mobile/theme';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions } from 'react-native';

import { Chips, Tick } from './edit';
import { Group, Line } from './lines';
import { ENDS, endsLine, grantBody, roleLine, suspendSend, suspendUntil } from './people';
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

/** Give access: tick any of the roles GET /galaxy/staff/roles offered (null while it's read, or when it failed:
 * `failed`), and a reason. */
export function GiveSheet({ id, name, roles, failed, open, onClose, onDone }: Props & { roles: StaffRole[] | null; failed: boolean }) {
  const { height } = useWindowDimensions();
  const [ticked, setTicked] = useState<string[]>([]);
  const offered = roles ?? [];
  const flip = (r: string) => setTicked((t) => (t.includes(r) ? t.filter((x) => x !== r) : [...t, r]));
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title={`Give ${name} access`}
      line={roles || !failed ? 'Everyone with Staff sees this.' : 'Couldn’t load the roles.'}
      placeholder="Reason"
      confirm="Give access"
      ready={!!grantBody(id, ticked, offered, '')}
      onConfirm={async (reason) => {
        const body = grantBody(id, ticked, offered, reason);
        if (!body) return { error: 'invalid', message: 'Pick at least one role.' };
        const e = await sent('/galaxy/staff/grants', body);
        if (!e) {
          setTicked([]);
          onDone();
        }
        return e;
      }}
    >
      {!roles && !failed && <ActivityIndicator color={color.secondary} />}
      {offered.length > 0 && (
        <ScrollView style={{ maxHeight: height * 0.4 }}>
          <Group style={{ marginHorizontal: 0 }}>
            {offered.map((r) => {
              const l = roleLine(r);
              const on = ticked.includes(r.id);
              return <Line key={l.key} label={l.label} sub={l.sub} lead={<Tick on={on} />} onPress={() => flip(r.id)} checked={on} chevron={false} />;
            })}
          </Group>
        </ScrollView>
      )}
    </ReasonSheet>
  );
}
