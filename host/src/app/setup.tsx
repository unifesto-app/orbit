// Venue's sheets (Station take 4), one route for each edit by `what`: a kind (or a new one), a day's hours, how long
// before the start players can cancel, inviting Desk or an Admin, removing someone, withdrawing an invite, and the
// place or desk phone. From the Play and Hosts flow docs:
// - a kind (kindFrom in src/station/venue.ts), in the new look (Play Partner NewKind and NewKindPitch, approved 23 Dec
//   2026; plan NB28 PLAY10): label-left rows; How many, refused below the most booked at once with the time named; the
//   price an hour, with Players pay and You get on the venue's fee plan (contract feeTerms) and the math; co-op for two
//   and games (gaming only); off-peak; Slots, which Orbit sets. Orbit's bubble only when a price changes (or a refusal),
//   Save only when something changed, Archive in two taps and Restore, the sheet staying up;
// - hours, cut-off, place, desk phone and the venue page in the new look (NewHours, NewCutoff, NewPlace, NewPage,
//   approved 23 Dec 2026; plan NB28 PLAY11): hours for a group of days (M T W T F S S), open or closed, opening before
//   closing and at most a day long, refused while tonight's bookings fall outside them, sending the whole week; how long
//   before the start players can cancel (cutoffMinutes), with what that means for an 8 PM slot and a slot's money; the
//   place, with how to copy the map pin; the desk phone; the venue page (host.tsx VenuePage). Orbit's bubble says what's
//   wrong, and Save goes only once something changed and nothing is;
// - the team in the new look (NewInvite, NewMember, NewAdminInvite, approved 23 Dec 2026; plan NB28 PLAY12): Invite as
//   Desk or Admin with what each can and can't see and when it starts, then sent with when it lapses; a member's role
//   and Remove in two taps; an accepted Admin invite names who accepted, for its sender to check before Confirm, and
//   Withdraw in two taps. Desk starts on Accept and never ends on its own; an Admin once confirmed; 14 days;
// - Status (NewStatus, NewStatusQuiet, NewStatusBusy; PLAY12): the owner's Pause and Archive in two taps, the first
//   saying what happens, Resume and Restore in one; both wait while GET /hosts/:id/closing lists bookings, refunds or a
//   payout in the way, and the sheet lists them. Suspended: Orbit's, no moves.
// Admins only.
// Each save goes to the API (S5) and the sheet stays up until it answers: a refusal (a 409 naming the bookings in the
// way, a field the contract refuses, no answer) shows here, a success closes it. The API checks bookings in the way
// itself. There's also the first setup (`first`), a kind's Archive, and confirming an accepted Admin.
// The first setup is in the new look (Play Partner NewSetup, approved 23 Dec 2026; plan NB28 PLAY6): Orbit's bubble says
// what's missing, label-left rows, and Save stays off until the map pin reads as Google Maps gives it; once saved it says
// so and Add what players book opens the kind sheet.
// ponytail: a station's 4:3 photo waits for uploads.
import { type HostClosing, type HostPage, indiaDay, readContact } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures } from '@orbit/mobile/parts';
import { Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useHostMoney } from '../hostMoney';
import { ARM_FOR, tapCancel } from '../launch/cancel';
import { STATUS_WORD, statusCall } from '../launch/hostTab';
import { inTheWay, inviteSays, lapsesLine, roleRows, type StatusAction, startsWord, statusSays, twoTaps, type VenueMove, venueMoves } from '../launch/team';
import { hourLabel, setupOk, setupWhy } from '../launch/request';
import { nums } from '../launch/ui';
import { Line, LineInput, Lines } from './request';
import { paiseFrom, rupees } from '../money';
import { api, refreshMe } from '../session';
import { openingDay } from '../station/day';
import { useStation, useVenue } from '../station/state';
import { Chip, close, Pill, Round, Sheet, SheetSays, Stepper, styles as ui } from '../station/ui';
import {
  cancelMath, clockWord, DAY_NAMES, countWhy, CUTOFFS, cutoffTill, cutoffWord, daysName, hourMath, hoursChanged, hoursOk, hoursOthers, hoursWhy, kindChanged, kindForm, kindFrom,
  MONDAY_FIRST, mostBooked, phoneOk, pinFrom, plural, refusal, repriced, slotsLine, type TeamList, venueApi, weekWith,
} from '../station/venue';
import { VenuePage } from './host';

