import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect, migrateDb } from "./db/index.ts";

// The waitlist merged into accounts by phone (Galaxy staff plan, "Interest → users"), run on waitlist rows of the old
// shape: a live account's blank name and date of birth are filled and one already set is kept, `waitlisted_at` is set
// on matches only (by phone, else by email for the first, email-only waitlist), and the table goes. Found by its name, so it still runs once renumbered at merge.
test("the waitlist merges into matching accounts, then goes", async () => {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/orbit_test";
  if (!/_test(\?|$)/.test(url)) throw new Error("Tests empty their database, so its name must end in _test");
  const { db, close } = connect(url);
  const dir = mkdtempSync(join(tmpdir(), "orbit-drizzle-"));
  try {
    await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
    cpSync(fileURLToPath(new URL("../drizzle", import.meta.url)), dir, { recursive: true });
    const file = join(dir, "meta/_journal.json");
    const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string }[] };
    const at = journal.entries.findIndex((e) => e.tag.endsWith("_prelaunch"));
    assert.ok(at > 0);
    journal.entries = journal.entries.slice(0, at);
    writeFileSync(file, JSON.stringify(journal));
    await migrate(db, { migrationsFolder: dir });

    const rows = async <T,>(q: ReturnType<typeof sql>) => [...(await db.execute(q))] as T[];
    const [blank, set, gone, alone, byEmail, family] = (
      await rows<{ id: string }>(sql`insert into users (name, phone, email, dob, deleted_at) values
        ('', '+919900000001', 'first@example.com', null, null),
        ('Asha Rao', '+919900000002', null, '1999-01-01', null),
        (null, '+919900000003', null, null, now()),
        (null, '+919900000004', null, null, null),
        ('Old Friend', '+919900000005', 'old@example.com', null, null),
        (null, '+919900000006', 'home@example.com', null, null) returning id`)
    ).map((r) => r.id);
    await db.execute(sql`insert into interest (email, name, phone, dob, created_at) values
      ('a@example.com', 'Riya Kapoor', '+919900000001', '2000-05-01', '2026-11-18T06:30:00Z'),
      ('b@example.com', 'Someone Else', '+919900000002', '2001-02-02', '2026-11-19T06:30:00Z'),
      ('c@example.com', 'Deleted', '+919900000003', '2002-03-03', '2026-11-20T06:30:00Z'),
      ('d@example.com', 'No Account', '+919900000099', '2003-04-04', '2026-11-21T06:30:00Z'),
      ('first@example.com', null, null, null, '2026-11-10T06:30:00Z'),
      ('old@example.com', null, null, null, '2026-11-11T06:30:00Z'),
      ('home@example.com', null, null, null, '2026-11-13T06:30:00Z'),
      ('home@example.com', null, null, null, '2026-11-12T06:30:00Z'),
      ('nobody@example.com', null, null, null, '2026-11-14T06:30:00Z')`);

    await migrateDb(db);
    const after = await rows<{ id: string; name: string | null; dob: string | null; w: string | null }>(
      sql`select id, name, dob::text as dob, to_char(waitlisted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI') as w from users`,
    );
    const by = Object.fromEntries(after.map((r) => [r.id, [r.name, r.dob, r.w]]));
    assert.deepEqual(by[blank!], ["Riya Kapoor", "2000-05-01", "2026-11-18T06:30"]); // blanks filled; its email row doesn't move the date
    assert.deepEqual(by[set!], ["Asha Rao", "1999-01-01", "2026-11-19T06:30"]); // set details kept
    assert.deepEqual(by[gone!], [null, null, null]); // a deleted account takes nothing
    assert.deepEqual(by[alone!], [null, null, null]); // not on the waitlist
    assert.deepEqual(by[byEmail!], ["Old Friend", null, "2026-11-11T06:30"]); // the first waitlist, by email
    assert.deepEqual(by[family!], [null, null, "2026-11-12T06:30"]); // one email twice: the earliest
    assert.equal(after.length, 6); // unmatched rows made no account
    assert.equal((await rows(sql`select 1 from information_schema.tables where table_name = 'interest'`)).length, 0);
    const cols = await rows<{ c: string }>(sql`select column_name as c from information_schema.columns where table_name = 'visit'`);
    assert.ok(!cols.some((x) => ["started", "code", "joined"].includes(x.c)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await close();
  }
});
