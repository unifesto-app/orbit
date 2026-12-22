// Signing in to any of Orbit's host apps, one screen for all three (Play Partner canvas, page "New look": NewSignIn,
// NewCode, NewCodeWrong, NewCodeExpired, approved 23 Dec 2026; plan NB28 PLAY5). Event Partner and Crew draw the same
// screens with their own word under the logo.
// Codes only for now (owner, 22 Nov 2026: "Codes first"): one field takes a phone number or an email, a 6-digit code
// comes on WhatsApp or by email, and the API says what's next (@orbit/mobile/signinSteps): "Is this you?" for a phone code on a new
// phone, a WhatsApp number for a new account started by email, About you for a new account, or signed in. The steps and
// their care are the Orbit app's (app/src/app/login.tsx; User flow doc), on one Orbit account for every app:
// - one request at a time, read at once, so a code filled in twice is sent once, and Back waits for the answer;
// - a code sent under 30 seconds ago (Back, then the same number) still works, so it goes to the code screen;
// - a wrong or expired code stays in the cells, edged amber, till typing or a new code clears it; an expired one offers
//   Send a new code at once (signinSteps' refused);
// - a step that took too long (its ticket or sign-up ran out) starts again, with the API's word why;
// - every message is the API's own, in amber under what it's about, and read out by VoiceOver and TalkBack.
// "Is this you?", the WhatsApp number and About you keep their 22 Nov flow and words in the new parts, as Orbit HQ's
// sign-in draws them (hq/src/app/signin.tsx).
// ponytail: Google, Apple and passkeys come later, each with its own API and setup change. The questions the Orbit app
// asks after signing in (add the email or way you started with) wait for Launch's account screens.
import { ADULT, type AuthStep, ageOn } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { CodeCells, Figures, Header, Input, MEDIUM, Pill, Wide, layout, styles as ui } from '@orbit/mobile/parts';
import { readContact, readDob, readPhone, toOf, typeDob } from '@orbit/mobile/signin';
import { type Step, asSent, clock, initialsOf, refused, secondsLeft, sendable, sentLine, stepAfter, stepBack } from '@orbit/mobile/signinSteps';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Image, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestCode } from '../proof';
import { api, signIn, thisDevice } from '../session';
import { thisApp } from '../variant';

// The Take 4 logo (assets/signin/logo.png) and the app's word under it in Sacramento, drawn by scripts/signin-words.mjs.
const LOGO = require('../../assets/signin/logo.png');
const WORD = {
  launch: require('../../assets/signin/launch.png'),
  station: require('../../assets/signin/station.png'),
  crew: require('../../assets/signin/crew.png'),
}[thisApp.word]; // static requires, for Metro
const WWW = 'https://heyorbit.in'; // Orbit's terms and privacy pages

