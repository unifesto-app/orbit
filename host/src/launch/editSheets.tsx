// The event editor's sheets in Event Partner (EVENT6, plan NB31; boards When, Where, WhereVenue and Ticket, approved 23
// Dec), and the rows they and the editor share. Each sheet saves on Done: `onDone` sends it and answers null, or the refusal in
// words, which stays on the sheet with what was typed. A sheet nothing was changed in sends nothing: the event may have
// been read again under it, and its old value would undo that. The logic is src/launch/editor.ts; the page is app/edit.tsx.
// Where asks an Orbit venue to hold a draft's hours (EVENT6b) when the typed Venue is one, and says where the ask stands.
import { ASK_MAX, type AskVenue, CHOICE_MAX, couponBody, type CouponDraft, couponPills, couponSeen, couponView, type EventCard, type EventLanguage, type FeePlan, followDraft, freeLine, type HostCard, LANGUAGES, laterWord, LOCKED_NOW, MAX_EVENT_ACTS, NO_WORDS, type PlaceCard, type PublicSlots, QUESTION_KINDS, REFUND_CUTOFF_WORDS, REFUND_CUTOFFS, type RefundCutoff, sameSeen, startAgain, type TeamAct, type TeamCoupon, type TeamEvent, type TeamQuestion, type TicketType, toggleLanguage, type VenueAsk, unitsLine, unitsOf } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { BROKEN, type Result } from '@orbit/mobile/api';
import { whole } from '@orbit/mobile/format';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { Amount, Figures, Pill, Wide } from '@orbit/mobile/parts';
import { FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { type ComponentRef, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { CitySheet } from '../app/request';
import { rupees, uuid } from '../money';
import { api } from '../session';
import { actName, actsBody, actsChanged, addAct, moveAct, pickable, removeAct } from './acts';
import { codeOf, tookOffMath } from './coupons';
import { atLabel, clockLabel, cutoffUntil, followRows, type EventTeam, type Form, hoursLine, LASTS, lastsLabel, paiseOf, quantityOf, startTimes, teamTicketLine, ticketBody, ticketMath, whenSummary, whereBody, whereRows, whereView } from './editor';
import { istDate, momentLabel } from './money';
import { askedWith, KIND_LABELS, MAX_CHOICES, picksTickets, type QuestionChange, questionBody, questionDraft, sheetKeys } from './questions';
import { atIst, dayName, monthDays, monthLabel, partsOf, shiftMonth, timeLabel } from './request';

const CHEVRON = require('../../assets/tabs/chevron.png');
const CLOSE = require('../../assets/tabs/close.png');
type Done = () => Promise<string | null> | string | null;
// A sheet can't be closed while its write is out, so one that throws is a refusal too, never a sheet left stuck.
const settled = async (run: Done) => {
  try {
    return await run();
  } catch {
    return BROKEN.message;
  }
};

// ---------- Rows ----------

/** An outlined group of rows between hairlines (the boards' rounded box). */
export function Group({ children, style }: { children: ReactNode; style?: object }) {
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={[s.group, style]}>
      {rows.map((row, i) => (
        <View key={i} style={[s.rowWrap, i > 0 && s.line]}>
          {row}
        </View>
      ))}
    </View>
  );
}

/** A row that opens something: its label, its value at the right (grey; "Add" in full colour when `add`), and a >. Only
 * the editor's, so a price in it is one being set: Hide amounts leaves it. `long`: the label is a question, which wraps.
 * `code`: it's a coupon's, one word never broken: a value with no room beside it goes under, and a code too wide shrinks. No `value`:
 * the row only opens something. */
export function OpenRow({ label, value, add = false, long = false, code = false, onPress, expanded }: { label: string; value?: string; add?: boolean; long?: boolean; code?: boolean; onPress?: () => void; expanded?: boolean }) {
  const shown = add && !value ? 'Add' : (value ?? '');
  const words = (
    <>
      <Text style={[s.label, long && s.long, code && s.codeName]} {...(code && { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.5 })}>
        {label}
      </Text>
      <Text style={[s.value, (long || code) && s.short, add && !value && s.add]} numberOfLines={1}>
        <Figures show>{shown}</Figures>
      </Text>
    </>
  );
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={value === undefined ? label : `${label}, ${shown || 'none'}`} accessibilityState={expanded === undefined ? undefined : { expanded }} style={({ pressed }) => [s.row, (long || code) && s.longRow, pressed && s.pressed]}>
      {code ? <View style={s.codeWords}>{words}</View> : words}
      {onPress && <Image source={CHEVRON} style={s.chevron} />}
    </Pressable>
  );
}

/** A row you type in: its label, the field at the right. */
function InputRow({ label, prefix, ...input }: TextInputProps & { label: string; prefix?: string }) {
  const num = input.keyboardType === 'number-pad';
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      {prefix && <Text style={[s.input, s.prefix, figures]}>{prefix}</Text>}
      <TextInput accessibilityLabel={label} placeholderTextColor={stoneAt(0.48)} selectionColor={color.accent} style={[s.input, num && figures]} {...input} />
    </View>
  );
}

/** A row with a switch. */
export function SwitchRow({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      <Switch value={on} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} trackColor={{ true: color.accent, false: color.track }} />
    </View>
  );
}

