import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mediaRatio, type PlaceCard, PUBLISH_MISSING, type TeamEvent, type VenueAsk } from '@orbit/contract';

import { atLabel, bodyOf, saveProblem, centreCrop, copyWhen, cutoffRow, cutoffUntil, datePassed, ticketBody, detailsOf, detailsProblem, firstCategory, followRows, formOf, hoursLine, lastsLabel, leftLine, missingOf, paiseOf, placeHalf, priceLabel, quantityOf, sameAsk, saveable, startTimes, teamOf, teamTicketLine, ticketMath, ticketRow, whenRow, whenSummary, whereBody, whereRow, whereRows, whereView } from './editor.ts';

// A 90-minute event at a place found by search, with coordinates the form can't show.
const e = {
  title: 'Open Mic',
  category: 'comedy',
  startsAt: '2026-12-12T14:00:00.000Z',
  endsAt: '2026-12-12T15:30:00.000Z',
  place: { venue: 'Hall', address: 'Road 1', area: 'Jubilee Hills', city: 'Hyderabad', lat: 17.43, lng: 78.41, placeId: 'abc' },
  about: null,
} as unknown as TeamEvent;
const was = formOf(e);

test('untouched, nothing is sent; a title edit sends only the title', () => {
  assert.deepEqual(bodyOf(was, was), {});
  assert.ok(!saveable(was, was));
  assert.equal(was.minutes, 90);
  assert.deepEqual(bodyOf({ ...was, title: ' Open Mic Night ' }, was), { title: 'Open Mic Night' });
  assert.ok(saveable({ ...was, title: 'Open Mic Night' }, was));
});

test('a new start keeps the 90 minutes; a new length moves only the end', () => {
  assert.deepEqual(bodyOf({ ...was, startsAt: '2026-12-13T19:30:00+05:30' }, was), { startsAt: '2026-12-13T19:30:00+05:30', endsAt: '2026-12-13T15:30:00.000Z' });
  assert.deepEqual(bodyOf({ ...was, minutes: 120 }, was), { endsAt: '2026-12-12T16:00:00.000Z' });
  assert.equal(lastsLabel(90), '1 hr 30 min');
});

test('a retyped place goes whole, without coordinates; half of one is held back; blank about stays unsent', () => {
  assert.deepEqual(bodyOf({ ...was, venue: 'Big Hall' }, was), { place: { venue: 'Big Hall', address: 'Road 1', area: 'Jubilee Hills', city: 'Hyderabad' } });
  assert.ok(placeHalf({ ...was, area: ' ' }));
  assert.ok(!saveable({ ...was, area: '' }, was));
  const none = { ...was, venue: '', address: '', area: '' };
  assert.deepEqual(bodyOf(none, was), { place: null });
  assert.ok(saveable(none, was));
  assert.deepEqual(bodyOf({ ...was, about: '  ' }, was), {});
  assert.ok(!saveable({ ...was, title: '  ' }, was));
});

test('prices in whole rupees', () => {
  assert.equal(paiseOf(''), 0);
  assert.equal(paiseOf('0'), 0);
  assert.equal(paiseOf('499'), 49_900);
  assert.equal(paiseOf('1,000'), 100_000);
  assert.equal(paiseOf('10,00,000'), 100_000_000);
  assert.equal(paiseOf('1000001'), null);
  assert.equal(paiseOf('49.50'), null);
  assert.equal(paiseOf('-5'), null);
  assert.equal(priceLabel(0), 'Free');
  assert.equal(priceLabel(149_900), '₹1,499');
});

