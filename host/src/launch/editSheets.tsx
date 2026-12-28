// The event editor's sheets in Event Partner (EVENT6a, plan NB31; boards When, Where and Ticket, approved 23 Dec), and
// the rows they and the editor share. Each sheet saves on Done: `onDone` sends it and answers null, or the refusal in
// words, which stays on the sheet with what was typed. The logic is src/launch/editor.ts; the page is app/edit.tsx.
// Where's Venue row is its own row so that asking an Orbit venue (WhereVenue, EVENT6b) can open from it later.
import { type EventCard, type EventLanguage, type FeePlan, type HostCard, LANGUAGES, MAX_EVENT_ACTS, NO_WORDS, type TeamAct, type TicketType, toggleLanguage } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { Figures, Pill, Wide } from '@orbit/mobile/parts';
import { FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CitySheet } from '../app/request';
import { api } from '../session';
import { actName, actsBody, actsChanged, addAct, moveAct, pickable, removeAct } from './acts';
import { type EventTeam, type Form, LASTS, lastsLabel, paiseOf, quantityOf, startTimes, teamTicketLine, ticketBody, ticketMath, whenSummary } from './editor';
import { istDate, momentLabel } from './money';
import { atIst, dayName, monthDays, monthLabel, partsOf, shiftMonth, timeLabel } from './request';

const CHEVRON = require('../../assets/tabs/chevron.png');
const CLOSE = require('../../assets/tabs/close.png');
type Done = () => Promise<string | null> | string | null;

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

