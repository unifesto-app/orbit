import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DocSignature, DocSummary, DocVersion, Staff } from '@orbit/contract';

import { askBody, askOk, canPublish, detailPath, docAudiences, docChips, docPage, docRow, docsIn, docTabs, draftLine, edited, newBody, newOk, nextTyped, pdfPath, publishBody, saveBody, saveOk, sigRow, slugOk, typedOf, versionLines } from './documents.ts';

const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true });
const NOW = Date.parse('2026-12-23T10:00:00Z');
const U = '0a1b2c3d-0000-4000-8000-000000000001';
const H = '0a1b2c3d-0000-4000-8000-000000000002';

const doc = (over: Partial<DocSummary> = {}): DocSummary => ({ slug: 'nda', audience: 'staff', title: 'Confidentiality', published: 3, publishedId: 'x', draft: true, waiting: 2, signed: 14, ...over });
const ver = (over: Partial<DocVersion> = {}): DocVersion => ({
  id: 'v4',
  slug: 'nda',
  audience: 'staff',
  title: 'Confidentiality',
  version: 4,
  body: 'Text',
  resign: false,
  publishedAt: null,
  createdAt: '2026-12-20T10:00:00Z',
  ...over,
});

test('staff papers only to Staff holders, host papers only to Hosts holders (DOC_PAGE)', () => {
  const docs = [doc(), doc({ slug: 'host-agreement', audience: 'host', title: 'Host agreement' })];
  assert.deepEqual(docAudiences(staff(['staff'])), ['staff']);
  assert.deepEqual(docAudiences(staff(['hosts'])), ['host']);
  assert.deepEqual(docAudiences(staff(['users'])), []);
  assert.deepEqual(docAudiences(staff([], true)), ['staff', 'host']);
  assert.deepEqual(docChips(staff(['staff', 'hosts'])), [{ key: 'staff', label: 'Staff' }, { key: 'host', label: 'Hosts' }]);
  assert.deepEqual(docsIn(docs, 'staff', staff(['staff'])).map((d) => d.slug), ['nda']);
  assert.deepEqual(docsIn(docs, 'host', staff(['staff'])), []); // even if the answer held one
  assert.deepEqual(docsIn(docs, 'host', staff(['hosts'])).map((d) => d.slug), ['host-agreement']);
  assert.deepEqual(docsIn(docs, 'staff', staff(['hosts'])), []);
  assert.deepEqual(docsIn(docs, 'staff', null), []);
  // A new document only for an audience the person manages.
  const f = { slug: 'nda-2', audience: 'host' as const, title: 'T', body: 'B' };
  assert.ok(!newOk(f, staff(['staff'])));
  assert.ok(newOk(f, staff(['hosts'])));
});

test('list rows as Documents3', () => {
  assert.deepEqual(docRow(doc()), { title: 'Confidentiality', sub: 'v3 · 2 waiting · 14 signed', tag: { text: 'Draft', tone: 'act' } });
  assert.deepEqual(docRow(doc({ published: 1, draft: false, waiting: 0, signed: 16 })), { title: 'Confidentiality', sub: 'v1 · 16 signed', tag: undefined });
  assert.equal(docRow(doc({ published: null, waiting: 0, signed: 0 })).sub, 'Not published');
});

test('a new document: the short name in shape, Galaxy’s trimmed body', () => {
  const s = staff(['staff']);
  for (const slug of ['host-agreement', 'nda', 'a1']) assert.ok(slugOk(slug), slug);
  for (const slug of ['Nda', 'a--b', '-a', 'a-', 'a b', '', 'x'.repeat(61)]) assert.ok(!slugOk(slug), slug);
  assert.ok(newOk({ slug: ' nda ', audience: 'staff', title: 'T', body: 'B' }, s));
  assert.ok(!newOk({ slug: 'nda', audience: '', title: 'T', body: 'B' }, s));
  assert.ok(!newOk({ slug: 'nda', audience: 'staff', title: ' ', body: 'B' }, s));
  assert.ok(!newOk({ slug: 'nda', audience: 'staff', title: 'T', body: '\n' }, s));
  assert.deepEqual(newBody({ slug: ' nda ', audience: 'staff', title: ' T ', body: '\nB\n' }), { slug: 'nda', audience: 'staff', title: 'T', body: 'B' });
});

test('publish stays off until the sign-again choice is made; the first version needs none', () => {
  assert.equal(publishBody(false, null), null);
  assert.deepEqual(publishBody(false, 'yes'), { resign: true });
  assert.deepEqual(publishBody(false, 'no'), { resign: false });
  assert.deepEqual(publishBody(true, null), { resign: false }); // Galaxy's hidden resign=no
  // Only a saved draft publishes.
  const top = ver();
  assert.ok(canPublish(top, typedOf(top)));
  assert.ok(!canPublish(top, { ...typedOf(top), body: 'Changed' }));
  assert.ok(!canPublish(ver({ publishedAt: '2026-12-21T10:00:00Z' }), typedOf(top)));
});

