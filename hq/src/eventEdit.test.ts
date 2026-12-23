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
  hasPairs,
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
  unshare,
  update,
} from './eventEdit.ts';

const ID = '0a1b2c3d-0000-4000-8000-00000000000e';
const P1 = '0a1b2c3d-0000-4000-8000-000000000001';
const P2 = '0a1b2c3d-0000-4000-8000-000000000002';

const event = (over: Partial<StaffEvent['event']> = {}) => ({ id: ID, category: 'hackathons', details: {}, minAge: null, inRoom: false, ...over }) as StaffEvent['event'];
const person = (id: string, name: string, role: string): OnEvent => ({
  id, name, role, headline: 'Poet', bio: null, links: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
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
  assert.deepEqual(detailsWrite(ID, 'meetups', { boxes: {}, minAge: '', inRoom: true }).body, { details: {}, minAge: null, inRoom: true });
  assert.ok(hasPairs('hackathons'));
  assert.ok(!hasPairs('fests'));
  assert.deepEqual(
    detailFields('fests').map((f) => [f.key, f.kind]),
    [['festType', 'pick'], ['highlights', 'box']],
  );
  assert.deepEqual(detailFields('hackathons')[2], { key: 'tracks', kind: 'box', heading: 'Tracks', hint: 'name | brief' });
});

test('what was typed is kept: a later read never replaces a draft', () => {
  const typed = { boxes: { tracks: 'Typed | still here' }, minAge: '', inRoom: false };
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
    body: { name: 'Meera Iyer', headline: 'Poet', bio: 'Writes', links: [{ label: 'Site', url: 'https://m.in' }] },
  });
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
  share(ID, { lineup: l });
  assert.equal(shared(ID)?.lineup, l);
  unshare(ID);
  assert.equal(shared(ID), undefined);
  off();
  share(ID, { lineup: l });
  assert.equal(told, 2);
  unshare(ID);
});