/** One of a row of choices: the picked one Stone with Charcoal words. `many`: several can be picked. `disabled`: it only shows. */
export function Chip({ label, on, onPress, many = false, disabled = false }: { label: string; on: boolean; onPress: () => void; many?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole={many ? 'checkbox' : 'radio'} accessibilityState={{ checked: on, disabled }} hitSlop={4} style={[s.chip, on && s.chipOn, disabled && !on && s.off]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>
        <Figures>{label}</Figures>
      </Text>
    </Pressable>
  );
}

// ---------- The sheet ----------

// The pill's words, its confirm's, and what it sends: null when done (the sheet closes), else the refusal. No `title`: it
// goes at once. `also`: a second yes in the confirm.
type Drop = { label: string; doing: string; title?: string; line?: string; yes?: string; run: Done; also?: { yes: string; run: Done } };

/** A sheet from the foot of the page: grabber, title and X, what's in it, then its refusal line and Done. `foot`: a line
 * of the sheet's own over Done, outside the scroll. `drop`: a pill (or some) under what's in it that removes or stops the
 * thing, once confirmed. One write at a time, Done's or the pill's; until it's answered (the API gives up by itself) neither goes
 * again and nothing closes the sheet, so its refusal is always seen. `busy`: a write of the sheet's own is out. `done`
 * null: no button, for a sheet whose rows go elsewhere. `other`: a second answer, beside Done at its left (No thanks). */
export function EditSheet({ title, onClose, onDone, done = 'Done', doing = 'Saving…', canDone = true, busy = false, other, drop, foot, scroll, children }: { title: string; onClose: () => void; onDone: Done; done?: string | null; doing?: string; canDone?: boolean; busy?: boolean; other?: { label: string; doing: string; run: Done }; drop?: Drop | Drop[]; foot?: ReactNode; scroll?: RefObject<ComponentRef<typeof ScrollView> | null>; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [out, setOut] = useState<string | null>(null); // the write that's out: 'done', or its pill's or other answer's label
  const [error, setError] = useState<string | null>(null);
  const flying = useRef(false); // a second tap before the first answer sends nothing
  // onDone answers null (saved: close), words (refused: say it, keep the sheet), or '' (stopped: keep the sheet).
  const finish = async (which: string, run: Done) => {
    if (flying.current) return;
    flying.current = true;
    setOut(which);
    setError(null);
    const why = await settled(run);
    flying.current = false;
    setOut(null);
    if (why === null) onClose();
    else if (why) setError(why);
  };
  const off = !!out || busy;
  const shut = () => {
    if (!flying.current && !busy) onClose();
  };
  const confirm = (d: Drop) =>
    d.title === undefined
      ? void finish(d.label, d.run)
      : Alert.alert(d.title, d.line, [
          { text: 'Keep it', style: 'cancel' },
          { text: d.yes, style: 'destructive', onPress: () => void finish(d.label, d.run) },
          ...(d.also ? [{ text: d.also.yes, style: 'destructive' as const, onPress: () => void finish(d.label, d.also!.run) }] : []),
        ]);
  const drops = drop ? [drop].flat() : [];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={shut}>
      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.dim} onPress={shut} disabled={off} accessibilityRole="button" accessibilityLabel="Close" accessibilityState={{ disabled: off }} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
          <View style={[StyleSheet.absoluteFill, s.sheetFace]} />
          <View style={s.grab} />
          <View style={s.head}>
            <Text style={s.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable onPress={shut} disabled={off} accessibilityRole="button" accessibilityLabel="Close" accessibilityState={{ disabled: off }} hitSlop={8} style={off && s.off}>
              <Glass style={s.x}>
                <Image source={CLOSE} style={s.xMark} />
              </Glass>
            </Pressable>
          </View>
          <ScrollView ref={scroll} bounces={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" style={s.body}>
            {children}
            {drops.length > 0 && (
              <View style={[s.gapRow, off && s.off]}>
                {drops.map((d) => (
                  <Pill key={d.label} label={out === d.label ? d.doing : d.label} onPress={off ? undefined : () => confirm(d)} />
                ))}
              </View>
            )}
          </ScrollView>
          {foot}
          {error && (
            <View style={s.error}>
              <FailedLine>{error}</FailedLine>
            </View>
          )}
          {done !== null && (
            <View style={[s.done, other && s.answers]}>
              {other && (
                <View style={s.answer}>
                  <Wide label={out === other.label ? other.doing : other.label} onPress={() => void finish(other.label, other.run)} disabled={off} />
                </View>
              )}
              <View style={other && s.answer}>
                <Wide label={out === 'done' ? doing : done} onPress={() => void finish('done', onDone)} disabled={off || !canDone} />
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Small sheets: a field, or a choice ----------

/** One field: Name, About, a detail, a cancel reason. */
export function TextSheet(p: { title: string; value: string; placeholder?: string; multiline?: boolean; number?: boolean; maxLength: number; done?: string; required?: boolean; onClose: () => void; onDone: (v: string) => ReturnType<Done> }) {
  const [v, setV] = useState(p.value);
  const [was] = useState(p.value);
  return (
    <EditSheet title={p.title} onClose={p.onClose} onDone={() => (v === was ? null : p.onDone(v))} done={p.done} canDone={!p.required || !!v.trim()}>
      <TextInput
        accessibilityLabel={p.title}
        value={v}
        onChangeText={setV}
        placeholder={p.placeholder}
        placeholderTextColor={stoneAt(0.48)}
        selectionColor={color.accent}
        style={[s.box, p.multiline && s.boxTall, p.number && figures]}
        multiline={p.multiline}
        keyboardType={p.number ? 'number-pad' : undefined}
        maxLength={p.maxLength}
        autoFocus
      />
    </EditSheet>
  );
}

/** One of a few: Category, Age, Kind of fest. */
export function ChoiceSheet<K extends string | number | null>(p: { title: string; options: { key: K; label: string }[]; value: K; onClose: () => void; onDone: (k: K) => ReturnType<Done> }) {
  const [v, setV] = useState(p.value);
  const [was] = useState(p.value);
  return (
    <EditSheet title={p.title} onClose={p.onClose} onDone={() => (v === was ? null : p.onDone(v))}>
      <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel={p.title}>
        {p.options.map((o) => (
          <Chip key={String(o.key)} label={o.label} on={o.key === v} onPress={() => setV(o.key)} />
        ))}
      </View>
    </EditSheet>
  );
}

/** Any of the four languages, or No words alone; none is fine. */
export function LanguageSheet({ value, onClose, onDone }: { value: EventLanguage[]; onClose: () => void; onDone: (l: EventLanguage[]) => ReturnType<Done> }) {
  const [v, setV] = useState(value);
  const [was] = useState(value);
  return (
    <EditSheet title="Language" onClose={onClose} onDone={() => (v.join() === was.join() ? null : onDone(v))}>
      <View style={s.wrap} accessibilityLabel="Language">
        {[...LANGUAGES, NO_WORDS].map((l) => (
          <Chip key={l.slug} label={l.label} many on={v.includes(l.slug)} onPress={() => setV(toggleLanguage(v, l.slug))} />
        ))}
      </View>
    </EditSheet>
  );
}

/** When the host's own say on refund asks ends (EVENT21; boards Cutoff, CutoffSold): five choices, and what each means.
 * `locked`: someone has paid or is paying, so it only shows what buyers saw, a pick made before that dropped. */
export function CutoffSheet({ value, startsAt, locked, onClose, onDone }: { value: RefundCutoff; startsAt: string | null; locked: boolean; onClose: () => void; onDone: (h: RefundCutoff) => ReturnType<Done> }) {
  const [v, setV] = useState(value);
  const [was] = useState(value);
  const at = locked ? value : v;
  return (
    <EditSheet title="You decide refunds" done={locked ? 'Close' : 'Done'} onClose={onClose} onDone={() => (locked || v === was ? null : onDone(v))}>
      <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel="You decide refunds until">
        {REFUND_CUTOFFS.map((h) => (
          <Chip key={h} label={`${REFUND_CUTOFF_WORDS[h]} before`} on={h === at} disabled={locked} onPress={() => setV(h)} />
        ))}
      </View>
      <Group style={s.cutoff}>
        <View style={s.row}>
          <Text style={s.label}>You decide until</Text>
          <Text style={[s.value, s.add]} accessibilityLiveRegion="polite">
            <Figures>{cutoffUntil(startsAt, at, Date.now())}</Figures>
          </Text>
        </View>
        <OpenRow label="After that" value="Orbit decides" />
        <OpenRow label="No answer in 3 days" value="Orbit decides" />
      </Group>
      <Text style={[s.note, s.gap, s.inset]}>{locked ? 'Someone has paid or is paying, so this stays as they saw it.' : 'Buyers see this before they pay. Once a ticket sells, it can’t change.'}</Text>
    </EditSheet>
  );
}

// ---------- When ----------

// A day and a time of it being picked, India time, whatever the phone's zone. The stored one is always a chip on its day,
// even past or off the half hour. `at`: the instant picked, or null.
function useDayTime(stored: string | null) {
  const now = Date.now();
  const was = stored ? partsOf(stored) : null;
  const [day, setDay] = useState<string | null>(was?.day ?? null);
  const [min, setMin] = useState<number | null>(was?.min ?? null);
  const ahead = day ? startTimes(day, now) : [];
  const times = was && day === was.day && !ahead.includes(was.min) ? [...ahead, was.min].sort((a, b) => a - b) : ahead;
  const at = day && min !== null && times.includes(min) ? atIst(day, min) : null;
  return { now, was, day, setDay, min, setMin, times, at };
}

/** The month, then its picked day's times still ahead, every half hour, under `label`. */
function DayTime({ label, pick: { now, was, day, setDay, min, setMin, times } }: { label: string; pick: ReturnType<typeof useDayTime> }) {
  const thisMonth = istDate(now).slice(0, 7);
  const first = was && was.day.slice(0, 7) < thisMonth ? was.day.slice(0, 7) : thisMonth;
  const [month, setMonth] = useState(was?.day.slice(0, 7) ?? thisMonth);
  return (
    <>
      <View style={s.calHead}>
        <Round label={monthLabel(shiftMonth(month, -1))} flip disabled={month <= first} onPress={() => setMonth(shiftMonth(month, -1))} />
        <Text style={[s.calTitle, figures]}>{monthLabel(month)}</Text>
        <Round label={monthLabel(shiftMonth(month, 1))} onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      <View style={s.cal} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => (
          <Text key={i} style={[s.cell, s.weekday]}>
            {w}
          </Text>
        ))}
      </View>
      <View style={s.cal} accessibilityRole="radiogroup" accessibilityLabel="Day">
        {monthDays(month).map((x, i) => {
          if (!x) return <View key={i} style={s.cell} />;
          const open = x === was?.day || startTimes(x, now).length > 0;
          const on = x === day;
          return (
            <Pressable key={x} disabled={!open} onPress={() => setDay(x)} accessibilityRole="radio" accessibilityLabel={dayName(x)} accessibilityState={{ checked: on, disabled: !open }} style={s.cell}>
              <View style={[s.disc, on && s.chipOn]}>
                <Text style={[s.dayText, figures, !open && s.past, on && s.chipTextOn]}>{Number(x.slice(8))}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.h3}>{label}</Text>
      {day ? (
        <Rail label={label} scrollTo={min === null ? 0 : Math.max(0, times.indexOf(min))}>
          {times.map((t) => (
            <Chip key={t} label={timeLabel(t)} on={t === min} onPress={() => setMin(t)} />
          ))}
        </Rail>
      ) : (
        <Text style={s.note}>Pick a day first.</Text>
      )}
    </>
  );
}

/** The month, Starts, Lasts, and the summary. A started event can still change how long it lasts (useDayTime). */
export function WhenSheet({ startsAt, minutes, onClose, onDone }: { startsAt: string | null; minutes: number | null; onClose: () => void; onDone: (startsAt: string, minutes: number) => ReturnType<Done> }) {
  const pick = useDayTime(startsAt);
  const [lasts, setLasts] = useState(minutes ?? 120);
  const [opened] = useState({ at: startsAt && Date.parse(startsAt), minutes });
  const save = () => (Date.parse(pick.at!) === opened.at && lasts === opened.minutes ? null : onDone(pick.at!, lasts));
  const lastsChips = LASTS.includes(lasts) ? LASTS : [lasts, ...LASTS];
  return (
    <EditSheet title="When" onClose={onClose} onDone={save} canDone={!!pick.at}>
      <DayTime label="Starts" pick={pick} />
      <Text style={s.h3}>Lasts</Text>
      <Rail label="Lasts">
        {lastsChips.map((m) => (
          <Chip key={m} label={lastsLabel(m)} on={m === lasts} onPress={() => setLasts(m)} />
        ))}
      </Rail>
      <Text style={s.summary} accessibilityLiveRegion="polite">
        <Figures>{pick.at ? whenSummary(pick.day!, pick.min!, lasts) : ' '}</Figures>
      </Text>
    </EditSheet>
  );
}

// A sideways row of chips, scrolled near the picked one (each chip is roughly 100 wide).
function Rail({ label, scrollTo = 0, children }: { label: string; scrollTo?: number; children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.rail} contentContainerStyle={s.railIn} contentOffset={{ x: Math.max(0, scrollTo - 1) * 100, y: 0 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {children}
    </ScrollView>
  );
}

function Round({ label, flip = false, disabled = false, onPress }: { label: string; flip?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [disabled && s.off, pressed && s.pressed]}>
      <Glass style={s.round}>
        <Image source={CHEVRON} style={[s.chevron, flip && s.flip]} />
      </Glass>
    </Pressable>
  );
}

// ---------- Where ----------

type Slots = { slots: PublicSlots; dated: boolean };
// A venue's units and, in its next 14 days, what's free on the event's. A day past them (400) is read again without one,
// for the units alone (`dated` false: no free line).
async function readSlots(venueId: string, day: string): Promise<Result<Slots>> {
  const path = `/public/venues/${venueId}/slots`;
  const on = await api.call<PublicSlots>('GET', `${path}?day=${day}`);
  const r = on.ok || on.status !== 400 ? on : await api.call<PublicSlots>('GET', path);
  return r.ok ? { ok: true, data: { slots: r.data, dated: on.ok } } : r;
}

/** Venue, Address, Area and City (the whole place or none), then Also online with its link. When a draft's Venue is an
 * Orbit venue (whereView), its place is the venue's and the sheet asks it to hold the event's hours, or says where the
 * ask stands. `onAsk` sends an ask, `onWithdraw` takes back the one its card shows; each answers null or the refusal, and
 * the event it leaves comes back as `event`. */
export function WhereSheet({ event: e, lead, form, onClose, onDone, onAsk, onWithdraw }: { event: TeamEvent; lead: boolean; form: Form; onClose: () => void; onDone: (p: Partial<Form>) => ReturnType<Done>; onAsk: (ask: AskVenue) => Promise<string | null>; onWithdraw: (shown: VenueAsk) => Promise<string | null> }) {
  const saved = whereRows(form);
  const [w, setW] = useState(saved);
  const [sub, setSub] = useState<'city' | 'when' | null>(null); // a sheet over this one
  const [again, setAgain] = useState<string | null>(null); // the declined ask whose Ask again was tapped
  const [sure, setSure] = useState(false); // Withdraw's confirm
  const [units, setUnits] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const flying = useRef(false);
  const put = (p: Partial<typeof w>) => {
    setSaid(null);
    setW({ ...w, ...p });
  };
  // The event moved under the sheet (its ask's answer, or a re-read): the rows not changed here follow it, and Withdraw's
  // confirm was about the ask as it stood. Set while rendering, as useLoad does.
  const ask = e.venueAsk;
  const [last, setLast] = useState({ rows: saved, id: ask?.id, status: ask?.status });
  if (last.id !== ask?.id || last.status !== ask?.status || JSON.stringify(last.rows) !== JSON.stringify(saved)) {
    setLast({ rows: saved, id: ask?.id, status: ask?.status });
    setSure(false);
    setW(followRows(w, last.rows, saved, !!ask && ask.id !== last.id && ask.venueName.trim().toLowerCase() === w.venue.trim().toLowerCase()));
  }
  const live = useRef(true); // false once closed
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const reading = useRef<Promise<Result<{ places: PlaceCard[] }>> | null>(null); // the latest read, for Done to wait on
  const places = useLoad<{ places: PlaceCard[] }>(!lead && e.status === 'draft' ? 'places' : null, () => (reading.current = api.call('GET', '/public/places')));
  const viewOf = (list: PlaceCard[]) => whereView(e, w.venue, list, Date.now(), { lead, again });
  const view = viewOf(places.data?.places ?? []);
  const venue = view.k === 'typed' ? null : view.venue;
  // Another venue: its own picks and note.
  const [venueId, setVenueId] = useState(venue?.id);
  if (venue && venue.id !== venueId) {
    setVenueId(venue.id);
    setUnits([]);
    setNote('');
  }
  const fixed = !!venue && e.status !== 'draft'; // published on a hold: the place can't change
  const reads = venue && view.k !== 'declined' && e.startsAt;
  const slots = useLoad<Slots>(reads ? `${venue.id}|${partsOf(e.startsAt!).day}` : null, () => readSlots(venue!.id, partsOf(e.startsAt!).day));
  const all = slots.data ? unitsOf(slots.data.slots) : undefined;
  const picked = units.filter((u) => all?.some((x) => x.id === u)); // one gone since doesn't count
  const free = view.k === 'form' && slots.data ? freeLine(slots.data.dated ? slots.data.slots : null, picked, e.startsAt!, e.endsAt!, clockLabel) : null;

  // The rows give way to the form, Waiting, Holding or a no: said, as the change is only seen.
  const head = !venue ? '' : { form: `Ask ${venue.name} to hold it`, asked: `Waiting for ${venue.name}`, held: `${venue.name} is holding ${unitsLine(ask?.units ?? [], all)}`, declined: `${venue.name} can’t hold it` }[view.k as 'form'];
  const shows = `${view.k}|${venue?.id}`;
  const told = useRef(shows);
  useEffect(() => {
    if (told.current !== shows && head) AccessibilityInfo.announceForAccessibility(head);
    told.current = shows;
  }, [shows, head]);

  // One write at a time: Done, Ask, Withdraw. Its refusal shows over Done.
  const act = async (run: () => ReturnType<Done>) => {
    if (flying.current) return '';
    flying.current = true;
    setBusy(true);
    setSaid(null);
    const why = await settled(run);
    flying.current = false;
    setBusy(false);
    setSaid(why || null);
    return why === null ? null : '';
  };
  const saveOnline = () => onDone(whereBody(view, w));
  // Also online first, as its answer would lay over the ask's.
  const send = async () => {
    const online = await saveOnline();
    if (online !== null) return online;
    if (!live.current) return ''; // closed meanwhile: no ask
    const why = await onAsk({ venueHostId: venue!.id, unitIds: picked, ...(note.trim() && { note: note.trim() }) });
    if (why) slots.reload(); // what's free may have changed
    return why;
  };
  // A venue's name typed before the list came waits for it: an Orbit venue's shows its form, not saved as typed. With no
  // list to be had, it saves.
  const save = async () => {
    if (view.k === 'typed' && w.venue !== form.venue && !places.data && reading.current) {
      const r = await reading.current;
      if (!live.current || (r.ok && viewOf(r.data.places).k !== 'typed')) return '';
    }
    return onDone(whereBody(view, w));
  };
  const withdraw = () => void act(() => onWithdraw(ask!)).then(() => setSure(false));
  // Withdraw, then its confirm in place: on Waiting, and on a draft's hold.
  const confirm = (question: string) => {
    setSure(true);
    AccessibilityInfo.announceForAccessibility(question);
  };
  const takeBack = (question: string) => (
    <View style={s.sure}>
      {sure && <Text style={s.sureText}>{question}</Text>}
      {sure && <Pill label="Keep it" onPress={busy ? undefined : () => setSure(false)} />}
      <Pill key={sure ? 'go' : 'start'} label={sure && busy ? 'Withdrawing…' : 'Withdraw'} onPress={busy ? undefined : sure ? withdraw : () => confirm(question)} />
    </View>
  );
  const onlineMoved = w.online !== form.online || w.onlineLink.trim() !== form.onlineLink;

  return (
    <EditSheet
      title="Where"
      onClose={onClose}
      onDone={async () => (view.k === 'form' ? (await act(send), '') : act(save))}
      done={view.k === 'form' ? `Ask ${view.venue.name}` : 'Done'}
      doing={view.k === 'form' ? 'Asking…' : undefined}
      busy={busy}
      canDone={view.k !== 'form' || picked.length > 0}
      foot={
        <>
          {(view.k === 'form' || view.k === 'asked') && <Text style={[s.note, s.foot]}>{`Publish waits for ${view.venue.name}’s yes.`}</Text>}
          {said && (
            <View style={s.error}>
              <FailedLine>{said}</FailedLine>
            </View>
          )}
        </>
      }
    >
      <Group>
        {fixed ? <OpenRow label="Venue" value={venue.name} /> : <InputRow label="Venue" value={w.venue} onChangeText={(v) => put({ venue: v })} placeholder="Punchline Studio" maxLength={120} editable={!busy} />}
        {!venue && <InputRow label="Address" value={w.address} onChangeText={(address) => put({ address })} placeholder="12th Main, HAL 2nd Stage" maxLength={300} />}
        {!venue && <InputRow label="Area" value={w.area} onChangeText={(area) => put({ area })} placeholder="Indiranagar" maxLength={80} />}
        {!venue && <OpenRow label="City" value={w.city ?? ''} add onPress={() => setSub('city')} />}
        {!!venue?.area && <OpenRow label="Area" value={venue.area} />}
      </Group>
      {view.k === 'typed' && view.note && (
        <Text style={s.note} accessibilityLiveRegion="polite">
          {view.note}
        </Text>
      )}
      {view.k === 'typed' && places.error && !places.data && (
        <View style={s.gapRow}>
          <Text style={[s.note, s.grow]}>Couldn’t check for Orbit venues.</Text>
          <Pill label="Try again" onPress={places.reload} />
        </View>
      )}

      {view.k === 'form' && (
        <>
          <Text style={s.askHead} accessibilityRole="header">
            {head}
          </Text>
          <Text style={[s.note, s.under]}>Players can’t book what it holds for you.</Text>
          {view.note && <Text style={s.note}>{view.note}</Text>}
          {all ? (
            <View style={[s.wrap, s.gap]} accessibilityLabel="What you need">
              {all.map((u) => (
                <Chip
                  key={u.id}
                  label={u.name}
                  many
                  on={picked.includes(u.id)}
                  onPress={() => {
                    setSaid(null);
                    setUnits(picked.includes(u.id) ? picked.filter((x) => x !== u.id) : [...picked, u.id]);
                  }}
                />
              ))}
            </View>
          ) : slots.error ? (
            <View style={s.gapRow}>
              <View style={s.grow}>
                <FailedLine>{`Couldn’t load what ${view.venue.name} has.`}</FailedLine>
              </View>
              <Pill label="Try again" onPress={slots.reload} />
            </View>
          ) : (
            <Loading label={`Loading what ${view.venue.name} has`} style={s.gap}>
              <Skeleton width="100%" height={40} />
            </Loading>
          )}
          <Group style={s.gap}>
            <OpenRow label="When" value={hoursLine(e.startsAt!, e.endsAt!)} onPress={busy ? undefined : () => setSub('when')} />
          </Group>
          {free && (
            <Text style={[s.note, s.inset, free.warn && s.warn]} accessibilityLiveRegion="polite">
              <Figures>{free.text}</Figures>
            </Text>
          )}
          <Group style={s.gap}>
            <TextInput
              accessibilityLabel={`Note to ${view.venue.name}, optional`}
              value={note}
              onChangeText={setNote}
              placeholder={`Note to ${view.venue.name} · optional`}
              placeholderTextColor={stoneAt(0.48)}
              selectionColor={color.accent}
              style={s.askNote}
              multiline
              maxLength={300}
            />
          </Group>
        </>
      )}

      {ask && view.k === 'asked' && (
        <Stand dot={s.dotAsked} head={head} line={`${capital(unitsLine(ask.units, all))} · ${hoursLine(ask.startsAt, ask.endsAt)} · asked ${atLabel(ask.askedAt, Date.now())}`}>
          {takeBack('Withdraw the ask?')}
        </Stand>
      )}
      {ask && view.k === 'held' && (
        <Stand dot={s.dotHeld} head={head} line={`${hoursLine(ask.startsAt, ask.endsAt)}${ask.answeredAt ? ` · yes ${atLabel(ask.answeredAt, Date.now())}` : ''}`}>
          <Text style={[s.note, s.flush]}>{fixed ? `${view.venue.name} is holding these hours for your guests, so the day, hours and place can’t change.` : 'Change the day or hours and you ask again.'}</Text>
          {!fixed && takeBack(`Let ${view.venue.name}’s hold go?`)}
        </Stand>
      )}
      {ask && view.k === 'declined' && (
        <Stand dot={s.dotNo} head={head} line={`Said no${ask.answeredAt ? ` ${atLabel(ask.answeredAt, Date.now())}` : ''}. Ask for other hours, or pick another place.`}>
          <View style={s.sure}>
            <Pill label="Ask again" onPress={busy ? undefined : () => setAgain(ask.id)} />
          </View>
        </Stand>
      )}

      <Group style={s.gap}>
        <SwitchRow label="Also online" on={w.online} disabled={busy} onChange={(online) => put({ online })} />
        {w.online && <InputRow label="Link" value={w.onlineLink} onChangeText={(onlineLink) => put({ onlineLink })} placeholder="Add the stream link" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={500} editable={!busy} />}
      </Group>
      {view.k === 'form' && onlineMoved && (
        // The form's one button asks, so a change to Also online alone saves here.
        <View style={s.gapRow}>
          <Pill label="Save" spoken="Save Also online" onPress={busy ? undefined : () => void act(saveOnline)} />
        </View>
      )}
      {sub === 'city' && (
        <CitySheet
          chosen={w.city}
          onPick={(c) => {
            put({ city: c });
            setSub(null);
          }}
          onClose={() => setSub(null)}
        />
      )}
      {sub === 'when' && (
        <WhenSheet
          startsAt={form.startsAt}
          minutes={form.minutes}
          onClose={() => setSub(null)}
          onDone={(startsAt, minutes) => {
            setSaid(null);
            return onDone({ startsAt, minutes });
          }}
        />
      )}
    </EditSheet>
  );
}
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// Where an ask stands: a dot, its words and its line, then what can be done.
function Stand({ dot, head, line, children }: { dot: object; head: string; line: string; children: ReactNode }) {
  return (
    <Group style={s.gap}>
      <View style={s.stand}>
        <View style={s.standTop} accessible accessibilityLabel={`${head}. ${line}`}>
          <View style={[s.dot, dot]} />
          <View style={s.standText}>
            <Text style={s.standHead}>
              <Figures>{head}</Figures>
            </Text>
            <Text style={[s.note, s.flush]}>
              <Figures>{line}</Figures>
            </Text>
          </View>
        </View>
        {children}
      </View>
    </Group>
  );
}

// ---------- New ticket, or one to change ----------

const saleLabel = (t: TicketType | null) =>
  !t || (!t.salesStartAt && !t.salesEndAt)
    ? 'Now, until it starts'
    : [t.salesStartAt && `From ${momentLabel(Date.parse(t.salesStartAt))}`, t.salesEndAt && `until ${momentLabel(Date.parse(t.salesEndAt))}`].filter(Boolean).join(' ');

/** Name, Price and How many; Buyers pay and You keep with their math on the host's fee plan; Per person and Note. A
 * ticket's price is sent only when retyped, so a renamed one keeps a price the rupee field can't hold (₹49.50). On a
 * hackathon (`team`, its team size), Team ticket sells whole teams, and Per person goes (APP23). */
export function TicketSheet({ ticket, team, fees, onClose, onSave, onRemove }: {
  ticket: TicketType | null;
  team: EventTeam | null;
  // null while loading; 'none' for an Event lead, who never sees the host's fee plan (EVENT13): no math at all.
  fees: { plan: FeePlan; included: boolean } | { retry: () => void } | 'none' | null;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => ReturnType<Done>;
  onRemove?: Done;
}) {
  const start = ticket && ticket.pricePaise ? (ticket.pricePaise % 100 ? (ticket.pricePaise / 100).toFixed(2) : String(ticket.pricePaise / 100)) : '';
  const [name, setName] = useState(ticket?.name ?? '');
  const [rupees, setRupees] = useState(start);
  const [qty, setQty] = useState(ticket?.quantity?.toString() ?? '');
  const [per, setPer] = useState(ticket?.perPersonLimit ?? 10);
  const [teams, setTeams] = useState(!!ticket?.team);
  const [perOpen, setPerOpen] = useState(false);
  const [note, setNote] = useState(ticket?.note ?? '');
  const keepPrice = !!ticket && rupees === start;
  const paise = keepPrice ? ticket!.pricePaise : paiseOf(rupees);
  const quantity = quantityOf(qty);
  const ok = !!name.trim() && paise !== null && !Number.isNaN(quantity);
  const body = () => ticketBody({ name, pricePaise: paise!, quantity, perPersonLimit: per, note, team: teams }, ticket);
  const math = fees && fees !== 'none' && 'plan' in fees && paise ? ticketMath(paise, fees.plan, fees.included) : null;
  return (
    <EditSheet title={ticket ? ticket.name : 'New ticket'} done={ticket ? 'Save ticket' : 'Add ticket'} canDone={ok} onClose={onClose} onDone={() => (ticket && !Object.keys(body()).length ? null : onSave(body()))} drop={ticket && onRemove ? { label: 'Remove ticket', doing: 'Removing…', title: `Remove ${ticket.name}?`, yes: 'Remove', run: onRemove } : undefined}>
      <Group>
        <InputRow label="Name" value={name} onChangeText={setName} placeholder="General" maxLength={60} />
        <InputRow label="Price" prefix="₹" value={rupees} onChangeText={setRupees} placeholder="Free" keyboardType="number-pad" maxLength={10} accessibilityLabel="Price in rupees, blank for free" />
        <InputRow label="How many" value={qty} onChangeText={setQty} placeholder="No limit" keyboardType="number-pad" maxLength={7} accessibilityLabel="How many tickets" />
        {team && <SwitchRow label="Team ticket" on={teams} onChange={setTeams} />}
      </Group>
      {team && teams && <Text style={s.note}><Figures>{teamTicketLine(team)}</Figures></Text>}
      {paise === null && <Text style={s.note}><Figures show>A price is whole rupees, up to ₹10,00,000.</Figures></Text>}
      {math && (
        <View style={s.math}>
          <View style={s.half}>
            <Text style={s.big}>{math.buyers}</Text>
            <Text style={s.mathLabel}>Buyers pay</Text>
            <Text style={s.note}><Figures show>{math.buyersMath}</Figures></Text>
          </View>
          <View style={s.half}>
            <Text style={s.big}>{math.keep}</Text>
            <Text style={s.mathLabel}>You keep</Text>
            <Text style={s.note}><Figures show>{math.keepMath}</Figures></Text>
          </View>
        </View>
      )}
      {!!paise && !fees && (
        <Loading label="Loading your fee plan" style={s.math}>
          <Skeleton width="100%" height={64} />
        </Loading>
      )}
      {!!paise && fees && fees !== 'none' && 'retry' in fees && (
        <View style={s.gapRow}>
          <Text style={[s.note, s.grow]}>Couldn’t load your fee plan.</Text>
          <Pill label="Try again" onPress={fees.retry} />
        </View>
      )}
      {paise === 0 && <Text style={[s.note, s.center]}>Free · no fees for anyone</Text>}
      <Group style={s.gap}>
        {!(team && teams) && <OpenRow label="Per person" value={`Up to ${per}`} expanded={perOpen} onPress={() => setPerOpen(!perOpen)} />}
        {perOpen && !(team && teams) && (
          <View style={[s.wrap, s.inRow]} accessibilityRole="radiogroup" accessibilityLabel="Per person">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <Chip key={n} label={String(n)} on={n === per} onPress={() => setPer(n)} />
            ))}
          </View>
        )}
        <OpenRow label="On sale" value={saleLabel(ticket)} />
        <InputRow label="Note" value={note} onChangeText={setNote} placeholder="One ticket covers four" maxLength={200} />
      </Group>
    </EditSheet>
  );
}

// ---------- Question: what buyers answer as they book ----------

/** The question, its kind, a Pick one's choices, Must answer and Asked with (EVENT18; boards Question, QuestionAnswered).
 * Once someone has answered, its words, kind and choices are fixed: a choice can be added, and Remove is Stop asking.
 * `question` follows the event as it's read again, which starts the sheet over only when the question itself changed. */
export function QuestionSheet({ question: was, types, onClose, onSave }: {
  question: TeamQuestion | null;
  types: TicketType[];
  onClose: () => void;
  onSave: (change: QuestionChange) => Promise<string | null>;
}) {
  const q = was ?? undefined;
  const [d, setD] = useState(() => questionDraft(types, q));
  const [id] = useState(() => was?.id ?? uuid()); // a new one's, kept over a retry, so it's never added twice
  // Set while rendering, as useLoad does. The ticket types come with their own read: only the ticks follow them, so none
  // comes ticked by itself on a question asked with some.
  const keys = sheetKeys(types, q);
  const [seen, setSeen] = useState(keys);
  if (seen.question !== keys.question || seen.types !== keys.types) {
    setSeen(keys);
    const fresh = questionDraft(types, q);
    if (seen.question !== keys.question) setD(fresh);
    else if (was?.tickets) setD({ ...d, skip: fresh.skip });
  }
  const [askedOpen, setAskedOpen] = useState(was?.tickets?.length === 0);
  const [added, setAdded] = useState(-1); // the choice just added, which takes the cursor
  // The new row is the last but Add a choice: brought into view as the box grows, and again once the keyboard is up, when
  // there's room to scroll it (as the people app's nameFields.tsx).
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const bottom = useRef(0); // the choices' foot, in the sheet
  const adding = useRef(false); // the added row has the cursor
  const show = useCallback(() => {
    if (adding.current) scroll.current?.scrollTo({ y: Math.max(bottom.current - 2 * ROW - 16, 0) });
  }, []);
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', show);
    return () => sub.remove();
  }, [show]);
  const fixed = !!was?.answered;
  const kept = fixed ? (was.choices ?? []) : [];
  const put = (p: Partial<typeof d>) => setD({ ...d, ...p });
  const save = () => {
    const made = questionBody(d, types, q);
    if ('why' in made) return made.why;
    return made.changed ? onSave({ id, act: was ? 'edit' : 'add', set: made.set, more: made.more }) : null;
  };
  return (
    <EditSheet
      title="Question"
      onClose={onClose}
      onDone={save}
      scroll={scroll}
      drop={
        !was
          ? undefined
          : fixed
            ? { label: 'Stop asking', doing: 'Stopping…', title: 'Stop asking this?', line: 'The answers you have stay until 30 days after the event.', yes: 'Stop asking', run: () => onSave({ id, act: 'stop' }) }
            : { label: 'Remove question', doing: 'Removing…', title: 'Remove this question?', yes: 'Remove', run: () => onSave({ id, act: 'remove' }) }
      }
    >
      {fixed ? (
        <View style={[s.box, s.askBox]}>
          <Text style={s.askText}>{was.ask}</Text>
        </View>
      ) : (
        <TextInput accessibilityLabel="Question" value={d.ask} onChangeText={(ask) => put({ ask })} placeholder="What do you want to ask?" placeholderTextColor={stoneAt(0.48)} selectionColor={color.accent} style={s.box} maxLength={ASK_MAX} />
      )}
      <View style={[s.wrap, s.kinds]} accessibilityRole="radiogroup" accessibilityLabel="Kind of answer">
        {QUESTION_KINDS.map((k) => (
          <Chip key={k} label={KIND_LABELS[k]} on={k === d.kind} disabled={fixed} onPress={() => put({ kind: k })} />
        ))}
      </View>
      {d.kind === 'choice' && (
        <View
          onLayout={(e) => {
            bottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
            show();
          }}
        >
          <Group style={s.cutoff}>
            {kept.map((c) => (
              <View key={c} style={[s.row, s.longRow]}>
                <Text style={[s.label, s.long]}>{c}</Text>
              </View>
            ))}
            {d.choices.map((c, i) => {
              const name = `Choice ${kept.length + i + 1}`;
              return (
                <View key={i} style={s.row}>
                  <TextInput
                    accessibilityLabel={name}
                    value={c}
                    onChangeText={(t) => put({ choices: d.choices.map((x, j) => (j === i ? t : x)) })}
                    placeholder={name}
                    placeholderTextColor={stoneAt(0.48)}
                    selectionColor={color.accent}
                    style={[s.input, s.choice]}
                    maxLength={CHOICE_MAX}
                    autoFocus={i === added}
                    onBlur={() => {
                      if (i === added) adding.current = false;
                    }}
                  />
                  <Pressable onPress={() => put({ choices: d.choices.filter((_, j) => j !== i) })} accessibilityRole="button" accessibilityLabel={`Remove ${c.trim() || name}`} style={({ pressed }) => [s.drop, pressed && s.pressed]}>
                    <Image source={CLOSE} style={s.dropMark} />
                  </Pressable>
                </View>
              );
            })}
            {kept.length + d.choices.length < MAX_CHOICES && (
              <Pressable
                onPress={() => {
                  adding.current = true;
                  setAdded(d.choices.length);
                  put({ choices: [...d.choices, ''] });
                }}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, pressed && s.pressed]}
              >
                <Text style={[s.label, s.add]}>Add a choice</Text>
              </Pressable>
            )}
          </Group>
        </View>
      )}
      <Group style={s.cutoff}>
        <SwitchRow label="Must answer" on={d.must} onChange={(must) => put({ must })} />
        {picksTickets(types, d.skip, q) && <OpenRow label="Asked with" value={askedWith(types, d.skip)} expanded={askedOpen} onPress={() => setAskedOpen(!askedOpen)} />}
        {picksTickets(types, d.skip, q) && askedOpen && (
          <View style={[s.wrap, s.inRow]} accessibilityLabel="Asked with">
            {types.map((t) => (
              <Chip key={t.id} label={t.name} many on={!d.skip.includes(t.id)} onPress={() => put({ skip: d.skip.includes(t.id) ? d.skip.filter((x) => x !== t.id) : [...d.skip, t.id] })} />
            ))}
          </View>
        )}
      </Group>
      <Text style={[s.note, s.gap, s.inset]}>{fixed ? 'Someone has answered this, so its words stay.' : 'No contacts, IDs or payment details.'}</Text>
    </EditSheet>
  );
}