test('the line over Publish names what PUBLISH_MISSING says is left, in its order', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  assert.deepEqual(missingOf(e, 0, now), ['poster', 'tickets']);
  assert.equal(leftLine(missingOf(e, 0, now)), 'Add a poster and a ticket to publish');
  const bare = { ...e, startsAt: null, endsAt: null, place: null, online: false, onlineLink: null, category: null, poster: null };
  assert.deepEqual(missingOf(bare, 0, now), PUBLISH_MISSING.filter((m) => m !== 'venue'));
  assert.equal(leftLine(missingOf(bare, 0, now)), 'Add a poster, a date, a place, a category and a ticket to publish');
  assert.deepEqual(missingOf({ ...bare, online: true, onlineLink: 'https://x.in/live' }, 1, now), ['poster', 'when', 'category']);
  assert.deepEqual(missingOf({ ...e, poster: 'p' }, 2, Date.parse('2026-12-13T00:00:00Z')), ['when']); // it has ended
  assert.equal(leftLine([]), 'Ready to publish');
  // Asked an Orbit venue (API3): waits for its yes while the place is still that venue's.
  const ask = { id: 'a', venueHostId: 'v', venueName: 'Kickoff Arena', address: 'Plot 9', units: [], startsAt: '', endsAt: '', note: null, status: 'asked' as const, askedAt: '', answeredAt: null };
  const atVenue = { ...e, poster: 'p', place: { venue: 'Kickoff Arena', address: 'Plot 9', area: 'Gachibowli', city: 'Hyderabad', lat: null, lng: null, placeId: null } };
  assert.deepEqual(missingOf({ ...atVenue, venueAsk: ask }, 1, now), ['venue']);
  assert.deepEqual(missingOf({ ...atVenue, venueAsk: { ...ask, status: 'held' } }, 1, now), []);
  // The API's own word wins over the text; without it (above) the text decides.
  const moved = { ...atVenue, place: { ...atVenue.place, address: 'Plot 9A' } };
  assert.deepEqual(missingOf({ ...moved, venueAsk: ask }, 1, now), []);
  assert.deepEqual(missingOf({ ...moved, venueAsk: ask, venueWaits: true }, 1, now), ['venue']);
  assert.deepEqual(missingOf({ ...atVenue, venueAsk: ask, venueWaits: false }, 1, now), []);
  assert.equal(leftLine(['venue']), 'Add the venue’s yes to publish');
  const later = Date.parse('2026-12-13T00:00:00Z');
  assert.ok(datePassed(e, later) && !datePassed(e, now) && !datePassed(bare, later));
  assert.equal(leftLine(['when', 'tickets'], true), 'The date has passed. Add a new date and a ticket to publish');
  assert.equal(leftLine(['tickets'], true), 'Add a ticket to publish');
});

test('rows: When, Where and tickets as the page shows them', () => {
  assert.equal(whenRow(was), 'Sat 12 Dec · 7:30 PM · 1 hr 30 min');
  assert.equal(whenRow({ startsAt: '2027-01-09T21:00:00+05:30', minutes: 120 }), 'Sat 9 Jan · 9:00 PM · 2 hours');
  assert.equal(whenRow({ startsAt: null, minutes: 60 }), '');
  assert.equal(whereRow(was), 'Hall, Jubilee Hills');
  assert.equal(whereRow({ venue: '', area: '', online: true, onlineLink: 'https://x.in' }), 'Online');
  assert.equal(whereRow({ venue: '', area: '', online: true, onlineLink: '' }), '');
  assert.equal(ticketRow({ pricePaise: 39_900, quantity: 80 }), '₹399 · 80 tickets');
  assert.equal(ticketRow({ pricePaise: 0, quantity: null }), 'Free');
  assert.equal(quantityOf(''), null);
  assert.equal(quantityOf('1,000'), 1000);
  assert.ok(Number.isNaN(quantityOf('0')));
});

test('online and its link are sent only when changed; a blank link goes as null', () => {
  assert.deepEqual(bodyOf({ ...was, online: true, onlineLink: ' https://x.in/live ' }, was), { online: true, onlineLink: 'https://x.in/live' });
  const on = { ...was, online: true, onlineLink: 'https://x.in/live' };
  assert.deepEqual(bodyOf({ ...on, online: false, onlineLink: '' }, on), { online: false, onlineLink: null });
  assert.equal(saveProblem({ ...was, online: true, onlineLink: 'http://x.in' }, was), 'The link starts with https://');
  assert.equal(saveProblem({ ...was, online: true }, was), 'Add the link, or turn Also online off.');
  assert.equal(saveProblem({ ...was, area: '' }, was), 'Add the venue, address, area and city, or none of them.');
  assert.equal(saveProblem({ ...was, title: ' ' }, was), 'Add a name.');
  assert.equal(saveProblem(on, was), null);
});

