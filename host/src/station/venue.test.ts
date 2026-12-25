import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Claim, HOUR, type StationType } from './day.ts';
import { type Authed, cancelMath, clockWord, contactOk, cutoffRow, cutoffTill, cutoffWord, CUTOFFS, daysName, hourGroups, hoursChanged, hoursOthers, hoursWhy, weekWith, countWhy, daysLeft, fieldWhy, fromStation, hoursOk, inTheWay, inviteBody, hourMath, kindBody, kindChanged, kindForm, kindFrom, type KindForm, kindRow, mostBooked, pinFrom, plural, notSetUp, repriced, slotsLine, putFor, readVenue, refusal, span, type StationRowish, teamFrom, toStation, venueApi, weekSpan } from './venue.ts';

const pc: StationType = { id: 'pc', name: 'Gaming PC', count: 12, unit: ['PC', 'PCs'], step: 30, whole: false, price: 16200, offPeak: { from: 11, to: 16, weekdays: true, price: 12000 }, coop: 35000, games: 'Valorant, CS2' };

test('a kind reads as its count and price an hour; its slots as Orbit sets them', () => {
  assert.equal(kindRow(pc), '12 PCs · ₹162/hr');
  assert.equal(kindRow({ ...pc, count: 1, price: 25050 }), '1 PC · ₹250.50/hr');
  assert.deepEqual([slotsLine(true, 'PC'), slotsLine(false, 'pitch')], ['Every 30 min, one PC each', 'On the hour, the whole pitch']);
});

test('How many: never below the most booked at once, naming when', () => {
  const now = Date.UTC(2026, 11, 23, 12, 30); // 6 PM in India
  const at = (h: number, m = 0) => Date.UTC(2026, 11, 23, h - 5, m - 30); // h:m in India
  const b = (id: string, count: number, start: number, end: number, more: Partial<Claim> = {}): Claim => ({ id, type: 'pc', kind: 'booking', count, start, end, ...more });
  const claims = [
    b('a', 6, at(19), at(22)),
    b('b', 4, at(21, 30), at(23)), // 10 at 9:30 PM
    b('c', 3, at(20), at(21), { held: true }), // held counts: 9 at 8 PM
    b('d', 8, at(21, 30), at(22), { released: true }),
    { ...b('e', 9, at(21, 30), at(22)), kind: 'walkin' as const },
    { ...b('f', 9, at(21, 30), at(22)), type: 'ps5' },
  ];
  const most = mostBooked(claims, 'pc', now);
  assert.deepEqual(most, { n: 10, at: at(21, 30) });
  assert.equal(countWhy(pc, 9, most, now), '10 PCs are booked at 9:30 PM. Keep at least 10.');
  assert.equal(countWhy(pc, 10, most, now), null);
  const on = mostBooked([b('g', 1, at(17), at(19))], 'pc', now); // on now
  assert.equal(countWhy(pc, 0, on, now), '1 PC is booked now. Keep at least 1.');
  assert.equal(mostBooked([b('h', 5, at(16), at(17))], 'pc', now), null); // played already
  assert.equal(mostBooked([b('i', 5, at(19), at(20), { held: true, holdEnds: at(18) })], 'pc', now), null); // a lapsed hold
  assert.deepEqual(mostBooked([b('j', 2, at(19), at(20), { held: true, holdEnds: at(18, 5) })], 'pc', now), { n: 2, at: at(19) }); // a live one
  assert.deepEqual(mostBooked([b('k', 3, at(19), at(20)), b('l', 4, at(20), at(21))], 'pc', now), { n: 4, at: at(20) }); // end == start: no overlap
});

test('Players pay and You get on ₹162 an hour, as the API charges a slot', () => {
  assert.deepEqual(hourMath(16200, '3+2', false), { pay: '₹166.86', payMath: '₹162 + ₹4.86 buyer fee', get: '₹158.76', getMath: '₹162 − ₹3.24 commission' });
  assert.deepEqual(hourMath(16200, '5+0', false), { pay: '₹170.10', payMath: '₹162 + ₹8.10 buyer fee', get: '₹162', getMath: 'No commission' });
  const inc = hourMath(16200, '3+2', true); // the fee carved out: ₹4.72, then 2% of ₹157.28
  assert.deepEqual([inc.pay, inc.get, inc.getMath], ['₹162', '₹154.13', '₹162 − ₹4.72 buyer fee − ₹3.15 commission']);
});

