// Orbit's host agreement (Play Partner canvas, page "New look", NewAgreement and NewAgreementWrong, approved 23 Dec 2026;
// plan NB28 PLAY9b; Galaxy staff plan, PR 9), in both host apps for a host's Admins: read it; the owner signs it with
// their typed full name and a code on WhatsApp, in two taps. Payouts wait till they do (the API's agreementNeeded),
// nothing else. GET /hosts/:id/agreement, then the owner's paper at POST /me/papers/:id/code and POST /me/papers/:id.
// A code the API refused stays, with Orbit's line in amber, and Sign waits till it's changed or a new one comes (src/
// money.ts's canSign). Asked again too soon after a code went, the Code field opens anyway, for the one on WhatsApp.
// AgreementBanner opens it from Event Partner's Money and Play Partner's Venue while the host isn't current.
// ponytail: no PDF download here; the owner gets their signed copy in Galaxy's My papers, staff on the host's page.
// ponytail: the body shows as Orbit wrote it, plain text; the board's clause headings wait on a way to mark them.
import type { HostAgreement } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Figures, Header, layout, PagePill, Section, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ARM_FOR, tapCancel } from '../launch/cancel';
import { Card, Row } from '../launch/ui';
import { canSign, refusedAfter } from '../money';
import { api } from '../session';
import { dayLabel } from '../station/day';
import { Line, LineInput, Lines } from './request';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const load = (hostId: string) => api.authed<HostAgreement>('GET', `/hosts/${hostId}/agreement`);

/** A line on Money and Host while the host's owner hasn't signed: payouts wait for it. Read again on each view. */
export function AgreementBanner({ hostId }: { hostId: string }) {
  const a = useLoad<HostAgreement>(`agreement|${hostId}`, () => load(hostId));
  const seen = useRef(false);
  const { reload } = a;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) reload(); // back from signing
      seen.current = true;
    }, [reload]),
  );
  if (!a.data || a.data.current) return null;
  return (
    <Card style={st.banner}>
      <Row
        label={a.data.owner ? 'Sign Orbit’s host agreement' : 'Orbit’s host agreement'}
        note={a.data.owner ? 'Payouts wait until you sign it' : 'Payouts wait until the owner signs it'}
        onPress={() => router.push({ pathname: '/agreement', params: { hostId } })}
      />
    </Card>
  );
}

