// Ask for a payout (Play Partner canvas, page "New look", NewPayout, NewPayoutWait and NewPayoutFailed, approved 23 Dec
// 2026; plan NB28 PLAY9b), from either host app's Money: an event's money (`eventId`, Event Partner), or with none a
// venue's slot money. All that's ready, or a part with Change; two taps send POST /hosts/:id/payouts for exactly the
// amount shown. The API holds the rules (3 days after the end, a verified account, at most what's there, a venue once a
// week, the host agreement signed) and says which one stopped it; while the agreement or the account waits, the sheet
// shows which, with Request off. Orbit transfers it by hand and sends the UTR. Admins only.
import type { HostAgreement, PayoutAsked } from '@orbit/contract';
import { Figures, PagePill, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useFresh, useHostMoney } from '../hostMoney';
import { ARM_FOR, tapCancel } from '../launch/cancel';
import { payoutAsk, rupees } from '../money';
import { api } from '../session';
import { dayLabel, HOUR } from '../station/day';
import { shortDay } from '../station/money';
import { close, Sheet, SheetSays } from '../station/ui';

const WEEK = 7 * 24 * HOUR; // a venue's next ask: from the start of the day a week after this one (the API's)
const bare = (paise: number) => rupees(paise).replace('₹', ''); // "18,240", for the amount field

