import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { MyTickets, Ticket } from '@orbit/contract';

import { admits, afterFullRefund, agedTitle, answersOn, askLine, canAnswer, canRenameTeam, claimText, friendsLose, beenTo, checkInLine, givenBack, keptUpcoming, latest, letInAt, namesOn, newest, refundSum, statusText, teamNote, teamRows, thanksOf, ticketCan, ticketLabel, ticketsApi, unpackTicket, upcomingOf, wentOn, whoDecides } from './tickets.ts';
import { paymentsApi } from './pay.ts';
import { pack as packTicket } from './ticketStore.ts';

const NOW = Date.parse('2026-11-24T09:00:00+05:30'); // a Tuesday morning in India

test('ticketLabel: on now, today or tonight, tomorrow, the weekday, then the date, India time', () => {
  assert.equal(ticketLabel('2026-11-24T08:00:00+05:30', NOW), 'On now');
  assert.equal(ticketLabel('2026-11-24T10:30:00+05:30', NOW), 'Today, 10:30 AM');
  assert.equal(ticketLabel('2026-11-24T20:00:00+05:30', NOW), 'Tonight, 8:00 PM');
  assert.equal(ticketLabel('2026-11-24T17:00:00+05:30', NOW), 'Tonight, 5:00 PM');
  assert.equal(ticketLabel('2026-11-25T08:30:00+05:30', NOW), 'Tomorrow, 8:30 AM');
  assert.equal(ticketLabel('2026-11-26T16:00:00+05:30', NOW), 'Thu, 4:00 PM');
  assert.equal(ticketLabel('2026-11-30T23:30:00+05:30', NOW), 'Mon, 11:30 PM');
  assert.equal(ticketLabel('2026-12-01T18:00:00+05:30', NOW), 'Tue 1 Dec, 6:00 PM');
  // Just after midnight UTC is still the same India day; just after midnight India is the next.
  assert.equal(ticketLabel('2026-11-24T18:31:00Z', NOW), 'Tomorrow, 12:01 AM');
  assert.equal(ticketLabel('2026-11-24T18:29:00Z', NOW), 'Tonight, 11:59 PM');
});

test('a claim link says what it gives; a refund says who else loses a seat', () => {
  const t = { claimLink: 'abc', event: { title: 'Open Mic' } as Ticket['event'] };
  assert.equal(claimText({ ...t, quantity: 3 }, 'Fri, 8 PM'), 'I have a seat for you at Open Mic, Fri, 8 PM. Claim it: https://heyorbit.in/claim/abc');
  assert.match(claimText({ ...t, quantity: 1 }, 'Fri, 8 PM'), /^You can have my ticket for Open Mic/);
  assert.match(claimText({ ...t, event: { ...t.event, minAge: 21 }, quantity: 1 }, 'Fri, 8 PM'), /^You can have my ticket for Open Mic \(21\+\), Fri/);
  assert.equal(agedTitle({ title: 'Open Mic', minAge: 18 }), 'Open Mic');
  const k = (name: string | null) => ({ id: 'x', name, admitted: 0 });
  assert.equal(friendsLose({}), undefined); // an API from before claims
  assert.equal(friendsLose({ claims: [], team: { name: 'Nova', lead: true, open: 3, short: 1, members: [] } }), 'Your whole team goes with it, and everyone on it loses their ticket.'); // open seats too
  assert.equal(friendsLose({ claims: [k('Bina Rao')] }), 'Bina Rao loses their seat too.');
  assert.equal(friendsLose({ claims: [k('Bina Rao'), k(null)] }), 'The 2 friends you shared seats with lose theirs too.');
});

test('statusText: plain words for a cancelled booking, nothing for a live one', () => {
  assert.equal(statusText({ status: 'confirmed' }), undefined);
  assert.equal(statusText({ status: 'cancelled' }), 'Cancelled');
  assert.equal(statusText({ status: 'cancelledByHost' }), 'Cancelled by the host');
  assert.equal(statusText({ status: 'cancelled', passedTo: { name: 'Bina Rao' } }), 'Passed on to Bina Rao');
});

const ticket = (id: string, eventId: string, startsAt: string, status: Ticket['status'] = 'confirmed') =>
  ({ id, status, quantity: 1, qr: 'q', code: 'ABCDEFGH', link: 'l', createdAt: startsAt, cancelledAt: null, ticketType: { id: 't', name: 'General', pricePaise: 0 }, event: { id: eventId, startsAt, endsAt: new Date(Date.parse(startsAt) + 2 * 3_600_000).toISOString() } as Ticket['event'], onlineLink: null }) as Ticket;