test('When: half-hour starts still ahead, and the summary, in India time whatever the phone says', () => {
  const day = '2027-01-09';
  const all = startTimes(day, Date.parse('2027-01-01T00:00:00Z'));
  assert.equal(all.length, 48);
  assert.deepEqual(all.slice(0, 3), [0, 30, 60]);
  assert.equal(all.at(-1), 1410);
  // 8:10 PM in India is 14:40 UTC: 8:30 PM is the first still ahead.
  assert.deepEqual(startTimes(day, Date.parse('2027-01-09T14:40:00Z')), [1230, 1260, 1290, 1320, 1350, 1380, 1410]);
  assert.equal(whenSummary(day, 1260, 120), 'Sat 9 Jan · 9:00 PM to 11:00 PM');
  assert.equal(whenSummary(day, 1320, 180), 'Sat 9 Jan · 10:00 PM to 1:00 AM next day');
});

test('New ticket: Buyers pay and You keep on both fee plans, adding up with feeTerms', () => {
  assert.deepEqual(ticketMath(29_900, '5+0', false), { buyers: '₹313.95', buyersMath: '₹299 + ₹14.95 fee (5%)', keep: '₹299', keepMath: '₹299 · nothing to Orbit' });
  assert.deepEqual(ticketMath(29_900, '3+2', false), { buyers: '₹307.97', buyersMath: '₹299 + ₹8.97 fee (3%)', keep: '₹293.02', keepMath: '₹299 − ₹5.98 to Orbit (2%)' });
  // Included, the fee is carved out: 5% of ₹284.76 is ₹14.24, and the line says so.
  assert.deepEqual(ticketMath(29_900, '5+0', true), { buyers: '₹299', buyersMath: '₹299 · fee included', keep: '₹284.76', keepMath: '₹299 − ₹14.24 fee (5% of ₹284.76)' });
  assert.deepEqual(ticketMath(29_900, '3+2', true), {
    buyers: '₹299',
    buyersMath: '₹299 · fee included',
    keep: '₹284.48',
    keepMath: '₹299 − ₹8.71 fee (3% of ₹290.29) − ₹5.81 to Orbit (2% of ₹290.29)',
  });
});

test('New event: the host’s kind picks the first category; Or copy one says when', () => {
  assert.equal(firstCategory('comedy-group'), 'comedy');
  assert.equal(firstCategory('jam-circle'), 'jams');
  const mapped = { 'comedy-group': 'comedy', performer: 'comedy', 'jam-circle': 'jams', 'cafe-meetup': 'meetups', 'startup-community': 'meetups', 'workshop-studio': 'workshops', college: 'fests', 'college-club': 'fests' };
  for (const [k, c] of Object.entries(mapped)) assert.equal(firstCategory(k), c);
  for (const k of ['company', 'housing-society', 'venue', 'other']) assert.equal(firstCategory(k), 'events');
  assert.equal(firstCategory(undefined), 'events');
  const now = Date.parse('2026-12-23T06:00:00Z'); // 11:30 AM in India
  assert.equal(copyWhen('2026-12-23T15:30:00Z', now), 'Tonight'); // 9 PM
  assert.equal(copyWhen('2026-12-23T05:00:00Z', now), 'Today');
  assert.equal(copyWhen('2026-12-04T15:30:00Z', now), 'Fri 4 Dec');
  assert.equal(copyWhen(null, now), '');
});

test('centreCrop cuts the biggest centred 3:4 or 4:3 box, and leaves a right shape alone', () => {
  assert.deepEqual(centreCrop(1200, 1200, 'poster'), { originX: 150, originY: 0, width: 900, height: 1200 });
  assert.deepEqual(centreCrop(1200, 1200, 'wide'), { originX: 0, originY: 150, width: 1200, height: 900 });
  assert.equal(centreCrop(900, 1200, 'poster'), null);
  assert.equal(centreCrop(1201, 900, 'wide'), null);
  const c = centreCrop(1080, 1920, 'wide')!;
  assert.equal(mediaRatio(c.width, c.height), '4:3');
});

// Comedy, with a hackathon key kept from before a category switch.
const d = { ...e, details: { language: 'Hindi', seating: 'Floor', teamMin: 2 }, inRoom: false, minAge: 18 } as unknown as TeamEvent;
const dw = formOf(d);

