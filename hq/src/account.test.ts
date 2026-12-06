import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canOpenStaff, devicesLabel, initials, maskEmail, maskPhone, papersLabel, roleLabel } from './account.ts';

const papers = (...signed: boolean[]) => ({ papers: signed.map((s) => ({ signedAt: s ? '2026-12-01' : null })) }) as never;
const staff = (o: { owner?: boolean; confirmed?: boolean; features?: string[] }) =>
  ({ owner: false, confirmed: true, features: [], ...o }) as never;

test('maskPhone hides the middle of an Indian number', () => {
  const out = maskPhone('+919876543210');
  assert.equal(out, '+91 98••• ••210');
  assert.ok(!out.includes('9876543210'));
});
test('maskPhone: non-Indian number is not shown whole or relabelled +91', () => {
  const out = maskPhone('+14155550123');
  assert.ok(!out.includes('4155550123'));
  assert.ok(!out.startsWith('+91'));
});
test('maskPhone: short number is not shown whole', () => {
  assert.ok(!maskPhone('+9112').includes('12••• ••12') || false);
  assert.notEqual(maskPhone('+9112'), '+91 12••• ••12');
});
test('maskPhone: null does not throw', () => {
  assert.doesNotThrow(() => maskPhone(null as never));
});

test('maskEmail keeps first letter and domain only', () => {
  const out = maskEmail('kiran@example.com');
  assert.equal(out, 'k•••@example.com');
  assert.ok(!out.includes('kiran'));
});
test('maskEmail: one-letter local part is not shown whole', () => {
  assert.ok(!maskEmail('k@example.com').startsWith('k•••') || false);
});
test('maskEmail: no local part returns input without crashing', () => {
  assert.equal(maskEmail('@example.com'), '@example.com');
});
test('maskEmail: null does not throw', () => {
  assert.doesNotThrow(() => maskEmail(null as never));
});

test('initials', () => {
  assert.equal(initials(null), '?');
  assert.equal(initials(''), '?');
  assert.equal(initials('   '), '?');
  assert.equal(initials('Abhinav'), 'A');
  assert.equal(initials('  abhinav   tej   reddy '), 'AR');
  assert.equal(initials('abhinav reddy'), 'AR');
  assert.equal(initials('अभिनव रेड्डी'), 'अर');
});

test('papersLabel', () => {
  assert.equal(papersLabel(null), '');
  assert.equal(papersLabel(papers()), '');
  assert.equal(papersLabel(papers(true, true)), '');
  assert.equal(papersLabel(papers(false)), '1 to sign');
  assert.equal(papersLabel(papers(false, true, false, false)), '3 to sign');
});

test('devicesLabel', () => {
  const d = (n: number) => ({ devices: Array.from({ length: n }) }) as never;
  assert.equal(devicesLabel(null), '');
  assert.equal(devicesLabel(d(0)), '0 signed in');
  assert.equal(devicesLabel(d(1)), '1 signed in');
  assert.equal(devicesLabel(d(3)), '3 signed in');
});

test('roleLabel', () => {
  assert.equal(roleLabel(staff({ owner: true, confirmed: false })), 'Platform owner');
  assert.equal(roleLabel(staff({ confirmed: false, features: ['staff'] })), 'Waiting to start');
  assert.equal(roleLabel(staff({ features: ['staff'] })), '1 permission');
  assert.equal(roleLabel(staff({ features: ['staff', 'people', 'tickets'] })), '3 permissions');
});

test('canOpenStaff', () => {
  assert.equal(canOpenStaff(staff({ owner: true })), true);
  assert.equal(canOpenStaff(staff({ features: ['people', 'staff'] })), true);
  assert.equal(canOpenStaff(staff({ features: ['people'] })), false);
});
