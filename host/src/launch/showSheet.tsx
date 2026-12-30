// A show the host is on, opened from Events (EVENT25; boards ShowsLeave, ShowsRepeat, ShowsStarted, ShowsCancelled). Leave
// takes two taps, the first says what the show's host hears; DELETE /hosts/:id/shows/:eventId, with ?rest=1 for the later
// dates too. 404 is off already (its host took it off): done, as a leave is.
import type { HostShow } from '@orbit/contract';
import { color, font } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, Text, View } from 'react-native';

import { api } from '../session';
import { ARM_WAIT } from './cancel';
import { Chip, EditSheet, Group, OpenRow } from './editSheets';
import { leavePath, showSheet, toldLine } from './shows';

/** `onChanged`: the list is out of date, read it again. */
export function ShowSheet({ hostId, show, onClose, onChanged }: { hostId: string; show: HostShow; onClose: () => void; onChanged: () => void }) {
  const [rest, setRest] = useState(false);
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const { rows, page, offer } = showSheet(show, Date.now());
  const armed = offer === 'leave' && armedAt !== null;
  const pick = (r: boolean) => {
    setRest(r);
    setArmedAt(null);
  };
  // '' keeps the sheet open (EditSheet).
  const leave = async () => {
    if (armedAt === null) {
      setArmedAt(Date.now());
      AccessibilityInfo.announceForAccessibility(`${toldLine(show)} Tap again to leave`);
      return '';
    }
    if (Date.now() - armedAt < ARM_WAIT) return ''; // the rest of a double tap
    setLeaving(true);
    const r = await api.authed<null>('DELETE', leavePath(hostId, show, rest));
    setLeaving(false);
    if (r.ok || r.status === 404) {
      onChanged();
      return null;
    }
    setArmedAt(null);
    if (r.status === 409) onChanged(); // it started or was cancelled since
    return r.error.message;
  };
  const ask = () => {
    router.push('/help');
    return null;
  };
  const word = armed ? 'Tap again to leave' : 'Leave';
  return (
    <EditSheet title={show.title} onClose={onClose} onDone={offer === 'started' ? ask : leave} done={offer === 'started' ? 'Ask Orbit' : offer && word} doing={leaving ? 'Leaving…' : word} busy={leaving}>
      <Group>
        {rows.map((r) => (
          <OpenRow key={r.label} label={r.label} value={r.value} />
        ))}
        {page && <OpenRow label="Event page" onPress={() => void Linking.openURL(page).catch(() => {})} />}
      </Group>
      {offer === 'leave' && show.later > 0 && (
        <View style={s.dates} accessibilityRole="radiogroup" accessibilityLabel="Which dates">
          <Chip label="This date" on={!rest} disabled={leaving} onPress={() => pick(false)} />
          <Chip label={`This and ${show.later} later`} on={rest} disabled={leaving} onPress={() => pick(true)} />
        </View>
      )}
      {armed && <Text style={s.line}>{toldLine(show)}</Text>}
      {offer === 'started' && <Text style={s.line}>It has started, so you can’t leave it now.</Text>}
    </EditSheet>
  );
}

const s = StyleSheet.create({
  dates: { marginTop: 24, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { marginTop: 20, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
});