test('details: unchanged sends nothing; a comedy edit sends the comedy keys only; a cleared field drops its key', () => {
  assert.deepEqual(bodyOf(dw, dw), {});
  assert.equal(detailsProblem(dw), null);
  assert.deepEqual(bodyOf({ ...dw, seating: ' Chairs ' }, dw), { details: { seating: 'Chairs' } });
  assert.deepEqual(bodyOf({ ...dw, seating: '  ' }, dw), { details: {} });
  assert.ok(saveable({ ...dw, seating: '' }, dw));
});

test('details: a category switch alone sends no details; the kept key shows for its own category', () => {
  assert.deepEqual(bodyOf({ ...dw, category: 'hackathons' }, dw), { category: 'hackathons' });
  assert.deepEqual(detailsOf({ ...dw, category: 'hackathons' }), { teamMin: 2 });
  assert.deepEqual(detailsOf({ ...dw, category: null }), {});
  assert.deepEqual(bodyOf({ ...dw, category: 'jams', style: 'Blues' }, dw), { category: 'jams', details: { style: 'Blues' } });
  assert.deepEqual(bodyOf({ ...dw, seating: '' }, dw), { details: {} });
});

test('details: hackathon lines parse; weights not adding to 100, or min over max, are refused in words', () => {
  const h = { ...dw, category: 'hackathons', teamMax: '4', tracks: 'AI | Build with models\n\n Web | Sites ', criteria: 'Idea | 40\nBuild | 60' };
  assert.deepEqual(detailsOf(h), {
    teamMin: 2,
    teamMax: 4,
    tracks: [{ name: 'AI', brief: 'Build with models' }, { name: 'Web', brief: 'Sites' }],
    criteria: [{ name: 'Idea', weight: 40 }, { name: 'Build', weight: 60 }],
  });
  assert.ok(saveable(h, dw));
  const off = { ...h, criteria: 'Idea | 40\nBuild | 50' };
  assert.ok(!saveable(off, dw));
  assert.equal(detailsProblem(off), 'The weights must add up to 100');
  assert.ok(!saveable({ ...h, criteria: 'Idea | lots' }, dw));
  assert.ok(!saveable({ ...h, teamMin: 'two' }, dw));
  assert.equal(detailsProblem({ ...h, teamMin: 'two' }), 'Check the smallest team (1 to 10).');
  const big = { ...h, teamMin: '5' };
  assert.ok(!saveable(big, dw));
  assert.equal(detailsProblem(big), "The smallest team can't be bigger than the biggest");
});

test('details: fests take a type and highlights, one per line', () => {
  const f = { ...dw, category: 'fests', festType: 'Music festival' as const, highlights: ' Main stage \n\nFood court' };
  assert.deepEqual(detailsOf(f), { festType: 'Music festival', highlights: ['Main stage', 'Food court'] });
});

test('inRoom goes only for meetups; minAge 18 to none is sent', () => {
  assert.deepEqual(bodyOf({ ...dw, inRoom: true }, dw), {});
  assert.deepEqual(bodyOf({ ...dw, category: 'meetups', inRoom: true }, dw), { category: 'meetups', inRoom: true });
  assert.deepEqual(bodyOf({ ...dw, minAge: null }, dw), { minAge: null });
  assert.ok(saveable({ ...dw, minAge: 21 }, dw));
});

test('languages: added, No words and cleared are sent on any category; unchanged, or an older API without them, sends nothing', () => {
  assert.deepEqual(dw.languages, []); // `d` has none, as an older API answers
  const two = formOf({ ...d, category: 'jams', languages: ['telugu', 'english'] } as TeamEvent);
  assert.deepEqual(bodyOf({ ...two, languages: ['telugu', 'english'] }, two), {});
  assert.deepEqual(bodyOf({ ...dw, languages: ['urdu'] }, dw), { languages: ['urdu'] });
  assert.deepEqual(bodyOf({ ...two, languages: ['none'] }, two), { languages: ['none'] });
  assert.deepEqual(bodyOf({ ...two, languages: [] }, two), { languages: [] });
  assert.ok(saveable({ ...two, languages: [] }, two));
});

test('re-picking the same start, written +05:30, sends nothing; with a new length only the end moves', () => {
  const same = '2026-12-12T19:30:00+05:30'; // was's 14:00Z
  assert.deepEqual(bodyOf({ ...was, startsAt: same }, was), {});
  assert.deepEqual(bodyOf({ ...was, startsAt: same, minutes: 180 }, was), { endsAt: '2026-12-12T17:00:00.000Z' });
});

