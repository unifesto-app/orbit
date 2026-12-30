// A show the host is on, opened from Events (EVENT25; boards ShowsLeave, ShowsRepeat, ShowsStarted, ShowsCancelled). Leave
// takes two taps, the first says what the show's host hears; DELETE /hosts/:id/shows/:eventId, with ?rest=1 for the later
// dates too. The steps are shows.ts's.
import type { HostShow } from '@orbit/contract';
import { color, font } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, Text, View } from 'react-native';

import { api } from '../session';
import { Chip, EditSheet, Group, OpenRow } from './editSheets';
import { leaveAnswer, leavePath, type Leaving, pickDates, showSheet, tapLeave, toldLine } from './shows';

/** `onChanged`: the list is out of date, read it again. */
export function ShowSheet({ hostId, show, onClose, onChanged }: { hostId: string; show: HostShow; onClose: () => void; onChanged: () => void }) {
  const [ask, setAsk] = useState<Leaving>(pickDates(false));
  const [leaving, setLeaving] = useState(false);
  const { rows, page, offer } = showSheet(show, Date.now());
  const armed = offer === 'leave' && ask.armedAt !== null;
  // '' keeps the sheet open (EditSheet).
  const leave = async () => {
    const { next, fire } = tapLeave(ask, Date.now());
    if (!fire) {
      setAsk(next);
      if (!armed) AccessibilityInfo.announceForAccessibility(`${toldLine(show)} Tap again to leave`);
      return '';
    }
    setLeaving(true);
    const { left, reread, say } = leaveAnswer(await api.authed<null>('DELETE', leavePath(hostId, show, ask.rest)));
    setLeaving(false);
    if (reread) onChanged();
    if (left) AccessibilityInfo.announceForAccessibility(`You left ${show.title}.`);
    else setAsk(pickDates(ask.rest));
    return say;
  };
  // The sheet goes first: Help would open under it.
  const help = () => {
    onClose();
    router.push('/help');
    return '';
  };
  const word = armed ? 'Tap again to leave' : 'Leave';
  return (
    <EditSheet title={show.title} onClose={onClose} onDone={offer === 'started' ? help : leave} done={offer === 'started' ? 'Ask Orbit' : offer && word} doing={leaving ? 'Leaving…' : word} busy={leaving}>
      <Group>
        {rows.map((r) => (
          <OpenRow key={r.label} label={r.label} value={r.value} />
        ))}
        {page && <OpenRow label="Event page" onPress={() => void Linking.openURL(page).catch(() => {})} />}
      </Group>
      {offer === 'leave' && show.later > 0 && (
        <View style={s.dates} accessibilityRole="radiogroup" accessibilityLabel="Which dates">
          <Chip label="This date" on={!ask.rest} disabled={leaving} onPress={() => setAsk(pickDates(false))} />
          <Chip label={`This and ${show.later} later`} on={ask.rest} disabled={leaving} onPress={() => setAsk(pickDates(true))} />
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
