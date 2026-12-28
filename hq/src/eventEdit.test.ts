import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StaffEvent, StaffLineup } from '@orbit/contract';

import {
  actsWrite,
  afterDetails,
  creditsOf,
  detailFields,
  detailsDraft,
  detailsWrite,
  formatLines,
  boxNote,
  hold,
  actRow,
  addWrite,
  reloads,
  version,
  withPerson,
  itemBody,
  itemDraft,
  keepDraft,
  lineupValues,
  linksOf,
  linksText,
  type OnEvent,
  orderWrite,
  parseLines,
  peopleWrite,
  personDraft,
  personsPath,
  personWrite,
  share,
  shared,
  subscribe,
  update,
} from './eventEdit.ts';

const ID = '0a1b2c3d-0000-4000-8000-00000000000e';
const P1 = '0a1b2c3d-0000-4000-8000-000000000001';
const P2 = '0a1b2c3d-0000-4000-8000-000000000002';

const event = (over: Partial<StaffEvent['event']> = {}) => ({ id: ID, category: 'hackathons', details: {}, minAge: null, inRoom: false, ...over }) as StaffEvent['event'];
const person = (id: string, name: string, role: string): OnEvent => ({
  id, name, role, headline: 'Poet', bio: null, links: [], clip: null, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
});

test('"name | brief" lines survive parseLines and formatLines, trimmed, blank lines dropped, a bar inside a brief kept', () => {
  const typed = '  Open track |  anything goes \n\n   \nAI | models | agents\nNo bar here\n';
  const rows = parseLines(typed);
  assert.deepEqual(rows, [
    ['Open track', 'anything goes'],
    ['AI', 'models | agents'],
    ['No bar here', ''],
  ]);
  const text = formatLines(rows);
  assert.equal(text, 'Open track | anything goes\nAI | models | agents\nNo bar here | ');
  assert.deepEqual(parseLines(text), rows); // and round again
  assert.equal(formatLines(parseLines(formatLines(rows))), text);
});

test('the details editor saves as Galaxy: lists from lines, numbers, the age, inRoom on a meetup only', () => {
  const e = event({ details: { tracks: [{ name: 'AI', brief: 'models | agents' }], teamMin: 2 }, minAge: 18 });
  const d = detailsDraft(e);
  assert.equal(d.boxes.tracks, 'AI | models | agents');
  assert.equal(d.boxes.teamMin, '2');
  assert.equal(d.minAge, '18');
  d.boxes.criteria = 'Idea | 40\nBuild | 60';
  d.boxes.prizes = '   ';
  const w = detailsWrite(ID, 'hackathons', d);
  assert.equal(w.path, `/galaxy/events/${ID}/details`);
  assert.deepEqual(w.body, {
    details: { teamMin: 2, tracks: [{ name: 'AI', brief: 'models | agents' }], criteria: [{ name: 'Idea', weight: 40 }, { name: 'Build', weight: 60 }] },
    minAge: 18,
  });
  assert.deepEqual(detailsWrite(ID, 'meetups', { boxes: {}, minAge: '', languages: [], inRoom: true }).body, { details: {}, minAge: null, inRoom: true });
  // Each list's note in its own words; highlights have none.
  assert.deepEqual(
    detailFields('hackathons').flatMap((f) => (f.kind === 'box' ? [boxNote(f.hint)] : [])),
    ['One per line: name | brief', 'One per line: place | prize', 'One per line: name | when', 'One per line: name | weight, adding to 100'],
  );
  assert.equal(boxNote('one a line'), null);
  assert.deepEqual(
    detailFields('fests').map((f) => [f.key, f.kind]),
    [['festType', 'pick'], ['highlights', 'box']],
  );
  assert.deepEqual(detailFields('hackathons')[2], { key: 'tracks', kind: 'box', heading: 'Tracks', hint: 'name | brief' });
});

test('languages go only when they changed; an older API sends none', () => {
  const d = detailsDraft(event());
  assert.deepEqual(d.languages, []);
  const sent = (languages: typeof d.languages, was?: typeof d.languages) => detailsWrite(ID, 'jams', { ...d, languages }, was).body.languages;
  assert.equal(sent([]), undefined);
  assert.equal(sent(['telugu', 'english'], ['telugu', 'english']), undefined);
  assert.deepEqual(sent(['telugu', 'english']), ['telugu', 'english']);
  assert.deepEqual(sent(['none'], ['telugu']), ['none']);
  assert.deepEqual(sent([], ['telugu']), []);
});

