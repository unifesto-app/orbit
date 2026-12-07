// Signing in to Orbit HQ: host/src/app/signin.tsx (sign-in take, approved 22 Nov 2026), on the steps in
// signinSteps.ts. Codes only: one field takes a phone number or an email, a 6-digit code comes on WhatsApp or by email,
// and the API says what's next: "Is this you?" for a phone code on a new phone, or signed in. HQ never makes an account,
// so an answer that would start one says HQ is for Orbit's staff instead. The care is host's:
// - one request at a time, read at once, so a code filled in twice is sent once, and Back waits for the answer;
// - a code sent under 30 seconds ago (Back, then the same number) still works, so it goes to the code screen;
// - a step that took too long (its ticket ran out) starts again, with the API's word why;
// - every message is the API's own, under the field, and read out by VoiceOver and TalkBack.
import type { ApiError, AuthStep } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { readContact, sentTo, toOf } from '@orbit/mobile/signin';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Image, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Header, MEDIUM, Pill, Wide, layout, styles as ui } from '../ui';
import { requestCode } from '../proof';
import { api, signIn, thisDevice } from '../session';
import { type Step, clock, initialsOf, secondsLeft, stepAfter } from '../signinSteps';
import { LOCKUP } from '../splash';

const WWW = 'https://heyorbit.in'; // Orbit's terms and privacy pages

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>({ at: 'contact' });
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // the same as `busy`, read at once
  const [error, setError] = useState<string | null>(null);
  const go = (s: Step) => {
    setError(null);
    setStep(s);
  };
  // Said aloud when it appears: iOS has no live regions.
  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  // One request at a time. Its answer moves on; a refusal shows its message, and one that ran out starts again. False
  // when the API said no, null when one was already under way.
  async function run<T>(request: () => Promise<Result<T>>, then: (data: T) => void): Promise<boolean | null> {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setError(null);
    const r = await request();
    working.current = false;
    setBusy(false);
    if (r.ok) {
      then(r.data);
      return true;
    }
    if (r.error.error === 'expired') setStep({ at: 'contact' });
    setError(r.error.message);
    return false;
  }
  const answer = (s: AuthStep) => (s.step === 'signedIn' ? signIn(s) : go(stepAfter(s))); // signed in: the guards take over
  // A code to `to`. One sent there under 30 seconds ago still works, so that goes to the code screen as well.
  const send = (to: string, shown: string) =>
    run(
      async () => {
        const r = await requestCode(to);
        const tooSoon = !r.ok && r.error.error === 'tooSoon' ? (r.error as ApiError).retryIn : undefined;
        return tooSoon !== undefined ? { ok: true as const, data: { retryIn: tooSoon } } : r;
      },
      (d) => go({ at: 'code', to, shown, until: Date.now() + d.retryIn * 1000 }),
    );

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingTop: insets.top + space.small, paddingBottom: step.at === 'contact' ? Math.max(insets.bottom, 42) : insets.bottom + space.big }]}
        keyboardShouldPersistTaps="handled"
      >
        {step.at !== 'contact' && (
          <Header
            title={step.at === 'code' ? 'Enter the code' : step.at === 'confirm' ? 'Is this you?' : 'Finish in the Orbit app'}
            onBack={() => go({ at: 'contact' })}
            backDisabled={busy} // Back waits for the answer to a request under way
          />
        )}
        {step.at === 'contact' ? (
          <Contact
            busy={busy}
            error={error}
            onSend={(text) => {
              const c = readContact(text);
              if (c === 'abroad') return setError('Orbit takes Indian (+91) numbers only.');
              if (!c) return setError('Check the number or email.');
              void send(toOf(c), sentTo(c));
            }}
          />
        ) : step.at === 'code' ? (
          <Code
            key={step.to}
            step={step}
            busy={busy}
            error={error}
            onCode={(code) => run(() => api.call<AuthStep>('POST', '/auth/code/verify', { to: step.to, code, device: thisDevice() }), answer)}
            onResend={() => send(step.to, step.shown)}
          />
        ) : step.at === 'confirm' ? (
          <Confirm step={step} busy={busy} error={error} onYes={() => run(() => api.call<AuthStep>('POST', '/auth/confirm', { ticket: step.ticket, me: true, device: thisDevice() }), answer)} onNo={() => go({ at: 'contact' })} />
        ) : (
          <Elsewhere onAgain={() => go({ at: 'contact' })} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// The API's message, or one of ours, under what it's about.
function Problem({ text }: { text: string | null }) {
  return text ? <Text style={styles.error}>{text}</Text> : null;
}

function Contact({ busy, error, onSend }: { busy: boolean; error: string | null; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const [on, setOn] = useState(false);
  const can = !!text.trim() && !busy;
  return (
    <>
      {/* The splash's lockup, smaller, in the room above the form. */}
      <View style={styles.top}>
        <Image source={LOCKUP} style={styles.lockup} accessibilityLabel="Orbit HQ" />
      </View>
      <View style={styles.side}>
        <Text style={styles.title} accessibilityRole="header">
          Sign in
        </Text>
        <TextInput
          style={[styles.field, on && styles.fieldOn]}
          accessibilityLabel="Phone number or email"
          value={text}
          onChangeText={setText}
          onFocus={() => setOn(true)}
          onBlur={() => setOn(false)}
          placeholder="Phone number or email"
          placeholderTextColor={stoneAt(0.4)}
          selectionColor={color.accent}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          returnKeyType="send"
          onSubmitEditing={() => can && onSend(text)}
        />
        <Problem text={error} />
        <View style={styles.gap}>
          <Wide label={busy ? 'Sending…' : 'Continue'} disabled={!can} onPress={() => onSend(text)} />
        </View>
        <Text style={styles.fine}>
          By continuing you agree to Orbit’s{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(`${WWW}/terms`).catch(() => {})} accessibilityRole="link">
            Terms
          </Text>{' '}
          and{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(`${WWW}/privacy`).catch(() => {})} accessibilityRole="link">
            Privacy
          </Text>
          .
        </Text>
      </View>
    </>
  );
}

function Code({ step, busy, error, onCode, onResend }: { step: Extract<Step, { at: 'code' }>; busy: boolean; error: string | null; onCode: (code: string) => Promise<boolean | null>; onResend: () => void }) {
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = secondsLeft(step.until, now);
  // A refused code clears, for the next try.
  const submit = (c: string) => void onCode(c).then((ok) => ok === false && setCode(''));
  const type = (t: string) => {
    const digits = t.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) submit(digits); // a full code goes at once, as the phone fills it from the message
  };
  const [on, setOn] = useState(true); // autoFocus
  return (
    <View style={[styles.side, styles.content]}>
      {/* Six round cells drawn from one input laid over them, which takes typing, pasting and the phone's autofill. */}
      <View>
        {/* Drawing only: screen readers read the input, not each cell. */}
        <View style={styles.cellRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={[styles.cell, on && i === Math.min(code.length, 5) && styles.fieldOn]}>
              {code[i] ? <Text style={styles.digit}>{code[i]}</Text> : on && i === code.length && <View style={styles.caret} />}
            </View>
          ))}
        </View>
        <TextInput
          style={styles.hidden}
          accessibilityLabel="6-digit code"
          value={code}
          onChangeText={type}
          onFocus={() => setOn(true)}
          onBlur={() => setOn(false)}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          caretHidden
          autoFocus
        />
      </View>
      <Text style={styles.sent}>{step.shown}</Text>
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label={busy ? 'Checking…' : 'Continue'} disabled={code.length !== 6 || busy} onPress={() => submit(code)} />
      </View>
      <View style={styles.pills}>
        <Pill label={left > 0 ? `Resend in ${clock(left)}` : 'Resend the code'} onPress={left > 0 || busy ? undefined : onResend} />
      </View>
    </View>
  );
}

