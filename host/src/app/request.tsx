// The Event Request's steps, from welcome (Play Partner canvas, page "New look", NewRequest and NewCheck, approved 23 Dec
// 2026; plan NB28 PLAY6; Event Partner draws the same parts in its own words): the host, its first event (a Venue or
// Performer may skip it), then check and send (POST /event-requests, or PATCH /me/event-request when Orbit asked for
// changes). Each step's title sits beside Back with "1 of 2" at the right; label-left rows between hairlines; the step's
// button pinned at the foot. `?mode=see` shows a sent request read-only; `?mode=edit` reopens it to change. The rules
// and words are in src/launch/request.ts.
// What's typed stays on this phone until it's sent, under one Keychain key (REQUEST_DRAFT), for the account that typed
// it (and, for an edit, that round of changes), gone on sign-out. A write that fails deletes the key, so an older draft
// never comes back. It's kept a moment after each change, and at once when the screen goes away.
// In Play Partner (X9) a new request is a Venue's, with no event: no kind chips, no event step, Your venue then Check and
// send, the same POST. Approved, the account's new Admin seat on the Venue opens setup.
// Event Partner (canvas boards HostRequest, FirstEvent, Send; plan NB31 EVENT12): Your host with Kind and City rows that
// open a list, Your first event with Category opening a list, Paid or Free and People expected, Orbit's bubble when an
// answer is wrong, then Check and send under Your host and First event headings, each with its Edit pill.
// Frame, Label, Chip, Opens and the sheets below keep their 26 Nov look for the screens that still use them.
import { allCities, categories, type EventRequest, HOST_KINDS, type RequestStatus, popularCities, searchCities } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Figures, Header, Pill as NewPill, Wide as NewWide, layout, styles as parts } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Children, Fragment, isValidElement, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { istDate } from '../launch/money';
import {
  atIst,
  bodyOf,
  canSkip,
  type Draft,
  dayName,
  dayOpen,
  editDraft,
  errorText,
  fromRequest,
  monthDays,
  monthLabel,
  newDraft,
  partsOf,
  readDraft,
  shiftMonth,
  slots,
  stepOk,
  stepWhy,
  timeLabel,
  whenLabel,
} from '../launch/request';
import { Field, Note, Pill, Wide, styles as ui } from '../launch/ui';
import { api, kept, REQUEST_DRAFT, useSession } from '../session';
import { isStation } from '../variant';

const CHEVRON = require('../../assets/tabs/chevron.png');
const KINDS = Object.entries(HOST_KINDS);
const CATEGORIES = categories.map((c) => [c.slug, c.label] as const);
const kindOf = (k: string | null) => (k ? (HOST_KINDS as Record<string, string>)[k] ?? k : '');
const categoryOf = (slug: string | null) => categories.find((c) => c.slug === slug)?.label ?? '';

export default function Request() {
  const mode = useLocalSearchParams<{ mode?: string }>().mode;
  const me = useSession()?.me;
  // Read once: the screen saves into the same key while it's open.
  const [saved] = useState(() => (me ? readDraft(kept.get(REQUEST_DRAFT), me.id) : null));
  const load = mode === 'see' || mode === 'edit';
  const sent = useLoad<EventRequest | null>(load && me ? `request|${me.id}` : null, () => api.authed('GET', '/me/event-request'));
  const gone = load && !sent.loading && !sent.error && !sent.data;
  useEffect(() => {
    if (gone) router.back(); // nothing to see or edit: welcome shows what's there
  }, [gone]);
  if (!me) return null;

  if (load) {
    if (!sent.data)
      return (
        <Page title="Your request" onBack={() => router.back()}>
          {sent.error ? (
            <Failed title="Couldn’t load your request" line={sent.error.message} onRetry={sent.reload} />
          ) : (
            <Loading label="Loading your request" style={l.lines}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} width="100%" height={40} style={l.skeleton} />
              ))}
            </Loading>
          )}
        </Page>
      );
    if (mode === 'see') return <Steps initial={fromRequest(sent.data, false, me.id)} see={sent.data.status} />;
    if (sent.data.status !== 'changes')
      return (
        <Page title="Your request" onBack={() => router.back()}>
          <View style={l.lines}>
            <FailedLine>{errorText({ error: 'notChanges', message: '' })}</FailedLine>
          </View>
        </Page>
      );
    return <Steps initial={editDraft(saved, sent.data, me.id)} />;
  }
  const city = me.city && allCities.some((c) => c.name === me.city) ? me.city : null;
  const d = newDraft(saved, me.id, city);
  return <Steps initial={isStation ? { ...d, kind: 'venue', skip: true } : d} />;
}