test('Save only when something changed; the bubble only when a price did', () => {
  const was = kindForm(pc, [11, 26]);
  assert.deepEqual([was.price, was.coop, was.op, was.opPrice], ['162', '350', 'weekdays', '120']);
  assert.equal(kindChanged({ ...was }, was), false);
  assert.equal(kindChanged({ ...was, games: 'Valorant' }, was), true);
  assert.equal(repriced({ ...was, games: 'Valorant', count: 10 }, was), false);
  assert.equal(repriced({ ...was, price: '170' }, was), true);
  assert.equal(repriced({ ...was, op: 'every' }, was), true);
  const blank = kindForm(undefined, [11, 26]);
  assert.deepEqual([blank.op, blank.opFrom, blank.opTo], ['none', 11, 16]);
  assert.equal(kindChanged({ ...blank, opFrom: 12 }, blank), false); // off-peak's hours while it's off
  assert.equal(kindChanged({ ...blank, name: 'PS5' }, blank), true);
});

test('hours read as Venue writes them, past midnight too', () => {
  assert.deepEqual([span([11, 26]), span([6, 24]), span([5, 23]), span(null)], ['11 AM to 2 AM', '6 AM to midnight', '5 AM to 11 PM', 'Closed']);
});

test('an invite has 14 days, counted down by whole days', () => {
  const sent = Date.UTC(2026, 10, 19, 12);
  assert.deepEqual([daysLeft(sent, sent), daysLeft(sent, sent + 3 * 24 * HOUR + HOUR), daysLeft(sent, sent + 20 * 24 * HOUR)], [14, 11, 0]);
});

test('an invite goes to a phone number or an email', () => {
  assert.deepEqual(['+91 90000 22010', '9000022010', 'ravi@example.com', '12345', 'ravi@', 'call me'].map(contactOk), [true, true, true, false, false, false]);
});

test('bookings in the way: the first three named, then how many more', () => {
  assert.equal(inTheWay(['a', 'b'], (x) => x), 'a; b');
  assert.equal(inTheWay(['a', 'b', 'c', 'd', 'e'], (x) => x), 'a; b; c, and 2 more');
});

test('more than one: pitches, boxes, PCs, bays', () => {
  assert.deepEqual(['pitch', 'box', 'PC', 'bay', 'court', 'bus'].map(plural), ['pitches', 'boxes', 'PCs', 'bays', 'courts', 'buses']);
});

test('a day opens before it closes, at most a day long, and may open at midnight', () => {
  assert.deepEqual([[0, 5], [0, 24], [11, 26], [6, 30]].map((o) => hoursOk(o as [number, number])), [true, true, true, true]);
  assert.deepEqual([[6, 5], [6, 6], [11, 36], [34, 58], [0, 25]].map((o) => hoursOk(o as [number, number])), [false, false, false, false, false]);
});

test("a kind from Venue's sheet: prices in rupees, off-peak cheaper and inside the opening, a new one's plural", () => {
  const form: KindForm = { name: 'Racing sim', unit: 'rig', count: 3, price: '300', coop: '', op: 'none', opFrom: 11, opTo: 16, opPrice: '', games: 'F1 24' };
  const made = kindFrom(form, undefined, [11, 26], true, 'k1');
  assert.ok('kind' in made && made.kind.unit[1] === 'rigs' && made.kind.step === 30 && !made.kind.whole && made.kind.price === 30000 && made.kind.games === 'F1 24');
  const pitch = kindFrom({ ...form, name: 'Futsal', unit: 'pitch', games: 'x' }, undefined, [6, 24], false, 'k2');
  assert.ok('kind' in pitch && pitch.kind.unit[1] === 'pitches' && pitch.kind.whole && pitch.kind.step === 60 && pitch.kind.games === undefined);
  const why = (f: Partial<KindForm>, open: [number, number] = [11, 26]) => {
    const r = kindFrom({ ...form, ...f }, undefined, open, true, 'k');
    return 'why' in r ? r.why : 'ok';
  };
  assert.equal(why({ unit: '' }), 'Say what one is called, like PC or pitch.');
  assert.equal(why({ price: '1000,50' }), 'Its price an hour, in rupees.');
  assert.equal(why({ op: 'weekdays', opPrice: '300' }), 'Off-peak is cheaper than the price an hour.');
  assert.equal(why({ op: 'weekdays', opPrice: '200', opFrom: 9, opTo: 16 }), 'Off-peak hours sit inside your opening, before midnight.'); // before opening
  assert.equal(why({ op: 'every', opPrice: '200', opFrom: 22, opTo: 26 }), 'Off-peak hours sit inside your opening, before midnight.'); // past midnight
  assert.equal(why({ op: 'every', opPrice: '200', opFrom: 22, opTo: 24 }), 'ok');
});