/** A row that opens something: its label, its value at the right (grey; "Add" in full colour when `add`), and a >. */
export function OpenRow({ label, value, add = false, onPress, expanded }: { label: string; value: string; add?: boolean; onPress?: () => void; expanded?: boolean }) {
  const shown = add && !value ? 'Add' : value;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${label}, ${shown || 'none'}`} accessibilityState={expanded === undefined ? undefined : { expanded }} style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <Text style={s.label}>{label}</Text>
      <Text style={[s.value, add && !value && s.add]} numberOfLines={1}>
        <Figures>{shown}</Figures>
      </Text>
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

/** One of a row of choices: the picked one Stone with Charcoal words. `many`: several can be picked. */
export function Chip({ label, on, onPress, many = false }: { label: string; on: boolean; onPress: () => void; many?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={many ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }} hitSlop={4} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>
        <Figures>{label}</Figures>
      </Text>
    </Pressable>
  );
}

// ---------- The sheet ----------

/** A sheet from the foot of the page: grabber, title and X, what's in it, then its refusal line and Done. */
export function EditSheet({ title, onClose, onDone, done = 'Done', canDone = true, children }: { title: string; onClose: () => void; onDone: Done; done?: string; canDone?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flying = useRef(false); // a second tap before the first answer sends nothing
  // onDone answers null (saved: close), words (refused: say it, keep the sheet), or '' (stopped: keep the sheet).
  const finish = async () => {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const why = await onDone();
    flying.current = false;
    setBusy(false);
    if (why === null) onClose();
    else if (why) setError(why);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
          <View style={[StyleSheet.absoluteFill, s.sheetFace]} />
          <View style={s.grab} />
          <View style={s.head}>
            <Text style={s.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
              <Glass style={s.x}>
                <Image source={CLOSE} style={s.xMark} />
              </Glass>
            </Pressable>
          </View>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" style={s.body}>
            {children}
          </ScrollView>
          {error && (
            <View style={s.error}>
              <FailedLine>{error}</FailedLine>
            </View>
          )}
          <View style={s.done}>
            <Wide label={busy ? 'Saving…' : done} onPress={() => void finish()} disabled={busy || !canDone} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Small sheets: a field, or a choice ----------

/** One field: Name, About, a detail, a cancel reason. */
export function TextSheet(p: { title: string; value: string; placeholder?: string; multiline?: boolean; number?: boolean; maxLength: number; done?: string; required?: boolean; onClose: () => void; onDone: (v: string) => ReturnType<Done> }) {
  const [v, setV] = useState(p.value);
  return (
    <EditSheet title={p.title} onClose={p.onClose} onDone={() => p.onDone(v)} done={p.done} canDone={!p.required || !!v.trim()}>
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
  return (
    <EditSheet title={p.title} onClose={p.onClose} onDone={() => p.onDone(v)}>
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
  return (
    <EditSheet title="Language" onClose={onClose} onDone={() => onDone(v)}>
      <View style={s.wrap} accessibilityLabel="Language">
        {[...LANGUAGES, NO_WORDS].map((l) => (
          <Chip key={l.slug} label={l.label} many on={v.includes(l.slug)} onPress={() => setV(toggleLanguage(v, l.slug))} />
        ))}
      </View>
    </EditSheet>
  );
}

// ---------- When ----------

/** The month, Starts every half hour still ahead, Lasts, and the summary: India time, whatever the phone's zone. The
 * stored start is always a chip on its day, even past or off the half hour, so a started event can still change how
 * long it lasts. */
export function WhenSheet({ startsAt, minutes, onClose, onDone }: { startsAt: string | null; minutes: number | null; onClose: () => void; onDone: (startsAt: string, minutes: number) => ReturnType<Done> }) {
  const now = Date.now();
  const thisMonth = istDate(now).slice(0, 7);
  const was = startsAt ? partsOf(startsAt) : null;
  const first = was && was.day.slice(0, 7) < thisMonth ? was.day.slice(0, 7) : thisMonth;
  const [month, setMonth] = useState(was?.day.slice(0, 7) ?? thisMonth);
  const [day, setDay] = useState<string | null>(was?.day ?? null);
  const [min, setMin] = useState<number | null>(was?.min ?? null);
  const [lasts, setLasts] = useState(minutes ?? 120);
  const ahead = day ? startTimes(day, now) : [];
  const times = was && day === was.day && !ahead.includes(was.min) ? [...ahead, was.min].sort((a, b) => a - b) : ahead;
  const ready = !!day && min !== null && times.includes(min);
  const lastsChips = LASTS.includes(lasts) ? LASTS : [lasts, ...LASTS];
  return (
    <EditSheet title="When" onClose={onClose} onDone={() => onDone(atIst(day!, min!), lasts)} canDone={ready}>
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
      <Text style={s.h3}>Starts</Text>
      {day ? (
        <Rail label="Starts" scrollTo={min === null ? 0 : Math.max(0, times.indexOf(min))}>
          {times.map((t) => (
            <Chip key={t} label={timeLabel(t)} on={t === min} onPress={() => setMin(t)} />
          ))}
        </Rail>
      ) : (
        <Text style={s.note}>Pick a day first.</Text>
      )}
      <Text style={s.h3}>Lasts</Text>
      <Rail label="Lasts">
        {lastsChips.map((m) => (
          <Chip key={m} label={lastsLabel(m)} on={m === lasts} onPress={() => setLasts(m)} />
        ))}
      </Rail>
      <Text style={s.summary} accessibilityLiveRegion="polite">
        <Figures>{ready ? whenSummary(day!, min!, lasts) : ' '}</Figures>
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

/** Venue, Address, Area and City (the whole place or none), then Also online with its link. */
export function WhereSheet({ form, onClose, onDone }: { form: Form; onClose: () => void; onDone: (p: Partial<Form>) => ReturnType<Done> }) {
  const [w, setW] = useState({ venue: form.venue, address: form.address, area: form.area, city: form.city, online: form.online, onlineLink: form.onlineLink });
  const [city, setCity] = useState(false);
  const put = (p: Partial<typeof w>) => setW({ ...w, ...p });
  return (
    <EditSheet title="Where" onClose={onClose} onDone={() => onDone(w)}>
      <Group>
        <InputRow label="Venue" value={w.venue} onChangeText={(venue) => put({ venue })} placeholder="Punchline Studio" maxLength={120} />
        <InputRow label="Address" value={w.address} onChangeText={(address) => put({ address })} placeholder="12th Main, HAL 2nd Stage" maxLength={300} />
        <InputRow label="Area" value={w.area} onChangeText={(area) => put({ area })} placeholder="Indiranagar" maxLength={80} />
        <OpenRow label="City" value={w.city ?? ''} add onPress={() => setCity(true)} />
      </Group>
      <Group style={s.gap}>
        <SwitchRow label="Also online" on={w.online} onChange={(online) => put({ online })} />
        {w.online && <InputRow label="Link" value={w.onlineLink} onChangeText={(onlineLink) => put({ onlineLink })} placeholder="Add the stream link" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={500} />}
      </Group>
      {city && (
        <CitySheet
          chosen={w.city}
          onPick={(c) => {
            put({ city: c });
            setCity(false);
          }}
          onClose={() => setCity(false)}
        />
      )}
    </EditSheet>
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
  onRemove?: () => Promise<string | null>; // a refusal in words, else null (the page closes the sheet)
}) {
  const start = ticket && ticket.pricePaise ? (ticket.pricePaise % 100 ? (ticket.pricePaise / 100).toFixed(2) : String(ticket.pricePaise / 100)) : '';
  const [name, setName] = useState(ticket?.name ?? '');
  const [rupees, setRupees] = useState(start);
  const [qty, setQty] = useState(ticket?.quantity?.toString() ?? '');
  const [per, setPer] = useState(ticket?.perPersonLimit ?? 10);
  const [teams, setTeams] = useState(!!ticket?.team);
  const [perOpen, setPerOpen] = useState(false);
  const [note, setNote] = useState(ticket?.note ?? '');
  const [removeError, setRemoveError] = useState<string | null>(null);
  const keepPrice = !!ticket && rupees === start;
  const paise = keepPrice ? ticket!.pricePaise : paiseOf(rupees);
  const quantity = quantityOf(qty);
  const ok = !!name.trim() && paise !== null && !Number.isNaN(quantity);
  const body = () => ticketBody({ name, pricePaise: paise!, quantity, perPersonLimit: per, note, team: teams }, ticket);
  const math = fees && fees !== 'none' && 'plan' in fees && paise ? ticketMath(paise, fees.plan, fees.included) : null;
  return (
    <EditSheet title={ticket ? ticket.name : 'New ticket'} done={ticket ? 'Save ticket' : 'Add ticket'} canDone={ok} onClose={onClose} onDone={() => (ticket && !Object.keys(body()).length ? null : onSave(body()))}>
      <Group>
        <InputRow label="Name" value={name} onChangeText={setName} placeholder="General" maxLength={60} />
        <InputRow label="Price" prefix="₹" value={rupees} onChangeText={setRupees} placeholder="Free" keyboardType="number-pad" maxLength={10} accessibilityLabel="Price in rupees, blank for free" />
        <InputRow label="How many" value={qty} onChangeText={setQty} placeholder="No limit" keyboardType="number-pad" maxLength={7} accessibilityLabel="How many tickets" />
        {team && <SwitchRow label="Team ticket" on={teams} onChange={setTeams} />}
      </Group>
      {team && teams && <Text style={s.note}><Figures>{teamTicketLine(team)}</Figures></Text>}
      {paise === null && <Text style={s.note}><Figures>A price is whole rupees, up to ₹10,00,000.</Figures></Text>}
      {math && (
        <View style={s.math}>
          <View style={s.half}>
            <Text style={s.big}>{math.buyers}</Text>
            <Text style={s.mathLabel}>Buyers pay</Text>
            <Text style={s.note}><Figures>{math.buyersMath}</Figures></Text>
          </View>
          <View style={s.half}>
            <Text style={s.big}>{math.keep}</Text>
            <Text style={s.mathLabel}>You keep</Text>
            <Text style={s.note}><Figures>{math.keepMath}</Figures></Text>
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
      {onRemove && (
        <View style={s.gapRow}>
          <Pill label="Remove ticket" onPress={() => void onRemove().then(setRemoveError)} />
        </View>
      )}
      {removeError && (
        <View style={s.gap}>
          <FailedLine>{removeError}</FailedLine>
        </View>
      )}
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
  group: { paddingVertical: 2, borderWidth: 1, borderColor: stoneAt(0.12), borderRadius: 33, borderCurve: 'continuous' },
  rowWrap: { marginHorizontal: 16 },
  line: { borderTopWidth: 1, borderTopColor: stoneAt(0.12) },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flexShrink: 0, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  value: { flex: 1, minWidth: 0, textAlign: 'right', fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  add: { fontFamily: font.label, color: color.text },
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
  gap: { marginTop: 12 },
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
  math: { marginTop: 28, flexDirection: 'row', gap: 16 },
  half: { flex: 1, minWidth: 0, gap: 4 },
  big: { ...figures, fontSize: 28, lineHeight: 30, letterSpacing: -0.5, color: color.text },
  mathLabel: { fontFamily: font.label, fontSize: 14, color: color.text },
});
