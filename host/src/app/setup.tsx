// Venue's sheets (Station take 4), one route for each edit by `what`: a kind (or a new one), a day's hours, how long
// before the start players can cancel, inviting Desk or an Admin, removing someone, withdrawing an invite, and the
// place or desk phone. From the Play and Hosts flow docs:
// - a kind (kindFrom in src/station/venue.ts), in the new look (Play Partner NewKind and NewKindPitch, approved 23 Dec
//   2026; plan NB28 PLAY10): label-left rows; How many, refused below the most booked at once with the time named; the
//   price an hour, with Players pay and You get on the venue's fee plan (contract feeTerms) and the math; co-op for two
//   and games (gaming only); off-peak; Slots, which Orbit sets. Orbit's bubble only when a price changes (or a refusal),
//   Save only when something changed, Archive in two taps and Restore, the sheet staying up;
// - hours: open or closed for that weekday, opening before closing and at most a day long; today's are refused while
//   bookings fall outside them;
// - invites: Desk starts on Accept and never ends on its own; an Admin starts once you confirm it's them; 14 days.
// Cancelling and refunding a booking by hand is on the web Console (Play: Admins refund a slot by hand). Admins only.
// Each save goes to the API (S5) and the sheet stays up until it answers: a refusal (a 409 naming the bookings in the
// way, a field the contract refuses, no answer) shows here, a success closes it. The API checks bookings in the way
// itself. There's also the first setup (`first`), a kind's Archive, and confirming an accepted Admin.
// The first setup is in the new look (Play Partner NewSetup, approved 23 Dec 2026; plan NB28 PLAY6): Orbit's bubble says
// what's missing, label-left rows, and Save stays off until the map pin reads as Google Maps gives it; once saved it says
// so and Add what players book opens the kind sheet.
// ponytail: a station's 4:3 photo waits for uploads.
import { Figures } from '@orbit/mobile/parts';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, TextInput, View } from 'react-native';