// ---------- Coupon: a code the host shares ----------

/** When a coupon ends: with ticket sales (null), or at a day and time. */
function EndsSheet({ value, onClose, onPick }: { value: string | null; onClose: () => void; onPick: (at: string | null) => void }) {
  const [dated, setDated] = useState(value !== null);
  const pick = useDayTime(value);
  return (
    <EditSheet
      title="Ends"
      onClose={onClose}
      canDone={!dated || !!pick.at}
      onDone={() => {
        onPick(dated ? new Date(pick.at!).toISOString() : null); // written as the API writes it
        return null;
      }}
    >
      <View style={[s.wrap, dated && s.ends]} accessibilityRole="radiogroup" accessibilityLabel="Ends">
        <Chip label="With ticket sales" on={!dated} onPress={() => setDated(false)} />
        <Chip label="Pick a date" on={dated} onPress={() => setDated(true)} />
      </View>
      {dated && <DayTime label="At" pick={pick} />}
    </EditSheet>
  );
}

const COUPON_KINDS = [{ key: 'percent', label: 'Percent' }, { key: 'amount', label: 'Amount' }] as const;
/** The code, what it takes off, each ticket's price after it, how many and until when (EVENT19; boards Coupon,
 * CouponUsed). Once an order was made on it (`locked`), its code and what it takes off are fixed and it's stopped, never
 * deleted. `coupon` and `types` (the priced ones) follow what's read again; what was typed stays (followDraft). `later`:
 * the later dates it can go to (laterDates). `onSave` sends a new one (`later`: on those too) or what changed. */