type CodeStep = Extract<Step, { at: 'code' }>;
const TITLE = { phone: 'Add your WhatsApp number', code: 'Enter the code', confirm: 'Is this you?', aboutYou: 'About you' } as const;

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

  // One request at a time. Its answer moves on; a refusal shows its message, and one that ran out starts again. The
  // answer, or null when one was already under way.
  async function run<T>(request: () => Promise<Result<T>>, then: (data: T) => void): Promise<Result<T> | null> {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setError(null);
    const r = await request();
    working.current = false;
    setBusy(false);
    if (r.ok) then(r.data);
    else {
      if (r.error.error === 'expired') setStep({ at: 'contact' });
      setError(r.error.message);
    }
    return r;
  }
  const answer = (s: AuthStep) => (s.step === 'signedIn' ? signIn(s) : go(stepAfter(s))); // signed in: the guards take over
  // A code to `to`. One sent there under 30 seconds ago still works, so that goes to the code screen as well; Send a new
  // code (`again`) that soon is told to wait, and Resend counts down again.
  const send = async (to: string, shown: string, signup?: string, again = false) => {
    const r = await run(async () => asSent(await requestCode(to), again), (d) => go({ at: 'code', to, shown, signup, until: Date.now() + d.retryIn * 1000 }));
    if (r && !r.ok && r.error.error === 'tooSoon' && typeof r.error.retryIn === 'number') {
      const until = Date.now() + r.error.retryIn * 1000;
      setStep((cur) => (cur.at === 'code' && cur.to === to ? { ...cur, until } : cur));
    }
    return r;
  };
  // The code, checked. Refused, true when it stays in the cells (wrong or expired), false when they clear; null when
  // there's no refusal to show.
  const verify = async (s: CodeStep, code: string) => {
    const r = await run(() => api.call<AuthStep>('POST', '/auth/code/verify', { to: s.to, code, device: thisDevice(), ...(s.signup && { signup: s.signup }) }), answer);
    if (!r || r.ok) return null;
    const after = refused(s, r.error.error);
    setStep((cur) => (cur === s ? after.step : cur));
    return after.keep;
  };

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingTop: insets.top, paddingBottom: step.at === 'contact' ? Math.max(insets.bottom, 42) : insets.bottom + space.big }]}
        keyboardShouldPersistTaps="handled"
      >
        {step.at !== 'contact' && (
          <Header
            title={TITLE[step.at]}
            onBack={() => go(stepBack(step))}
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
              void send(toOf(c), sentLine(c));
            }}
          />
        ) : step.at === 'phone' ? (
          <Phone
            busy={busy}
            error={error}
            onSend={(text) => {
              const phone = readPhone(text);
              if (phone === 'abroad') return setError('Orbit takes Indian (+91) numbers only.');
              if (!phone) return setError('Check the number.');
              void send(phone, sentLine({ kind: 'phone', e164: phone }), step.signup);
            }}
          />
        ) : step.at === 'code' ? (
          <Code
            key={step.to}
            step={step}
            busy={busy}
            error={error}
            onCode={(code) => verify(step, code)}
            onTyping={() => setError(null)}
            onResend={() => send(step.to, step.shown, step.signup, true).then((r) => !!r?.ok)}
          />
        ) : step.at === 'confirm' ? (
          <Confirm step={step} busy={busy} error={error} onAnswer={(me) => run(() => api.call<AuthStep>('POST', '/auth/confirm', { ticket: step.ticket, me, device: thisDevice() }), answer)} />
        ) : (
          <AboutYou
            prefill={step.name}
            busy={busy}
            error={error}
            onDone={(name, dob) => run(() => api.call<AuthStep>('POST', '/auth/signup', { signup: step.signup, name, dob, device: thisDevice() }), answer)}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// The API's message, or one of ours, in amber under what it's about (the parent says it aloud).
function Problem({ text }: { text: string | null }) {
  return text ? (
    <Text style={styles.error} accessibilityRole="alert">
      {text}
    </Text>
  ) : null;
}

// The Terms and Privacy Policy, under the button that agrees to them.
function Fine({ near = false }: { near?: boolean }) {
  return (
    <Text style={[styles.fine, near && styles.fineNear]}>
      By continuing you agree to the{' '}
      <Text style={styles.link} onPress={() => Linking.openURL(`${WWW}/terms`).catch(() => {})} accessibilityRole="link">
        Terms
      </Text>{' '}
      and{' '}
      <Text style={styles.link} onPress={() => Linking.openURL(`${WWW}/privacy`).catch(() => {})} accessibilityRole="link">
        Privacy Policy
      </Text>
      .
    </Text>
  );
}

// The Take 4 logo at half strength, the app's word in Sacramento over its foot (NewSignIn). The logo's picture keeps the
// file's padding, so its letters sit 25.3 in; the word's box sits on the letters, both centred.
function Lockup() {
  return (
    <View style={styles.lockup} accessible accessibilityRole="image" accessibilityLabel={thisApp.name}>
      <Image source={LOGO} style={styles.logo} />
      <Image source={WORD} style={styles.word} />
    </View>
  );
}

function Contact({ busy, error, onSend }: { busy: boolean; error: string | null; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const can = sendable(text) && !busy; // what the API can't take is said on Continue
  return (
    <>
      <View style={styles.top}>
        <Lockup />
      </View>
      <View style={styles.side}>
        <Text style={styles.title} accessibilityRole="header">
          Sign in
        </Text>
        <Input
          accessibilityLabel="Phone number or email"
          placeholder="Phone number or email"
          value={text}
          onChangeText={setText}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="username"
          returnKeyType="send"
          onSubmitEditing={() => can && onSend(text)}
        />
        <Problem text={error} />
        <View style={styles.gap}>
          <Wide label={busy ? 'Sending…' : 'Continue'} disabled={!can} onPress={() => onSend(text)} />
        </View>
        <Fine />
      </View>
    </>
  );
}

// A new account started by email adds its WhatsApp number.
function Phone({ busy, error, onSend }: { busy: boolean; error: string | null; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const can = sendable(text, true) && !busy;
  return (
    <View style={[styles.side, styles.content]}>
      <Input
        prefix="+91"
        accessibilityLabel="WhatsApp number"
        placeholder="WhatsApp number"
        value={text}
        onChangeText={setText}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="send"
        onSubmitEditing={() => can && onSend(text)}
      />
      <Problem text={error} />
      <View style={styles.gap}>
        <Wide label={busy ? 'Sending…' : 'Continue'} disabled={!can} onPress={() => onSend(text)} />
      </View>
    </View>
  );
}

function Code({
  step,
  busy,
  error,
  onCode,
  onTyping,
  onResend,
}: {
  step: CodeStep;
  busy: boolean;
  error: string | null;
  onCode: (code: string) => Promise<boolean | null>;
  onTyping: () => void;
  onResend: () => Promise<boolean>;
}) {
  const [code, setCode] = useState('');
  const cells = useRef(''); // the same as `code`, read when an answer comes
  const [kept, setKept] = useState(false); // the cells hold a code the API refused
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = secondsLeft(step.until, now);
  const fill = (digits: string) => {
    cells.current = digits;
    setCode(digits);
  };
  // Refused, the code stays edged amber or clears; unless the cells changed while it was checked, which keep what's typed.
  const submit = (c: string) =>
    void onCode(c).then((keep) => {
      if (keep === null || cells.current !== c) return;
      if (keep) setKept(true);
      else fill('');
    });
  const type = (digits: string) => {
    fill(digits);
    if (kept || error) {
      setKept(false); // typing clears a refused code's amber and its words
      onTyping();
    }
    if (digits.length === 6) submit(digits); // a full code goes at once, as the phone fills it from the message
  };
  const resend = () =>
    void onResend().then((sent) => {
      if (!sent) return;
      fill('');
      setKept(false);
    });
  return (
    <View style={[styles.side, styles.content]}>
      <CodeCells value={code} onChange={type} wrong={kept} autoFocus />
      {error ? (
        <Problem text={error} />
      ) : (
        // An email line stays plain: digits in an address aren't numbers.
        <Text style={styles.sent}>
          {step.to.includes('@') ? step.shown : <Figures>{step.shown}</Figures>}
        </Text>
      )}
      <View style={styles.gapBig}>
        {/* Faded on a refused code: sending it again only spends one of the five tries. */}
        <Wide label={busy ? 'Checking…' : 'Continue'} disabled={code.length !== 6 || kept || busy} onPress={() => submit(code)} />
      </View>
      <View style={styles.pills}>
        {left > 0 ? <Pill label={`Resend in ${clock(left)}`} muted /> : <Pill label="Send a new code" onPress={busy ? undefined : resend} />}
      </View>
    </View>
  );
}

function Confirm({ step, busy, error, onAnswer }: { step: Extract<Step, { at: 'confirm' }>; busy: boolean; error: string | null; onAnswer: (me: boolean) => void }) {
  const initials = initialsOf(step.name);
  return (
    <View style={[styles.side, styles.content]}>
      <Text style={styles.line}>This number already has an Orbit account. Sign in only if it’s yours.</Text>
      <View style={[ui.card, styles.account]} accessible accessibilityLabel={`${step.name}, on Orbit since ${step.since}`}>
        <View style={styles.initials}>{initials ? <Text style={styles.initialsText}>{initials}</Text> : null}</View>
        <View style={styles.accountLines}>
          <Text style={styles.accountName}>{step.name}</Text>
          <Text style={styles.small}>
            On Orbit since <Text style={figures}>{step.since}</Text>
          </Text>
        </View>
      </View>
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label="Yes, it’s me" disabled={busy} onPress={() => onAnswer(true)} />
      </View>
      <View style={styles.gapSmall}>
        <Wide label="Not me, start fresh" muted disabled={busy} onPress={() => onAnswer(false)} />
      </View>
      <Text style={styles.note}>For your safety, changing your email or deleting the account waits 7 days after a phone code on a new phone. An email code skips this.</Text>
    </View>
  );
}

// A new account's name and date of birth: no account under 18.
function AboutYou({ prefill, busy, error, onDone }: { prefill: string | null; busy: boolean; error: string | null; onDone: (name: string, dob: string) => void }) {
  const [name, setName] = useState(prefill ?? '');
  const [typed, setTyped] = useState('');
  const dob = readDob(typed, Date.now());
  const age = dob ? ageOn(dob, Date.now()) : null;
  const ok = !!name.trim() && age !== null && age >= ADULT;
  return (
    <View style={[styles.side, styles.content]}>
      <Input accessibilityLabel="Full name" placeholder="Full name" value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" textContentType="name" maxLength={100} />
      <View style={styles.gapTight}>
        <Input accessibilityLabel="Date of birth" placeholder="Date of birth" value={typed} onChangeText={(t) => setTyped(typeDob(t))} keyboardType="number-pad" maxLength={10} />
      </View>
      {age !== null && (
        <Text style={styles.note}>
          {age >= ADULT ? (
            <>
              {'You’re '}
              <Text style={figures}>{age}</Text>.
            </>
          ) : (
            <>
              {'Orbit is for people '}
              <Text style={figures}>{ADULT}</Text> and over.
            </>
          )}
        </Text>
      )}
      {typed.length === 10 && !dob && <Text style={styles.note}>Check the date.</Text>}
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label={busy ? 'Making your account…' : 'Continue'} disabled={!ok || busy} onPress={() => dob && onDone(name.trim(), dob)} />
      </View>
      <Fine near />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1 },
  side: { paddingHorizontal: layout.side },
  content: { marginTop: layout.block },
  // The board's height: the logo's picture 174.7 down an 844 screen, under a 59 inset.
  top: { flex: 1, paddingTop: 116, paddingBottom: layout.block, alignItems: 'center' },
  lockup: { width: 335.8, height: 25.3 + 125 },
  logo: { width: 335.8, height: 111.8, opacity: 0.5 },
  word: { position: 'absolute', left: (335.8 - 286) / 2, top: 25.3, width: 286, height: 125 },
  title: { marginBottom: layout.block, fontFamily: MEDIUM, fontSize: 28, lineHeight: 34, color: color.text },
  sent: { marginTop: layout.heading, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  error: { marginTop: layout.heading, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  fine: { marginTop: layout.section, fontFamily: font.text, fontSize: 12, lineHeight: 17, color: color.secondary, textAlign: 'center' },
  fineNear: { marginTop: layout.heading },
  link: { color: color.text, textDecorationLine: 'underline' },
  line: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  note: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  small: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  gapBig: { marginTop: layout.block },
  gap: { marginTop: layout.heading },
  gapTight: { marginTop: space.small },
  gapSmall: { marginTop: 12 },
  pills: { marginTop: layout.heading, flexDirection: 'row', justifyContent: 'center', gap: space.small },
  account: { marginTop: space.big, marginHorizontal: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }, // the card's own margin is the page's, already round it
  initials: { width: 48, height: 48, borderRadius: 24, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: font.headline, fontSize: 16, color: color.text },
  accountLines: { flex: 1, gap: 2 },
  accountName: { fontFamily: font.title, fontSize: 17, color: color.text },
});