test('saveProblem checks the place and the link only when they are sent', () => {
  const half = { ...was, area: '' };
  assert.equal(saveProblem({ ...half, title: 'New' }, half), null);
  const noLink = { ...was, online: true };
  assert.equal(saveProblem({ ...noLink, title: 'New' }, noLink), null);
});

test('a team ticket: only on a hackathon, sized by its details, sent only when changed', () => {
  const team = teamOf({ category: 'hackathons', details: { teamMin: 2, teamMax: 4 } })!;
  assert.deepEqual(team, { min: 2, max: 4, set: true });
  assert.equal(teamOf({ category: 'jams', details: { teamMin: 2 } }), null);
  assert.equal(teamTicketLine(team), 'One booking is one team of 2 to 4. The price is per person.');
  assert.equal(teamTicketLine(teamOf({ category: 'hackathons', details: null })!), 'One booking is one team of 1 to 10. The price is per person. Set your team size in Details.');
  assert.equal(ticketRow({ pricePaise: 20_000, quantity: 40, team: true }, team), '₹200 · 40 tickets · Team of 2 to 4');
  assert.equal(ticketRow({ pricePaise: 20_000, quantity: 40, team: true }, null), '₹200 · 40 tickets'); // no longer a hackathon
  assert.equal(ticketRow({ pricePaise: 0, quantity: null, team: true }, { min: 3, max: 3 }), 'Free · Team of 3');
  const t = { name: 'Team', pricePaise: 0, quantity: 40, perPersonLimit: 10, note: null };
  const d = { ...t, note: '' };
  assert.equal(ticketBody({ ...d, team: true }, null).team, true);
  assert.deepEqual(ticketBody({ ...d, team: true }, t), { team: true });
  assert.deepEqual(ticketBody({ ...d, team: false }, { ...t, team: true }), { team: false });
  assert.deepEqual(ticketBody({ ...d, team: false }, t), {}); // an older API sends none
});

test('ticketBody: a new one whole; an edit sends only what changed', () => {
  const d = { name: ' Back row ', pricePaise: 29_900, quantity: 40, perPersonLimit: 10, note: '' };
  assert.deepEqual(ticketBody(d, null), { name: 'Back row', pricePaise: 29_900, quantity: 40, perPersonLimit: 10, note: null });
  const t = { name: 'Back row', pricePaise: 4_950, quantity: 40, perPersonLimit: 10, note: 'Two seats' };
  assert.deepEqual(ticketBody({ ...t, name: 'Rear' }, t), { name: 'Rear' }); // ₹49.50 kept, no pricePaise
  assert.deepEqual(ticketBody({ ...t, pricePaise: 5_000 }, t), { pricePaise: 5_000 });
  assert.deepEqual(ticketBody({ ...t, note: '  ', quantity: null }, t), { quantity: null, note: null });
});