test('what was typed is kept: a later read never replaces a draft', () => {
  const typed = { boxes: { tracks: 'Typed | still here' }, minAge: '', languages: [], inRoom: false };
  const read = detailsDraft(event());
  assert.equal(keepDraft(null, read), read); // the first read seeds it
  assert.equal(keepDraft(typed, read), typed); // after a failed save, a refusal or an unlock, the typing stays
  assert.equal(keepDraft(null, null), null);
});

test('afterDetails keeps the online link out of the page', () => {
  const s = { event: event(), host: { id: 'h', name: 'H' }, tickets: [], bookings: 0 } as unknown as StaffEvent;
  const out = afterDetails(s, { ...event({ minAge: 21 }), onlineLink: 'https://x' } as never);
  assert.equal(out.event.minAge, 21);
  assert.ok(!('onlineLink' in out.event));
});

test('every list save sends shown, the list as the editor opened it', () => {
  const opened = [person(P1, 'Meera Iyer', 'Poet'), person(P2, 'Arjun Nair', 'Singer')];
  const shown = creditsOf(opened);
  const moved = [shown[1]!, { ...shown[0]!, role: 'Host' }];
  assert.deepEqual(peopleWrite(ID, shown, moved), { path: `/galaxy/events/${ID}/people`, body: { shown, people: moved } });
  assert.deepEqual(peopleWrite(ID, shown, moved).body.shown, [{ personId: P1, role: 'Poet' }, { personId: P2, role: 'Singer' }]); // as opened, not as moved
  assert.deepEqual(actsWrite(ID, [P1, P2], [P2]), { path: `/galaxy/events/${ID}/acts`, body: { shown: [P1, P2], hostIds: [P2] } });
  // The order has no `shown` in the API: every item once is its check.
  assert.deepEqual(orderWrite(ID, [P2, P1]), { path: `/galaxy/events/${ID}/fest-items/order`, body: { ids: [P2, P1] } });
});

test('a person: links one a line, split at the last space; no write when only the role changed', () => {
  assert.deepEqual(linksOf(' My site https://asha.in \n\nInstagram https://instagram.com/asha'), [
    { label: 'My site', url: 'https://asha.in' },
    { label: 'Instagram', url: 'https://instagram.com/asha' },
  ]);
  assert.equal(linksText([{ label: 'My site', url: 'https://asha.in' }]), 'My site https://asha.in');
  const p = { ...person(P1, 'Meera Iyer', 'Poet'), links: [{ label: 'Site', url: 'https://m.in' }] };
  const d = personDraft(p);
  assert.equal(personWrite(p, { ...d, role: 'Host' }), null);
  assert.deepEqual(personWrite(p, { ...d, bio: '  Writes  ' }), {
    path: `/galaxy/persons/${P1}`,
    body: { name: 'Meera Iyer', headline: 'Poet', bio: 'Writes', links: [{ label: 'Site', url: 'https://m.in' }] }, // no clip: it wasn't touched
  });
  const clip = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  assert.equal(personWrite(p, { ...d, clip: 'https://youtu.be/dQw4w9WgXcQ?si=x' })?.body.clip, clip);
  assert.equal(personWrite({ ...p, clip }, { ...d, clip: 'https://youtu.be/dQw4w9WgXcQ' }), null); // the same clip
  assert.equal(personWrite({ ...p, clip }, { ...d, clip: ' ' })?.body.clip, null);
  assert.equal(personsPath('  '), '/galaxy/persons');
  assert.equal(personsPath(' a&b '), '/galaxy/persons?q=a%26b');
  assert.equal(personsPath('x'.repeat(90)), `/galaxy/persons?q=${'x'.repeat(80)}`);
});

test('a fest item: trimmed, the optional ones null when empty', () => {
  const d = { ...itemDraft(), title: ' Battle of bands ', when: '6 PM', where: 'Main stage', about: 'Loud', prize: ' ' };
  assert.deepEqual(itemBody(d), { title: 'Battle of bands', kind: 'Competition', when: '6 PM', where: 'Main stage', about: 'Loud', team: null, prize: null, actHostId: null });
});