// What a sent request's own screen says under its rows, by where it stands.
const SEE_LINE: Record<RequestStatus, string> = {
  open: 'Orbit is checking it, usually within a day.',
  changes: `Orbit asked for a change before your ${isStation ? 'venue' : 'host'} goes live.`,
  declined: 'Orbit didn’t approve this one.',
  approved: 'Approved.',
  withdrawn: 'You withdrew this request.',
};

// `see`: a sent request, read-only, with where it stands.
function Steps({ initial, see = null }: { initial: Draft; see?: RequestStatus | null }) {
  const [d, setD] = useState(initial);
  const [step, setStep] = useState<1 | 2 | 3>(see ? 3 : 1);
  const [sheet, setSheet] = useState<'city' | 'when' | 'kind' | 'category' | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const sending = useRef(false); // a second tap before the first answer sends nothing
  const sentOk = useRef(false);
  const put = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const now = Date.now();
  const ok = stepOk(d, step, now);
  const why = step === 2 ? stepWhy(d, now, isStation) : null;
  // Orbit's bubble said aloud as it changes: iOS has no live regions (FailedLine, Play Partner's, announces itself).
  useEffect(() => {
    if (why && !isStation && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(why);
  }, [why]);

  // Kept a moment after each change, not on every keystroke; at once when the screen goes or loses focus.
  const latest = useRef(d);
  latest.current = d;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useCallback(() => {
    timer.current = null;
    if (!see && !sentOk.current) kept.set(REQUEST_DRAFT, JSON.stringify(latest.current), { orDrop: true });
  }, [see]);
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    save();
  }, [save]);
  useEffect(() => {
    if (see) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 400);
  }, [d, see, save]);
  useEffect(() => flush, [flush]);

  // Android's back goes a step back, and leaves only from the first step (or a sent request's screen).
  const at = useRef(step);
  at.current = step;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (see || at.current === 1) return false;
        setStep(at.current === 3 && !isStation ? 2 : 1);
        return true;
      });
      return () => {
        sub.remove();
        flush();
      };
    }, [see, flush]),
  );

  async function send() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setSaid(null);
    const r = await api.authed<EventRequest>(d.edit ? 'PATCH' : 'POST', d.edit ? '/me/event-request' : '/event-requests', bodyOf(d));
    setBusy(false);
    sending.current = false;
    if (!r.ok) {
      const text = errorText(r.error);
      setSaid(text);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
      return;
    }
    sentOk.current = true;
    if (timer.current) clearTimeout(timer.current);
    kept.set(REQUEST_DRAFT, null);
    router.back(); // welcome reads the request again, showing no card until it's in
  }

  const title = { 1: isStation ? 'Your venue' : 'Your host', 2: 'Your first event', 3: see ? 'Your request' : 'Check and send' }[step];

  const foot =
    step === 3 ? (
      see ? null : (
        <NewWide label={busy ? 'Sending…' : 'Send request'} disabled={!ok || busy} onPress={() => void send()} />
      )
    ) : (
      <>
        <NewWide
          label="Continue"
          disabled={!ok}
          onPress={() => {
            if (step === 2) put({ skip: false });
            setStep(step === 1 && !isStation ? 2 : 3);
          }}
        />
        {step === 2 && canSkip(d) && (
          <View style={l.skip}>
            <NewPill
              label="Skip, no event yet"
              onPress={() => {
                put({ skip: true });
                setStep(3);
              }}
            />
          </View>
        )}
      </>
    );

  return (
    <Page
      title={title}
      step={see ? null : isStation ? (step === 1 ? 1 : 2) : step}
      of={isStation ? 2 : 3}
      onBack={() => (see || step === 1 ? router.back() : setStep(step === 3 && !isStation ? 2 : 1))}
      foot={foot}
    >
      {step === 1 && (
        <Lines closed>
          <LineInput label="Name" value={d.name} onChangeText={(name) => put({ name })} placeholder={isStation ? 'Respawn Gaming Lounge' : 'Your club or group'} autoCapitalize="words" maxLength={100} />
          {!isStation && <LineOpens label="Kind" value={kindOf(d.kind) || null} placeholder="Pick a kind" onPress={() => setSheet('kind')} />}
          <LineOpens label="City" value={d.city} placeholder="Pick your city" onPress={() => setSheet('city')} />
          <LineInput
            label="About"
            value={d.about}
            onChangeText={(about) => put({ about })}
            placeholder={isStation ? 'What players book: PCs, consoles, a turf or court' : 'What you put on, and for whom'}
            multiline
            maxLength={2000}
          />
        </Lines>
      )}

      {step === 2 && isStation && (
        <Lines closed>
          <LineInput label="Title" value={d.title} onChangeText={(title) => put({ title })} placeholder="Open Mic Friday" autoCapitalize="words" maxLength={120} />
          <Line label="Category" block>
            <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Category">
              {categories.map((c) => (
                <Chip key={c.slug} label={c.label} on={d.category === c.slug} onPress={() => put({ category: c.slug })} />
              ))}
            </View>
          </Line>
          <LineOpens label="When" num value={d.startsAt && whenLabel(d.startsAt)} placeholder="Pick a day and time" onPress={() => setSheet('when')} />
          <LineInput label="Where · optional" value={d.venue} onChangeText={(venue) => put({ venue })} placeholder="Venue name or area" maxLength={120} />
          <Line label="Tickets">
            <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Tickets">
              {[false, true].map((paid) => (
                <Chip key={String(paid)} label={paid ? 'Paid' : 'Free'} on={d.paid === paid} onPress={() => put({ paid })} />
              ))}
            </View>
          </Line>
          <LineInput label="How many people · optional" value={d.size} onChangeText={(size) => put({ size })} placeholder="About 80" keyboardType="number-pad" maxLength={7} />
        </Lines>
      )}
      {step === 2 && !isStation && (
        <Lines closed>
          <LineInput label="Name" value={d.title} onChangeText={(title) => put({ title })} placeholder="Its name" autoCapitalize="words" maxLength={120} />
          <LineOpens label="Category" value={categoryOf(d.category) || null} placeholder="Pick a category" onPress={() => setSheet('category')} />
          <LineOpens label="When" num value={d.startsAt && whenLabel(d.startsAt)} placeholder="Pick a day and time" onPress={() => setSheet('when')} />
          <LineInput label="Where" value={d.venue} onChangeText={(venue) => put({ venue })} placeholder="Optional" maxLength={120} />
          <Line label="Tickets">
            <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Tickets">
              {[true, false].map((paid) => (
                <Chip key={String(paid)} label={paid ? 'Paid' : 'Free'} on={d.paid === paid} onPress={() => put({ paid })} />
              ))}
            </View>
          </Line>
          <LineInput label="People expected" value={d.size} onChangeText={(size) => put({ size })} placeholder="Optional" keyboardType="number-pad" maxLength={7} />
        </Lines>
      )}
      {why &&
        (isStation ? (
          <View style={l.after}>
            <FailedLine>{why}</FailedLine>
          </View>
        ) : (
          <View accessibilityLiveRegion="polite">
            <OrbitSays text={why} top={layout.block} />
          </View>
        ))}

      {step === 3 && (
        <>
          {!isStation && (
            <Text style={[parts.h2, l.h2First]} accessibilityRole="header">
              Your host
            </Text>
          )}
          <Lines>
            <LineValue label="Name" value={d.name.trim()} />
            {!isStation && <LineValue label="Kind" value={kindOf(d.kind)} />}
            <LineValue label="City" value={d.city ?? ''} />
            {d.about.trim() ? <LineValue label="About" value={d.about.trim()} block /> : null}
          </Lines>
          {!see && (
            <View style={l.edit}>
              <NewPill label="Edit" spoken={isStation ? 'Edit your venue' : 'Edit the host'} onPress={() => setStep(1)} />
            </View>
          )}
          {!d.skip && isStation && (
            <>
              <Lines top>
                <LineValue label="Title" value={d.title.trim()} />
                <LineValue label="When" value={d.startsAt ? whenLabel(d.startsAt) : ''} num />
                <LineValue label="Category" value={categoryOf(d.category)} />
                {d.venue.trim() ? <LineValue label="Where" value={d.venue.trim()} /> : null}
                <LineValue label="Tickets" value={`${d.paid ? 'Paid' : 'Free'}${d.size.trim() ? ` · about ${d.size.trim()}` : ''}`} num />
              </Lines>
              {!see && (
                <View style={l.edit}>
                  <NewPill label="Edit" spoken="Edit the first event" onPress={() => setStep(2)} />
                </View>
              )}
            </>
          )}
          {!d.skip && !isStation && (
            <>
              <Text style={[parts.h2, l.h2]} accessibilityRole="header">
                First event
              </Text>
              <Lines>
                <LineValue label="Name" value={d.title.trim()} />
                <LineValue label="Category" value={categoryOf(d.category)} />
                <LineValue label="When" value={d.startsAt ? whenLabel(d.startsAt) : ''} num />
                {d.venue.trim() ? <LineValue label="Where" value={d.venue.trim()} /> : null}
                <LineValue label="Tickets" value={d.paid ? 'Paid' : 'Free'} />
                {d.size.trim() ? <LineValue label="People expected" value={d.size.trim()} num /> : null}
              </Lines>
              {!see && (
                <View style={l.edit}>
                  <NewPill label="Edit" spoken="Edit the first event" onPress={() => setStep(2)} />
                </View>
              )}
            </>
          )}
          {see ? (
            <Text style={l.note}>{SEE_LINE[see]}</Text>
          ) : (
            <Lines top>
              <LineValue label="Orbit checks it" value="Usually within a day" />
              <LineValue label="You hear by" value="Notification and email" />
            </Lines>
          )}
          {isStation && !d.skip && d.paid && <Text style={l.note}>Paid tickets go on sale once payments open on Orbit.</Text>}
          {said && (
            <View style={l.after}>
              <FailedLine>{said}</FailedLine>
            </View>
          )}
        </>
      )}

      {sheet === 'city' && (
        <CitySheet
          chosen={d.city}
          onPick={(city) => {
            put({ city });
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {(sheet === 'kind' || sheet === 'category') && (
        <ListSheet
          title={sheet === 'kind' ? 'Kind' : 'Category'}
          items={sheet === 'kind' ? KINDS : CATEGORIES}
          chosen={sheet === 'kind' ? d.kind : d.category}
          onPick={(v) => {
            put(sheet === 'kind' ? { kind: v } : { category: v });
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'when' && (
        <WhenSheet
          startsAt={d.startsAt}
          onDone={(startsAt) => {
            put({ startsAt });
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </Page>
  );
}

// The new-look page: the title beside Back with "1 of 2" at the right (none when `step` is null), what scrolls, and the
// buttons pinned at the foot, above the keyboard.
function Page({ title, step = null, of = 2, onBack, foot, children }: { title: string; step?: 1 | 2 | 3 | null; of?: number; onBack: () => void; foot?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ marginTop: insets.top + 14 }}>
        <Header
          title={title}
          onBack={onBack}
          right={
            step ? (
              <Text style={l.step}>
                <Figures>{`${step} of ${of}`}</Figures>
              </Text>
            ) : undefined
          }
        />
      </View>
      <ScrollView contentContainerStyle={l.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {children}
      </ScrollView>
      {foot && <View style={[l.foot, { paddingBottom: Math.max(insets.bottom, 34) }]}>{foot}</View>}
    </KeyboardAvoidingView>
  );
}

// Label-left rows between hairlines (NewRequest, NewCheck, NewSetup), with one under the last when `closed`; `top` is
// a group's 32 gap below the one before; `flush` drops the page margins inside a sheet that has its own. Rows shown only
// sometimes may be false or null.
export function Lines({ children, closed = false, top = false, flush = false }: { children: ReactNode; closed?: boolean; top?: boolean; flush?: boolean }) {
  const rows = Children.toArray(children);
  return (
    <View style={[!flush && l.lines, top && l.group]}>
      {rows.map((row, i) => (
        <Fragment key={isValidElement(row) && row.key != null ? row.key : i}>
          {i > 0 && <View style={l.hairline} />}
          {row}
        </Fragment>
      ))}
      {closed && <View style={l.hairline} />}
    </View>
  );
}

// One row: its label at the left and what's in it at the right; `block` puts it under the label (About, chips).
export function Line({ label, block = false, children }: { label: string; block?: boolean; children: ReactNode }) {
  return (
    <View style={block ? l.block : l.line}>
      <Text style={l.label}>{label}</Text>
      {children}
    </View>
  );
}

// A row that's typed into, right-aligned; `multiline` (About) types under the label.
export function LineInput({ label, multiline = false, ...input }: TextInputProps & { label: string }) {
  return (
    <Line label={label} block={multiline}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={stoneAt(0.4)}
        selectionColor={color.accent}
        multiline={multiline}
        style={[l.input, multiline && l.area, (input.keyboardType === 'number-pad' || input.keyboardType === 'phone-pad') && figures]}
        {...input}
      />
    </Line>
  );
}

// A row read back; `num` sets its numbers in figures.
function LineValue({ label, value, block = false, num = false }: { label: string; value: string; block?: boolean; num?: boolean }) {
  return (
    <View accessible>
      <Line label={label} block={block}>
        <Text style={[l.value, block && l.blockValue]}>{num ? <Figures>{value}</Figures> : value}</Text>
      </Line>
    </View>
  );
}

// A row that opens a sheet (City, When): its value, or grey words, and a >.
function LineOpens({ label, value, placeholder, onPress, num = false }: { label: string; value: string | null; placeholder: string; onPress: () => void; num?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}, ${(value || placeholder).replace(' · ', ', ')}`} style={({ pressed }) => pressed && ui.pressed}>
      <Line label={label}>
        <View style={l.opens}>
          <Text style={[l.value, !value && l.muted]} numberOfLines={1}>
            {value && num ? <Figures>{value}</Figures> : value || placeholder}
          </Text>
          <Image source={CHEVRON} style={s.mark} />
        </View>
      </Line>
    </Pressable>
  );
}

const l = StyleSheet.create({
  step: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  scroll: { paddingTop: layout.block, paddingBottom: space.big },
  foot: { paddingTop: 12, paddingHorizontal: layout.side, gap: 12 },
  skip: { alignItems: 'center' },
  lines: { marginHorizontal: layout.side },
  group: { marginTop: 32 },
  skeleton: { marginBottom: 16 },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: stoneAt(0.12) },
  line: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  block: { paddingVertical: 14, gap: space.small },
  label: { flexShrink: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  input: { flex: 1, minWidth: 0, height: 54, padding: 0, textAlign: 'right', fontFamily: font.medium, fontSize: 16, color: color.text },
  area: { flex: 0, height: undefined, minHeight: 66, textAlign: 'left', lineHeight: 22, textAlignVertical: 'top' },
  value: { flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  blockValue: { textAlign: 'left' },
  muted: { color: color.secondary },
  opens: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.small },
  edit: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row' },
  note: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  after: { marginTop: 16, marginHorizontal: layout.side },
  h2First: { marginTop: 8, marginBottom: space.small }, // 32 under the header, with the scroll's 24
  h2: { marginBottom: space.small },
});

// A list to pick one from (Kind, Category), as the city list's rows: the name, and the dot on the one picked.
function ListSheet({ title, items, chosen, onPick, onClose }: { title: string; items: readonly (readonly [string, string])[]; chosen: string | null; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[ui.page, s.sheetPage]}>
        <View style={s.sheetHead}>
          <Text style={s.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          <Pill label="Close" onPress={onClose} />
        </View>
        <FlatList
          data={items}
          keyExtractor={([v]) => v}
          contentContainerStyle={s.listTop}
          renderItem={({ item: [v, label] }) => (
            <Pressable
              onPress={() => onPick(v)}
              style={({ pressed }) => [s.cityRow, pressed && s.cityPressed]}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: chosen === v }}
            >
              <Text style={[s.cityName, s.listName]}>{label}</Text>
              {chosen === v && <View style={s.dot} />}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

// The page: the back circle, the progress in `of` parts and "1 of 3" (none when `step` is null), what scrolls, and the
// buttons pinned at the foot, above the keyboard.
export function Frame({ step, of = 3, onBack, foot, children }: { step: 1 | 2 | 3 | null; of?: number; onBack: () => void; foot?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.top, { marginTop: insets.top + 8 }]}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={4} style={({ pressed }) => pressed && ui.pressed}>
          <Glass style={s.circle}>
            <Image source={CHEVRON} style={[s.mark, s.back]} />
          </Glass>
        </Pressable>
        {step && (
          <>
            <View style={s.steps} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {Array.from({ length: of }, (_, i) => i + 1).map((n) => (
                <View key={n} style={[s.seg3, n <= step && s.seg3On]} />
              ))}
            </View>
            <Text style={s.stepWord}><Text style={figures}>{step}</Text> of <Text style={figures}>{of}</Text></Text>
          </>
        )}
      </View>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {children}
      </ScrollView>
      {foot && <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>{foot}</View>}
    </KeyboardAvoidingView>
  );
}

export function Label({ text, optional = false, children }: { text: string; optional?: boolean; children: ReactNode }) {
  return (
    <View style={ui.field}>
      <Text style={ui.fieldLabel}>{optional ? `${text} · optional` : text}</Text>
      {children}
    </View>
  );
}

// A text-only choice: a Sage outline and dot when picked (the accent on the element, never the words).
export function Chip({ label, on, onPress }: { label: ReactNode; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && s.chipOn]}>
      {on && <View style={s.dot} />}
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

// A field that opens a sheet (City, When): its value, or grey words, and a >. `num`: the value is a date and time, in figures.
export function Opens({ label, value, placeholder, onPress, num = false }: { label: string; value: string | null; placeholder: string; onPress: () => void; num?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}, ${(value || placeholder).replace(' · ', ', ')}`} style={({ pressed }) => pressed && ui.pressed}>
      <Glass style={[ui.input, s.opens]}>
        <Text style={[s.opensText, !value && s.muted, num && !!value && figures]}>{value || placeholder}</Text>
        <Image source={CHEVRON} style={s.mark} />
      </Glass>
    </Pressable>
  );
}

// The city list sign-up's city uses in the Orbit app (app/src/citySheet.tsx), from the same list in @orbit/contract:
// search, then Popular cities and every city A to Z.
export function CitySheet({ chosen, onPick, onClose }: { chosen: string | null; onPick: (city: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[ui.page, s.sheetPage]}>
        <View style={s.sheetHead}>
          <Text style={s.sheetTitle} accessibilityRole="header">
            City
          </Text>
          <Pill label="Close" onPress={onClose} />
        </View>
        <View style={s.search}>
          <Field label="Search" value={query} onChangeText={setQuery} placeholder="Search for your city" autoCapitalize="words" maxLength={60} />
        </View>
        <FlatList
          data={searching ? searchCities(query).slice(0, 50) : allCities}
          keyExtractor={(c) => `${c.name}|${c.state}`}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            searching ? undefined : (
              <>
                <Text style={s.sheetSection}>Popular cities</Text>
                <View style={[s.chips, s.sheetChips]} accessibilityRole="radiogroup" accessibilityLabel="Popular cities">
                  {popularCities.map((c) => (
                    <Chip key={c.name} label={c.name} on={chosen === c.name} onPress={() => onPick(c.name)} />
                  ))}
                </View>
                <Text style={s.sheetSection}>All cities</Text>
              </>
            )
          }
          ListEmptyComponent={<Note>{`No city matches “${query.trim()}”.`}</Note>}
          renderItem={({ item: c }) => (
            <Pressable
              onPress={() => onPick(c.name)}
              style={({ pressed }) => [s.cityRow, pressed && s.cityPressed]}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${c.state}`}
              accessibilityState={{ selected: chosen === c.name }}
            >
              <Text style={s.cityName}>{c.name}</Text>
              <Text style={s.cityState} numberOfLines={1}>
                {c.state}
              </Text>
              {chosen === c.name && <View style={s.dot} />}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

// When: the month, past days faded and not pickable, then start times every half hour that are still ahead, India time.
export function WhenSheet({ startsAt, onDone, onClose }: { startsAt: string | null; onDone: (iso: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const now = Date.now();
  const thisMonth = istDate(now).slice(0, 7);
  const was = startsAt && Date.parse(startsAt) > now ? partsOf(startsAt) : null;
  const [month, setMonth] = useState(was?.day.slice(0, 7) ?? thisMonth);
  const [day, setDay] = useState<string | null>(was?.day ?? null);
  const [min, setMin] = useState<number | null>(was?.min ?? null);
  const times = day ? slots(day, now) : [];
  const ready = day !== null && min !== null && times.includes(min);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[s.when, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.grab} />
        <View style={s.calHead}>
          <Round label="Last month" flip disabled={month <= thisMonth} onPress={() => setMonth(shiftMonth(month, -1))} />
          <Text style={s.calTitle}>{monthLabel(month)}</Text>
          <Round label="Next month" onPress={() => setMonth(shiftMonth(month, 1))} />
        </View>
        <View style={s.cal}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => (
            <Text key={i} style={[s.cell, s.weekday]}>
              {w}
            </Text>
          ))}
          {monthDays(month).map((x, i) => {
            if (!x) return <View key={i} style={s.cell} />;
            const open = dayOpen(x, now);
            const on = x === day;
            return (
              <Pressable
                key={x}
                disabled={!open}
                onPress={() => setDay(x)}
                accessibilityRole="button"
                accessibilityLabel={dayName(x)}
                accessibilityState={{ selected: on, disabled: !open }}
                style={s.cell}
              >
                <View style={[s.dayDisc, on && s.dayOn]}>
                  <Text style={[s.dayText, !open && s.dayPast, on && s.dayTextOn]}>{Number(x.slice(8))}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Text style={s.sheetSection}>Starts at</Text>
        {day ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.times} accessibilityRole="radiogroup" accessibilityLabel="Starts at">
            {times.map((t) => (
              <Chip key={t} label={<Text style={figures}>{timeLabel(t)}</Text>} on={t === min} onPress={() => setMin(t)} />
            ))}
          </ScrollView>
        ) : (
          <Text style={s.pickDay}>Pick a day first.</Text>
        )}
        <View style={s.done}>
          <Wide label="Done" disabled={!ready} onPress={() => onDone(atIst(day!, min!))} />
        </View>
      </View>
    </Modal>
  );
}

function Round({ label, flip = false, disabled = false, onPress }: { label: string; flip?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [disabled && ui.off, pressed && ui.pressed]}>
      <Glass style={[s.circle, s.small]}>
        <Image source={CHEVRON} style={[s.mark, flip && s.back]} />
      </Glass>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  top: { height: 44, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  small: { width: 32, height: 32, borderRadius: 16 },
  mark: { width: 14, height: 14, tintColor: color.secondary },
  back: { tintColor: color.text, transform: [{ scaleX: -1 }] }, // the > turned to face back
  steps: { flex: 1, flexDirection: 'row', gap: 6 },
  seg3: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.track },
  seg3On: { backgroundColor: color.accent }, // progress is an element, so the accent is allowed
  stepWord: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  scroll: { paddingBottom: space.big },
  retry: { marginTop: 16, marginHorizontal: 20, flexDirection: 'row' },
  title: { marginTop: 20, marginHorizontal: 20, fontFamily: font.headline, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: color.text },
  line: { marginTop: space.small, marginHorizontal: 20, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  fields: { marginTop: 20, marginHorizontal: 20, gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  chip: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: color.border, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { borderColor: color.accent },
  chipText: { fontFamily: font.medium, fontSize: 13, color: color.secondary },
  chipTextOn: { color: color.text },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.accent },
  opens: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.small },
  opensText: { flexShrink: 1, fontFamily: font.text, fontSize: 15, color: color.text },
  muted: { color: color.secondary },
  area: { minHeight: 88, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 11, overflow: 'hidden' },
  areaText: { minHeight: 66, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text, textAlignVertical: 'top' },
  foot: { paddingTop: 12, paddingHorizontal: 20, gap: 10 },
  k: { fontFamily: font.text, fontSize: 14, color: color.secondary },
  sheetPage: { paddingTop: space.big },
  sheetHead: { marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: font.headline, fontSize: 20, color: color.text },
  search: { marginTop: 16, marginHorizontal: 20 },
  sheetSection: { marginTop: space.big, marginBottom: space.small, marginHorizontal: 20, fontFamily: font.title, fontSize: 13, color: color.secondary },
  sheetChips: { marginHorizontal: 20 },
  cityRow: { minHeight: 44, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: space.small },
  cityPressed: { backgroundColor: stoneAt(0.08) },
  cityName: { fontFamily: font.medium, fontSize: 15, color: color.text },
  listTop: { paddingTop: space.small },
  listName: { flex: 1 },
  cityState: { flex: 1, fontFamily: font.text, fontSize: 13, color: color.secondary },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  when: { paddingTop: 10, backgroundColor: color.ground, borderTopLeftRadius: 23, borderTopRightRadius: 23, borderTopWidth: 1, borderColor: color.border },
  grab: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: color.track, marginBottom: 16 },
  calHead: { marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calTitle: { fontFamily: font.title, fontSize: 15, color: color.text },
  cal: { marginTop: 14, marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: 'center', justifyContent: 'center' },
  weekday: { height: 20, fontFamily: font.medium, fontSize: 11, color: color.secondary, textAlign: 'center' },
  dayDisc: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: color.accent }, // the picked day: a Sage disc, its number in Charcoal
  dayText: { ...figures, fontSize: 14, color: color.text },
  dayPast: { color: stoneAt(0.3) },
  dayTextOn: { color: color.onAccent },
  times: { paddingHorizontal: 20, gap: space.small },
  pickDay: { marginHorizontal: 20, fontFamily: font.text, fontSize: 13, color: color.secondary },
  done: { marginTop: 22, marginHorizontal: 20 },
});