test('Where at an Orbit venue: the form, each state, and what Done sends', () => {
  const kickoff = { id: 'v', name: 'Kickoff Arena', area: 'Gachibowli', city: 'Hyderabad' } as PlaceCard;
  const other = { ...kickoff, id: 'v2', name: 'Red Turf' };
  const list = [kickoff, other];
  const now = Date.parse('2026-12-12T12:00:00Z'); // before it starts
  const draft = { ...e, status: 'draft', venueAsk: null, series: null } as TeamEvent;
  const ask = (status: VenueAsk['status']) => ({ id: 'a', venueHostId: 'v', venueName: 'Kickoff Arena', status }) as VenueAsk;
  const at = { ...draft, place: { ...draft.place!, venue: 'Kickoff Arena', area: 'Gachibowli' } };
  const venue = { id: 'v', name: 'Kickoff Arena', area: 'Gachibowli, Hyderabad' };
  const typed = { k: 'typed', note: null };
  const note = (v: ReturnType<typeof whereView>) => (v.k === 'typed' ? v.note : 'none');

  // A draft with hours asks; an unknown name, a lead, or a published event with no hold keeps the typed rows.
  assert.deepEqual(whereView(draft, ' kickoff arena ', list, now), { k: 'form', venue, note: null });
  assert.deepEqual(whereView(draft, 'Hall', list, now), typed);
  assert.deepEqual(whereView(draft, 'Kickoff Arena', list, now, { lead: true }), typed);
  assert.deepEqual(whereView({ ...at, venueAsk: ask('asked') }, 'Kickoff Arena', list, now, { lead: true }), typed);
  assert.deepEqual(whereView({ ...draft, status: 'published' }, 'Kickoff Arena', list, now), typed);
  // No hours, or a repeat: the typed rows and why.
  assert.match(note(whereView({ ...draft, startsAt: null, endsAt: null }, 'Kickoff Arena', list, now))!, /^Pick the day and hours first/);
  assert.match(note(whereView({ ...draft, endsAt: null }, 'Kickoff Arena', list, now))!, /^Pick the day and hours first/);
  assert.match(note(whereView({ ...draft, series: {} as TeamEvent['series'] }, 'Kickoff Arena', list, now))!, /^This draft repeats/);

  // The ask's state, listed or not; a withdrawn or ended one is the form again.
  for (const k of ['asked', 'held', 'declined'] as const)
    for (const l of [list, []]) assert.deepEqual(whereView({ ...at, venueAsk: ask(k) }, 'Kickoff Arena', l, now), { k, venue });
  for (const k of ['withdrawn', 'ended'] as const) assert.equal(whereView({ ...at, venueAsk: ask(k) }, 'Kickoff Arena', list, now).k, 'form');
  // Ask again opens the form for that ask only: a second no shows.
  const no = { ...at, venueAsk: ask('declined') };
  assert.equal(whereView(no, 'Kickoff Arena', list, now, { again: 'a' }).k, 'form');
  assert.equal(whereView(no, 'Kickoff Arena', list, now, { again: 'before' }).k, 'declined');
  assert.match(note(whereView({ ...no, startsAt: null, endsAt: null }, 'Kickoff Arena', list, now, { again: 'a' }))!, /^Pick the day/);
  // A start that has passed can't be asked for.
  const late = Date.parse(e.startsAt!);
  assert.deepEqual(whereView(draft, 'Kickoff Arena', list, late), { k: 'typed', note: 'The start has passed. Pick a new day and hours to ask a venue.' });

  // Leaving a live ask for another place: a note on the typed rows; for another Orbit venue, a note on its form while
  // the first is only asked, and the hold itself while it's held.
  const asked = { ...at, venueAsk: ask('asked') };
  const held = { ...at, venueAsk: ask('held') };
  assert.deepEqual(whereView(asked, 'Kickoff', list, now), { k: 'typed', note: 'Saving another place takes back your ask to Kickoff Arena.' });
  assert.deepEqual(whereView(held, 'Kickoff', list, now), { k: 'typed', note: 'Saving another place lets Kickoff Arena’s hold go.' });
  const red = { id: 'v2', name: 'Red Turf', area: 'Gachibowli, Hyderabad' };
  assert.deepEqual(whereView(asked, 'Red Turf', list, now), { k: 'form', venue: red, note: 'Asking Red Turf takes back your ask to Kickoff Arena.' });
  assert.deepEqual(whereView(held, 'Red Turf', list, now), { k: 'held', venue: { ...venue, area: '' } });
  assert.match(note(whereView(asked, 'Red Turf', list, late))!, /^The start has passed.*takes back your ask to Kickoff Arena\.$/);
  for (const k of ['declined', 'withdrawn', 'ended'] as const) {
    assert.deepEqual(whereView({ ...at, venueAsk: ask(k) }, 'Red Turf', list, now), { k: 'form', venue: red, note: null });
    assert.deepEqual(whereView({ ...at, venueAsk: ask(k) }, 'Hall', list, now), typed);
  }

  // Published on a hold: the hold, with its saved place.
  assert.deepEqual(whereView({ ...at, status: 'published', venueAsk: ask('held') }, 'Kickoff Arena', [], now), { k: 'held', venue });

  // Done sends the place only from the typed rows, so a state's never ends the ask.
  const form = formOf(asked);
  const w = { venue: 'kickoff arena', address: 'x', area: 'y', city: 'Pune', online: true, onlineLink: 'https://x.in/live' };
  const body = (v: ReturnType<typeof whereView>) => bodyOf({ ...form, ...whereBody(v, w) }, form);
  assert.deepEqual(body(whereView(asked, w.venue, list, now)), { online: true, onlineLink: 'https://x.in/live' });
  const onSale = whereView({ ...held, status: 'published' }, 'Red Turf', list, now); // whatever is typed
  assert.equal(onSale.k, 'held');
  assert.deepEqual(body(onSale), { online: true, onlineLink: 'https://x.in/live' });
  assert.deepEqual(body({ k: 'typed', note: null }), { place: { venue: 'kickoff arena', address: 'x', area: 'y', city: 'Pune' }, online: true, onlineLink: 'https://x.in/live' });
});