export function CouponSheet({ coupon: c, types, later, onClose, onSave, onStop, onStart, onDelete }: {
  coupon: TeamCoupon | null;
  types: TicketType[];
  later: number | null;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<string | null>;
  onStop: (later: boolean) => Promise<string | null>;
  onStart: () => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const { said } = useAmounts();
  const read = couponSeen(types, c);
  const { saved, locked: fixed } = read;
  const [d, setD] = useState(saved);
  const [seen, setSeen] = useState(read);
  const [lockedNow, setLockedNow] = useState(false); // while the sheet was open
  // Set while rendering, as useLoad does.
  if (!sameSeen(seen, read)) {
    setSeen(read);
    setD(followDraft(d, seen, read));
    if (fixed !== seen.locked) setLockedNow(fixed);
  }
  const [toLater, setToLater] = useState(true);
  const [ends, setEnds] = useState(false);
  const put = (p: Partial<CouponDraft>) => setD({ ...d, ...p });
  const view = couponView(d, types, c);
  const line = [lockedNow && LOCKED_NOW, view.line].filter(Boolean).join(' ');
  const save = () => {
    const body = couponBody(d, types, c, later !== 0 && toLater);
    return body && onSave(body);
  };
  const percent = d.kind === 'percent';
  const math = c ? tookOffMath(c, types) : '';
  const pills: Record<'start' | 'stop' | 'delete', Drop> = {
    start: { label: 'Start it again', doing: 'Starting…', run: () => startAgain(view.why, save, onStart) },
    stop: {
      label: 'Stop coupon',
      doing: 'Stopping…',
      line: 'Anyone already paying keeps their price.',
      run: () => onStop(false),
      ...(later === 0
        ? { title: `Stop ${c?.code}?`, yes: 'Stop' }
        : { title: `Stop ${c?.code} on ${laterWord(later).replace('The', 'the')} too?`, yes: 'Only this date', also: { yes: 'Later dates too', run: () => onStop(true) } }),
    },
    delete: { label: 'Delete coupon', doing: 'Deleting…', title: `Delete ${c?.code}?`, yes: 'Delete', run: onDelete },
  };
  return (
    <EditSheet title="Coupon" onClose={onClose} onDone={save} canDone={view.ok} drop={couponPills(c, later).map((k) => pills[k])}>
      {fixed ? (
        <View style={[s.box, s.askBox, s.fixed]} accessible accessibilityLabel={`Code, ${c?.code}`}>
          <Text style={s.code} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
            {c?.code}
          </Text>
        </View>
      ) : (
        <TextInput
          accessibilityLabel="Code, 4 to 20 letters and numbers"
          value={d.code}
          onChangeText={(t) => put({ code: codeOf(t) })}
          placeholder="Code"
          placeholderTextColor={stoneAt(0.48)}
          selectionColor={color.accent}
          style={[s.box, s.code]}
          autoCapitalize="characters"
          autoCorrect={false}
          spellCheck={false}
          maxLength={20}
        />
      )}
      <View style={s.gapRow}>
        <View style={s.kindRow} accessibilityRole="radiogroup" accessibilityLabel="What it takes off">
          {COUPON_KINDS.map((k) => (
            <Chip key={k.key} label={k.label} on={k.key === d.kind} disabled={fixed} onPress={() => k.key !== d.kind && put({ kind: k.key, off: k.key === saved.kind ? saved.off : '' })} />
          ))}
        </View>
        <View style={[s.box, s.offBox, fixed && s.fixed]}>
          {!percent && <Text style={s.code}>₹</Text>}
          <TextInput
            accessibilityLabel={percent ? 'Percent off each ticket' : 'Rupees off each ticket'}
            value={d.off}
            onChangeText={(t) => put({ off: t.replace(/\D/g, '') })}
            editable={!fixed}
            placeholder={percent ? '20' : '100'}
            placeholderTextColor={stoneAt(0.48)}
            selectionColor={color.accent}
            style={[s.code, s.offInput]}
            keyboardType="number-pad"
            maxLength={percent ? 3 : 6}
          />
          {percent && <Text style={s.code}>%</Text>}
        </View>
      </View>
      <Group style={s.cutoff}>
        {view.rows.map((t) => (
          <Pressable key={t.id} onPress={() => put({ skip: t.on ? [...d.skip, t.id] : d.skip.filter((x) => x !== t.id) })} accessibilityRole="checkbox" accessibilityState={{ checked: t.on }} accessibilityLabel={`${t.name}, ${t.math}, ${t.price}`} style={({ pressed }) => [s.row, s.tall, pressed && s.pressed]}>
            <View style={s.standText}>
              <Text style={s.askText}>{t.name}</Text>
              <Text style={[s.note, s.flush]}>
                <Figures show>{t.math}</Figures>
              </Text>
            </View>
            <Text style={[s.price, !t.on && s.prefix]}>{t.price}</Text>
            <Svg width={18} height={18} viewBox="0 0 16 16" opacity={t.on ? 1 : 0}>
              <Path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke={color.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
        ))}
      </Group>
      {!!line && (
        <Text style={[s.note, s.gap, s.inset]} accessibilityLiveRegion="polite">
          <Figures show>{line}</Figures>
        </Text>
      )}
      <Group style={s.more}>
        {c && fixed && (
          <View style={s.row} accessible accessibilityLabel={`Used, ${whole(c.used)}`}>
            <Text style={[s.label, s.long]}>Used</Text>
            <Text style={s.price}>{whole(c.used)}</Text>
          </View>
        )}
        {c && fixed && (
          // What it cost so far, not a price being set, so Hide amounts hides it.
          <View style={[s.row, s.tall]} accessible accessibilityLabel={said(`Taken off, ${rupees(c.tookOffPaise)}`)}>
            <View style={s.standText}>
              <Text style={s.askText}>Taken off</Text>
              {!!math && <Amount style={[s.note, s.flush]}>{math}</Amount>}
            </View>
            <Amount style={s.price}>{rupees(c.tookOffPaise)}</Amount>
          </View>
        )}
        <InputRow label="How many tickets" value={d.uses} onChangeText={(t) => put({ uses: t.replace(/\D/g, '') })} placeholder="No limit" keyboardType="number-pad" maxLength={6} accessibilityLabel="How many tickets, blank for no limit" />
        <OpenRow label="Ends" value={d.endsAt ? momentLabel(Date.parse(d.endsAt)) : 'With ticket sales'} onPress={() => setEnds(true)} />
      </Group>
      {!c && later !== 0 && (
        <>
          <Group style={s.gap}>
            <SwitchRow label={`${laterWord(later)} too`} on={toLater} onChange={setToLater} />
          </Group>
          <Text style={[s.note, s.inset]}>Each counts its own.</Text>
        </>
      )}
      {ends && <EndsSheet value={d.endsAt} onClose={() => setEnds(false)} onPick={(endsAt) => put({ endsAt })} />}
    </EditSheet>
  );
}

// ---------- With: the other hosts on the event ----------

/** Up, Down and Remove, a search that adds one, and Done, which sends the list whole with the one it started from. If
 * someone changed it since (409 stale), it's read again and the sheet says so. */
export function ActsSheet({ id, ownHostId, loaded, onClose, onSaved }: { id: string; ownHostId: string; loaded: TeamAct[]; onClose: () => void; onSaved: (list: TeamAct[] | null) => void }) {
  const base = useRef(loaded).current; // the list as the sheet opened: the one the PUT says it changes
  const [list, setList] = useState(loaded);
  const [stale, setStale] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; hosts: HostCard[] } | null>(null);
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let live = true;
    const wait = setTimeout(async () => {
      const r = await api.call<{ events: EventCard[]; hosts: HostCard[] }>('GET', `/public/search?q=${encodeURIComponent(term)}`);
      if (live) setFound({ q: term, hosts: r.ok ? r.data.hosts : [] });
    }, 300);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [term]);
  const results = found?.q === term && term.length >= 2 ? pickable(found.hosts, list, ownHostId) : [];
  const save = async () => {
    if (!actsChanged(base, list)) return null;
    const r = await api.authed<TeamAct[]>('PUT', `/events/${id}/acts`, actsBody(base, list));
    if (r.ok) {
      onSaved(r.data);
      return null;
    }
    if (r.status === 409 && r.error.error === 'stale') {
      onSaved(null); // read again
      setStale(true);
      return 'Someone changed the acts since you opened them. Close, and make your changes again.';
    }
    return r.error.message;
  };
  return (
    <EditSheet title="With" onClose={onClose} onDone={save} canDone={!stale}>
      {list.length > 0 && (
        <Group>
          {list.map((a, i) => (
            <View key={a.hostId} style={s.row}>
              <Text style={s.label} numberOfLines={1}>
                {actName(a)}
              </Text>
              {i > 0 && <Pill label="Up" spoken={`Move ${actName(a)} up`} onPress={() => setList(moveAct(list, i, -1))} />}
              {i < list.length - 1 && <Pill label="Down" spoken={`Move ${actName(a)} down`} onPress={() => setList(moveAct(list, i, 1))} />}
              <Pill label="Remove" spoken={`Remove ${actName(a)}`} onPress={() => setList(removeAct(list, i))} />
            </View>
          ))}
        </Group>
      )}
      {list.length < MAX_EVENT_ACTS ? (
        <>
          <TextInput
            accessibilityLabel="Find a host on Orbit"
            value={q}
            onChangeText={setQ}
            placeholder="Find a host on Orbit"
            placeholderTextColor={stoneAt(0.48)}
            selectionColor={color.accent}
            style={[s.box, list.length > 0 && s.gap]}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={80}
          />
          {results.length > 0 && (
            <Group style={s.gap}>
              {results.map((h) => (
                <OpenRow key={h.id} label={h.name} value={[h.kind, h.city].filter(Boolean).join(' · ')} onPress={() => setList(addAct(list, h, ownHostId))} />
              ))}
            </Group>
          )}
        </>
      ) : (
        <Text style={s.note}>
          <Figures>{`That’s ${MAX_EVENT_ACTS} acts, the most an event can have.`}</Figures>
        </Text>
      )}
    </EditSheet>
  );
}