function Confirm({ step, busy, error, onYes, onNo }: { step: Extract<Step, { at: 'confirm' }>; busy: boolean; error: string | null; onYes: () => void; onNo: () => void }) {
  const initials = initialsOf(step.name);
  return (
    <View style={[styles.side, styles.content]}>
      <Text style={styles.line}>This number already has an Orbit account. Sign in only if it’s yours.</Text>
      <View style={[ui.card, styles.account]} accessible accessibilityLabel={`${step.name}, on Orbit since ${step.since}`}>
        <View style={styles.initials}>{initials ? <Text style={styles.initialsText}>{initials}</Text> : null}</View>
        <View style={styles.accountLines}>
          <Text style={styles.accountName}>{step.name}</Text>
          <Text style={styles.small}>On Orbit since {step.since}</Text>
        </View>
      </View>
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label="Yes, it’s me" disabled={busy} onPress={onYes} />
      </View>
      <View style={styles.gapSmall}>
        {/* Not "start fresh": that would make a new account, which HQ never does. */}
        <Wide label="Not me" muted disabled={busy} onPress={onNo} />
      </View>
      <Text style={styles.note}>For your safety, changing your email or deleting the account waits 7 days after a phone code on a new phone. An email code skips this.</Text>
    </View>
  );
}

// An account to make (no Orbit account at that number or email) or to finish (no phone, no date of birth, new terms):
// HQ does neither.
function Elsewhere({ onAgain }: { onAgain: () => void }) {
  return (
    <View style={[styles.side, styles.content]}>
      <Text style={styles.line}>
        Orbit HQ signs in only accounts that are already set up. Finish signing in in the Orbit app, or open your staff invite, then come back.
      </Text>
      <View style={styles.gapBig}>
        <Wide label="Try again" onPress={onAgain} />
      </View>
    </View>
  );
}