import { useHostMoney } from '../hostMoney';
import { hourLabel, setupOk, setupWhy } from '../launch/request';
import { nums } from '../launch/ui';
import { Line, LineInput, Lines } from './request';
import { paiseFrom } from '../money';
import { hourWord } from '../station/day';
import { useStation, useVenue } from '../station/state';
import { Chip, close, Pill, Round, Sheet, SheetSays, Stepper, styles as ui } from '../station/ui';
import { contactOk, countWhy, hourMath, hoursOk, kindChanged, kindForm, kindFrom, mostBooked, phoneOk, pinFrom, plural, repriced, slotsLine } from '../station/venue';
import { variants } from '../../variants';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Setup() {
  const p = useLocalSearchParams<{ what: string; type?: string; dow?: string; name?: string; contact?: string; role?: string; key?: string }>();
  const st = useVenue();
  const { role, venue: v, setup: s, now } = st;
  const done = useRef(false);
  const up = useRef(true); // swiped away mid-write: a refusal goes to the Venue tab
  useEffect(() => () => void (up.current = false), []);
  const [busy, setBusy] = useState(false);
  const [arming, setArming] = useState(false); // Archive's first tap; a second within 3 seconds archives
  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 3000);
    return () => clearTimeout(t);
  }, [arming]);
  const [why, setWhy] = useState<string>();
  const [saved, setSaved] = useState(false); // the first setup went in: the sheet stays, to add what players book
  const [archived, setArchived] = useState<boolean | null>(null); // a kind archived or restored here, till the venue says so
  // The person or invite as the sheet opened, so it never turns into the next one while it closes. By seat id.
  const [who] = useState(() => (p.name ? s?.team.find((m) => m.id === p.name) : undefined));
  const [invite] = useState(() => (p.contact ? s?.invites.find((x) => x.id === p.contact) : undefined));
  // A kind, archived ones too (they open here to Restore).
  const t = p.type ? (v.types.find((x) => x.id === p.type) ?? s?.archived?.find((x) => x.id === p.type)) : undefined;
  const money = useHostMoney(p.what === 'kind' ? st.seat?.hostId : null); // the fee plan, for Players pay and You get
  // The day again as a kind opens, so How many counts the bookings as they are now (mostBooked).
  const reloadDay = useStation().load.reload;
  useEffect(() => void (p.what === 'kind' && p.type && reloadDay()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [was] = useState(() => kindForm(t, v.open));
  const day = p.dow !== undefined ? s?.week[Number(p.dow)] : null;
  // The form, from what's there now. One state object, so each mode keeps its own fields.
  const [f, setF] = useState(() => ({
    ...was,
    open: day ? 'yes' : 'no',
    from: p.what === 'first' ? 10 : (day?.[0] ?? v.open[0]), // a day that opens at midnight keeps its 0
    to: p.what === 'first' ? 22 : (day?.[1] ?? v.open[1]),
    cutoff: (s?.cutoff ?? 120) / 60,
    role: p.role ?? 'Desk',
    contact: '',
    value: p.key === 'address' ? (s?.address ?? '') : p.key === 'deskPhone' ? (s?.deskPhone ?? '') : '',
    // A first kind says which it is; the first setup and the Place sheet's other fields.
    tile: v.types[0]?.whole ? 'sports' : 'gaming',
    area: s?.area ?? '',
    pin: s?.pin ? `${s.pin.lat}, ${s.pin.lng}` : '',
    phone: '',
  }));
  // A pitch or court is booked whole: a kind keeps what it is; a new one says (starting as the venue's first kind).
  const gaming = t ? !t.whole : f.tile === 'gaming';
  const set = (k: keyof typeof f, val: string | number) => {
    setWhy(undefined);
    setArming(false);
    setF((x) => ({ ...x, [k]: val }));
  };
  useEffect(() => {
    if (role !== 'admin') close(); // settings are an Admin's
  }, [role]);
  useEffect(() => {
    if (why) AccessibilityInfo.announceForAccessibility(why); // a refusal is heard, not only seen
  }, [why]);
  // The first setup: Orbit greets first, then says what's missing, heard as well as seen.
  const form = { address: f.value, area: f.area, pin: f.pin, phone: f.phone };
  const missing = p.what === 'first' && (f.value || f.area || f.pin || f.phone) ? setupWhy(form) : null;
  useEffect(() => {
    if (missing) AccessibilityInfo.announceForAccessibility(missing);
  }, [missing]);
  if (role !== 'admin' || (!s && p.what !== 'first')) return null;

  // One save at a time; the sheet closes once it went in (or does `then`), and says why when it didn't.
  const finish = async (run: () => Promise<string | null>, then = close) => {
    if (done.current) return;
    done.current = true;
    setBusy(true);
    const line = await run();
    done.current = false;
    if (!up.current) return void (line && st.tell(line)); // already closed: nothing to close, the tab says it
    setBusy(false);
    if (line) setWhy(line);
    else then();
  };
  const input = (k: 'contact' | 'value' | 'area' | 'pin', label: string, placeholder: string) => (
    <View style={ui.field}>
      <Text style={ui.label}>{label}</Text>
      <TextInput
        value={String(f[k])}
        onChangeText={(x) => set(k, x)}
        placeholder={placeholder}
        placeholderTextColor={ui.label.color}
        keyboardType={k === 'contact' ? 'email-address' : 'default'}
        autoCapitalize={k === 'contact' || k === 'pin' ? 'none' : 'sentences'}
        autoCorrect={false}
        accessibilityLabel={label}
        style={ui.input}
      />
    </View>
  );
  const chips = (k: 'op' | 'open' | 'cutoff' | 'role' | 'tile', opts: [string | number, string][]) => (
    <View style={ui.chips}>
      {opts.map(([val, label]) => (
        <Chip key={String(val)} label={label} on={f[k] === val} onPress={() => set(k, val)} />
      ))}
    </View>
  );
  // An hour with − and +, between `min` and `max` (past 24 is the next morning).
  const hour = (k: 'from' | 'to', label: string, min: number, max: number) => (
    <View style={ui.frow}>
      <Text style={ui.label}>{label}</Text>
      <View style={ui.stepper}>
        <Round glyph="−" label={`${label} earlier`} disabled={f[k] <= min} onPress={() => set(k, f[k] - 1)} />
        <Text style={[ui.count, { minWidth: 72 }]}>{hourWord(f[k])}</Text>
        <Round glyph="+" label={`${label} later`} disabled={f[k] >= max} onPress={() => set(k, f[k] + 1)} />
      </View>
    </View>
  );

  if (p.what === 'kind') {
    if (p.type && !t) return null; // a kind that's gone
    const offTo = Math.min(v.open[1], 24);
    const gone = archived ?? (!!t && !v.types.some((x) => x.id === t.id));
    const unit = t?.unit[0] ?? f.unit.trim();
    const made = kindFrom(f, t, v.open, gaming, `k${Date.now()}`);
    const changed = kindChanged(f, was);
    const floor = t ? countWhy(t, f.count, mostBooked(st.claims, t.id, now), now) : null;
    const wrong = floor ?? ('why' in made ? made.why : null);
    const price = paiseFrom(f.price); // its own, so Players pay and You get don't go when another field is wrong
    const m = price && money.data ? hourMath(price, money.data.plan, money.data.feeIncluded) : null;
    const says = why ?? (gone ? 'Archived. Players can’t book it; Restore brings it back.' : changed && wrong ? wrong : t && repriced(f, was) ? 'New prices apply to new bookings. Booked ones keep what they paid.' : null);
    const hourRow = (k: 'opFrom' | 'opTo', label: string, min: number, max: number) => (
      <Line label={label}>
        <View style={ui.stepper}>
          <Round glyph="−" label={`${label} earlier`} disabled={f[k] <= min} onPress={() => set(k, f[k] - 1)} />
          <Text style={[ui.count, { minWidth: 64 }]}>{hourLabel(f[k])}</Text>
          <Round glyph="+" label={`${label} later`} disabled={f[k] >= max} onPress={() => set(k, f[k] + 1)} />
        </View>
      </Line>
    );
    const rupeeRow = (k: 'price' | 'coop' | 'opPrice', label: string, placeholder: string, spoken: string) => (
      <Line label={label}>
        <View style={kind.money}>
          {(k !== 'coop' || !!f.coop.trim()) && <Text style={kind.num}>₹</Text>}
          <TextInput
            value={f[k]}
            onChangeText={(x) => set(k, x)}
            placeholder={placeholder}
            placeholderTextColor={stoneAt(0.4)}
            selectionColor={color.accent}
            keyboardType="decimal-pad"
            accessibilityLabel={spoken}
            style={[kind.num, kind.input]}
          />
        </View>
      </Line>
    );
    const split = (label: string, value: string, math: string) => (
      <View accessible accessibilityLabel={`${label}, ${value}, ${math}`}>
        <Line label={label}>
          <View style={kind.split}>
            <Text style={kind.num}>{value}</Text>
            <Text style={kind.math}>
              <Figures>{math}</Figures>
            </Text>
          </View>
        </Line>
      </View>
    );
    return (
      <Sheet title={!t ? 'Add a kind' : gone ? `${t.name} · archived` : f.name.trim() || t.name}>
        <Lines flush>
          {!t && (
            <Line label="Kind">
              {chips('tile', [
                ['gaming', 'Gaming'],
                ['sports', 'Sports'],
              ])}
            </Line>
          )}
          <LineInput label="Name" value={f.name} onChangeText={(x) => set('name', x)} placeholder={gaming ? 'Gaming PCs' : '5-a-side football'} autoCorrect={false} />
          {!t && <LineInput label="One is called" value={f.unit} onChangeText={(x) => set('unit', x)} placeholder={gaming ? 'PC' : 'pitch'} autoCorrect={false} />}
          <Line label={`How many ${t?.unit[1] ?? (unit ? plural(unit) : '')}`.trim()}>
            <Stepper n={f.count} min={1} max={200} onChange={(n) => set('count', n)} label={t?.unit[1] ?? 'of them'} />
          </Line>
          {rupeeRow('price', 'Price an hour', gaming ? '162' : '1200', 'Price an hour in rupees')}
          {m && split('Players pay', m.pay, m.payMath)}
          {m && split('You get', m.get, m.getMath)}
          {gaming && rupeeRow('coop', 'Co-op for two', 'None', 'Co-op price an hour for two, in rupees')}
          <Line label="Off-peak" block>
            {chips('op', [
              ['none', 'None'],
              ['weekdays', 'Weekdays'],
              ['every', 'Every day'],
            ])}
          </Line>
          {f.op !== 'none' && hourRow('opFrom', 'From', v.open[0], f.opTo - 1)}
          {f.op !== 'none' && hourRow('opTo', 'To', f.opFrom + 1, offTo)}
          {f.op !== 'none' && rupeeRow('opPrice', 'Off-peak price', '120', 'Off-peak price an hour in rupees')}
          {gaming && <LineInput label="Games" value={f.games} onChangeText={(x) => set('games', x)} placeholder="Valorant, CS2" autoCorrect={false} />}
          <Line label="Slots">
            <Text style={kind.slots}>
              <Figures>{slotsLine(gaming, unit)}</Figures>
            </Text>
          </Line>
        </Lines>
        {says && <SheetSays text={says} />}
        <Pill
          wide
          label="Save"
          disabled={busy || gone || !changed || !!wrong}
          onPress={() => 'kind' in made && !floor && void finish(() => st.saveKind(made.kind, gaming ? 'gaming' : 'sports'))}
        />
        {t && (
          <View style={kind.archive}>
            <Pill
              label={gone ? 'Restore' : arming ? 'Archive? Tap again' : `Archive ${t.name}`}
              spoken={gone ? `Restore ${t.name}` : undefined}
              disabled={busy}
              onPress={() =>
                gone
                  ? void finish(() => st.archiveKind(t.id, false), () => setArchived(false))
                  : arming
                    ? void finish(() => st.archiveKind(t.id), () => (setArming(false), setArchived(true)))
                    : setArming(true)
              }
            />
          </View>
        )}
      </Sheet>
    );
  }

  if (p.what === 'day' && p.dow !== undefined) {
    const dow = Number(p.dow);
    const today = new Date(now + 330 * 60_000).getUTCDay(); // today's India calendar day
    return (
      <Sheet title={DAY_NAMES[dow]} note={dow === today ? 'Today' : 'Every week'}>
        {chips('open', [
          ['yes', 'Open'],
          ['no', 'Closed'],
        ])}
        {f.open === 'yes' && (
          <>
            {hour('from', 'Opens', 0, Math.min(f.to - 1, 23))}
            {hour('to', 'Closes', f.from + 1, Math.min(f.from + 24, 30))}
          </>
        )}
        {why && <SheetSays text={why} />}
        <Pill
          wide
          label="Save"
          disabled={busy}
          onPress={() => {
            const open: [number, number] | null = f.open === 'yes' ? [f.from, f.to] : null;
            if (open && !hoursOk(open)) return setWhy('It opens before it closes, for a day at most, closing by 6 AM.');
            void finish(() => st.changeSetup((x) => ({ ...x, week: x.week.map((w, i) => (i === dow ? open : w)) })));
          }}
        />
      </Sheet>
    );
  }

  if (p.what === 'cutoff') {
    return (
      <Sheet title="Players can cancel" note="Their price back, the buyer fee kept">
        {chips('cutoff', [
          [1, '1 hour before'],
          [2, '2 hours'],
          [4, '4 hours'],
          [12, '12 hours'],
          [24, 'A day'],
        ])}
        <SheetSays text="After that the ticket says it starts too soon to cancel; you can still refund by hand from the booking on the web Console." />
        {why && <SheetSays text={why} />}
        <Pill wide label="Save" disabled={busy} onPress={() => void finish(() => st.changeSetup((x) => ({ ...x, cutoff: Math.round(Number(f.cutoff) * 60) })))} />
      </Sheet>
    );
  }

  if (p.what === 'add') {
    const desk = f.role === 'Desk';
    return (
      <Sheet title={desk ? 'Add Desk' : 'Add an Admin'} note={`To ${v.name}`}>
        {chips('role', [
          ['Desk', 'Desk'],
          ['Admin', 'Admin'],
        ])}
        {input('contact', 'Phone or email', '+91 90000 22010')}
        {why && <SheetSays text={why} />}
        <SheetSays
          text={
            desk
              ? `They start when they accept, in ${variants.station.name}: walk-ins, blocks and no-shows, with names, stations and hours. Never money, prices or settings. Desk never ends on its own; remove them here.`
              : 'They start once you confirm it’s them after they accept. Admins see everything.'
          }
        />
        <Pill
          wide
          label="Send invite"
          disabled={busy}
          onPress={() => {
            const contact = f.contact.trim();
            if (!contactOk(contact)) return setWhy('A phone number or an email, please.');
            const key = contact.replace(/[\s-]/g, '').toLowerCase();
            if (s!.invites.some((x) => x.contact.replace(/[\s-]/g, '').toLowerCase() === key)) return setWhy('They’re invited already.');
            void finish(() => st.invite(contact, desk ? 'Desk' : 'Admin'));
          }}
        />
      </Sheet>
    );
  }

  if (p.what === 'member') {
    if (!who || who.you || who.owner) return null;
    return (
      <Sheet title={who.name} note={who.role}>
        <SheetSays text={`Removing ${who.name} ends their ${who.role === 'Desk' ? 'counter' : 'Admin'} role at once.`} />
        {why && <SheetSays text={why} />}
        <Pill wide label={`Remove ${who.name}`} disabled={busy} onPress={() => void finish(() => st.endSeat(who.id))} />
      </Sheet>
    );
  }

  if (p.what === 'invite') {
    if (!invite) return null;
    return (
      <Sheet title={invite.contact} note={invite.accepted ? `Accepted by ${invite.acceptedBy ?? 'them'}` : invite.role ? `Invited as ${invite.role}` : 'Invited'}>
        <SheetSays
          text={
            !invite.accepted
              ? 'It ends by itself after 14 days if they don’t accept.'
              : invite.byYou
                ? 'Their Admin role starts once you confirm it’s them.'
                : `${invite.adder ?? 'The Admin who added them'} confirms it.` // only the adder can (confirmSeatRule)
          }
        />
        {why && <SheetSays text={why} />}
        {invite.accepted && invite.byYou && <Pill wide label="Confirm it’s them" disabled={busy} onPress={() => void finish(() => st.confirmSeat(invite.id))} />}
        <Pill wide label="Withdraw invite" disabled={busy} onPress={() => void finish(() => st.endSeat(invite.id))} />
      </Sheet>
    );
  }

  if (p.what === 'field' && (p.key === 'address' || p.key === 'deskPhone')) {
    const key = p.key;
    return (
      <Sheet title={key === 'address' ? 'Place' : 'Desk phone'} note={key === 'address' ? 'Where people come to play' : 'For players who call the counter'}>
        {input('value', key === 'address' ? 'Address' : 'Phone', '')}
        {key === 'address' && (
          <>
            {input('area', 'Area', 'Gachibowli')}
            {input('pin', 'Map pin', '17.4401, 78.3489')}
          </>
        )}
        {key === 'address' && (
          <SheetSays
            text="For the map pin, press and hold your entrance in Google Maps and paste the numbers it shows. Events whose Where matches can ask to be at your venue."
          />
        )}
        {why && <SheetSays text={why} />}
        <Pill
          wide
          label="Save"
          disabled={busy}
          onPress={() => {
            if (!f.value.trim()) return setWhy(key === 'address' ? 'Where is it?' : 'A phone number, please.');
            if (key === 'deskPhone' && !phoneOk(f.value)) return setWhy('A phone number, please.');
            if (key === 'address') {
              const pin = pinFrom(f.pin);
              if (!f.area.trim()) return setWhy('Which area is it in?');
              if (!pin) return setWhy('Paste the map pin from Google Maps, like 17.4401, 78.3489.');
              return void finish(() => st.changeSetup((x) => ({ ...x, address: f.value.trim(), area: f.area.trim(), pin: { ...pin, placeId: x.pin?.placeId ?? null } })));
            }
            void finish(() => st.changeSetup((x) => ({ ...x, [key]: f.value.trim() })));
          }}
        />
      </Sheet>
    );
  }
  if (p.what === 'first' && (!s || saved)) {
    // Signed in, a venue with no setup yet: where it is, the desk phone, and one opening for every day (each day can be
    // changed after). Cancelling up to 2 hours before and no walk-in count, as the API starts them.
    const row = (k: 'from' | 'to', label: string, min: number, max: number) => (
      <Line label={label}>
        <View style={ui.stepper}>
          <Round glyph="−" label={`${label} earlier`} disabled={saved || f[k] <= min} onPress={() => set(k, f[k] - 1)} />
          <Text style={[ui.count, { minWidth: 64 }]}>{hourLabel(f[k])}</Text>
          <Round glyph="+" label={`${label} later`} disabled={saved || f[k] >= max} onPress={() => set(k, f[k] + 1)} />
        </View>
      </Line>
    );
    return (
      <Sheet title={`Set up ${v.name}`}>
        <SheetSays
          text={saved ? 'Saved. Now add what players book, with its price an hour.' : (why ?? missing ?? `Approved. Set up ${v.name}, then add what players book. Nobody can book till then.`)}
        />
        <Lines closed flush>
            <LineInput label="Address" value={f.value} onChangeText={(x) => set('value', x)} placeholder="Street, landmark, area" autoComplete="street-address" editable={!saved} />
            <LineInput label="Area" value={f.area} onChangeText={(x) => set('area', x)} placeholder="Kondapur" autoCapitalize="words" editable={!saved} />
            <View>
              <LineInput label="Map pin" value={f.pin} onChangeText={(x) => set('pin', x)} placeholder="17.4632, 78.3618" keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} editable={!saved} />
              <Text style={first.help}>Press and hold your entrance in Google Maps, then paste the numbers it shows.</Text>
            </View>
            <LineInput label="Desk phone" value={f.phone} onChangeText={(x) => set('phone', x)} placeholder="+91 90000 11001" keyboardType="phone-pad" autoComplete="tel" editable={!saved} />
            {row('from', 'Opens every day', 0, Math.min(f.to - 1, 23))}
            {row('to', 'Closes', f.from + 1, Math.min(f.from + 24, 30))}
        </Lines>
        {saved ? (
          <Pill wide label="Add what players book" onPress={() => router.replace({ pathname: '/setup', params: { what: 'kind' } })} />
        ) : (
          <Pill
            wide
            label="Save"
            disabled={busy || !setupOk(form)}
            onPress={() => {
              const pin = pinFrom(f.pin)!;
              const open: [number, number] = [f.from, f.to];
              if (!hoursOk(open)) return setWhy('It opens before it closes, for a day at most, closing by 6 AM.');
              void finish(
                () =>
                  st.firstSetup({ address: f.value.trim(), area: f.area.trim(), ...pin, placeId: null, deskPhone: f.phone.trim(), week: Array.from({ length: 7 }, () => open), cutoffMinutes: 120, logsWalkIns: false }),
                () => setSaved(true),
              );
            }}
          />
        )}
      </Sheet>
    );
  }
  return null;
}

const kind = StyleSheet.create({
  money: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  num: { ...figures, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  input: { minWidth: 64, height: 54, padding: 0 },
  split: { paddingVertical: 10, alignItems: 'flex-end', gap: 2 },
  math: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary, textAlign: 'right' },
  slots: { flexShrink: 1, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.secondary, textAlign: 'right' },
  archive: { alignItems: 'center' },
});

const first = StyleSheet.create({
  help: { paddingBottom: 10, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary }, // under the Map pin row
});
