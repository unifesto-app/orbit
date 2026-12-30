// Ask for a payout (Play Partner canvas, page "New look", NewPayout, NewPayoutWait and NewPayoutFailed, approved 23 Dec
// 2026; plan NB28 PLAY9b), from either host app's Money: an event's money (`eventId`), or with none a venue's slot money
// or, on an event host, one ask across its ready events (Event Partner canvas Payout, PayoutWait, PayoutFailed; EVENT7):
// after it, how many events it took from. A refusal (4xx) leaves Request on, Orbit's line in amber; an ask that may have
// landed unseen (no answer, a 5xx) leaves it off: src/money.ts askEnd. All that's ready, or a part with Change; two taps send POST /hosts/:id/payouts for exactly the
// amount shown. The API holds the rules (3 days after the end, a verified account, at most what's there, a venue once a
// week, the host agreement signed) and says which one stopped it; while the agreement or the account waits, or the
// Money tab's limits hold (a venue's next ask day, an event's ask still open), Request is off and the sheet says why. An
// ask with no answer is looked for in the money read again, never sent again by itself; every ask carries its key
// (src/money.ts askKey, API33), so one sent again from a sheet opened anew is a repeat if the first landed, and a
// repeat says so instead of On its way. What it shows is
// src/money.ts's payoutView, its amounts always shown (Hide amounts is for the pages, not for what's being asked). Orbit transfers it by hand and sends the UTR. Admins only.
import { type HostAgreement, type HostMoney, isRepeat, type PayoutAsked } from '@orbit/contract';
import { Amount, Figures, PagePill, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useFresh, useHeld, useHostMoney } from '../hostMoney';
import { ARM_FOR, tapCancel } from '../launch/cancel';
import { askEnd, askKey, askSpent, askTarget, dropAskKey, mayHaveLanded, newAsks, payoutView, prefill, rupees, type Says, UNSURE } from '../money';
import { api } from '../session';
import { close, Sheet, SheetSays } from '../station/ui';