test('each venue request sends its method, path and body', async () => {
  const sent: unknown[][] = [];
  const authed = (async (...a: unknown[]) => (sent.push(a), { ok: true, data: null })) as Authed;
  const v = venueApi('h1', authed);
  await v.get();
  await v.put({ address: 'x' });
  await v.addStation({ name: 'PC', tile: 'gaming' });
  await v.editStation('s1', { archived: true });
  await v.team();
  await v.invite({ to: 'ravi@example.com', role: 'desk' });
  await v.confirm('t1');
  await v.remove('t1');
  await v.remove('t2', true);
  assert.deepEqual(sent, [
    ['GET', '/venues/h1'],
    ['PUT', '/venues/h1', { address: 'x' }],
    ['POST', '/venues/h1/stations', { name: 'PC', tile: 'gaming' }],
    ['PATCH', '/venues/h1/stations/s1', { archived: true }],
    ['GET', '/hosts/h1/team'],
    ['POST', '/hosts/h1/team', { to: 'ravi@example.com', role: 'desk' }],
    ['POST', '/hosts/h1/team/t1/confirm'],
    ['DELETE', '/hosts/h1/team/t1'],
    ['DELETE', '/hosts/h1/team/t2?withdraw=1'],
  ]);
});

test("a kind goes to the API in paise and comes back the same; the sheet's rupees become paise", () => {
  const body = toStation(pc);
  assert.deepEqual(body, { name: 'Gaming PC', unit: 'PC', count: 12, pricePaise: 16200, coopPaise: 35000, offPeak: { from: 11, to: 16, weekdays: true, pricePaise: 12000 }, games: 'Valorant, CS2' });
  assert.deepEqual(fromStation({ ...body, id: 'pc', whole: false, step: 30, archived: false }), pc);
  const bare = toStation({ ...pc, coop: undefined, offPeak: undefined, games: undefined });
  assert.deepEqual([bare.coopPaise, bare.offPeak, bare.games], [null, null, null]);
  const made = kindFrom({ name: 'PS5', unit: 'PS5', count: 4, price: '250.50', coop: '', op: 'none', opFrom: 11, opTo: 16, opPrice: '', games: '' }, undefined, [11, 26], true, 'k');
  assert.ok('kind' in made && toStation(made.kind).pricePaise === 25050);
});

test("the week's span for off-peak: earliest opening to latest close, all closed a full day", () => {
  assert.deepEqual(weekSpan([null, [11, 26], [10, 23], null, null, null, [12, 24]]), [10, 26]);
  assert.deepEqual(weekSpan(Array(7).fill(null)), [0, 24]);
});

test('a map pin from Google Maps: the copied numbers or a link', () => {
  assert.deepEqual(pinFrom('17.4401, 78.3489'), { lat: 17.4401, lng: 78.3489 });
  assert.deepEqual(pinFrom('https://www.google.com/maps/@17.4401,78.3489,17z'), { lat: 17.4401, lng: 78.3489 });
  assert.equal(pinFrom('Gachibowli'), undefined);
  assert.deepEqual(pinFrom('17, 78'), { lat: 17, lng: 78 }); // whole numbers
  assert.equal(pinFrom('117.44, 78.35'), undefined); // never 17.44 out of 117.44
  assert.deepEqual(pinFrom('https://www.google.com/maps/place/X/@17.40,78.30,17z/data=!3m1!4b1!4m6!3m5!8m2!3d17.4401!4d78.3489'), { lat: 17.4401, lng: 78.3489 }); // the place, not the view
});