test('upcomingOf: the live tickets with their card line', () => {
  const m: MyTickets = { upcoming: [ticket('b1', 'e1', '2026-11-24T20:00:00+05:30')], past: [ticket('b2', 'e2', '2026-11-20T20:00:00+05:30', 'cancelled')] };
  assert.deepEqual(upcomingOf(m, NOW), [{ id: 'b1', eventId: 'e1', label: 'Tonight, 8:00 PM' }]);
  assert.deepEqual(upcomingOf(null, NOW), []);
});

test('the phone copy: only the account that kept it reads it back; junk reads as nothing', () => {
  const t = ticket('b1', 'e1', '2026-11-24T20:00:00+05:30');
  const raw = packTicket('me', t);
  assert.deepEqual(unpackTicket(raw, 'me'), t);
  assert.equal(unpackTicket(raw, 'someone else'), null);
  assert.equal(unpackTicket(null, 'me'), null);
  assert.equal(unpackTicket('{nope', 'me'), null);
  assert.equal(unpackTicket(JSON.stringify({ owner: 'me', t: { id: 'b1' } }), 'me'), null);
});

test('keptUpcoming: this account’s live tickets whose event hasn’t ended, soonest first', () => {
  const later = ticket('b1', 'e1', '2026-11-26T20:00:00+05:30');
  const on = ticket('b2', 'e2', '2026-11-24T08:00:00+05:30'); // started 8 AM, ends 10 AM: still upcoming at 9
  const ended = ticket('b3', 'e3', '2026-11-23T20:00:00+05:30');
  const gone = ticket('b4', 'e4', '2026-11-27T20:00:00+05:30', 'cancelled');
  const raws = [packTicket('me', later), packTicket('me', on), packTicket('me', ended), packTicket('me', gone), packTicket('other', later), null, 'junk'];
  assert.deepEqual(keptUpcoming(raws, 'me', NOW).map((t) => t.id), ['b2', 'b1']);
});

test('a team’s ticket: admits one, who’s on it as each reads it, and what it needs', () => {
  const m = (name: string | null, lead: boolean, you: boolean) => ({ name, lead, you });
  const team = { name: 'Bit Happens', lead: true, open: 2, short: 1, members: [m('Asha', true, true), m('Bina', false, false)] };
  const claims = [{ id: 's1', name: 'Bina Rao', admitted: 0 }];
  const start = '2026-11-25T10:00:00+05:30';
  const t = { quantity: 3, claims, team, status: 'confirmed' as const, event: { startsAt: start, title: 'Hack Night' } as Ticket['event'] };
  assert.deepEqual([admits(t), admits({ quantity: 3 }), admits({ quantity: 3, team: null })], [1, 3, 3]);
  assert.deepEqual(teamRows(t), [{ id: undefined, name: 'Asha', tag: 'Lead · You' }, { id: 's1', name: 'Bina Rao', tag: '' }]);
  const mate = { ...team, lead: false, members: [m('Asha', true, false), m(null, false, true)] };
  assert.deepEqual(teamRows({ team: mate }).map((r) => [r.name, r.tag]), [['Asha', 'Lead'], ['A teammate', 'You']]);
  assert.deepEqual(teamRows({}), []);
  assert.equal(teamNote(team), '2 seats open · Needs 1 more');
  assert.deepEqual([teamNote({ open: 1, short: 0 }), teamNote({ open: 0, short: 0 })], ['1 seat open', '']);
  assert.equal(canRenameTeam(t, NOW), true);
  assert.equal(canRenameTeam(t, Date.parse(start)), false);
  assert.equal(canRenameTeam({ ...t, team: mate }, NOW), false);
  assert.equal(checkInLine({ quantity: 3, admitted: 1, checkedInAt: null, team }), 'You’re in');
  assert.equal(claimText({ ...t, claimLink: 'abc' }, 'Fri, 8 PM'), 'Join Bit Happens at Hack Night, Fri, 8 PM. Claim it: https://heyorbit.in/claim/abc');
});

test('checkInLine: nothing until someone is in, then you, or the group’s count', () => {
  const at = '2026-11-24T13:42:00Z'; // 7:12 PM in India
  assert.equal(checkInLine({ quantity: 1, admitted: 0, checkedInAt: null }), undefined);
  assert.equal(checkInLine({ quantity: 1, admitted: 1, checkedInAt: at }), 'You’re in · 7:12 PM');
  assert.equal(checkInLine({ quantity: 4, admitted: 3, checkedInAt: at }), '3 of 4 in · 7:12 PM');
  assert.equal(checkInLine({ quantity: 4, admitted: 4, checkedInAt: at }), 'All 4 in · 7:12 PM');
});

