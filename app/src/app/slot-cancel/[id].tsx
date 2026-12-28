// Cancel a slot you booked (APP42; board A10), over its ticket (src/app/slot-ticket/[id].tsx): the refund sheet's sum
// (src/app/refund/[id].tsx), but nobody has to say yes, so it's done at once. Read fresh as it opens, never the phone's
// copy: what comes back, or the venue's cut-off, may have changed. The API has the last word, in its own words.
import { formatPrice, type SlotTicket } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pill, SignInNote } from '../../account/kit';
import { FactCard, MoneyLine } from '../../fact';
import { useLoad } from '../../load';
import { showNote } from '../../note';
import { Failed, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, real, slotsChanged, useSession } from '../../session';
import { afterCancel, cancelSum, cantCancel, slotCan, slotLabel, slotOn, slotsApi } from '../../slots';
import { color, figures, font, space } from '../../theme';

const TITLE = 'Cancel this booking?';

export default function SlotCancel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession()?.me.id;
  const page = useLoad(me && real(id) ? `slot-cancel|${me}|${id}` : null, () => slotsApi(api).one(id));
  if (!me)
    return (
      <Sheet title={TITLE} full>
        <SignInNote>Sign in to cancel this booking.</SignInNote>
      </Sheet>
    );
  if (page.data) return <Ask s={page.data} />;
  return !real(id) || page.status === 404 ? <NotFound what="booking" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
}

function Ask({ s }: { s: SlotTicket }) {
  const [now] = useState(Date.now); // as the sheet opened, so it never turns into the other under a tap
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  // Closed by its X or a swipe while the cancel was out: its answer mustn't close the page under it as well.
  const open = useRef(true);
  const sent = useRef(false); // one cancel, even from a second tap in the same frame
  const can = slotCan(s, now);
  const sum = cancelSum(s);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  // Cancelled already, as when an earlier answer was lost on the way: the page under this shows it too.
  useEffect(() => {
    if (!slotOn(s)) slotsChanged(s);
  }, [s]);

  const send = async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const slots = slotsApi(api);
    const r = await slots.cancel(s.venue.id, s.id);
    // Read again either way: it may have gone through with its answer lost on the way.
    const next = afterCancel(s, r, await slots.one(s.id));
    if ('slot' in next) {
      slotsChanged(next.slot);
      if (open.current) router.back();
      showNote({ text: next.note });
      return;
    }
    setBusy(false);
    sent.current = false;
    setSaid(next.say);
    AccessibilityInfo.announceForAccessibility(next.say);
  };

  return (
    <Sheet title={TITLE} note={<>{s.venue.name} · <Text style={styles.num}>{slotLabel(s, now)}</Text></>} full>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {!can ? (
          <SheetSays text={cantCancel(s, now)} />
        ) : sum ? (
          <FactCard flush>
            <MoneyLine label="You paid" amount={formatPrice(sum.paid)} />
            {sum.fee > 0 && <MoneyLine label="Booking fee" sub="Not refunded" amount={`−${formatPrice(sum.fee)}`} muted />}
            {sum.before > 0 && <MoneyLine label="Refunded already" amount={`−${formatPrice(sum.before)}`} muted />}
            <MoneyLine label="Comes back to you" sub="To how you paid" amount={formatPrice(sum.back)} big />
          </FactCard>
        ) : (
          <Text style={styles.text}>Your slot goes back to the venue at once.</Text>
        )}
        {said && <SheetSays text={said} />}
        <View style={styles.pair}>
          <View style={styles.half}>
            <Pill label={can ? 'Keep it' : 'Close'} size="wide" disabled={busy} onPress={() => router.back()} />
          </View>
          {can && (
            <View style={styles.half}>
              <Pill label={busy ? 'Cancelling…' : 'Cancel booking'} size="wide" disabled={busy} onPress={() => void send()} />
            </View>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  num: { ...figures },
  list: { gap: space.big },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  pair: { flexDirection: 'row', gap: space.small, marginHorizontal: -20, paddingHorizontal: 20 },
  half: { flex: 1, marginHorizontal: -20 }, // a wide pill brings the page's margins
});