test("a refusal says the API's line, or that Orbit can't be reached", () => {
  assert.equal(refusal({ status: 0, error: { message: 'offline' } }), 'Can’t reach Orbit. Try again.');
  assert.equal(refusal({ status: 0, error: { message: 'offline' } }, true), 'It may have gone through. Check before trying again.');
  assert.equal(refusal({ status: 409, error: { message: '1 booking needs the old hours.' } }), '1 booking needs the old hours.');
  assert.equal(fieldWhy({ issues: [{ code: 'custom', path: ['week'], message: "A day's late close runs into the next day's opening." }] }), "A day's late close runs into the next day's opening.");
  assert.equal(fieldWhy({ issues: [{ code: 'too_big', path: ['lat'], message: 'Too big' }] }), 'Check the map pin.');
});

test('the team: Admins and Desk only, the owner first, you marked; invites by seat', () => {
  const t = teamFrom(
    {
      members: [
        { id: 'a', userId: 'u2', name: 'Ravi K.', role: 'crew', owner: false },
        { id: 'b', userId: 'u1', name: 'Asha', role: 'admin', owner: true },
        { id: 'c', userId: 'u3', name: null, role: 'curator', owner: false },
      ],
      invites: [
        { id: 'i1', contact: '+919000022010', role: 'admin', sentAt: '2026-11-20T10:00:00.000Z', accepted: true, acceptedBy: 'Nisha', addedBy: 'u1' },
        { id: 'i3', contact: '+919000022011', role: 'crew', sentAt: '2026-11-21T10:00:00.000Z', accepted: false, acceptedBy: null, addedBy: 'u1' },
        { id: 'i2', contact: 'x@example.com', accepted: true, acceptedBy: 'Om', addedBy: 'u2' }, // an older API: no role or sent time
      ],
    },
    'u1',
  );
  assert.deepEqual(t.team, [
    { id: 'b', name: 'Asha', role: 'Admin', you: true, owner: true },
    { id: 'a', name: 'Ravi K.', role: 'Desk', you: undefined, owner: undefined },
  ]);
  assert.deepEqual(t.invites, [
    { id: 'i1', contact: '+919000022010', role: 'Admin', sent: Date.parse('2026-11-20T10:00:00.000Z'), accepted: true, acceptedBy: 'Nisha', addedBy: 'u1', byYou: true, adder: 'Asha' },
    { id: 'i3', contact: '+919000022011', role: 'Desk', sent: Date.parse('2026-11-21T10:00:00.000Z'), accepted: false, acceptedBy: null, addedBy: 'u1', byYou: true, adder: 'Asha' },
    { id: 'i2', contact: 'x@example.com', role: undefined, sent: undefined, accepted: true, acceptedBy: 'Om', addedBy: 'u2', byYou: false, adder: 'Ravi K.' },
  ]);
});

const fresh = {
  address: 'Above Inorbit Mall, Gachibowli', area: 'Gachibowli', lat: 17.44, lng: 78.35, placeId: 'gp1', deskPhone: '+91 90000 11001',
  week: Array.from({ length: 7 }, () => [11, 26] as [number, number]), cutoffMinutes: 90, logsWalkIns: true,
  stations: [] as StationRowish[],
};