test('thanksOf: let in, ended within the week, newest first, two at most; letInAt by event; beenTo counts every one that is over', () => {
  const t = (id: string, eventId: string, startsAt: string, admitted: number) => ({ ...ticket(id, eventId, startsAt), admitted, checkedInAt: admitted ? startsAt : null });
  const m: MyTickets = {
    upcoming: [t('b1', 'e1', '2026-11-24T08:00:00+05:30', 1)], // on now: not yet
    past: [
      t('b2', 'e2', '2026-11-23T20:00:00+05:30', 2),
      t('b3', 'e3', '2026-11-22T20:00:00+05:30', 0), // never came
      t('b4', 'e4', '2026-11-21T20:00:00+05:30', 1),
      t('b5', 'e5', '2026-11-20T20:00:00+05:30', 1), // third: dropped
      t('b6', 'e6', '2026-11-10T20:00:00+05:30', 1), // over a week ago
    ],
  };
  assert.deepEqual(thanksOf(m, NOW).map((e) => e.id), ['e2', 'e4']);
  assert.deepEqual(thanksOf(null, NOW), []);
  assert.equal(letInAt(m, 'e1'), true);
  assert.equal(letInAt(m, 'e3'), false);
  const over = t('b9', 'e9', '2026-11-20T20:00:00+05:30', 1);
  assert.equal(wentOn(over, NOW), true);
  assert.equal(wentOn({ ...over, admitted: 0 }, NOW), false);
  assert.equal(wentOn({ ...over, status: 'cancelled' }, NOW), false);
  assert.equal(wentOn(m.upcoming[0]!, NOW), false); // on now
  assert.equal(beenTo(m, NOW), 4); // e2, e4, e5, e6: not the one on now, nor the one never reached
  assert.equal(beenTo({ ...m, past: [...m.past, t('b10', 'e2', '2026-11-23T20:00:00+05:30', 1)] }, NOW), 4); // two tickets, one event
  // Cancelled with people in, or an event with no end: neither counts.
  const cancelled = { ...t('b7', 'e7', '2026-11-23T20:00:00+05:30', 1), status: 'cancelledByHost' as const };
  const noEnd = t('b8', 'e8', '2026-11-23T20:00:00+05:30', 1);
  const odd: MyTickets = { upcoming: [], past: [cancelled, { ...noEnd, event: { ...noEnd.event, endsAt: null as unknown as string } }, { ...noEnd, id: 'b9', event: { ...noEnd.event, id: 'e9', endsAt: 'junk' } }] };
  assert.deepEqual(thanksOf(odd, NOW), []);
  assert.equal(letInAt(odd, 'e7'), false);
  assert.equal(beenTo(odd, NOW), 0);
});

test('a paid ticket asks for a refund once, before the start and before anyone is in; a free one cancels', () => {
  const paid = { amountPaise: 61594, feePaise: 1794, backPaise: 59800 };
  const t = { status: 'confirmed' as const, admitted: 0, paid, refundAsk: null, ticketType: { id: 'g', name: 'General', pricePaise: 29900 }, event: { startsAt: '2026-11-24T20:00:00+05:30' } };
  const ask = { status: 'open' as const, amountPaise: 59800, answer: null, createdAt: '', decidedAt: null };
  const no = { full: false, refund: false, cancel: false };
  assert.deepEqual(ticketCan(t, NOW), { full: false, refund: true, cancel: false });
  assert.deepEqual(ticketCan({ ...t, paid: undefined }, NOW), { full: false, refund: true, cancel: false }); // an API before `paid`
  assert.deepEqual(ticketCan({ ...t, refundAsk: ask }, NOW), no);
  assert.deepEqual(ticketCan({ ...t, refundAsk: { ...ask, status: 'declined' } }, NOW), no);
  assert.deepEqual(ticketCan({ ...t, admitted: 1 }, NOW), no);
  assert.deepEqual(ticketCan({ ...t, status: 'cancelled' }, NOW), no);
  assert.deepEqual(ticketCan({ ...t, paid: { ...paid, backPaise: 0 } }, NOW), no);
  assert.deepEqual(ticketCan(t, Date.parse(t.event.startsAt)), no);
  assert.deepEqual(ticketCan({ ...t, paid: null, admitted: 1 }, NOW), no);
  assert.deepEqual(ticketCan({ ...t, paid: null }, NOW), { full: false, refund: false, cancel: true }); // free, whatever its type costs now
  assert.deepEqual(ticketCan({ ...t, paid: undefined, ticketType: { ...t.ticketType, pricePaise: 0 } }, NOW), { full: false, refund: false, cancel: true });
});