test('Withdraw goes only for the ask its card showed; the sheet’s rows follow the saved event', () => {
  const shown = { id: 'a', status: 'asked' as const };
  assert.ok(sameAsk({ id: 'a', status: 'asked' }, shown));
  for (const status of ['held', 'declined'] as const) assert.ok(!sameAsk({ id: 'a', status }, shown));
  assert.ok(!sameAsk({ id: 'b', status: 'asked' }, shown));
  assert.ok(!sameAsk(null, shown));

  const old = whereRows(was);
  const now = { ...old, venue: 'Kickoff Arena', address: 'Plot 9', onlineLink: 'https://x.in/live' };
  assert.deepEqual(followRows(old, old, now, false), now); // untouched: all of it
  assert.deepEqual(followRows({ ...old, venue: 'Red Turf', online: true }, old, now, false), { ...now, venue: 'Red Turf', online: true });
  assert.deepEqual(followRows({ ...old, venue: 'kickoff arena', address: 'x', online: true }, old, now, true), { ...now, online: true }); // asked: the venue's place
});

test('a hold’s hours and when it was asked, India time', () => {
  assert.equal(hoursLine('2026-12-20T00:30:00Z', '2026-12-20T02:30:00Z'), 'Sun 20 Dec, 6 to 8 AM');
  assert.equal(hoursLine('2026-12-20T05:30:00Z', '2026-12-20T08:00:00Z'), 'Sun 20 Dec, 11 AM to 1:30 PM');
  assert.equal(hoursLine('2026-12-19T16:30:00Z', '2026-12-19T19:30:00Z'), 'Sat 19 Dec, 10 PM to Sun 20 Dec, 1 AM');
  const now = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(atLabel('2026-12-20T10:50:00Z', now), 'today, 4:20 PM');
  assert.equal(atLabel('2026-12-13T10:50:00Z', now), 'Sun 13 Dec, 4:20 PM');
});

test('You decide refunds: shown once a ticket has a price and the API sends it; sent only when changed', () => {
  const day = formOf({ ...e, refundCutoffHours: 24 });
  const paid = [{ pricePaise: 0 }, { pricePaise: 39_900 }];
  assert.equal(cutoffRow(day, paid), 'Until 1 day before');
  assert.equal(cutoffRow({ refundCutoffHours: 168 }, paid), 'Until 1 week before');
  assert.equal(cutoffRow(day, [{ pricePaise: 0 }]), null);
  assert.equal(cutoffRow(day, []), null);
  assert.equal(cutoffRow(was, paid), null); // an older API
  assert.deepEqual(bodyOf({ ...day, refundCutoffHours: 48 }, day), { refundCutoffHours: 48 });
  assert.ok(saveable({ ...day, refundCutoffHours: 48 }, day));
  assert.deepEqual(bodyOf({ ...day, title: 'Late Mic' }, day), { title: 'Late Mic' });
});

test('You decide until: the board’s five, from the event’s start; one gone by says so; in words with no start yet', () => {
  const start = '2027-01-09T21:00:00+05:30';
  const at = Date.parse('2027-01-01T09:00:00+05:30');
  assert.deepEqual(([6, 12, 24, 48, 168] as const).map((h) => cutoffUntil(start, h, at)), ['Sat 9 Jan, 3:00 PM', 'Sat 9 Jan, 9:00 AM', 'Fri 8 Jan, 9:00 PM', 'Thu 7 Jan, 9:00 PM', 'Sat 2 Jan, 9:00 PM']);
  const dayBefore = Date.parse('2027-01-08T21:00:00+05:30');
  assert.deepEqual([cutoffUntil(start, 24, dayBefore - 1), cutoffUntil(start, 24, dayBefore), cutoffUntil(start, 12, dayBefore)], ['Fri 8 Jan, 9:00 PM', 'Already passed', 'Sat 9 Jan, 9:00 AM']);
  assert.equal(cutoffUntil(null, 24, at), '1 day before it starts');
});