export default function Agreement() {
  const { hostId } = useLocalSearchParams<{ hostId: string }>();
  const insets = useSafeAreaInsets();
  const a = useLoad<HostAgreement>(hostId ? `agreement|${hostId}` : null, () => load(hostId));
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [refused, setRefused] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null); // the masked phone; '' once a code went, phone unknown
  const [said, setSaid] = useState<{ text: string; amber: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState(false); // till the read after it lands, so Sign can't go twice
  // Sign's first tap arms; the rest of a double tap does nothing, a second tap after it and within ARM_FOR signs.
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    if (armedAt === null) return;
    const t = setTimeout(() => setArmedAt(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armedAt]);
  const d = a.data;
  const paper = d?.paper;
  // A new paper (a newer version, or one staff sent) starts afresh: no code sent for it yet. Set while rendering, as
  // @orbit/mobile/load does for its key.
  const [shown, setShown] = useState(paper?.id);
  if (shown !== paper?.id) {
    setShown(paper?.id);
    setSentTo(null);
    setCode('');
    setRefused(null);
    setSigned(false);
    setArmedAt(null);
  }

  // Signed: read again, and the signed version shows.
  const done = () => {
    setSigned(true);
    a.reload();
  };
  // One request at a time; what went wrong shows in Orbit's line, amber. Signed meanwhile counts as signed; a paper that
  // changed or went (a newer version, withdrawn) is read again.
  async function run<T>(go: () => Promise<Result<T>>) {
    if (sending.current) return null;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const r = await go();
    sending.current = false;
    setBusy(false);
    if (r.ok) return r;
    if (r.error.error === 'signed') done();
    else if (r.status === 404 || r.error.error === 'newer' || r.error.error === 'notOpen') {
      setSentTo(null);
      setCode('');
      setSaid({ text: 'The agreement changed meanwhile, so here it is again. Read it, then sign.', amber: false });
      a.reload();
    } else setSaid({ text: r.status === 0 ? 'Can’t reach Orbit. Try again.' : r.error.message, amber: true });
    return r;
  }
  const send = async () => {
    const first = sentTo === null;
    const r = await run(() => api.authed<{ phone: string }>('POST', `/me/papers/${paper!.id}/code`));
    if (!r) return;
    if (r.ok) {
      setSentTo(r.data.phone);
      setCode('');
      setRefused(null);
    } else if (first && r.error.error === 'tooSoon') {
      setSentTo(''); // a code went moments ago (an answer lost on the way): let it be typed
      setSaid(null);
    }
  };
  const sign = async () => {
    if (sending.current || signed) return;
    const t = tapCancel(armedAt, Date.now());
    setArmedAt(t.armedAt);
    if (!t.fire) return;
    const r = await run(() => api.authed('POST', `/me/papers/${paper!.id}`, { name: name.trim(), code }));
    if (r?.ok) done();
    else if (r && !r.ok) setRefused((x) => refusedAfter(r.error.error, code, x));
  };

  const mine = !!paper && d!.owner;
  const nameOk = name.trim().length >= 2;
  const got = sentTo !== null; // a code was sent: the Code field and Sign
  const value = (text: string) => (
    <Text style={st.value}>
      <Figures>{text}</Figures>
    </Text>
  );
  let page;
  if (!d)
    page = a.error ? (
      a.status === 0 ? (
        <OrbitSays text="Can’t reach Orbit." answers={[{ label: 'Try again', onPress: a.reload }]} />
      ) : (
        <Failed title="Couldn’t load the agreement" line={a.error.message} onRetry={a.reload} />
      )
    ) : (
      <Loading label="Loading the agreement" style={st.loading}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} width={i % 2 ? '70%' : '100%'} height={16} />
        ))}
      </Loading>
    );
  else if (signed || (!paper && d.signed))
    page = (
      <>
        <Lines closed top>
          <Line label="Version">{value(String(paper?.version ?? d.signed!.version))}</Line>
          {!paper && d.signed && <Line label="Signed">{value(dayLabel(Date.parse(d.signed.signedAt)))}</Line>}
        </Lines>
        <OrbitSays text="Signed. Payouts are open." top={16} />
        <View style={st.button}>
          <Wide label="Done" onPress={back} />
        </View>
      </>
    );
  else if (!paper) page = <OrbitSays text="Orbit has no host agreement for you to sign yet." />;
  else
    page = (
      <>
        <Text style={st.body} selectable>
          {paper.body}
        </Text>
        {mine && <Section title="Sign" />}
        <Lines closed top={!mine}>
          <Line label="Version">{value(String(paper.version))}</Line>
          {mine && paper.host && (
            <Line label="Signing as">
              <Text style={st.value}>{`Owner, ${paper.host.name}`}</Text>
            </Line>
          )}
          {mine && (
            <LineInput
              label="Your full name"
              placeholder="As your signature"
              value={name}
              onChangeText={(t) => {
                setName(t);
                setSaid(null);
                setArmedAt(null);
              }}
              autoCapitalize="words"
              autoCorrect={false}
              autoComplete="name"
              maxLength={120}
            />
          )}
          {mine && got && (
            <LineInput
              label="Code"
              placeholder="6 digits"
              value={code}
              onChangeText={(t) => {
                setCode(t.replace(/\D/g, ''));
                setSaid(null);
                setArmedAt(null);
              }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              autoFocus
            />
          )}
        </Lines>
        <OrbitSays
          top={16}
          text={said?.text ?? (!mine ? 'Only the host’s owner signs it. Payouts wait till they do.' : got ? (sentTo ? `Sent on WhatsApp to ${sentTo}.` : 'Sent on WhatsApp.') : 'You sign with your typed name and a code on WhatsApp.')}
          amber={said?.amber}
        />
        {mine && got && (
          <View style={st.resend}>
            <PagePill label="Send a new code" onPress={() => void send()} />
          </View>
        )}
        {mine && (
          <View style={st.button}>
            {got ? (
              <Wide
                label={busy ? 'Signing…' : armedAt !== null ? 'Sign? Tap again' : 'Sign'}
                disabled={busy || !canSign(name, code, refused)}
                onPress={() => void sign()}
              />
            ) : (
              <Wide label={busy ? 'Sending…' : 'Get the code'} disabled={busy || !nameOk} onPress={() => void send()} />
            )}
          </View>
        )}
      </>
    );

  return (
    <KeyboardAvoidingView style={st.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ marginTop: insets.top + 14 }}>
        <Header title="Host agreement" onBack={back} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 34) }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {page}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  banner: { marginTop: space.big },
  page: { flex: 1, backgroundColor: color.ground },
  loading: { marginTop: layout.block, marginHorizontal: layout.side, gap: 12 },
  body: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  value: { flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  resend: { marginTop: 12, flexDirection: 'row', justifyContent: 'center' },
  button: { marginTop: space.big, marginHorizontal: layout.side },
});