test('a fest’s names change until the start and before anyone is in; only a free ticket loses people', () => {
  const t = { ...ticket('b1', 'e1', '2026-11-24T20:00:00+05:30'), quantity: 3, admitted: 0, paid: null, names: ['Asha', 'Ravi'] };
  const paid = { amountPaise: 61594, feePaise: 1794, backPaise: 59800 };
  const can = (o: Partial<Ticket>, at = NOW) => {
    const { edit, remove } = namesOn({ ...t, ...o }, at);
    return [edit, remove];
  };
  assert.deepEqual(namesOn(t, NOW), { names: ['Asha', 'Ravi'], edit: true, remove: true });
  assert.deepEqual(can({ paid }), [true, false]);
  assert.deepEqual(can({ ticketType: { ...t.ticketType, pricePaise: 100 } }), [true, false]); // free then, priced since: the API says no
  assert.deepEqual(can({ admitted: 1 }), [false, false]);
  assert.deepEqual(can({}, Date.parse(t.event.startsAt)), [false, false]);
  assert.deepEqual(namesOn({ ...t, admitted: 3 }, NOW).names, ['Asha', 'Ravi']); // still listed
  assert.deepEqual(namesOn({ ...t, status: 'cancelled' }, NOW), { names: [], edit: false, remove: false });
  for (const names of [[], undefined]) assert.deepEqual(namesOn({ ...t, names }, NOW), { names: [], edit: false, remove: false });
});

test('answers show on the booker’s own ticket, and change until the start while its type is asked', () => {
  const told = [{ q: 'q1', ask: 'Veg or non-veg?', answer: 'Veg' }];
  const t: Ticket = { ...ticket('b1', 'e1', '2026-11-24T20:00:00+05:30'), answers: told };
  const q = (tickets: string[] | null) => [{ id: 'q1', kind: 'text' as const, ask: 'Veg or non-veg?', must: false, tickets }];
  assert.deepEqual(answersOn(t, q(null), NOW), { answers: told, edit: true });
  assert.deepEqual(answersOn(t, undefined, NOW), { answers: told, edit: true }); // the questions not read yet
  assert.deepEqual(answersOn(t, [], NOW), { answers: told, edit: false }); // no longer asked
  assert.deepEqual(answersOn(t, q(null), Date.parse(t.event.startsAt)), { answers: told, edit: false });
  assert.deepEqual(answersOn({ ...t, status: 'cancelled' }, q(null), NOW), { answers: [], edit: false });
  // Nothing said yet: only when this type is asked.
  const none = { ...t, answers: [] };
  assert.deepEqual([q([t.ticketType.id]), q(['another']), undefined].map((l) => answersOn(none, l, NOW).edit), [true, false, false]);
  // A seat claimed off a booking, a teammate's; no answers at all: a claimed seat whose booker has gone, or an API before the questions.
  const team = { name: 'Bits', lead: false, open: 0, short: 0, members: [] };
  for (const o of [{ from: { name: 'Asha' } }, { team }, { from: null, answers: undefined }]) assert.equal(canAnswer({ ...none, ...o }, NOW), false);
  assert.equal(canAnswer({ ...none, team: { ...team, lead: true } }, NOW), true);
});

