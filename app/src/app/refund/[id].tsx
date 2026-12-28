// Ask for a refund (Booking doc, After booking; owner, 24 Dec 2026), from a paid ticket's page (src/app/ticket/[id].tsx):
// the sum in full, so the booking fee staying behind is plain before asking, who answers, and why (the API needs a
// reason, and whoever answers reads it). One ask a ticket. A full modal with room for the keyboard, as Report's. The
// amounts are the API's own (Ticket.paid); from an API before it, words without amounts.
// When the host moved the date or place (EVENT17, Ticket.changeRefund), the same sheet gives everything back instead, fee
// included: nobody to decide, no reason to give, and the ticket is cancelled at once.
import { AskRefund, formatPrice, type Ticket } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Field, Pill, SignInNote } from '../../account/kit';
import { FactCard, MoneyLine } from '../../fact';
import { useLoad } from '../../load';
import { showNote } from '../../note';
import { Failed, Figures, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, ticketsChanged, useSession } from '../../session';
import { indiaWhen } from '../../status';
import { color, font, space } from '../../theme';
import { admits, afterFullRefund, friendsLose, refundSum, ticketCan, ticketsApi, whoDecides } from '../../tickets';

export default function Refund() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession()?.me.id;
  // Read fresh, never the phone's copy: what comes back may have changed since.
  const page = useLoad(me ? `refund|${me}|${id}` : null, () => ticketsApi(api).one(id));
  if (!me)
    return (
      <Sheet title="Ask for a refund?" full>
        <SignInNote>Sign in to ask for a refund.</SignInNote>
      </Sheet>
    );
  if (page.data) return <Read t={page.data} />;
  return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
}

// Which refund it is, decided once as the sheet opens, so it never turns into the other under a tap.
function Read({ t }: { t: Ticket }) {
  const [full] = useState(() => ticketCan(t, Date.now()).full);
  // Cancelled or asked already, as when an earlier answer was lost on the way: the page under this shows it too.
  useEffect(() => {
    if (t.status !== 'confirmed' || t.refundAsk) ticketsChanged(t);
  }, [t]);
  return full && t.changeRefund ? <Full t={t} back={t.changeRefund.amountPaise} /> : <Ask t={t} />;
}

// Closed by its X or a swipe while a request was out: its answer mustn't close the page under it as well.
function useOpen() {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return open;
}

function Full({ t, back }: { t: Ticket; back: number }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  const open = useOpen();
  const sent = useRef(false); // one refund, even from a second tap in the same frame
  const before = t.paid ? t.paid.amountPaise - back : 0;

  const send = async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const tickets = ticketsApi(api);
    const r = await tickets.changeRefund(t.id);
    // Read again either way: the refund may have gone through with its answer lost on the way.
    const next = afterFullRefund(t, r, await tickets.one(t.id), Date.now());
    if ('ticket' in next) {
      ticketsChanged(next.ticket);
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
    <Sheet title="Get a full refund?" note={`${t.event.title} · ${indiaWhen(t.event.startsAt)}`} full>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        <FactCard flush>
          {t.paid && <MoneyLine label="You paid" sub={t.paid.feePaise > 0 ? 'Booking fee included' : undefined} amount={formatPrice(t.paid.amountPaise)} />}
          {before > 0 && <MoneyLine label="Refunded already" amount={`−${formatPrice(before)}`} muted />}
          <MoneyLine label="Comes back to you" sub="To how you paid" amount={formatPrice(back)} big={!!t.paid} />
        </FactCard>
        <Text style={styles.text}>
          <Figures text={`The date or place changed, so nobody has to approve it. Your ${admits(t) === 1 ? 'ticket is' : `${t.quantity} tickets are`} cancelled at once, and that can’t be undone.${friendsLose(t) ? ` ${friendsLose(t)}` : ''}`} />
        </Text>
        {said && <SheetSays text={said} />}
        <View style={styles.pair}>
          <View style={styles.half}>
            <Pill label={admits(t) === 1 ? 'Keep my ticket' : 'Keep my tickets'} size="wide" disabled={busy} onPress={() => router.back()} />
          </View>
          <View style={styles.half}>
            <Pill label={busy ? 'Refunding…' : 'Get my refund'} size="wide" disabled={busy} onPress={() => void send()} />
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function Ask({ t }: { t: Ticket }) {
  const [now] = useState(Date.now);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  const open = useOpen();
  const sent = useRef(false); // one ask, even from a second tap in the same frame
  const sum = refundSum(t);
  const ok = AskRefund.safeParse({ reason }).success;
  const can = ticketCan(t, now).refund;

  const say = (text: string) => {
    setSaid(text);
    AccessibilityInfo.announceForAccessibility(text);
  };
  const send = async () => {
    if (sent.current) return;
    if (!ok) return say('Say why first, in a few words.');
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const r = await ticketsApi(api).askRefund(t.id, reason.trim());
    setBusy(false);
    if (r.ok) {
      ticketsChanged({ ...t, refundAsk: r.data });
      if (open.current) router.back();
      showNote({ text: 'Asked. You’ll hear when it’s answered.' });
      return;
    }
    sent.current = false;
    say(r.error.message);
  };

  return (
    <Sheet title="Ask for a refund?" note={`${t.event.title} · ${t.ticketType.name}`} full>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.list}>
        {!can ? (
          <SheetSays text={t.status !== 'confirmed' ? 'This ticket is cancelled.' : t.refundAsk ? 'You’ve already asked for a refund on this ticket.' : 'A refund can’t be asked for on this ticket now.'} />
        ) : (
          <>
            {sum ? (
              <FactCard flush>
                <MoneyLine label="You paid" amount={formatPrice(sum.paid)} />
                {sum.fee > 0 && <MoneyLine label="Booking fee" sub="Not refunded" amount={`−${formatPrice(sum.fee)}`} muted />}
                {sum.before > 0 && <MoneyLine label="Refunded already" amount={`−${formatPrice(sum.before)}`} muted />}
                <MoneyLine label="Comes back to you" sub="To how you paid" amount={formatPrice(sum.back)} big />
              </FactCard>
            ) : (
              <Text style={styles.text}>The ticket price comes back to how you paid, less any booking fee in it.</Text>
            )}
            <Text style={styles.text}>
              <Figures text={whoDecides(t.event.host.name, t.event.startsAt, now)} />
            </Text>
            {!!friendsLose(t) && <Text style={styles.text}>If it’s approved, your ticket is cancelled. {friendsLose(t)}</Text>}
            <Field label="Why? They’ll read this." value={reason} onChangeText={setReason} multiline maxLength={500} autoCapitalize="sentences" />
          </>
        )}
        {said && <SheetSays text={said} />}
        <View style={styles.pair}>
          <View style={styles.half}>
            <Pill label="Not now" size="wide" disabled={busy} onPress={() => router.back()} />
          </View>
          {can && (
            <View style={styles.half}>
              <Pill label={busy ? 'Asking…' : 'Ask for a refund'} size="wide" disabled={busy} onPress={() => void send()} />
            </View>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.big },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  pair: { flexDirection: 'row', gap: space.small, marginHorizontal: -20, paddingHorizontal: 20 },
  half: { flex: 1, marginHorizontal: -20 }, // a wide pill brings the page's margins
});
