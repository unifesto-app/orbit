// A paper of the staff invite (HQ build plan PR 21; Galaxy's /papers), in (in)/ so an account without staff access
// reaches it: read it, then sign with a typed name and a code on WhatsApp (GET /me/papers/:id, POST /me/papers/:id/code,
// POST /me/papers/:id). Event Partner's agreement.tsx, in HQ's look: one request at a time; signed meanwhile (a retry
// after a lost answer) counts as signed; a paper that changed or went goes back to the invite (onboarding.ts's afterFail). The
// code waits for a tap on Sign, never goes on the sixth digit: signing is deliberate. Signed, it goes back to the
// invite, whose re-read on focus shows the progress. A late answer for a screen already left (swiped back, locked)
// navigates nowhere. Where a paper's code went is kept for the app's life, so locking while reading WhatsApp, or Back
// and in again, comes back to the code fields instead of a Send code the API refuses as too soon.
// A signed paper's PDF (GET /me/papers/:id/pdf) opens in the share sheet through files.ts openFile.
import type { Paper } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { CodeCells, Input, Figures, Header, Pill, Section, Wide, layout, styles as ui } from '@orbit/mobile/parts';
import { showPhone } from '@orbit/mobile/signin';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openFile } from '../../../files';
import { afterFail, isPaperId, shortDay } from '../../../onboarding';
import { api, refreshMe, useSession } from '../../../session';
import { paperSigned } from '../../../widgets/widgets';
import { clock, secondsLeft } from '../../../signinSteps';
import { PAPER_FILE, paperPdf } from '../../../staff';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Sent = { phone: string; until: number; at: number }; // where the code went, when Resend opens, when it went
const sentFor = new Map<string, Sent>(); // by paper id
const CODE_LIFE = 10 * 60_000; // the API's CODE_TTL: an older code is spent, so its fields don't come back
const sentTo = (id: string) => {
  const s = sentFor.get(id);
  return s && Date.now() - s.at < CODE_LIFE ? s : null;
};
const GONE = 'That paper isn’t for this account, or has gone.';