test('names go with a booking only when the event asked', async () => {
  const sent: unknown[] = [];
  const authed = async (method: string, path: string, body?: unknown) => (sent.push([method, path, body]), { ok: true as const, status: 200, data: {} as never });
  const api = { authed, call: authed } as unknown as Parameters<typeof ticketsApi>[0];
  await ticketsApi(api).book('e1', 't1', 3);
  await ticketsApi(api).book('e1', 't1', 3, ['Asha', 'Ravi']);
  await paymentsApi(api).order('e1', 't1', 3);
  await paymentsApi(api).order('e1', 't1', 3, ['Asha', 'Ravi']);
  await ticketsApi(api).rename('b1', ['Asha']);
  await ticketsApi(api).book('e1', 't1', 3, undefined, 'Bit Happens');
  await paymentsApi(api).order('e1', 't1', 3, undefined, 'Bit Happens');
  await ticketsApi(api).renameTeam('b1', 'Bits');
  const answers = [{ q: 'q1', ask: 'Veg?', answer: 'yes' }];
  await ticketsApi(api).book('e1', 't1', 1, undefined, undefined, []); // asked, and nothing said
  await paymentsApi(api).order('e1', 't1', 1, undefined, undefined, answers);
  await ticketsApi(api).answer('b1', answers);
  await ticketsApi(api).book('e1', 't1', 1, undefined, undefined, undefined, 'ROAST20');
  await paymentsApi(api).order('e1', 't1', 1, undefined, undefined, undefined, 'ROAST20');
  assert.deepEqual(sent, [
    ['POST', '/events/e1/book', { ticketTypeId: 't1', quantity: 3 }],
    ['POST', '/events/e1/book', { ticketTypeId: 't1', quantity: 3, names: ['Asha', 'Ravi'] }],
    ['POST', '/events/e1/pay', { ticketTypeId: 't1', quantity: 3 }],
    ['POST', '/events/e1/pay', { ticketTypeId: 't1', quantity: 3, names: ['Asha', 'Ravi'] }],
    ['PUT', '/me/tickets/b1/names', { names: ['Asha'] }],
    ['POST', '/events/e1/book', { ticketTypeId: 't1', quantity: 3, teamName: 'Bit Happens' }],
    ['POST', '/events/e1/pay', { ticketTypeId: 't1', quantity: 3, teamName: 'Bit Happens' }],
    ['PUT', '/me/tickets/b1/team', { name: 'Bits' }],
    ['POST', '/events/e1/book', { ticketTypeId: 't1', quantity: 1, answers: [] }],
    ['POST', '/events/e1/pay', { ticketTypeId: 't1', quantity: 1, answers }],
    ['PUT', '/me/tickets/b1/answers', { answers }],
    ['POST', '/events/e1/book', { ticketTypeId: 't1', quantity: 1, coupon: 'ROAST20' }],
    ['POST', '/events/e1/pay', { ticketTypeId: 't1', quantity: 1, coupon: 'ROAST20' }],
  ]);
});

test('the refund sheet: a sum that adds up, who answers, and the ask on its ticket', () => {
  assert.equal(refundSum({ paid: undefined }), null);
  assert.deepEqual(refundSum({ paid: { amountPaise: 61594, feePaise: 1794, backPaise: 59800 } }), { paid: 61594, fee: 1794, before: 0, back: 59800 });
  const part = refundSum({ paid: { amountPaise: 61594, feePaise: 1794, backPaise: 49800 } })!;
  assert.equal(part.paid - part.fee - part.before, part.back);
  assert.equal(part.before, 10000);
  const who = (startsAt: string, refundCutoffHours?: 6 | 24 | 48) => whoDecides({ startsAt, refundCutoffHours }, 'Punchline', NOW);
  assert.equal(who('2026-11-26T20:00:00+05:30'), 'Punchline decides until Wed 25 Nov, 8 PM, then Orbit does.'); // an API before the cut-off: 1 day
  assert.equal(who('2026-11-26T20:00:00+05:30', 6), 'Punchline decides until Thu 26 Nov, 2 PM, then Orbit does.');
  assert.equal(who('2026-12-26T20:00:00+05:30', 48), 'Punchline decides until Fri 27 Nov, 9 AM, then Orbit does.'); // 3 days from the ask comes first
  assert.equal(who('2026-11-26T09:00:00+05:30', 48), 'Orbit decides this one.'); // at the cut-off itself
  assert.equal(who('2026-11-24T20:00:00+05:30'), 'Orbit decides this one.');
  assert.equal(askLine({ status: 'open', amountPaise: 59800 }), 'Asked for ₹598');
  assert.equal(askLine({ status: 'closed', amountPaise: 59800 }), undefined);
});