// A field and a code cell: plainly round, Stone at 6% inside a 16% outline, 56% while it has the cursor.
const BOX = { borderWidth: 1, borderColor: stoneAt(0.16), backgroundColor: stoneAt(0.06) } as const;
const CELL = 60;

const styles = StyleSheet.create({
  body: { flexGrow: 1 },
  side: { paddingHorizontal: layout.side },
  content: { marginTop: layout.block },
  // The mockup's height: ORBIT's middle about 228 down an 844 screen (59 inset + 8 + 124 + half the 74 lockup).
  top: { flex: 1, paddingTop: 124, paddingBottom: layout.block, alignItems: 'center' },
  lockup: { width: 300 * 0.62, height: 120 * 0.62 }, // the splash's 300 by 120, at the mockup's 62%
  title: { marginBottom: layout.block, fontFamily: MEDIUM, fontSize: 28, lineHeight: 34, color: color.text },
  field: { ...BOX, height: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, fontFamily: font.text, fontSize: 16, color: color.text },
  fieldOn: { borderColor: stoneAt(0.56) },
  cellRow: { flexDirection: 'row', gap: space.small },
  cell: { ...BOX, flex: 1, height: CELL, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  digit: { fontFamily: MEDIUM, fontSize: 24, color: color.text },
  caret: { width: 2, height: 26, borderRadius: 1, backgroundColor: color.text },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01 }, // not 0, which some phones take as not there and skip for autofill
  sent: { marginTop: layout.heading, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  fine: { marginTop: layout.section, fontFamily: font.text, fontSize: 12, lineHeight: 17, color: color.secondary, textAlign: 'center' },
  line: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  note: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  small: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  link: { color: color.text, textDecorationLine: 'underline' },
  error: { marginTop: 12, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.text },
  gapBig: { marginTop: layout.block },
  gap: { marginTop: layout.heading },
  gapSmall: { marginTop: 12 },
  pills: { marginTop: layout.heading, flexDirection: 'row', justifyContent: 'center', gap: space.small },
  account: { marginTop: space.big, flexDirection: 'row', alignItems: 'center', gap: 12 },
  initials: { width: 48, height: 48, borderRadius: 24, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: font.headline, fontSize: 16, color: color.text },
  accountLines: { flex: 1, gap: 2 },
  accountName: { fontFamily: font.title, fontSize: 17, color: color.text },
});