export default function Payout() {
  const { hostId, eventId, name = '' } = useLocalSearchParams<{ hostId: string; eventId?: string; name?: string }>();
  const money = useHostMoney(hostId);
  const deal = useFresh<HostAgreement>(hostId ? `agreement|${hostId}` : null, () => api.authed<HostAgreement>('GET', `/hosts/${hostId}/agreement`));
  const [typed, setTyped] = useState<string | null>(null); // with Change: the rupees typed
  // Request's first tap arms; the rest of a double tap does nothing, a second tap after it and within ARM_FOR sends.
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; amber: boolean } | null>(null);
  const [unsigned, setUnsigned] = useState(false); // the API said the agreement waits
  const [sent, setSent] = useState<number | null>(null); // what the API made of the ask, in paise
  const sending = useRef(false);
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);
  const m = money.data;
  if (!m || (!deal.data && !deal.error))
    return (
      <Sheet title="Request a payout">
        {money.error ? (
          money.status === 0 ? (
            <SheetSays text="Can’t reach Orbit." answers={[{ label: 'Try again', onPress: money.reload }]} />
          ) : (
            <Failed title="Couldn’t load your money" line={money.error.message} onRetry={money.reload} />
          )
        ) : (
          <Loading label="Loading your money" style={st.loading}>
            <Skeleton width={200} height={44} />
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={52} round />
          </Loading>
        )}
      </Sheet>
    );
  const a = m.account;
  if (!a)
    return (
      <Sheet title="Request a payout">
        <SheetSays text="Add where you get paid first." answers={[{ label: 'Add bank account', onPress: () => router.replace({ pathname: '/bank', params: { hostId, name } }) }]} />
      </Sheet>
    );

  const event = eventId ? m.events.find((e) => e.eventId === eventId) : undefined;
  const available = event ? event.availablePaise : (m.venue?.availablePaise ?? 0);
  const ask = payoutAsk(available, typed);
  const changing = typed !== null && sent === null;
  const venue = !eventId ? m.venue : null;
  const next = venue && `From ${dayLabel(venue.nextAskAt ? Date.parse(venue.nextAskAt) : Date.now() + WEEK)}`;
  const to = `${a.bankName} ••${a.last4}`;
  const d = deal.data;
  const toSign = unsigned || (!!d && !d.current);
  const verified = a.state === 'verified';
  const wait = sent === null && (toSign || !verified);
  const toBank = () => router.replace({ pathname: '/bank', params: { hostId, name, replace: '1' } });

  const send = async () => {
    if (sending.current || wait || !ask.ok) return;
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const r = await api.authed<PayoutAsked>('POST', `/hosts/${hostId}/payouts`, { ...(eventId && { eventId }), amountPaise: ask.amount });
    setBusy(false);
    money.reload(); // the next ask's day, or what changed
    if (r.ok) return setSent(r.data.payouts.reduce((n, p) => n + p.amountPaise, 0)); // asked: `sending` stays set
    sending.current = false;
    if (r.status === 0) setSaid({ text: 'Couldn’t send the request. Try again.', amber: true });
    else if (r.error.error === 'agreementNeeded') {
      setUnsigned(true); // the Host agreement row says it
      deal.reload();
    } else setSaid({ text: r.error.message, amber: false });
  };

  const rows: { label: string; value: ReactNode; note?: string; right?: ReactNode }[] =
    sent !== null
      ? [{ label: 'UTR', value: 'In Payouts, once paid' }, ...(next ? [{ label: 'Next ask', value: <Figures>{next}</Figures> }] : [])]
      : wait
        ? [
            ...(toSign
              ? [{ label: 'Host agreement', value: null, right: <PagePill label={d?.owner ? 'Sign' : 'Read'} onPress={() => router.replace({ pathname: '/agreement', params: { hostId } })} /> }]
              : d?.signed
                ? [{ label: 'Host agreement', value: <Figures>{`Signed ${shortDay(d.signed.signedAt, Date.now())}`}</Figures> }]
                : []),
            {
              label: 'Bank account',
              value: <Figures>{to}</Figures>,
              note: a.state === 'rejected' ? 'Not verified' : verified ? 'Verified' : a.until ? `Checking, by ${dayLabel(Date.parse(a.until))}` : 'Checking',
            },
          ]
        : [
            ...(event ? [{ label: 'Event', value: event.eventTitle }] : []),
            { label: 'To', value: <Figures>{to}</Figures> },
            ...(changing && ask.ok && ask.left > 0 ? [{ label: 'Stays ready', value: <Figures>{rupees(ask.left)}</Figures> }] : []),
            ...(next ? [{ label: 'Next ask', value: <Figures>{next}</Figures> }] : []),
          ];
  const who = d?.owner ? 'you sign' : d ? 'the owner signs' : 'the agreement is signed';
  const says =
    said ??
    (sent !== null
      ? null
      : wait
        ? { text: a.state === 'rejected' ? 'Orbit pays once your bank account is verified.' : toSign ? `Orbit pays once ${who}${verified ? '' : ' and your bank is checked'}.` : 'You can ask once your bank is checked.', amber: false }
        : changing && ask.amount > available
          ? { text: `Ask for up to ${rupees(available)}.`, amber: false }
          : null);

  return (
    <Sheet title={sent !== null ? 'Payout asked' : 'Request a payout'}>
      {changing ? (
        <View style={st.change}>
          <View style={st.field}>
            <Text style={st.rupee}>₹</Text>
            <TextInput
              value={typed}
              onChangeText={(t) => {
                setTyped(t);
                setArmedAt(null);
                setSaid(null);
              }}
              autoFocus
              keyboardType="decimal-pad"
              placeholder={bare(available)}
              placeholderTextColor={stoneAt(0.4)}
              selectionColor={color.accent}
              accessibilityLabel="Amount in rupees"
              style={st.typed}
            />
          </View>
          <Text style={st.under}>
            <Figures>{`Up to ${rupees(available)}`}</Figures>
          </Text>
        </View>
      ) : (
        <View style={st.head}>
          <View style={st.grow}>
            <Text style={st.big}>{rupees(sent ?? ask.amount)}</Text>
            <Text style={st.under}>
              <Figures>{sent !== null ? `On its way to ${to}` : 'All that’s ready'}</Figures>
            </Text>
          </View>
          {sent === null && !wait && (
            <PagePill
              label="Change"
              onPress={() => {
                setTyped(bare(available));
                setArmedAt(null);
                setSaid(null);
              }}
            />
          )}
        </View>
      )}
      <View>
        {rows.map((r) => (
          <View key={r.label} style={[st.row, wait && st.tall]}>
            <Text style={st.label}>{r.label}</Text>
            {r.right ?? (
              <View style={st.end}>
                <Text style={st.value}>{r.value}</Text>
                {r.note && (
                  <Text style={st.note}>
                    <Figures>{r.note}</Figures>
                  </Text>
                )}
              </View>
            )}
          </View>
        ))}
      </View>
      {says && <SheetSays text={says.text} amber={says.amber} answers={wait && a.state === 'rejected' && !said ? [{ label: 'Replace bank account', onPress: toBank }] : undefined} />}
      {sent !== null ? (
        <Wide label="Done" onPress={close} />
      ) : (
        <Wide
          label={busy ? 'Sending…' : armedAt !== null ? `Request ${rupees(ask.amount)}? Tap again` : ask.ok ? `Request ${rupees(ask.amount)}` : 'Request'}
          disabled={wait || !ask.ok || busy}
          onPress={() => void send()}
        />
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  loading: { gap: 12 },
  head: { marginTop: 10, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  grow: { flex: 1, minWidth: 0, gap: 8 },
  big: { ...figures, fontSize: 44, lineHeight: 48, letterSpacing: -1.3, color: color.text },
  under: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  change: { marginTop: 10, gap: 8 },
  field: { height: 64, paddingHorizontal: 20, borderRadius: 32, borderWidth: 1, borderColor: stoneAt(0.24), backgroundColor: stoneAt(0.08), flexDirection: 'row', alignItems: 'center', gap: 4 },
  rupee: { ...figures, fontSize: 32, color: color.text },
  typed: { ...figures, flex: 1, minWidth: 0, height: '100%', padding: 0, fontSize: 32, color: color.text },
  row: { minHeight: 56, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  tall: { minHeight: 64 },
  label: { flexShrink: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  end: { flexShrink: 1, alignItems: 'flex-end', gap: 2 },
  value: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary, textAlign: 'right' },
});