export default function PaperScreen() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isPaperId(id); // a deep link may carry anything: only a paper id goes into the path
  const paper = useLoad<Paper>(ok ? `paper|${id}` : null, () => api.authed<Paper>('GET', `/me/papers/${id}`));
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSentNow] = useState<Sent | null>(() => sentTo(id));
  const setSent = (to: Sent | null) => {
    if (to) sentFor.set(id, to);
    else sentFor.delete(id);
    setSentNow(to);
  };
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false); // signed: Sign can't go twice
  const working = useRef(false); // `busy`, read at once
  const live = useRef(true); // still on screen: a late answer navigates only from here
  useEffect(() => {
    live.current = true; // again after a StrictMode re-run
    return () => {
      live.current = false;
    };
  }, []);
  const [pdf, setPdf] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  // Another paper starts afresh, with its own code if one went. Set while rendering, as @orbit/mobile/load does for its key.
  const [shown, setShown] = useState(id);
  if (shown !== id) {
    setShown(id);
    setSentNow(sentTo(id));
    setName('');
    setCode('');
    setSaid(null);
    setDone(false);
    setPdf({ busy: false, error: null });
  }
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!sent) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sent]);
  const opening = useRef(false);
  const idNow = useRef(id);
  idNow.current = id;
  const download = async () => {
    if (opening.current) return;
    opening.current = true;
    const at = id; // another paper by the time it opens: its state was reset, leave it
    setPdf({ busy: true, error: null });
    const r = await openFile(paperPdf(at), PAPER_FILE);
    opening.current = false;
    if (idNow.current === at) setPdf({ busy: false, error: r.ok ? null : r.error.message });
  };
  const say = (text: string) => {
    setSaid(text);
    AccessibilityInfo.announceForAccessibility(text); // iOS has no live regions
  };

  // Signed (or signed already): the account may now be staff, so read it, and go back to the invite.
  const finish = () => {
    sentFor.delete(id);
    setDone(true);
    paperSigned(); // the widgets' count
    void refreshMe();
    if (live.current) back();
  };
  async function run<T>(go: () => Promise<Result<T>>): Promise<T | null> {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setSaid(null);
    const r = await go();
    working.current = false;
    setBusy(false);
    if (r.ok) return r.data;
    const next = afterFail(r);
    if (next.do === 'signed') finish();
    else if (next.do === 'back') {
      setSent(null);
      AccessibilityInfo.announceForAccessibility('This paper changed or was withdrawn. Here’s your invite again.');
      if (live.current) back();
    } else {
      if (next.do === 'retry') setCode('');
      say(next.say);
    }
    return null;
  }
  const send = async () => {
    const r = await run(() => api.authed<{ retryIn: number; phone: string }>('POST', `/me/papers/${id}/code`));
    if (!r) return;
    setCode('');
    setNow(Date.now());
    setSent({ phone: r.phone, until: Date.now() + r.retryIn * 1000, at: Date.now() });
  };
  const sign = async () => {
    if (await run(() => api.authed<Paper>('POST', `/me/papers/${id}`, { name: name.trim(), code }))) finish();
  };

  const p = paper.data;
  if (!me || (paper.loading && !p)) return <View style={ui.page} />; // no answer yet
  const top = { paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block };
  if (!p)
    return (
      <View style={[ui.page, top]}>
        <Header title="" onBack={back} />
        <Text style={ui.note}>{ok && paper.status !== 404 ? paper.error?.message : GONE}</Text>
        {ok && paper.status !== 404 && (
          <View style={ui.out}>
            <Pill label="Try again" onPress={paper.reload} />
          </View>
        )}
      </View>
    );
  const left = sent ? secondsLeft(sent.until, now) : 0;
  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={top} keyboardShouldPersistTaps="handled">
        <Header title={p.title} onBack={back} backDisabled={busy} />
        <Text style={s.body} selectable>
          {p.body}
        </Text>
        <Text style={s.meta}>
          {'Version '}
          <Text style={figures}>{p.version}</Text>
          {`${p.host ? ` · for ${p.host.name}` : ''} · Sent `}
          <Text style={figures}>{shortDay(p.requestedAt)}</Text>
        </Text>
        {p.signedAt ? (
          <>
            <Section title="Signed" />
            <Text style={s.text}>
              {'Signed '}
              <Text style={figures}>{shortDay(p.signedAt)}</Text>
              {` as ${p.typedName}`}
            </Text>
            <View style={s.pdf}>
              <Pill label={pdf.busy ? 'Opening…' : 'Download PDF'} onPress={pdf.busy ? undefined : () => void download()} />
            </View>
            {pdf.error && <Text style={s.error}>{pdf.error}</Text>}
          </>
        ) : (
          <>
            <Section title="Sign" />
            {!sent ? (
              <>
                <Text style={s.text}>{`We send a 6-digit code on WhatsApp to ${me.phone ? showPhone(me.phone) : 'the number on your account'}. Your name and the code sign version ${p.version} as shown above.`}</Text>
                {said && <Text style={s.error}>{said}</Text>}
                <View style={s.button}>
                  <Wide label={busy ? 'Sending…' : 'Send code'} disabled={busy} onPress={() => void send()} />
                </View>
              </>
            ) : (
              <View style={s.side}>
                {/* The signer types their own name: nothing is filled in for them. */}
                <Input
                  accessibilityLabel="Your full name"
                  placeholder="Your full name"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  autoCorrect={false}
                  maxLength={120}
                />
                <View style={s.cells}>
                  <CodeCells value={code} onChange={setCode} autoFocus />
                </View>
                <Text style={s.sent}>
                  <Figures>{`Sent on WhatsApp to ${sent.phone}`}</Figures>
                </Text>
                <Text style={s.fine}>{`Typing your name and the code signs version ${p.version} as shown above. Your phone number, network address, device and the time are kept with it.`}</Text>
                {said && <Text style={s.errorIn}>{said}</Text>}
                <View style={s.gapBig}>
                  <Wide label={busy ? 'Signing…' : 'Sign'} disabled={busy || done || code.length !== 6 || name.trim().length < 2} onPress={() => void sign()} />
                </View>
                <View style={s.resend}>
                  <Pill label={left > 0 ? `Resend in ${clock(left)}` : 'Resend the code'} onPress={left > 0 || busy ? undefined : () => void send()} />
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  side: { marginHorizontal: layout.side },
  body: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 24, color: color.text },
  meta: { marginTop: layout.heading, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  text: { marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  cells: { marginTop: space.small },
  sent: { marginTop: layout.heading, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  fine: { marginTop: layout.heading, fontFamily: font.text, fontSize: 12, lineHeight: 17, color: color.secondary },
  errorIn: { marginTop: 12, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.text }, // as Sign in's
  error: { marginTop: 12, marginHorizontal: layout.side, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.text },
  gapBig: { marginTop: layout.block },
  button: { marginTop: layout.block, marginHorizontal: layout.side },
  pdf: { marginTop: layout.heading, marginHorizontal: layout.side, flexDirection: 'row' },
  resend: { marginTop: layout.heading, flexDirection: 'row', justifyContent: 'center' },
});
