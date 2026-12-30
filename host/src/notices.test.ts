import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inboxPath, opensOf, pushHref, readBody, tapTarget } from './notices.ts';

test('a push opens Welcome (the Event Request) on Event Partner, else the Inbox', () => {
  assert.equal(pushHref('launch', { to: 'request' }), '/welcome');
  assert.equal(pushHref('launch', '{"to":"request"}'), '/welcome'); // Android: JSON text
  assert.equal(pushHref('station', { to: 'request' }), '/inbox');
  assert.equal(pushHref('station', '{"to":"today"}'), '/today');
  assert.equal(pushHref('station', { to: 'today', host: 'h1' }), '/today?host=h1'); // slotBooked: on that venue
  assert.equal(pushHref('launch', { to: 'today' }), '/inbox');
  assert.equal(pushHref('launch', null), '/inbox');
  assert.equal(pushHref('launch', { to: 'ticket', event: 'e1' }), '/inbox');
  assert.equal(pushHref('launch', 'not json'), '/inbox');
  assert.equal(pushHref('launch', undefined), '/inbox');
  assert.equal(pushHref('launch', { to: 'help' }), '/help'); // supportReply
  assert.equal(pushHref('station', '{"to":"help"}'), '/help');
});

test('Event Partner opens the refund sheet, the event, Money and Host on one of its own hosts', () => {
  const mine = ['h1', 'h2'];
  assert.equal(pushHref('launch', { to: 'refund', host: 'h2', event: 'e1' }, mine), '/refund?host=h2&event=e1');
  assert.equal(pushHref('launch', '{"to":"refund","host":"h1","event":"e1"}', mine), '/refund?host=h1&event=e1'); // Android: JSON text
  assert.equal(pushHref('launch', { to: 'event', host: 'h1', event: 'e1' }, mine), '/event/e1');
  assert.equal(pushHref('launch', { to: 'money', host: 'h2' }, mine), '/earnings');
  assert.equal(pushHref('launch', { to: 'host', host: 'h1' }, mine), '/team');
  assert.equal(pushHref('launch', { to: 'refund', host: 'a b', event: 'e/1' }, ['a b']), '/refund?host=a%20b&event=e%2F1');
});

test('a host the person no longer sits on, a missing id, or an unknown shape opens the Inbox', () => {
  const mine = ['h1'];
  for (const opens of [
    { to: 'money', host: 'gone' }, // seat ended
    { to: 'host', host: 'gone' }, // or a Crew's teamRoleStarted: on the host's event, not its Admin
    { to: 'refund', host: 'gone', event: 'e1' },
    { to: 'event', host: 'gone', event: 'e1' },
    { to: 'event', event: 'e1' }, // no host: can't tell it's theirs
    { to: 'refund', host: 'h1' }, // no event
    { to: 'event', host: 'h1' },
    { to: 'money' },
    { to: 'payout', host: 'h1' },
    { to: 'money', host: 1 },
    [],
    42,
  ])
    assert.equal(pushHref('launch', opens, mine), '/inbox');
  assert.equal(pushHref('launch', { to: 'money', host: 'h1' }), '/inbox'); // no seats given
});

test('Play Partner routes as before', () => {
  const mine = ['h1'];
  // A venue's row names its host since EVENT27, for the Console: here it opens the Inbox still, and picks nothing.
  for (const opens of [{ to: 'host', host: 'h1' }, '{"to":"host","host":"h1"}']) {
    assert.equal(pushHref('station', opens, mine), '/inbox');
    assert.deepEqual(tapTarget('station', opens, mine), { href: '/inbox', host: null, dismiss: false });
  }
  for (const to of ['refund', 'event', 'money', 'host']) assert.equal(pushHref('station', { to, host: 'h1', event: 'e1' }, mine), '/inbox');
  assert.equal(pushHref('station', { to: 'today', host: 'h1' }, mine), '/today?host=h1');
  assert.deepEqual(opensOf('nope'), {});
});