test('the event screen shows the counts, and what an editor saved', () => {
  const l = { people: [person(P1, 'A', 'x')], acts: [{}, {}], festItems: [] } as unknown as StaffLineup;
  assert.deepEqual(lineupValues(l), { people: '1', acts: '2 hosts', fest: undefined });
  assert.equal(lineupValues({ ...l, acts: [{}] } as unknown as StaffLineup).acts, '1 host');
  assert.deepEqual(lineupValues(undefined), { people: undefined, acts: undefined, fest: undefined });
  update(ID, { lineup: l });
  assert.equal(shared(ID), undefined); // the event screen isn't open
  let told = 0;
  const off = subscribe(() => told++);
  const close = hold(ID);
  const from = version(ID, 'lineup');
  share(ID, 'lineup', l, from);
  assert.equal(shared(ID)?.lineup, l);
  // A read that started before a save answers the page as it was: dropped, for the event and the lineup alike.
  const saved = { ...l, people: [] };
  const started = version(ID, 'lineup');
  const eventFrom = version(ID, 'event');
  update(ID, { lineup: saved });
  share(ID, 'lineup', l, started);
  assert.equal(shared(ID)?.lineup, saved);
  // A save of the lineup doesn't drop a read of the event; a save of the event does.
  const ev = {} as StaffEvent;
  share(ID, 'event', ev, eventFrom);
  assert.equal(shared(ID)?.event, ev);
  const evFrom = version(ID, 'event');
  update(ID, {}, ['event']); // saved with nothing to put (the event hadn't come)
  share(ID, 'event', {} as StaffEvent, evFrom);
  assert.equal(shared(ID)?.event, ev);
  // The same event open twice: the entry stays until both close.
  const second = hold(ID);
  close();
  assert.equal(shared(ID)?.lineup, saved);
  second();
  assert.equal(shared(ID), undefined);
  share(ID, 'lineup', l, 0); // a read answering after the screen closed shares nothing
  assert.equal(shared(ID), undefined);
  off();
  assert.ok(told >= 4);
});

test('a person edited shows in the shared lineup with the role they have there', () => {
  const l = { people: [person(P1, 'Meera', 'Poet'), person(P2, 'Arjun', 'Singer')], acts: [], festItems: [] } as unknown as StaffLineup;
  const { role: _r, ...p } = { ...person(P1, 'Meera Iyer', 'ignored'), bio: 'New bio' };
  const out = withPerson(l, p);
  assert.deepEqual(out.people[0], { ...p, role: 'Poet' });
  assert.equal(out.people[1], l.people[1]);
});

test('Reload only when the list moved; offline or your own host keep what is here', () => {
  for (const e of ['stale', 'noPerson', 'noHost']) assert.ok(reloads(e), e);
  for (const e of ['offline', 'ownHost', 'invalid', 'server']) assert.ok(!reloads(e), e);
});

test('rows and drafts of what is already there', () => {
  const it = { id: P1, title: 'Battle of bands', kind: 'Performance', when: '6 PM', where: 'Main stage', about: 'Loud', team: null, prize: '₹10,000', actHostId: P2 } as const;
  assert.deepEqual(itemDraft(it), { title: 'Battle of bands', kind: 'Performance', when: '6 PM', where: 'Main stage', about: 'Loud', team: '', prize: '₹10,000', actHostId: P2 });
  assert.deepEqual(itemBody(itemDraft(it)), { title: 'Battle of bands', kind: 'Performance', when: '6 PM', where: 'Main stage', about: 'Loud', team: null, prize: '₹10,000', actHostId: P2 });
  const a = { hostId: P2, name: 'Band Baaja', slug: 'band-baaja', shown: false, addedBy: null, addedAt: '2026-12-01T00:00:00.000Z' };
  assert.deepEqual(actRow(a), { face: 'BB', title: 'Band Baaja', sub: 'band-baaja · Hidden' });
  assert.equal(actRow({ ...a, shown: true }).sub, 'band-baaja · Shown');
});

test('someone new is saved alone, to the list as the API has it; a full list leaves them to Save', () => {
  const shown = [{ personId: P1, role: 'Poet' }];
  const made = { personId: P2, role: 'Host' };
  assert.deepEqual(addWrite(ID, shown, made), { path: `/galaxy/events/${ID}/people`, body: { shown, people: [...shown, made] } });
  const full = Array.from({ length: 50 }, (_, i) => ({ personId: `${i}`, role: 'x' }));
  assert.equal(addWrite(ID, full, made), null);
});
