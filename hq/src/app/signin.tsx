// Signing in to Orbit HQ: host/src/app/signin.tsx (sign-in take, approved 22 Nov 2026), on the steps in
// signinSteps.ts. Codes only. Sign in: one field takes a phone number or an email, a 6-digit code comes on WhatsApp or
// by email, and the API says what's next: "Is this you?" for a phone code on a new phone, a WhatsApp number or About
// you for an account to make or finish, or signed in. Join, for someone invited to the staff: the invite's email and a
// WhatsApp number together, the email's code, then the number's, then About you (or "Is this you?" for a number already
// on an account). The care is host's:
// - one request at a time, read at once, so a code filled in twice is sent once, and Back waits for the answer;
// - a code sent under 30 seconds ago (Back, then the same number) still works, so it goes to the code screen;
// - a step that took too long (its ticket ran out) starts again, with the API's word why;
// - every message is the API's own, under the field, and read out by VoiceOver and TalkBack.
import { ADULT, type ApiError, type AuthStep, type Me, ageOn } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { readContact, readDob, readPhone, sentTo, toOf, typeDob } from '@orbit/mobile/signin';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Image, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Header, MEDIUM, Pill, Wide, layout, styles as ui } from '../ui';
import { requestCode } from '../proof';
import { api, signIn, startSignIn, thisDevice } from '../session';
import { type Step, clock, initialsOf, joinAfter, secondsLeft, stepBack, withEmail } from '../signinSteps';
import { LOCKUP } from '../splash';

const WWW = 'https://heyorbit.in'; // Orbit's terms and privacy pages

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>({ at: 'contact' });
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // the same as `busy`, read at once
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState({ email: '', phone: '' }); // Join's fields, kept for Back from the email's code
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
  // Signed in: the guards take over. A WhatsApp number asked for when Join has one: its code goes out with the sign-up,
  // and a refusal (not open yet, too many) lands on the number step with the API's word why.
  function answer(s: AuthStep, phone: string | null) {
    if (s.step === 'signedIn') return signIn(s, !!s.addEmail); // an answer with an email to add was started by `auth`
    const next = joinAfter(s, phone);
    if (!('send' in next)) return go(next);
    void send(next.send, sentTo({ kind: 'phone', e164: next.send }), next.signup).then((ok) => ok === false && setStep({ at: 'phone', signup: next.signup }));
  }
  // An answer from /auth/code/verify, /auth/confirm or /auth/signup. An email to add (withEmail) is said yes to inside
  // the request, still busy, since signing in unmounts this screen.
  const auth = (request: () => Promise<Result<AuthStep>>, phone: string | null = null) =>
    run(
      async () => withEmail(await request(), startSignIn, (token) => api.authed<Me>('POST', '/me/email', { token })),
      (s) => answer(s, phone),
    );
  // A code to `to`. One sent there under 30 seconds ago still works, so that goes to the code screen as well. `join`:
  // Join's WhatsApp number, on the email's code.
  const send = (to: string, shown: string, signup?: string, join?: string) =>
    run(
      async () => {
        const r = await requestCode(to);
        const tooSoon = !r.ok && r.error.error === 'tooSoon' ? (r.error as ApiError).retryIn : undefined;
        return tooSoon !== undefined ? { ok: true as const, data: { retryIn: tooSoon } } : r;
      },
      (d) => go({ at: 'code', to, shown, signup, join, until: Date.now() + d.retryIn * 1000 }),
    );

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingTop: insets.top + space.small, paddingBottom: step.at === 'contact' ? Math.max(insets.bottom, 42) : insets.bottom + space.big }]}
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
              void send(toOf(c), sentTo(c));
            }}
            onJoin={() => go({ at: 'join' })}
          />
        ) : step.at === 'join' ? (
          <Join
            typed={typed}
            onType={setTyped}
            busy={busy}
            error={error}
            onSend={() => {
              const c = readContact(typed.email);
              if (!c || c === 'abroad' || c.kind !== 'email') return setError('Check the email.');
              const phone = readPhone(typed.phone);
              if (phone === 'abroad') return setError('Orbit takes Indian (+91) numbers only.');
              if (!phone) return setError('Check the number.');
              void send(c.email, sentTo(c), undefined, phone);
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
              void send(phone, sentTo({ kind: 'phone', e164: phone }), step.signup);
            }}
          />
        ) : step.at === 'code' ? (
          <Code
            key={step.to}
            step={step}
            busy={busy}
            error={error}
            onCode={(code) => auth(() => api.call<AuthStep>('POST', '/auth/code/verify', { to: step.to, code, device: thisDevice(), ...(step.signup && { signup: step.signup }) }), step.join ?? null)}
            onResend={() => send(step.to, step.shown, step.signup, step.join)}
          />
        ) : step.at === 'confirm' ? (
          <Confirm step={step} busy={busy} error={error} onAnswer={(me) => auth(() => api.call<AuthStep>('POST', '/auth/confirm', { ticket: step.ticket, me, device: thisDevice() }))} />
        ) : (
          <AboutYou
            prefill={step.name}
            busy={busy}
            error={error}
            onDone={(name, dob) => auth(() => api.call<AuthStep>('POST', '/auth/signup', { signup: step.signup, name, dob, device: thisDevice() }))}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const TITLE = { code: 'Enter the code', confirm: 'Is this you?', join: 'Join Orbit HQ', phone: 'Add your WhatsApp number', aboutYou: 'About you' } as const;

// The API's message, or one of ours, under what it's about.
function Problem({ text }: { text: string | null }) {
  return text ? <Text style={styles.error}>{text}</Text> : null;
}

// A field, plainly round, outlined brighter while it has the cursor. `prefix`: "+91" before a number, past a hairline.
function Input({ prefix, ...input }: TextInputProps & { prefix?: string }) {
  const [on, setOn] = useState(false);
  return (
    <View style={[styles.box, on && styles.fieldOn]}>
      {prefix && (
        <>
          <Text style={styles.prefix}>{prefix}</Text>
          <View style={styles.divider} />
        </>
      )}
      <TextInput
        style={styles.boxText}
        placeholderTextColor={stoneAt(0.4)}
        selectionColor={color.accent}
        autoCorrect={false}
        {...input}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
      />
    </View>
  );
}

// Orbit's terms and privacy, under the button that agrees to them.
function Fine({ near = false }: { near?: boolean }) {
  return (
    <Text style={[styles.fine, near && styles.fineNear]}>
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
  );
}

function Contact({ busy, error, onSend, onJoin }: { busy: boolean; error: string | null; onSend: (text: string) => void; onJoin: () => void }) {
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
        <View style={styles.joinRow}>
          <Text style={styles.ask}>New to the team?</Text>
          <Pill label="Join with your invite" onPress={busy ? undefined : onJoin} />
        </View>
        <Fine />
      </View>
    </>
  );
}

