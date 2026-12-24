import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type AskAdmin, categories, type ContentAdmin, DEFAULT_CONTENT, fromBox, hasPage, PHOTO_MAX_BYTES, type Staff } from '@orbit/contract';

import {
  ASK_PATH,
  ASK_SWITCH_PATH,
  askDetail,
  askLines,
  askNow,
  askRow,
  askVersionNow,
  BLANK,
  chipRows,
  dayLabel,
  dollars,
  dropAsk,
  flipInterest,
  interestRow,
  interestRows,
  interestsStop,
  MAX,
  maySwitchAsk,
  putAsk,
  putAskOn,
  adRow,
  atOf,
  changed,
  contentLines,
  contentNow,
  contentPath,
  contentVersion,
  dropContent,
  imagePath,
  nextId,
  patchRow,
  pickOptions,
  putContent,
  putList,
  rowsOf,
  saveBody,
  savedLine,
  slideRow,
  timing,
  togglePlace,
  tooBig,
  VALUE,
} from './content.ts';
import { PROMOTE_PATH, promoteBody } from './events.ts';
import { momentBox, move } from './lists.ts';
import { allowed } from './routes.ts';

const never = Object.fromEntries(Object.keys(DEFAULT_CONTENT).map((k) => [k, null])) as ContentAdmin['saved'];
const admin = (over: Partial<ContentAdmin['content']> = {}, saved: Partial<ContentAdmin['saved']> = {}): ContentAdmin => ({
  content: { ...DEFAULT_CONTENT, ...over },
  saved: { ...never, ...saved },
});
const AT = '2026-12-02T10:00:00.000Z';
const NOW = Date.parse('2026-12-24T12:00:00Z');

test('each list saves whole to its own path with the at it was read with; Promote saves through the same', () => {
  assert.equal(contentPath('ads'), '/galaxy/app-content/ads');
  assert.equal(PROMOTE_PATH, contentPath('promoted'));
  assert.equal(imagePath('strip'), '/galaxy/app-content/image?shape=strip');
  assert.equal(imagePath('wide'), '/galaxy/app-content/image?shape=wide');
  const c = admin({}, { promoted: { at: AT, by: 'Karthik M.' } });
  assert.equal(atOf(c, 'promoted'), AT);
  assert.equal(atOf(c, 'ads'), null); // never saved
  assert.deepEqual(promoteBody(c, 'x', true), { value: [...DEFAULT_CONTENT.promoted, { href: '/event/x' }], at: AT });

  const rows = rowsOf([{ href: 'https://heyorbit.in/event/a', ends: '' }, { href: '/event/b' }]);
  assert.deepEqual(saveBody(VALUE.promoted, rows, AT), { value: [{ href: '/event/a' }, { href: '/event/b' }], at: AT });
  // after a refusal the same at goes again, with what's typed
  const typed = patchRow(rows, 1, { href: '/event/c' });
  assert.deepEqual(saveBody(VALUE.promoted, typed, AT).at, AT);
  assert.equal(saveBody(VALUE.promoted, typed, AT).value[1]!.href, '/event/c');
});

test('lists go as Galaxy sends them: picks keep their link and times, image strips lose their words', () => {
  assert.deepEqual(
    VALUE.featured([
      { kind: 'pick', href: ' heyorbit.in/host/a ', label: 'x', image: 'i', edge: '#000000', starts: '2026-12-01T10:00:00+05:30' },
      { kind: 'image', href: '', image: 'i', edge: '#112233', label: 'Hi', action: '' },
    ]),
    [
      { kind: 'pick', href: '/host/a', starts: '2026-12-01T10:00:00+05:30' },
      { kind: 'image', image: 'i', edge: '#112233', label: 'Hi' },
    ],
  );
  assert.deepEqual(VALUE.ads([{ kicker: 'K', title: 'T', line: 'L', image: 'i', colour: 'moss', places: ['home'], href: '' }]), [
    { title: 'T', image: 'i', colour: 'moss', places: ['home'] },
  ]);
  assert.deepEqual(VALUE.ads([{ kicker: 'K', title: 'T', line: 'L', colour: 'forest', places: ['search'], href: 'https://www.heyorbit.in/search' }]), [
    { kicker: 'K', title: 'T', line: 'L', colour: 'forest', places: ['search'], href: '/search' },
  ]);
});

test('Save is off until something would change; a row keeps its id through moves', () => {
  const read = DEFAULT_CONTENT.ads;
  const rows = rowsOf(read);
  assert.ok(!changed(VALUE.ads, rows, read));
  assert.ok(changed(VALUE.ads, [rows[1]!, rows[0]!], read)); // moved
  assert.ok(changed(VALUE.ads, patchRow(rows, 0, { title: 'New' }), read));
  assert.equal(nextId(rows), 2);
  assert.equal(nextId([]), 0);
  // an upload lands on the row it started on, wherever it moved, or nowhere once it's gone
  const moved = [rows[1]!, rows[0]!];
  assert.equal(patchRow(moved, 0, { image: 'u' })[1]!.v.image, 'u');
  assert.deepEqual(patchRow([rows[1]!], 0, { image: 'u' }), [rows[1]!]);
});

