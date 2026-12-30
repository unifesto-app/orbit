// Changing the host's owner on the Host tab (EVENT27, Take 31: HostOwner and OwnerHand): the owner row's word, each step's
// title, rows and button, and the calls. Pure, so node:test runs it (owner.test.ts); the sheet is ownerSheet.tsx, and what
// the Console says too is the contract's (owner.ts).
import { type HostOwnership, indiaDay, type OwnerView, ownerFirst, ownerWhyWord, type OwnerWrite } from '@orbit/contract';

import type { Call } from './hostTab.ts';
import { momentLabel } from './money.ts';

export function ownerCall(host: string, w: OwnerWrite): Call {
  const path = `/hosts/${host}/owner`;
  if (w.does === 'offer') return { method: 'POST', path, body: { to: w.to } };
  if (w.does === 'ask') return { method: 'POST', path: `${path}/ask`, body: { why: w.why } };
  return w.does === 'accept' ? { method: 'POST', path: `${path}/accept` } : { method: 'DELETE', path };
}

/** The owner row's value while a change is open; null: it reads Owner, as ever. */
export const ownerWord = (view: OwnerView, o: HostOwnership): string | null =>
  view === 'offer' || view === 'stop' ? 'Waiting on you' : view === 'offered' ? `Waiting for ${ownerFirst(o.to)}` : view === 'asked' ? 'Asked Orbit' : null;

/** The sheet's title. */
export const ownerTitle = (view: OwnerView, o: HostOwnership, host: string): string =>
  ({
    hand: `Hand over ${host}`,
    ask: 'Ask to be the owner',
    offered: `Waiting for ${ownerFirst(o.to)}`,
    offer: 'Become the owner?',
    asked: 'Asked Orbit',
    stop: `${o.to?.name ?? 'An Admin'} asked to be the owner`,
  })[view];
/** The Host tab's pill while it waits on the reader, which opens the sheet. */
export const ownerPill = (view: OwnerView, o: HostOwnership) => (view === 'offer' ? 'Become the owner?' : `${ownerFirst(o.to, 'An Admin')} asked to be the owner`);

export type OwnerRow = { label: string; value: string };
/** An open change, as its rows say it. */
export function ownerRows(view: OwnerView, o: HostOwnership, owner: boolean): OwnerRow[] {
  const row = (label: string, value: string | null | false): OwnerRow[] => (value ? [{ label, value }] : []);
  const sent = row('Asked', o.at && momentLabel(Date.parse(o.at)));
  const until = row('Open until', o.until && indiaDay(o.until));
  if (view === 'offered') return [...sent, ...until];
  if (view === 'offer') return [...row('From', o.from?.name ?? 'The owner'), ...until];
  if (view !== 'asked' && view !== 'stop') return [];
  return [
    ...sent,
    ...row('Why', view === 'stop' && o.why && ownerWhyWord(o.why, owner)),
    ...row('Orbit decides', o.decideFrom && `After ${indiaDay(o.decideFrom)}`),
    ...row('Payouts and bank account', 'On hold'),
  ];
}

/** What the sheet ends on: the host is theirs, or another Admin's ask is stopped. `now`: where it stands since. */
export type OwnerEnd = { did: 'accepted' | 'stopped'; was: HostOwnership; now: HostOwnership; owner: boolean };
export function ownerEnd({ did, was, now, owner }: OwnerEnd, host: string): { title: string; rows: OwnerRow[]; done: string } {
  const bank = now.lockedUntil && `From ${indiaDay(now.lockedUntil)}`;
  if (did === 'accepted')
    return { title: `${host} is yours`, rows: [{ label: 'Owner', value: 'You' }, { label: 'Bank account can change', value: bank || 'Now' }], done: 'Sign the agreement' };
  return {
    title: owner ? 'You’re still the owner' : `${ownerFirst(was.from, 'The owner')} is still the owner`,
    rows: [
      { label: `${ownerFirst(was.to, 'Their')}${was.to?.name ? '’s' : ''} request`, value: 'Stopped' },
      ...(bank ? [{ label: 'Payouts', value: 'Open again' }, { label: 'Bank account can change', value: bank }] : [{ label: 'Payouts and bank account', value: 'Open again' }]),
    ],
    done: 'Close',
  };
}

/** What the Host tab says once the reader closed one themselves, by what they had in front of them. */
export const ownerClosed = (view: OwnerView) => (view === 'offer' ? 'You said no.' : 'Withdrawn.');
/** It changed under the open sheet: answered elsewhere, or a write that got no answer landed. */
export const OWNER_MOVED = 'This changed just now.';

/** A step's button, before the code and after it: what it does. */
export const OWNER_DOES: Record<OwnerWrite['does'], string> = { offer: 'Hand over', ask: 'Ask Orbit', accept: 'Accept', stop: 'Stop' };
/** Where the code went: "Code sent to +91 ••••••1204", or the email in full. */
export const codeSent = (via: 'phone' | 'email', to: string) => `Code sent to ${via === 'phone' ? `+91 ••••••${to.slice(-4)}` : to}`;