// The invite's email and a WhatsApp number at once: the email's code first, then the number's without asking again.
function Join({ typed, onType, busy, error, onSend }: { typed: { email: string; phone: string }; onType: (t: { email: string; phone: string }) => void; busy: boolean; error: string | null; onSend: () => void }) {
  const can = !!typed.email.trim() && !!typed.phone.trim() && !busy;
  return (
    <View style={[styles.side, styles.content]}>
      <Input
        accessibilityLabel="Email on your invite"
        placeholder="Email on your invite"
        value={typed.email}
        onChangeText={(email) => onType({ ...typed, email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <View style={styles.gapTight}>
        <Input
          prefix="+91"
          accessibilityLabel="WhatsApp number"
          placeholder="WhatsApp number"
          value={typed.phone}
          onChangeText={(phone) => onType({ ...typed, phone })}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="send"
          onSubmitEditing={() => can && onSend()}
        />
      </View>
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label={busy ? 'Sending…' : 'Send code'} disabled={!can} onPress={onSend} />
      </View>
      <Text style={styles.noInvite}>No invite yet? Ask your lead.</Text>
    </View>
  );
}

// An account to make or finish adds its WhatsApp number: started by email, or Join's number was refused.
function Phone({ busy, error, onSend }: { busy: boolean; error: string | null; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const can = !!text.trim() && !busy;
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
      <View style={styles.gapBig}>
        <Wide label={busy ? 'Sending…' : 'Continue'} disabled={!can} onPress={() => onSend(text)} />
      </View>
    </View>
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

function Confirm({ step, busy, error, onAnswer }: { step: Extract<Step, { at: 'confirm' }>; busy: boolean; error: string | null; onAnswer: (me: boolean) => void }) {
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
      {age !== null && <Text style={styles.note}>{age >= ADULT ? `You’re ${age}.` : `Orbit is for people ${ADULT} and over.`}</Text>}
      {typed.length === 10 && !dob && <Text style={styles.note}>Check the date.</Text>}
      <Problem text={error} />
      <View style={styles.gapBig}>
        <Wide label={busy ? 'Making your account…' : 'Create account'} disabled={!ok || busy} onPress={() => dob && onDone(name.trim(), dob)} />
      </View>
      <Fine near />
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
  box: { ...BOX, height: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxText: { flex: 1, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  prefix: { fontFamily: font.text, fontSize: 16, color: color.secondary },
  divider: { width: 1, height: 20, backgroundColor: stoneAt(0.24) },
  joinRow: { marginTop: layout.block, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.small },
  ask: { fontFamily: font.text, fontSize: 14, color: color.secondary },
  noInvite: { marginTop: layout.heading, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary, textAlign: 'center' },
  fineNear: { marginTop: layout.heading },
  gapTight: { marginTop: space.small },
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