test('a read that started before a save is dropped; a save shows on the page', () => {
  const from = contentVersion();
  putContent(admin(), from);
  assert.equal(contentNow()?.content.ads.length, 2);
  const late = contentVersion();
  putList('ads', [], AT, 'Me');
  assert.deepEqual(contentNow()?.content.ads, []);
  assert.deepEqual(contentNow()?.saved.ads, { at: AT, by: 'Me' });
  putContent(admin(), late); // started before the save
  assert.deepEqual(contentNow()?.content.ads, []);
  dropContent();
  assert.equal(contentNow(), null);
});

test('the page: counts, live strips, and when each was saved in India', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const lines = contentLines(admin({ promoted: [{ href: '/event/a' }] }), now);
  assert.deepEqual(
    lines.slice(0, 3).map((l) => [l.label, l.value, l.route]),
    [
      ['Featured slides', '0', '/app-content/featured'],
      ['Promoted', '1 event', '/app-content/promoted'],
      ['Ad strips', '2 live', '/app-content/ads'],
    ],
  );
  assert.equal(contentLines(admin(), Date.parse('2026-12-01T00:00:00+05:30'))[2]!.value, '1 live'); // the card offer ended
  assert.equal(savedLine(null), 'Never saved');
  assert.equal(savedLine({ at: '2026-12-01T19:00:00Z', by: 'Karthik M.' }), 'Saved 2 Dec by Karthik M.'); // 12:30 AM in India
  assert.equal(savedLine({ at: AT, by: null }), 'Saved 2 Dec');
});