export default function Setup() {
  const p = useLocalSearchParams<{ what: string; type?: string; days?: string; name?: string; contact?: string; role?: string; key?: string; host?: string }>();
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
  const [answer, setAnswer] = useState<'sent' | 'removed' | 'confirmed' | 'withdrawn' | null>(null); // a team sheet's, in place
  const arm = useArm<'remove' | 'withdraw'>();
  // The person or invite as the sheet opened, so it never turns into the next one while it closes. By seat id.
  const [who] = useState(() => (p.name ? s?.team.find((m) => m.id === p.name) : undefined));
  const [invite] = useState(() => (p.contact ? s?.invites.find((x) => x.id === p.contact) : undefined));
  // The Status sheet's venue as it opened (You names it by `host`), so an Archive re-sorting the seats never turns it
  // into another venue's.
  const { seats } = useStation();
  const [statusOf] = useState(() => (p.host ? seats.find((x) => x.hostId === p.host) : st.seat));
  // A kind, archived ones too (they open here to Restore).
  const t = p.type ? (v.types.find((x) => x.id === p.type) ?? s?.archived?.find((x) => x.id === p.type)) : undefined;
  const money = useHostMoney(p.what === 'kind' || p.what === 'cutoff' ? st.seat?.hostId : null); // the fee plan, for the sheets' money
  // The day again as a kind or the hours open, so How many and the hours count the bookings as they are now.
  const reloadDay = useStation().load.reload;
  useEffect(() => void (((p.what === 'kind' && p.type) || p.what === 'day') && reloadDay()), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The team again as an invite opens, so one that has started since reads as such, not as an invite to withdraw.
  // Read here too (undefined till it answers; null if it failed), so Withdraw waits on this read's own answer.
  const inviteSeat = p.what === 'invite' ? st.seat?.hostId : undefined;
  const [fresh, setFresh] = useState<TeamList | null | undefined>(() => (inviteSeat ? undefined : null));
  useEffect(() => {
    if (!inviteSeat) return;
    let on = true;
    st.load?.reload();
    venueApi(inviteSeat, api.authed)
      .team()
      .then((r) => on && setFresh(r.ok ? r.data : null), () => on && setFresh(null));
    return () => void (on = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [was] = useState(() => kindForm(t, v.open));
  // The Hours sheet's days (Sunday first, as the API's week), and its hours once touched (till then the first day's).
  const [days, setDays] = useState(() => (p.days ?? '').split(',').filter(Boolean).map(Number));
  const [hrs, setHrs] = useState<{ open?: boolean; from?: number; to?: number }>({});
  // The form, from what's there now. One state object, so each mode keeps its own fields.
  const [f, setF] = useState(() => ({
    ...was,
    from: 10, // the first setup's opening
    to: 22,
    cutoff: s?.cutoff ?? 120,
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
  if (p.what === 'status') return statusOf?.role === 'admin' ? <StatusSheet hostId={statusOf.hostId} name={statusOf.name} /> : null;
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
  const chips = (k: 'op' | 'cutoff' | 'role' | 'tile', opts: [string | number, string][]) => (
    <View style={ui.chips}>
      {opts.map(([val, label]) => (
        <Chip key={String(val)} label={label} on={f[k] === val} onPress={() => set(k, val)} />
      ))}
    </View>
  );
  // A value with its grey math or note under it, read as one: Players pay, You get, a cancelled slot's money.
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
  // A value read back at the right, its numbers in figures.
  const said = (label: string, value: string) => (
    <View key={label} accessible>
      <Line label={label}>
        <Text style={kind.said}>
          <Figures>{value}</Figures>
        </Text>
      </Line>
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

  if (p.what === 'day') {
    const week = s!.week;
    const lead = MONDAY_FIRST.find((d) => days.includes(d));
    const first = lead === undefined ? null : (week[lead] ?? null);
    const isOpen = hrs.open ?? !!first;
    const from = hrs.from ?? first?.[0] ?? v.open[0]; // a day that opens at midnight keeps its 0
    const to = hrs.to ?? first?.[1] ?? v.open[1];
    const open: [number, number] | null = isOpen ? [from, to] : null;
    const edit = (x: { open?: boolean; from?: number; to?: number }) => (setWhy(undefined), setHrs({ open: isOpen, from, to, ...x }));
    // Today's opening (Today's day), for the bookings new hours would strand; the API checks every day itself.
    const stuck = st.today ? hoursWhy(st.claims, openingDay(st.today.venue, now), days, open, now) : null;
    const changed = hoursChanged(week, days, open);
    const wrong = stuck ?? (open && !hoursOk(open) ? 'It opens before it closes, for a day at most, closing by 6 AM.' : null);
    const name = daysName(days);
    const hourRow = (k: 'from' | 'to', label: string, min: number, max: number) => {
      const h = k === 'from' ? from : to;
      return (
        <Line label={label}>
          <View style={ui.stepper}>
            <Round glyph="−" label={`${label.slice(0, -1)} earlier`} disabled={h <= min} onPress={() => edit({ [k]: h - 1 })} />
            <Text style={[ui.count, hours.word]}>{clockWord(h)}</Text>
            <Round glyph="+" label={`${label.slice(0, -1)} later`} disabled={h >= max} onPress={() => edit({ [k]: h + 1 })} />
          </View>
        </Line>
      );
    };
    const says = why ?? wrong ?? (changed ? hoursOthers(week, days) : null);
    return (
      <Sheet title={name}>
        <View style={hours.days} accessibilityRole="radiogroup" accessibilityLabel="Days">
          {MONDAY_FIRST.map((d) => {
            const on = days.includes(d);
            const full = DAY_NAMES[d]!;
            return (
              <Pressable
                key={d}
                onPress={() => (setWhy(undefined), setDays((x) => (on ? x.filter((y) => y !== d) : [...x, d])))}
                accessibilityRole="checkbox"
                accessibilityLabel={full}
                accessibilityState={{ checked: on }}
                hitSlop={4}
                style={[hours.day, on && hours.dayOn]}
              >
                <Text style={ui.chipText}>{full[0]}</Text>
              </Pressable>
            );
          })}
        </View>
        <Lines flush>
          <Line label="Open">
            <Switch
              value={isOpen}
              onValueChange={(o) => edit({ open: o })}
              trackColor={{ true: color.accent, false: color.track }}
              thumbColor={color.text}
              accessibilityLabel="Open"
            />
          </Line>
          {isOpen && hourRow('from', 'Opens', 0, Math.min(to - 1, 23))}
          {isOpen && hourRow('to', 'Closes', from + 1, Math.min(from + 24, 30))}
        </Lines>
        {says && <SheetSays text={says} />}
        <Pill
          wide
          label={days.length ? `Save ${name}` : 'Pick a day'}
          disabled={busy || !days.length || !changed || !!wrong}
          onPress={() => void finish(() => st.changeSetup((x) => ({ ...x, week: weekWith(x.week, days, open) })))}
        />
      </Sheet>
    );
  }

  if (p.what === 'cutoff') {
    // A slot's money cancelled in time, on the venue's first kind and fee plan, as the API refunds it.
    const k = v.types[0];
    const m = k && money.data ? cancelMath(k.price, money.data.plan, money.data.feeIncluded) : null;
    return (
      <Sheet title="Players can cancel">
        <Lines flush>
          <Line label="Up to, before it starts" block>
            {chips('cutoff', CUTOFFS.map((c) => [c, cutoffWord(c)]))}
          </Line>
          {said('For an 8 PM slot', cutoffTill(f.cutoff))}
          {said('After that', 'You refund by hand')}
        </Lines>
        {k && m && (
          <>
            <Text style={kind.example} accessibilityRole="header">
              <Figures>{`A ${rupees(k.price)} ${k.unit[0]} hour cancelled in time`}</Figures>
            </Text>
            <Lines flush>
              {split('They get back', m.back, m.fee && money.data!.feeIncluded ? 'The price less the buyer fee' : 'The price')}
              {m.fee && split('Buyer fee', m.fee, 'Not refunded')}
              {split('You get', '₹0', 'No commission either')}
            </Lines>
          </>
        )}
        {why && <SheetSays text={why} />}
        <Pill wide label="Save" disabled={busy || f.cutoff === s!.cutoff} onPress={() => void finish(() => st.changeSetup((x) => ({ ...x, cutoff: f.cutoff })))} />
      </Sheet>
    );
  }

  const doneButton = <Pill wide label="Done" onPress={close} />;

  if (p.what === 'add') {
    const as = f.role === 'Admin' ? 'Admin' : 'Desk';
    const contact = f.contact.trim();
    if (answer === 'sent')
      return (
        <Sheet title="Invite sent">
          <Lines flush>
            {said('To', contact)}
            {said('As', as)}
            {said('Lapses', lapsesLine(now))}
          </Lines>
          {doneButton}
        </Sheet>
      );
    // As the API reads it (contract readContact): an Indian mobile as +91…, an email lowercased. Someone already on the
    // team the API refuses itself (the team list has no contacts).
    const read = readContact(contact);
    const ok = !!read && read !== 'abroad';
    const key = (c: string) => {
      const r = readContact(c);
      return r && r !== 'abroad' ? (r.kind === 'phone' ? r.e164 : r.email) : c;
    };
    const dupe = ok && s!.invites.some((x) => key(x.contact) === key(contact));
    const says = why ?? (dupe ? 'They’re invited already.' : contact && !ok ? (read === 'abroad' ? 'An Indian mobile number or an email, please.' : 'A phone number or an email, please.') : null);
    return (
      <Sheet title="Invite">
        <Lines flush>
          <Line label="As">
            {chips('role', [
              ['Desk', 'Desk'],
              ['Admin', 'Admin'],
            ])}
          </Line>
          <LineInput label="Phone or email" value={f.contact} onChangeText={(x) => set('contact', x)} placeholder="+91 90000 22010" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          {roleRows(as).map(([l, x]) => said(l, x))}
          {said('Starts', startsWord(as))}
        </Lines>
        {says && <SheetSays text={says} />}
        <Pill wide label={`Invite as ${as}`} disabled={busy || !ok || dupe} onPress={() => void finish(() => st.invite(contact, as), () => setAnswer('sent'))} />
      </Sheet>
    );
  }

  if (p.what === 'member') {
    if (!who || who.you || who.owner) return null;
    const gone = answer === 'removed';
    const armed = arm.armed === 'remove';
    const says = why ?? (gone ? 'Removed. Invite them again to bring them back.' : armed ? `${who.name.split(' ')[0]} loses ${who.role} at once.` : null);
    return (
      <Sheet title={gone ? `${who.name} · removed` : who.name}>
        <Lines flush>
          {said('Role', who.role)}
          {roleRows(who.role).map(([l, x]) => said(l, x))}
        </Lines>
        {says && <SheetSays text={says} />}
        {gone ? (
          doneButton
        ) : (
          <Pill
            wide
            label={armed ? 'Remove? Tap again' : `Remove ${who.name}`}
            disabled={busy}
            onPress={() => (setWhy(undefined), arm.tap('remove') && void finish(() => st.endSeat(who.id), () => setAnswer('removed')))}
          />
        )}
      </Sheet>
    );
  }

  if (p.what === 'invite') {
    if (!invite) return null;
    const as = invite.role ?? 'Admin'; // an older API sends no role: only Admin invites waited then
    const { confirm, says: waits } = inviteSays(invite);
    const armed = arm.armed === 'withdraw';
    // The team read again as this opened (above) has them on it: they've started, so there's no invite to withdraw.
    const started = !answer && (s!.team.some((m) => m.id === invite.id) || !!fresh?.members.some((m) => m.id === invite.id));
    const says = why ?? (answer ? null : started ? 'They’ve started. Remove them from their row in Team.' : waits);
    return (
      <Sheet title={answer === 'confirmed' ? invite.acceptedBy?.trim() || invite.contact : answer === 'withdrawn' ? 'Invite withdrawn' : invite.contact}>
        <Lines flush>
          {answer === 'confirmed'
            ? [said('Role', as), said('Started', 'Today')]
            : answer === 'withdrawn'
              ? [said('To', invite.contact), said('As', as)]
              : [
                  said('As', as),
                  invite.accepted && said('Accepted by', invite.acceptedBy?.trim() || invite.contact),
                  !!invite.sent && said('Sent', indiaDay(new Date(invite.sent).toISOString())),
                  !invite.accepted && !!invite.sent && said('Lapses', lapsesLine(invite.sent)),
                ]}
        </Lines>
        {says && <SheetSays text={says} />}
        {answer || started ? (
          doneButton
        ) : (
          <>
            {confirm && <Pill wide label={confirm} disabled={busy} onPress={() => void finish(() => st.confirmSeat(invite.id), () => setAnswer('confirmed'))} />}
            <Pill
              wide
              label={armed ? 'Withdraw? Tap again' : 'Withdraw invite'}
              disabled={busy || fresh === undefined}
              onPress={() => (setWhy(undefined), arm.tap('withdraw') && void finish(() => st.endSeat(invite.id, true), () => setAnswer('withdrawn')))}
            />
          </>
        )}
      </Sheet>
    );
  }

  if (p.what === 'field' && p.key === 'address') {
    const pinWas = s!.pin ? `${s!.pin.lat}, ${s!.pin.lng}` : '';
    const pin = pinFrom(f.pin);
    const wrong = !f.value.trim() ? 'Where is it?' : !f.area.trim() ? 'Which area is it in?' : !pin ? 'Paste the map pin from Google Maps, like 17.4401, 78.3489.' : null;
    const changed = f.value.trim() !== s!.address || f.area.trim() !== (s!.area ?? '') || f.pin.trim() !== pinWas;
    return (
      <Sheet title="Place">
        <Lines flush>
          <LineInput label="Address" value={f.value} onChangeText={(x) => set('value', x)} placeholder="Street, landmark, area" autoComplete="street-address" />
          <LineInput label="Area" value={f.area} onChangeText={(x) => set('area', x)} placeholder="Gachibowli" autoCapitalize="words" />
          <LineInput label="Map pin" value={f.pin} onChangeText={(x) => set('pin', x)} placeholder="17.4401, 78.3489" keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} />
        </Lines>
        <SheetSays text={why ?? wrong ?? 'In Google Maps, press and hold your entrance, then paste the numbers it shows.'} />
        <Pill
          wide
          label="Save"
          disabled={busy || !changed || !!wrong}
          onPress={() =>
            pin && void finish(() => st.changeSetup((x) => ({ ...x, address: f.value.trim(), area: f.area.trim(), pin: { ...pin, placeId: x.pin?.placeId ?? null } })))
          }
        />
      </Sheet>
    );
  }

  if (p.what === 'field' && p.key === 'deskPhone') {
    const changed = f.value.trim() !== s!.deskPhone;
    const wrong = phoneOk(f.value) ? null : 'A phone number, please.';
    const says = why ?? (changed ? wrong : null);
    return (
      <Sheet title="Desk phone">
        <Lines flush>
          <LineInput label="Desk phone" value={f.value} onChangeText={(x) => set('value', x)} placeholder="+91 90000 11001" keyboardType="phone-pad" autoComplete="tel" />
        </Lines>
        {says && <SheetSays text={says} />}
        <Pill wide label="Save" disabled={busy || !changed || !!wrong} onPress={() => void finish(() => st.changeSetup((x) => ({ ...x, deskPhone: f.value.trim() })))} />
      </Sheet>
    );
  }

  if (p.what === 'page') return st.seat ? <VenuePage hostId={st.seat.hostId} venue={v} finish={finish} busy={busy} why={why} clear={() => setWhy(undefined)} /> : null;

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

// Two taps for a move that can't be taken back: the first arms it, the rest of a double tap (ARM_WAIT) does nothing, a
// second within ARM_FOR goes (`tap` answers true); then it disarms.
function useArm<T extends string>() {
  const [armed, setArmed] = useState<{ what: T; at: number } | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), ARM_FOR);
    return () => clearTimeout(t);
  }, [armed]);
  return {
    armed: armed?.what ?? null,
    tap: (what: T) => {
      const t = tapCancel(armed?.what === what ? armed.at : null, Date.now());
      setArmed(t.armedAt === null ? null : { what, at: t.armedAt });
      return t.fire;
    },
    clear: () => setArmed(null),
  };
}

const DOT = { live: color.accent, paused: functional.amber, suspended: functional.amber, archived: stoneAt(0.4) } as const;

// The venue's status (NewStatus): Now, then the owner's moves (team.ts venueMoves), each a pill, or "Not yet" while
// GET /hosts/:id/closing (the owner's alone) lists something in the way, which shows under Orbit's line. The sheet stays
// up on the new status; /me is read again, so You, the switcher and the Venue tab have it too.
function StatusSheet({ hostId, name }: { hostId: string; name: string }) {
  const page = useLoad<HostPage>(`host|${hostId}`, () => api.authed<HostPage>('GET', `/hosts/${hostId}`));
  const p = page.data;
  const ask = !!p?.owner && (p.status === 'live' || p.status === 'paused');
  const closing = useLoad<HostClosing>(ask ? `closing|${hostId}|${p!.status}` : null, () => api.authed<HostClosing>('GET', `/hosts/${hostId}/closing`));
  const arm = useArm<StatusAction>();
  const [said, setSaid] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  // The page as it stood when a move went: the pills stay off till the reload lands (or fails), so a stray tap can't
  // undo the move on the old status.
  // Each answer is a new object (a failure's error too), so either one changing means the reload has answered.
  const [before, setBefore] = useState<{ data: HostPage | null; error: unknown } | null>(null);
  const busy = posting || (!!before && page.data === before.data && page.error === before.error);
  const latest = useRef(page); // the page as of now, not as of the tap (an answer may land during the post)
  latest.current = page;
  const working = useRef(false); // a quick second tap doesn't post twice
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  const venueRow = (
    <Line label="Venue">
      <Text style={kind.said} numberOfLines={1}>
        {name}
      </Text>
    </Line>
  );
  if (!p)
    return (
      <Sheet title="Status">
        <Lines flush>{venueRow}</Lines>
        {page.error ? (
          <SheetSays text={refusal({ status: page.status, error: page.error })} answers={[{ label: 'Try again', onPress: page.reload }]} />
        ) : (
          <Loading label="Loading the status">
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={56} />
          </Loading>
        )}
      </Sheet>
    );
  const c = closing.data;
  const waiting = ask && !c && !closing.error; // what's in the way is still coming: no pill yet (the API checks anyway)
  const says = said ?? statusSays(p.status, p.owner, name, arm.armed, c);
  const go = async (m: VenueMove) => {
    if (working.current) return;
    setSaid(null);
    if (twoTaps(m.action) && !arm.tap(m.action)) return;
    working.current = true;
    setPosting(true);
    const call = statusCall(hostId, m.action);
    const r = await api.authed(call.method, call.path);
    setBefore({ data: latest.current.data, error: latest.current.error });
    working.current = false;
    setPosting(false);
    arm.clear();
    if (!r.ok) setSaid(refusal(r, true));
    page.reload();
    closing.reload();
    void refreshMe();
  };
  return (
    <Sheet title="Status">
      <Lines flush>
        {venueRow}
        <View accessible accessibilityLabel={`Now, ${STATUS_WORD[p.status]}`}>
          <Line label="Now">
            <View style={status.now}>
              <View style={[status.dot, { backgroundColor: DOT[p.status] }]} />
              <Text style={kind.said}>{STATUS_WORD[p.status]}</Text>
            </View>
          </Line>
        </View>
        {venueMoves(p.status, p.owner, !!c?.busy).map((m) => {
          const armed = arm.armed === m.action;
          return (
            <Line key={m.action} label={m.label}>
              {waiting ? null : m.wait ? (
                <Text style={kind.slots}>Not yet</Text>
              ) : (
                <Pill label={armed ? `${m.word}? Tap again` : m.word} spoken={`${m.word} ${name}${armed ? '? Tap again' : ''}`} disabled={busy} onPress={() => void go(m)} />
              )}
            </Line>
          );
        })}
      </Lines>
      {says && <SheetSays text={says} />}
      {c?.busy && (
        <Lines flush>
          {inTheWay(c, Date.now()).map((r, i) => (
            <View key={i} accessible style={status.row}>
              <View style={status.grow}>
                <Text style={status.who}>{r.who}</Text>
                {!!r.what && (
                  <Text style={status.what}>
                    <Figures>{r.what}</Figures>
                  </Text>
                )}
              </View>
              {!!r.when && (
                <Text style={kind.said}>
                  <Figures>{r.when}</Figures>
                </Text>
              )}
            </View>
          ))}
        </Lines>
      )}
    </Sheet>
  );
}

const status = StyleSheet.create({
  now: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 }, // the state's colour is an element, never the words
  row: { minHeight: 56, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  who: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  what: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});

const kind = StyleSheet.create({
  money: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  num: { ...figures, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  input: { minWidth: 64, height: 54, padding: 0 },
  split: { paddingVertical: 10, alignItems: 'flex-end', gap: 2 },
  math: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary, textAlign: 'right' },
  slots: { flexShrink: 1, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.secondary, textAlign: 'right' },
  said: { flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text, textAlign: 'right' },
  example: { marginTop: 14, marginBottom: -14, fontFamily: font.headline, fontSize: 16, lineHeight: 22, color: color.text }, // 32 over the rows (the sheet's gap is 18)
  archive: { alignItems: 'center' },
});

const hours = StyleSheet.create({
  days: { paddingTop: 4, flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24) },
  dayOn: { backgroundColor: stoneAt(0.16), borderColor: stoneAt(0.5) },
  word: { minWidth: 112 }, // "2 AM next day"
});

const first = StyleSheet.create({
  help: { paddingBottom: 10, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary }, // under the Map pin row
});