test('a moved event gives everything back instead of the ask, until its window ends', () => {
  const t = {
    status: 'confirmed' as const, admitted: 0, paid: { amountPaise: 61594, feePaise: 1794, backPaise: 59800 }, refundAsk: null,
    ticketType: { id: 'g', name: 'General', pricePaise: 29900 }, event: { startsAt: '2026-11-30T20:00:00+05:30' }, changeRefund: { until: '2026-11-28T09:00:00+05:30', amountPaise: 61594 },
  };
  const full = { full: true, refund: false, cancel: false };
  const ask = { status: 'open' as const, amountPaise: 59800, answer: null, createdAt: '', decidedAt: null };
  assert.deepEqual(ticketCan(t, NOW), full);
  assert.deepEqual(ticketCan({ ...t, refundAsk: ask }, NOW), full); // asked for less before the move
  assert.deepEqual(ticketCan({ ...t, refundAsk: { ...ask, status: 'declined' } }, NOW), full);
  assert.deepEqual(ticketCan(t, Date.parse(t.changeRefund.until)), { full: false, refund: true, cancel: false });
  assert.equal(ticketCan({ ...t, admitted: 1 }, NOW).full, false);
  assert.equal(ticketCan({ ...t, status: 'cancelled' }, NOW).full, false);
  assert.equal(ticketCan({ ...t, changeRefund: undefined }, NOW).full, false); // a copy kept from an older API
});

test('a slow read never undoes a refund or an ask made here', () => {
  const read = { ...ticket('t1', 'e1', '2026-11-30T20:00:00+05:30'), qr: 'q', code: 'c', refundAsk: null } as Ticket;
  const gone = givenBack(read, NOW);
  assert.deepEqual([gone.status, gone.qr, gone.code, gone.onlineLink, gone.changeRefund], ['cancelled', null, null, null, null]);
  assert.equal(latest(read, gone), gone);
  assert.equal(latest(read), read);
  assert.equal(latest(null, gone), gone);
  const asked = { ...read, refundAsk: { status: 'open' as const, amountPaise: 1, answer: null, createdAt: '', decidedAt: null } };
  assert.equal(latest(read, asked)!.refundAsk!.status, 'open');
  const answered = { ...read, refundAsk: { ...asked.refundAsk, status: 'declined' as const } };
  assert.equal(latest(answered, asked), answered); // a newer read wins
  const fresh = { ...gone, cancelledAt: 'later' };
  assert.equal(latest(fresh, gone), fresh);
});

test('after a full refund: done if either answer says so, else the ticket stays and why is said', () => {
  const open = { status: 'open' as const, amountPaise: 59800, answer: null, createdAt: '', decidedAt: null };
  const t = { ...ticket('t1', 'e1', '2026-11-30T20:00:00+05:30'), qr: 'q', refundAsk: open } as Ticket;
  const gone = { ...t, status: 'cancelled', qr: null } as Ticket;
  const ok = <T>(data: T) => ({ ok: true as const, status: 200, data });
  const no = { ok: false as const, status: 0, error: { error: 'offline', message: 'Can’t reach Orbit.' } };
  const paid = ok({ amountPaise: 61594 });
  assert.deepEqual(afterFullRefund(t, paid, ok(gone), NOW), { ticket: gone, note: { text: '₹615.94 is on its way', small: 'Back the way you paid' } });
  // The refund went, the read didn't (or came from before it): cancelled all the same, the older ask closed with it.
  for (const read of [no, ok(t)]) {
    const next = afterFullRefund(t, paid, read, NOW);
    assert.ok('ticket' in next);
    assert.deepEqual([next.ticket.status, next.ticket.qr, next.ticket.refundAsk!.status], ['cancelled', null, 'closed']);
  }
  const lost = afterFullRefund(t, no, ok(gone), NOW);
  assert.ok('ticket' in lost && lost.ticket === gone);
  assert.deepEqual(lost.note, { text: 'Already cancelled', refunds: true });
  assert.deepEqual(afterFullRefund(t, no, no, NOW), { say: 'Can’t reach Orbit.' });
  assert.deepEqual(afterFullRefund(t, no, ok(t), NOW), { say: 'Can’t reach Orbit.' });
});

test('the ticket page: a change made here beats the read before it, and a newer read beats the change', () => {
  const t = (names: string[], more = {}) => ({ id: 't', status: 'confirmed', refundAsk: null, names, ...more }) as unknown as Ticket;
  const read = t(['Asha']), saved = t(['Asha Rao']), later = t(['Asha R']);
  assert.equal(newest(read, undefined, { data: read, changed: undefined }), read);
  assert.equal(newest(read, saved, { data: read, changed: undefined }), saved);
  assert.equal(newest(later, saved, { data: later, changed: saved }), later);
  const gone = t([], { status: 'cancelled' });
  assert.equal(newest(later, gone, { data: later, changed: gone }), gone); // a slow read never brings a cancelled one back
  assert.equal(newest(null, saved, { data: null, changed: saved }), null); // nothing read yet: the page waits, or draws the phone's copy
});