export default function Payout() {
  const { hostId, eventId, name = '' } = useLocalSearchParams<{ hostId: string; eventId?: string; name?: string }>();
  const money = useHostMoney(hostId);
  const deal = useFresh<HostAgreement>(hostId ? `agreement|${hostId}` : null, () => api.authed<HostAgreement>('GET', `/hosts/${hostId}/agreement`));
  const { held, reading } = useHeld(hostId);
  const [typed, setTyped] = useState<string | null>(null); // with Change: the rupees typed
  // Request's first tap arms; the rest of a double tap does nothing, a second tap after it and within ARM_FOR sends.
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Says | null>(null);
  const [unsigned, setUnsigned] = useState(false); // the API said the agreement waits
  const [sent, setSent] = useState<number | null>(null); // what the API made of the ask, in paise
  const [from, setFrom] = useState(0); // how many events an ask across events took from
  const [stuck, setStuck] = useState(false); // an ask that may have landed unseen: Request stays off
  const [repeat, setRepeat] = useState(false); // the API answered an ask made earlier with this key
  const sending = useRef(false);
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);
  const m = money.data;
  if (!m || reading || (!deal.data && !deal.error))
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
  // An Admin's ask to be the owner is open (EVENT27): nobody asks till it's settled. Not over an ask just answered.
  if (held?.payouts && sent === null && !stuck)
    return (
      <Sheet title="Request a payout">
        <SheetSays title={held.title} text={held.line} />
        <Wide label="Close" onPress={close} />
      </Sheet>
    );
  const a = m.account;
  if (!a)
    return (
      <Sheet title="Request a payout">
        <SheetSays text="Add where you get paid first." answers={[{ label: 'Add bank account', onPress: () => router.replace({ pathname: '/bank', params: { hostId, name } }) }]} />
      </Sheet>
    );

  const v = payoutView({ m, account: a, eventId, deal: deal.data, unsigned, typed, sent, from, stuck, armed: armedAt !== null, busy, said, repeat, now: Date.now() });
  const toBank = () => router.replace({ pathname: '/bank', params: { hostId, name, replace: '1' } });

  const send = async () => {
    if (sending.current || v.off) return;
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const before = m.payouts.map((p) => p.id);
    const target = askTarget(hostId, eventId, v.ask.amount, v.available);
    const r = await api.authed<PayoutAsked>('POST', `/hosts/${hostId}/payouts`, { ...(eventId && { eventId }), amountPaise: v.ask.amount, key: askKey(target) });
    // No answer, a 5xx, or an answer that didn't read: it may have landed. Read the money again and look for it; never ask again by itself.
    const read = r.ok && Array.isArray(r.data?.payouts); // a 2xx without its payouts is an answer that didn't read
    let made: HostMoney['payouts'] = read ? r.data.payouts : [];
    if (r.ok ? !read : mayHaveLanded(r.status)) {
      const again = await api.authed<HostMoney>('GET', `/hosts/${hostId}/money`);
      made = newAsks(before, again.ok ? again.data.payouts : null, eventId, v.across);
    }
    if (askSpent({ read, made: made.length, error: r.ok ? undefined : r.error.error })) dropAskKey(target);
    setBusy(false);
    money.reload(); // the next ask's day, or what changed
    const end = askEnd(r.ok ? { status: 200, made, across: v.across } : { status: r.status, error: r.error.error, message: r.error.message, made, across: v.across });
    if ('sent' in end) {
      setFrom(end.from);
      setRepeat(read && isRepeat(r.data));
      return setSent(end.sent); // asked: `sending` stays set
    }
    if ('agreement' in end) {
      sending.current = false;
      setUnsigned(true); // the Host agreement row says it
      return deal.reload();
    }
    if (end.stuck) return setStuck(true); // `sending` stays set: this sheet never asks again
    sending.current = false;
    setSaid(end.says);
  };

  return (
    <Sheet title={v.title}>
      {v.changing ? (
        <View style={st.change}>
          <View style={st.field}>
            <Text style={st.rupee}>₹</Text>
            <TextInput
              value={typed ?? ''}
              onChangeText={(t) => {
                setTyped(t);
                setArmedAt(null);
                setSaid(null);
              }}
              autoFocus
              keyboardType="decimal-pad"
              placeholder={prefill(v.available)}
              placeholderTextColor={stoneAt(0.4)}
              selectionColor={color.accent}
              accessibilityLabel="Amount in rupees"
              style={st.typed}
            />
          </View>
          <Text style={st.under}>
            <Figures show>{`Up to ${rupees(v.available)}`}</Figures>
          </Text>
        </View>
      ) : (
        <View style={st.head}>
          <View style={st.grow}>
            <Amount big show style={st.big}>
              {v.big}
            </Amount>
            <Text style={st.under}>
              <Figures show>{v.under}</Figures>
            </Text>
          </View>
          {v.change && (
            <PagePill
              label="Change"
              onPress={() => {
                setTyped(prefill(v.available));
                setArmedAt(null);
                setSaid(null);
              }}
            />
          )}
        </View>
      )}
      <View>
        {v.rows.map((r) => (
          <View key={r.label} style={[st.row, v.wait && st.tall]}>
            <Text style={st.label}>{r.label}</Text>
            {r.sign ? (
              <PagePill label={r.sign} onPress={() => router.replace({ pathname: '/agreement', params: { hostId } })} />
            ) : (
              <View style={st.end}>
                <Text style={st.value}>{r.words ? r.value : <Figures show>{r.value ?? ''}</Figures>}</Text>
                {r.note && (
                  <Text style={st.note}>
                    <Figures show>{r.note}</Figures>
                  </Text>
                )}
              </View>
            )}
          </View>
        ))}
      </View>
      {v.says && <SheetSays text={v.says.text} amber={v.says.amber} answers={v.replace ? [{ label: 'Replace bank account', onPress: toBank }] : undefined} />}
      {sent !== null ? (
        <Wide label="Done" onPress={close} />
      ) : (
        <Wide show label={v.label} disabled={v.disabled} onPress={() => void send()} />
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