test('a tap picks the push’s host on Event Partner only, and only one of its own', () => {
  const mine = ['h1', 'h2'];
  assert.deepEqual(tapTarget('launch', { to: 'money', host: 'h2' }, mine), { href: '/earnings', host: 'h2', dismiss: true });
  assert.deepEqual(tapTarget('launch', { to: 'host', host: 'h1' }, mine), { href: '/team', host: 'h1', dismiss: true });
  assert.deepEqual(tapTarget('launch', '{"to":"refund","host":"h1","event":"e1"}', mine), { href: '/refund?host=h1&event=e1', host: 'h1', dismiss: false });
  assert.deepEqual(tapTarget('launch', { to: 'event', host: 'h1', event: 'e1' }, mine), { href: '/event/e1', host: 'h1', dismiss: false });
  assert.deepEqual(tapTarget('launch', { to: 'money', host: 'gone' }, mine), { href: '/inbox', host: null, dismiss: false }); // no seat: no pick
  assert.deepEqual(tapTarget('launch', { to: 'money', host: 'h1' }), { href: '/inbox', host: null, dismiss: false }); // no seats known
  assert.deepEqual(tapTarget('launch', { to: 'request', host: 'h1' }, mine), { href: '/welcome', host: null, dismiss: true }); // not about a host
  assert.deepEqual(tapTarget('station', { to: 'today', host: 'h1' }, mine), { href: '/today?host=h1', host: null, dismiss: false }); // Today switches itself
});

test('Changes asked opens Welcome, never a blank request form', () => {
  // A bare /request is a new form whose autosave overwrites a half-done edit; Welcome opens the request in its mode.
  for (const opens of [{ to: 'request' }, '{"to":"request"}', { to: 'request', host: 'h1' }]) {
    const t = tapTarget('launch', opens, ['h1']);
    assert.equal(t.href, '/welcome');
    assert.notEqual(t.href, '/request');
    assert.equal(t.dismiss, true);
  }
});

test('showUpdate opens Events on the push’s host; actLeft the event for its lead too', () => {
  const mine = ['h1', 'h2'];
  assert.deepEqual(tapTarget('launch', { to: 'shows', host: 'h2' }, mine), { href: '/events', host: 'h2', dismiss: true });
  assert.deepEqual(tapTarget('launch', { to: 'shows', host: 'gone' }, mine), { href: '/inbox', host: null, dismiss: false });
  assert.deepEqual(tapTarget('station', { to: 'shows', host: 'h1' }, mine), { href: '/inbox', host: null, dismiss: false });
  const left = { to: 'event', host: 'h9', event: 'e1' };
  // Pushed, never in place of what's open: an Admin elsewhere keeps their tabs, a lead of two events the other one.
  assert.deepEqual(tapTarget('launch', left, mine, ['e1']), { href: '/event/e1', host: null, dismiss: false });
  assert.deepEqual(tapTarget('launch', left, [], ['e2', 'e1']), { href: '/event/e1', host: null, dismiss: false });
  assert.deepEqual(tapTarget('launch', left, mine, ['e2']), { href: '/inbox', host: null, dismiss: false });
  assert.deepEqual(tapTarget('launch', { ...left, host: 'h1' }, mine, ['e1']), { href: '/event/e1', host: 'h1', dismiss: false }); // its Admin, as before
  assert.equal(tapTarget('launch', { ...left, to: 'refund' }, mine, ['e1']).href, '/inbox'); // the host's, not a lead's
  assert.equal(tapTarget('station', left, mine, ['e1']).href, '/inbox');
});

test('the inbox calls name the app', () => {
  assert.equal(inboxPath('station'), '/me/inbox?app=station');
  assert.equal(inboxPath('launch'), '/me/inbox?app=launch');
  assert.deepEqual(readBody('station'), { app: 'station' });
  assert.deepEqual(readBody('station', ['a']), { app: 'station', ids: ['a'] });
});