test('the PUT is made on the fresh venue: each edit keeps the pin, place, cutoff and walk-ins it didn’t touch', () => {
  const kept = { lat: 17.44, lng: 78.35, placeId: 'gp1', cutoffMinutes: 90, logsWalkIns: true };
  const pick = (b: ReturnType<typeof putFor>) => ({ lat: b.lat, lng: b.lng, placeId: b.placeId, cutoffMinutes: b.cutoffMinutes, logsWalkIns: b.logsWalkIns });
  assert.deepEqual(pick(putFor(fresh, (x) => ({ ...x, deskPhone: '+91 90000 22222' }))), kept);
  assert.deepEqual(pick(putFor(fresh, (x) => ({ ...x, week: x.week.map((w, i) => (i === 0 ? null : w)) }))), kept);
  assert.deepEqual(pick(putFor(fresh, (x) => ({ ...x, address: 'Ground floor', area: 'Kondapur' }))), kept); // the pin unmoved keeps its place
  assert.equal(putFor(fresh, (x) => ({ ...x, cutoff: 240 })).cutoffMinutes, 240); // a cut-off change reaches the PUT
  assert.deepEqual(pick(putFor(fresh, (x) => ({ ...x, logWalkIns: false }))), { ...kept, logsWalkIns: false });
  const moved = putFor(fresh, (x) => ({ ...x, pin: { lat: 17.45, lng: 78.35, placeId: x.pin?.placeId ?? null } }));
  assert.deepEqual([moved.lat, moved.placeId, moved.cutoffMinutes, moved.logsWalkIns], [17.45, null, 90, true]); // a moved pin drops its place
  assert.equal(putFor(fresh, (x) => ({ ...x, deskPhone: '1' })).address, fresh.address);
});

test('the venue read: a noVenue 404 is not set up yet, a notFound 404 is the seat gone, a payload the contract refuses is an error', () => {
  const check = (x: unknown) => ((x as { hostId?: string }).hostId ? x : undefined);
  assert.deepEqual(readVenue({ ok: false, status: 404, error: { error: 'noVenue', message: '' } }, check), { ok: true, data: null });
  const lost = readVenue({ ok: false, status: 404, error: { error: 'notFound', message: '' } }, check);
  assert.ok(!lost.ok && lost.status === 404 && lost.error.error === 'notFound');
  assert.ok(!notSetUp(lost) && notSetUp({ status: 404, error: { error: 'noVenue' } }));
  assert.deepEqual(readVenue({ ok: true, data: { hostId: 'h1' } }, check), { ok: true, data: { hostId: 'h1' } });
  const bad = readVenue({ ok: true, data: { nope: 1 } }, check);
  assert.ok(!bad.ok && bad.error.error === 'unreadable');
  const down = readVenue({ ok: false, status: 0, error: { error: 'offline', message: '' } }, check);
  assert.ok(!down.ok && down.status === 0);
});

test('an edit leaves out what one is called; a new kind says its tile; Desk invites a desk seat, Admin an admin', () => {
  const edit = kindBody(pc, [pc], 'gaming');
  assert.ok('edit' in edit && !('unit' in edit.edit) && !('tile' in edit.edit) && edit.edit.pricePaise === 16200);
  assert.ok('edit' in kindBody(pc, [{ id: 'ps5' }, { id: pc.id }], 'gaming')); // restored, then saved: still an edit
  const add = kindBody(pc, [{ id: 'ps5' }], 'sports');
  assert.ok('add' in add && add.add.unit === 'PC' && add.add.tile === 'sports');
  assert.deepEqual(inviteBody(' ravi@example.com ', 'Desk'), { to: 'ravi@example.com', role: 'desk' });
  assert.deepEqual(inviteBody('+91 90000 22010', 'Admin'), { to: '+91 90000 22010', role: 'admin' });
});

const W = (open: [number, number] | null, n = 7) => Array.from({ length: n }, () => open);

test('Hours: days with the same hours group, Monday first, named as the board names them', () => {
  const week: ([number, number] | null)[] = [[10, 27], [11, 26], [11, 26], [11, 26], [11, 26], [10, 27], [10, 27]]; // Sunday first
  assert.deepEqual(hourGroups(week), [
    { days: [1, 2, 3, 4], open: [11, 26] },
    { days: [5, 6, 0], open: [10, 27] },
  ]);
  assert.deepEqual(hourGroups([null, [11, 26], null, [11, 26], null, null, null]).map((g) => g.days), [[1, 3], [2, 4, 5, 6, 0]]); // apart, still one row
  assert.deepEqual([daysName([1, 2, 3, 4]), daysName([5, 6, 0]), daysName([2]), daysName([6, 0]), daysName([1, 3]), daysName([0, 1, 2, 3, 4, 5, 6]), daysName([])], [
    'Mon to Thu', 'Fri to Sun', 'Tuesday', 'Sat, Sun', 'Mon, Wed', 'Every day', 'Hours',
  ]);
  assert.deepEqual([clockWord(11), clockWord(12), clockWord(24), clockWord(26), clockWord(26, false)], ['11 AM', '12 PM', '12 AM next day', '2 AM next day', '2 AM']);
});

