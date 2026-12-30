import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { FEATURE_PAGES, STAFF_FEATURES, STAFF_PAGES } from "@orbit/contract";
import { testDb } from "../testkit.ts";
import { connect, migrateDb } from "../db/index.ts";
import { taken } from "../http.ts";

// Pages made after features became pages (0052): no migration gives them to a role, the owner ticks them.
const LATER: readonly string[] = ["disputes"];
const opened = (f: keyof typeof FEATURE_PAGES) => FEATURE_PAGES[f].filter((p) => !LATER.includes(p));

// The migration from features to roles (Galaxy staff plan, "Grants → roles"), run on grants of the old shape: the
// plan's before and after reads match, every grant, open or ended, takes the starter role of its feature, and the
// counts stay. Found by its name, so it still runs once renumbered at merge.
test("grants move from features to roles, and nobody's access changes", async () => {
  const { url, release } = await testDb();
  const { db, close } = connect(url);
  const dir = mkdtempSync(join(tmpdir(), "orbit-drizzle-"));
  try {
    await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
    cpSync(fileURLToPath(new URL("../../drizzle", import.meta.url)), dir, { recursive: true });
    const file = join(dir, "meta/_journal.json");
    const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string }[] };
    // Migrates the copy up to, not including, the migration named by `tag`.
    const upTo = async (tag: string) => {
      const at = journal.entries.findIndex((e) => e.tag.endsWith(tag));
      assert.ok(at > 0, tag);
      writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));
      await migrate(db, { migrationsFolder: dir });
    };
    await upTo("_staff_roles");

    const rows = async <T,>(q: ReturnType<typeof sql>) => [...(await db.execute(q))] as T[];
    const [a, b, c] = (await rows<{ id: string }>(sql`insert into users (name) values ('A'), ('B'), ('C') returning id`)).map((r) => r.id);
    await db.execute(sql`
      insert into staff_grants (user_id, feature, added_by, added_at, starts_at, ended_at) values
        (${a}, 'people', ${a}, now() - interval '3 days', now() - interval '2 days', null),
        (${a}, 'staff', ${a}, now() - interval '3 days', now() - interval '2 days', null),
        (${a}, 'money', ${a}, now() - interval '3 days', now() - interval '2 days', now() - interval '1 day'),
        (${a}, 'money', ${a}, now() - interval '1 day', now() - interval '1 hour', null),
        (${b}, 'hosts', ${a}, now() - interval '1 day', null, null),
        (${b}, 'queues', ${a}, now() - interval '3 days', now() - interval '2 days', null),
        (${b}, 'platform', ${a}, now() - interval '1 day', now() + interval '1 day', null),
        (${c}, 'platform', ${a}, now() - interval '3 days', now() - interval '2 days', null),
        (${c}, 'hosts', ${a}, now() - interval '3 days', now() - interval '2 days', now() - interval '1 day')`);
    await db.execute(sql`insert into notification_templates (kind, channel, subject, body, updated_by, updated_at)
      values ('staffGrantStarted', 'email', 'Started: {feature}', 'Role {feature}, {reason}', ${a}, now()),
             ('staffGrantAdded', 'email', 'Added', '{features} for {reason}', ${a}, now())`);

    // The plan's checks, word for word.
    const before = await rows(sql`select user_id, array_agg(feature order by feature) from staff_grants
      where ended_at is null and starts_at <= now() group by 1 order by 1`);
    const grantsBefore = await rows<{ id: string; f: string; ended_at: Date | null; starts_at: Date | null }>(
      sql`select id, feature as f, ended_at, starts_at from staff_grants order by id`,
    );
    await upTo("_staff_pages"); // features to pages is checked below
    const after = await rows(sql`select g.user_id, array_agg(distinct p order by p) from staff_grants g
      join staff_roles r on r.id = g.role_id, unnest(r.permissions) p
      where g.ended_at is null and g.starts_at <= now() group by 1 order by 1`);
    assert.equal(before.length, 3);
    assert.deepEqual(after, before);

    const grantsAfter = await rows<{ id: string; f: string; ended_at: Date | null; starts_at: Date | null }>(
      sql`select g.id, r.permissions[1] as f, g.ended_at, g.starts_at from staff_grants g join staff_roles r on r.id = g.role_id
          where cardinality(r.permissions) = 1 order by g.id`,
    );
    assert.deepEqual(grantsAfter, grantsBefore); // open and ended, each on its feature's role
    const roles = await rows<{ name: string; permissions: string[]; created_by: string | null }>(
      sql`select name, permissions, created_by from staff_roles order by name`,
    );
    assert.deepEqual(
      roles.map((r) => [r.name, r.permissions.join(), r.created_by]),
      [["Hosts and events", "hosts", null], ["Money", "money", null], ["People", "people", null], ["Platform", "platform", null], ["Queues", "queues", null], ["Staff", "staff", null]],
    );
    // Saved wording follows the renamed variables.
    const words = await rows<{ kind: string; subject: string; body: string }>(sql`select kind, subject, body from notification_templates order by kind`);
    assert.deepEqual(words.map((w) => [w.kind, w.subject, w.body]), [["staffGrantAdded", "Added", "{roles} for {reason}"], ["staffGrantStarted", "Started: {role}", "Role {role}, {reason}"]]);
    // Still one open grant per person per role.
    const open = (await rows<{ role_id: string }>(sql`select role_id from staff_grants where user_id = ${a} and ended_at is null limit 1`))[0]!.role_id;
    await assert.rejects(db.execute(sql`insert into staff_grants (user_id, role_id, added_by, added_at) values (${a}, ${open}, ${a}, now())`), (e) => taken(e));

    // Features to pages (owner, 8 Dec 2026: "need each section/page access"): each role's features become the pages
    // they opened in full, in STAFF_PAGES order, so each person opens the same pages as before.
    await db.execute(sql`insert into staff_roles (name, permissions, created_by) values ('Desk', array['queues', 'people'], ${a})`);
    const pagesBefore = await rows<{ user_id: string; fs: string[] }>(sql`select g.user_id, array_agg(distinct p order by p) as fs from staff_grants g
      join staff_roles r on r.id = g.role_id, unnest(r.permissions) p where g.ended_at is null group by 1 order by 1`);
    await migrateDb(db);
    const pagesAfter = await rows<{ user_id: string; ps: string[] }>(sql`select g.user_id, array_agg(distinct p order by p) as ps from staff_grants g
      join staff_roles r on r.id = g.role_id, unnest(r.permissions) p where g.ended_at is null group by 1 order by 1`);
    const pagesOf = (fs: string[]) => STAFF_FEATURES.filter((f) => fs.includes(f)).flatMap(opened).sort();
    assert.deepEqual(pagesAfter, pagesBefore.map((r) => ({ user_id: r.user_id, ps: pagesOf(r.fs) })));
    const paged = await rows<{ name: string; permissions: string[] }>(sql`select name, permissions from staff_roles order by name`);
    const starters = { "Hosts and events": "hosts", Money: "money", People: "people", Platform: "platform", Queues: "queues", Staff: "staff" } as const;
    for (const r of paged) {
      const want = r.name === "Desk" ? STAFF_PAGES.filter((p) => [...FEATURE_PAGES.people, ...FEATURE_PAGES.queues].includes(p)) : opened(starters[r.name as keyof typeof starters]);
      assert.deepEqual(r.permissions, [...want], r.name);
    }
    // A feature is no longer a permission.
    await assert.rejects(db.execute(sql`insert into staff_roles (name, permissions) values ('Old', array['people'])`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await close();
    await release();
  }
});