const ROW = 52; // a row's least height
const s = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '92%', paddingTop: 10, paddingHorizontal: 20, borderTopLeftRadius: 33, borderTopRightRadius: 33, borderCurve: 'continuous', overflow: 'hidden', borderTopWidth: 1, borderColor: stoneAt(0.14), backgroundColor: color.ground },
  sheetFace: { backgroundColor: stoneAt(0.04) },
  grab: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: stoneAt(0.3) },
  head: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: font.title, fontSize: 20, lineHeight: 26, color: color.text },
  x: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  xMark: { width: 14, height: 14, tintColor: color.text },
  body: { marginTop: 20, flexGrow: 0 },
  error: { marginTop: 12 },
  done: { marginTop: 16 },
  answers: { flexDirection: 'row', gap: 8 },
  answer: { flex: 1 },
  group: { paddingVertical: 2, borderWidth: 1, borderColor: stoneAt(0.12), borderRadius: 33, borderCurve: 'continuous' },
  rowWrap: { marginHorizontal: 16 },
  line: { borderTopWidth: 1, borderTopColor: stoneAt(0.12) },
  row: { minHeight: ROW, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flexShrink: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  value: { flex: 1, minWidth: 0, textAlign: 'right', fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  add: { fontFamily: font.label, color: color.text },
  longRow: { paddingVertical: 14 },
  long: { flex: 1, minWidth: 0 },
  short: { flex: 0 },
  codeWords: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 2 },
  codeName: { flexGrow: 1, maxWidth: '100%' },
  chevron: { width: 14, height: 14, tintColor: color.secondary },
  flip: { transform: [{ scaleX: -1 }] },
  pressed: { opacity: 0.7 },
  off: { opacity: 0.4 },
  input: { flex: 1, minWidth: 0, height: 52, textAlign: 'right', fontFamily: font.text, fontSize: 15, color: color.text },
  prefix: { flex: 0, color: color.secondary },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.08) },
  chipOn: { backgroundColor: color.text, borderColor: color.text },
  chipText: { fontFamily: font.label, fontSize: 14, color: color.text },
  chipTextOn: { color: color.ground },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inRow: { paddingBottom: 12 },
  box: { height: 52, paddingHorizontal: 20, borderRadius: 26, borderWidth: 1, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.06), fontFamily: font.text, fontSize: 16, color: color.text },
  boxTall: { height: 160, paddingTop: 14, paddingBottom: 14, borderRadius: 22, borderCurve: 'continuous', textAlignVertical: 'top' },
  askBox: { height: 'auto', minHeight: 52, paddingVertical: 14 },
  askText: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  kinds: { marginTop: 16 },
  choice: { textAlign: 'left', fontSize: 16 },
  drop: { width: 44, height: 44, marginRight: -14, alignItems: 'center', justifyContent: 'center' },
  dropMark: { width: 12, height: 12, tintColor: color.secondary },
  gap: { marginTop: 12 },
  code: { ...figures, fontSize: 18, letterSpacing: 0.4, color: color.text },
  fixed: { borderColor: stoneAt(0.12), backgroundColor: 'transparent' },
  kindRow: { flexDirection: 'row', gap: 8 },
  offBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  offInput: { flex: 1, minWidth: 0, height: 50, padding: 0 },
  tall: { minHeight: 64 },
  price: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  more: { marginTop: 20 },
  ends: { marginBottom: 20 },
  cutoff: { marginTop: 24 },
  gapRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, marginTop: 0 },
  calHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  calTitle: { flex: 1, textAlign: 'center', fontSize: 16, lineHeight: 22, color: color.text },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cal: { marginTop: 4, flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { height: 24, textAlign: 'center', fontFamily: font.text, fontSize: 12, lineHeight: 24, color: color.secondary },
  disc: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, color: color.text },
  past: { color: stoneAt(0.3) },
  h3: { marginTop: 24, marginBottom: 12, fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  rail: { marginHorizontal: -20 },
  railIn: { paddingHorizontal: 20, gap: 8 },
  summary: { marginTop: 28, textAlign: 'center', fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  note: { marginTop: 8, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  center: { marginTop: 20, textAlign: 'center' },
  foot: { marginTop: 16, textAlign: 'center' },
  under: { marginTop: 4 },
  flush: { marginTop: 0 },
  inset: { marginHorizontal: 16 },
  warn: { color: functional.amber },
  askHead: { marginTop: 28, fontFamily: font.title, fontSize: 18, lineHeight: 22, color: color.text },
  askNote: { minHeight: 72, paddingTop: 14, paddingBottom: 14, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text, textAlignVertical: 'top' },
  stand: { paddingVertical: 14, gap: 14 },
  standTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  standText: { flex: 1, minWidth: 0, gap: 4 },
  standHead: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  dot: { marginTop: 6, width: 10, height: 10, borderRadius: 5 },
  dotAsked: { borderWidth: 1.5, borderColor: color.accent },
  dotHeld: { backgroundColor: color.accent },
  dotNo: { backgroundColor: functional.amber },
  sure: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sureText: { flex: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
  math: { marginTop: 28, flexDirection: 'row', gap: 16 },
  half: { flex: 1, minWidth: 0, gap: 4 },
  big: { ...figures, fontSize: 28, lineHeight: 30, letterSpacing: -0.5, color: color.text },
  mathLabel: { fontFamily: font.label, fontSize: 14, color: color.text },
});