test('Hours: Save only when a picked day changes, naming days that had other hours; it sends the whole week', () => {
  const week: ([number, number] | null)[] = [[10, 27], [11, 26], [11, 26], [11, 26], [11, 26], [10, 27], [10, 27]];
  assert.equal(hoursChanged(week, [1, 2], [11, 26]), false);
  assert.equal(hoursChanged(week, [1, 2], [11, 25]), true);
  assert.equal(hoursChanged(week, [1], null), true);
  assert.equal(hoursOthers(week, [1, 2, 3]), null);
  assert.equal(hoursOthers(week, [1, 5, 6]), 'Fri, Sat had other hours. Save gives them these too.');
  const next = weekWith(week, [5, 6, 0], null);
  assert.deepEqual(next, [null, [11, 26], [11, 26], [11, 26], [11, 26], null, null]);
  const b = putFor(fresh, (x) => ({ ...x, week: weekWith(x.week, [1, 2], [12, 24]) }));
  assert.equal(b.week.length, 7);
  assert.deepEqual(b.week[1], [12, 24]);
  assert.equal(b.cutoffMinutes, 90); // every PUT carries the venue's own cut-off (a missing one would be 120)
});

test('Hours: a close that strands tonight’s booking is named, and so is closing today', () => {
  const at = (h: number, m = 0) => Date.UTC(2026, 11, 22, h - 5, m - 30); // Tue 22 Dec, h:m in India (h past 24 is Wednesday)
  const day = at(0);
  const now = at(18);
  const b = (id: string, start: number, end: number): Claim => ({ id, type: 'pc', kind: 'booking', count: 1, start, end });
  const claims = [b('a', at(23), at(25, 30)), b('c', at(14), at(16))]; // till 1:30 AM; one played already
  assert.equal(hoursWhy(claims, day, [2], [11, 25], now), 'Tonight has a booking till 1:30 AM. Close at 2 AM or later.');
  assert.equal(hoursWhy(claims, day, [2], [11, 26], now), null);
  assert.equal(hoursWhy(claims, day, [2], null, now), 'Tonight has a booking till 1:30 AM. Keep Tuesday open.');
  assert.equal(hoursWhy(claims, day, [1, 3], null, now), null); // today not picked
  assert.equal(hoursWhy([b('e', at(18), at(20))], day, [2], [19, 26], now), 'Today has a booking at 6:00 PM. Open at 6 PM or earlier.');
});

test('the cut-off: its choices, the row, and the last time to cancel an 8 PM slot', () => {
  assert.deepEqual(CUTOFFS.map(cutoffWord), ['1 hr', '2 hrs', '4 hrs', '12 hrs', '1 day']);
  assert.deepEqual([cutoffRow(120), cutoffRow(90), cutoffRow(0)], ['Up to 2 hrs before', 'Up to 90 min before', 'Till it starts']);
  assert.deepEqual(CUTOFFS.map((m) => cutoffTill(m)), ['Till 7 PM', 'Till 6 PM', 'Till 4 PM', 'Till 8 AM', 'Till 8 PM the day before']);
  assert.equal(cutoffTill(0), 'Till 8 PM'); // till the start
  assert.equal(cutoffTill(90), 'Till 6:30 PM');
  assert.equal(cutoffTill(1260), 'Till 11 PM the day before'); // across midnight
  assert.equal(cutoffTill(120, 60), 'Till 11 PM the day before'); // a 1 AM slot
  assert.equal(cutoffTill(60, 60), 'Till 12 AM');
});

test('a slot cancelled in time: the price back, the buyer fee kept, as the API refunds it', () => {
  assert.deepEqual(cancelMath(16200, '3+2', false), { back: '₹162', fee: '₹4.86' });
  assert.deepEqual(cancelMath(16200, '5+0', false), { back: '₹162', fee: '₹8.10' });
  // Fee inside the price: 16200 × 300 ÷ 10300 = 471.84, half up 472; they get the price less it.
  assert.deepEqual(cancelMath(16200, '3+2', true), { back: '₹157.28', fee: '₹4.72' });
});