test('the page: draft, published versions, the version a save is for', () => {
  const v3 = ver({ id: 'v3', version: 3, publishedAt: '2026-12-10T10:00:00Z', resign: true });
  const v1 = ver({ id: 'v1', version: 1, publishedAt: '2026-11-10T10:00:00Z' });
  const p = docPage({ versions: [ver(), v3, v1] });
  assert.equal(p.draft?.id, 'v4');
  assert.equal(p.latest?.id, 'v3');
  assert.equal(p.next, 4);
  const q = docPage({ versions: [v3, v1] });
  assert.equal(q.draft, null);
  assert.equal(q.next, 4);
  assert.equal(draftLine(ver()), 'Version 4, draft · Blanks {{name}}, {{date}}, {{role}}');
  assert.equal(draftLine({ ...v3, audience: 'host' }), 'Start version 4 · Blanks {{name}}, {{date}}, {{role}}, {{host}}');
  assert.deepEqual(versionLines(v3, NOW), { published: 'Thu 10 Dec', title: 'Confidentiality', again: 'Everyone' });
  assert.equal(versionLines(v1, NOW).again, 'First version');
  assert.equal(versionLines({ ...v3, resign: false }, NOW).again, 'Nobody, a wording fix');
});

test('the editor keeps what was typed through a read; untouched it takes the new text', () => {
  const top = ver();
  const typed = { title: 'Confidentiality', body: 'Mine' };
  assert.deepEqual(nextTyped(top, typed, ver({ body: 'Theirs' })), typed);
  assert.deepEqual(nextTyped(top, typedOf(top), ver({ body: 'Theirs' })), { title: 'Confidentiality', body: 'Theirs' });
  assert.deepEqual(nextTyped(null, null, top), typedOf(top));
  assert.ok(edited(top, typed));
  assert.ok(saveOk(top, typed));
  assert.ok(!saveOk(top, typedOf(top)));
  assert.ok(!saveOk(top, { title: '', body: 'x' }));
  assert.deepEqual(saveBody({ title: ' T ', body: ' B \n' }), { title: 'T', body: 'B' });
});

test('who was asked: rows, acts and the PDF path', () => {
  const s = (over: Partial<DocSignature> = {}): DocSignature => ({
    id: 'a/b',
    documentId: 'v3',
    version: 3,
    user: { id: U, name: 'Ravi' },
    host: null,
    requestedAt: '2026-12-01T10:00:00Z',
    signedAt: null,
    typedName: null,
    voidedAt: null,
    ...over,
  });
  assert.deepEqual(sigRow(s(), NOW), { title: 'Ravi', sub: 'v3 · asked Tue 1 Dec', tag: { text: 'Waiting', tone: 'act' }, act: 'void' });
  assert.deepEqual(sigRow(s({ signedAt: '2026-12-02T10:00:00Z', typedName: 'Ravi K', host: { id: H, name: 'Club' } }), NOW), {
    title: 'Ravi',
    sub: 'v3 · Club · asked Tue 1 Dec · signed Wed 2 Dec, 15:30 as Ravi K',
    tag: { text: 'Signed', tone: 'plain' },
    act: 'pdf',
  });
  const v = sigRow(s({ voidedAt: '2026-12-03T10:00:00Z', user: { id: U, name: null } }), NOW);
  assert.equal(v.title, 'No name yet');
  assert.equal(v.sub, 'v3 · asked Tue 1 Dec · voided Thu 3 Dec');
  assert.equal(v.act, null);
  assert.equal(pdfPath('a/b'), '/galaxy/signatures/a%2Fb/pdf');
});

test('ask to sign: Galaxy’s required ids and its body, empty fields left out', () => {
  const f = { userId: ` ${U} `, hostId: '', name: '', role: ' Intern ', host: '' };
  assert.ok(askOk(f, false));
  assert.ok(!askOk(f, true));
  assert.ok(!askOk({ ...f, userId: ' ' }, false));
  assert.deepEqual(askBody('d', f), { documentId: 'd', userId: U, fields: { role: 'Intern' } });
  assert.deepEqual(askBody('d', { ...f, hostId: H, name: 'R', host: 'Club' }), { documentId: 'd', userId: U, hostId: H, fields: { name: 'R', role: 'Intern', host: 'Club' } });
});

test('the page read and its chips', () => {
  assert.equal(detailPath('nda'), '/galaxy/documents/nda?page=1');
  assert.equal(detailPath('a/b', 3), '/galaxy/documents/a%2Fb?page=3');
  assert.deepEqual(docTabs(16, 3), [
    { key: 'draft', label: 'Draft' },
    { key: 'signatures', label: 'Signatures', count: 16 },
    { key: 'versions', label: 'Versions', count: 3 },
  ]);
});