test('strip times go and read as India time whatever the phone zone', () => {
  const was = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    // the DateLine's picked moment → its box → what's sent
    const box = momentBox(new Date('2026-12-31T18:29:00Z'), false);
    assert.equal(box, '2026-12-31T23:59');
    assert.equal(fromBox(box), '2026-12-31T23:59:00+05:30');
    const ad = { title: 'T', colour: 'forest' as const, places: ['home' as const], starts: '2026-12-25T10:00:00+05:30', ends: fromBox(box) };
    assert.equal(timing(ad, NOW), 'Starts Fri 25 Dec · 10:00 AM');
    assert.equal(timing(ad, Date.parse('2026-12-26T00:00:00Z')), 'Live until Thu 31 Dec · 11:59 PM');
    assert.equal(timing(ad, Date.parse('2027-01-01T00:00:00Z')), 'Ended Thu 31 Dec · 11:59 PM');
    assert.equal(timing({}, NOW), 'Live');
    assert.equal(adRow({ ...ad, places: ['account', 'home'] }, NOW).sub, 'Home, Account · Starts Fri 25 Dec · 10:00 AM');
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test('rows and places', () => {
  assert.deepEqual(slideRow({ kind: 'pick', href: '/event/a' }, NOW), { title: '/event/a', sub: 'Event or host · Live' });
  assert.deepEqual(slideRow({ kind: 'image', label: 'Host on Orbit', href: '/search' }, NOW), { title: 'Host on Orbit', sub: 'Image slide · /search · Live' });
  assert.deepEqual(togglePlace(['account'], 'home'), ['home', 'account']);
  assert.deepEqual(togglePlace(['home', 'account'], 'home'), ['account']);
});

test('the picker crops to 4:3 or 4.5:1 on Android, and over 5 MB never goes', () => {
  assert.deepEqual(pickOptions('wide', 'android'), { mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.85 });
  assert.deepEqual(pickOptions('strip', 'android').aspect, [9, 2]);
  assert.equal(pickOptions('strip', 'ios').allowsEditing, false); // iOS's editor crops square only
  assert.equal(tooBig(PHOTO_MAX_BYTES), null);
  assert.equal(tooBig(PHOTO_MAX_BYTES + 1), 'That image is over 5 MB.');
  assert.equal(tooBig(undefined), null);
});

test('App content and its editors open only with the app-content page', () => {
  const staff = (pages: string[]): Staff => ({ owner: false, pages, features: [], confirmed: true });
  assert.ok(allowed(staff(['app-content']), '/app-content'));
  assert.ok(!allowed(staff(['events']), '/app-content'));
  assert.ok(!hasPage(staff(['events']), 'app-content'));
});

test('the page lists HQ43b lines after Ad strips, in AppContent3 order', () => {
  const lines = contentLines(admin({ help: [{ q: 'Q', a: 'A' }], asks: ['a', 'b'], knowledge: [], interests: ['comedy'] }), NOW);
  assert.deepEqual(
    lines.slice(3).map((l) => [l.label, l.value, l.route]),
    [
      ['Help answers', '1', '/app-content/help'],
      ['Ask Orbit chips', '2', '/app-content/asks'],
      ['Knowledge', '0', '/app-content/knowledge'],
      ['Interests', '1', '/app-content/interests'],
    ],
  );
});

test('help, chips and knowledge save whole with at; a refusal keeps what was typed', () => {
  const chips = rowsOf(chipRows(['Comedy this weekend', 'Turf slots tonight']));
  const typed = patchRow(chips, 1, { text: 'Jams tonight' });
  assert.deepEqual(saveBody(VALUE.asks, typed, AT), { value: ['Comedy this weekend', 'Jams tonight'], at: AT });
  assert.ok(!changed(VALUE.asks, chips, chipRows(['Comedy this weekend', 'Turf slots tonight'])));
  assert.ok(changed(VALUE.asks, typed, chipRows(['Comedy this weekend', 'Turf slots tonight'])));
  // after a refusal, the next save carries the same rows and the same at
  assert.deepEqual(saveBody(VALUE.asks, typed, AT), saveBody(VALUE.asks, typed, AT));
  assert.deepEqual(saveBody(VALUE.help, rowsOf([{ q: 'Q', a: 'A' }]), null), { value: [{ q: 'Q', a: 'A' }], at: null });
  assert.deepEqual(saveBody(VALUE.knowledge, rowsOf([BLANK.knowledge()]), AT).value, [{ title: '', body: '' }]);
  assert.deepEqual([MAX.help, MAX.asks, MAX.knowledge], [20, 6, 50]);
});

test('interests list every category, shown first, and keep their order through a save', () => {
  const rows = rowsOf(interestRows(['jams', 'comedy']));
  assert.deepEqual(rows.slice(0, 2).map((r) => r.v), [
    { slug: 'jams', shown: true },
    { slug: 'comedy', shown: true },
  ]);
  assert.equal(rows.length, categories.length);
  assert.ok(rows.slice(2).every((r) => !r.v.shown));
  assert.deepEqual(interestRow(rows[0]!.v), { title: 'Jams', sub: 'Shown' });
  // move a hidden one to the top and show it, then hide comedy: the save keeps that order, shown only
  const hidden = rows[2]!;
  const moved = patchRow(patchRow(move(rows, 2, 0), hidden.id, flipInterest(hidden.v)), rows[1]!.id, { shown: false });
  const body = saveBody(VALUE.interests, moved, AT);
  assert.deepEqual(body, { value: [hidden.v.slug, 'jams'], at: AT });
  // what was saved reads back in the same order
  assert.deepEqual(VALUE.interests(interestRows(body.value)), body.value);
  assert.equal(interestsStop(moved.map((r) => r.v)), null);
  assert.equal(interestsStop(rows.map((r) => ({ ...r.v, shown: false }))), 'Show at least one.');
  assert.ok(!changed(VALUE.interests, rows, interestRows(['jams', 'comedy'])));
});

const ASK: AskAdmin = {
  on: true,
  keySet: true,
  days: [
    { day: '2026-12-24', asks: 3, costUsd: 0.0123 },
    { day: '2026-12-23', asks: 1, costUsd: 2.5 },
  ],
  log: [{ at: '2026-12-24T06:30:00Z', who: null, question: 'Comedy tonight?', reply: null, status: 'refused', tokens: 12345, costUsd: 0.0021 }],
};

test('Ask Orbit: today in India, a flip beats a read that started before it, and only app-content may switch', () => {
  assert.deepEqual(askLines(ASK, NOW), { key: 'Set', today: '$0.0123', latest: '1' });
  assert.equal(askLines(ASK, Date.parse('2026-12-24T19:00:00Z')).today, '$0.0000'); // 25 Dec in India
  assert.equal(askLines({ ...ASK, keySet: false }, NOW).key, 'Not set');
  assert.equal(dollars(2.5), '$2.50');
  assert.equal(dayLabel('2026-12-03'), '3 Dec');
  assert.deepEqual(askRow(ASK.log[0]!), { title: 'Comedy tonight?', sub: 'No name yet · Thu 24 Dec · 12:00 PM', tag: { text: 'Refused', tone: 'act' } });
  assert.deepEqual(askDetail(ASK.log[0]!).lines.map(([, v]) => v), ['No name yet', 'Thu 24 Dec · 12:00 PM', 'Refused', '12,345', '$0.0021']);
  assert.equal(askDetail(ASK.log[0]!).reply, '–');

  const from = askVersionNow();
  putAsk(ASK, from);
  assert.equal(askNow()?.on, true);
  const late = askVersionNow();
  putAskOn(false);
  putAsk(ASK, late); // started before the flip
  assert.equal(askNow()?.on, false);
  dropAsk();
  assert.equal(askNow(), null);
  assert.equal(ASK_PATH, '/galaxy/ask');
  assert.equal(ASK_SWITCH_PATH, '/galaxy/ask/switch');

  const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true });
  assert.ok(maySwitchAsk(staff(['app-content'])));
  assert.ok(maySwitchAsk(staff([], true)));
  assert.ok(!maySwitchAsk(staff(['events'])));
  assert.ok(!maySwitchAsk(null));
});
