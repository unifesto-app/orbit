import { pageGroups } from "./hqNav.ts";
import type { StaffGrant, StaffRole } from "./roles.ts";

// Staff access as HQ web's Staff page and the HQ app's show and change it (HQ50): each person once with their roles, and
// one save of what was ticked and unticked. Pure, so both say the same thing; the rules are the API's (api/src/roles).

/** A role's pages by name, in nav order: "Events, Check-in, Slot holds". */
export const rolePages = (pages: readonly string[]) =>
  pageGroups
    .flatMap((g) => g.pages)
    .filter((p) => pages.includes(p.page))
    .map((p) => p.label)
    .join(", ");

export type StaffMember = { userId: string; name: string | null; active: StaffGrant[]; waiting: StaffGrant[]; since: string | null };

/** Everyone with a role that has started, once each, by name (no name last), with the roles still waiting for them
 * beside it. Someone only waiting isn't here: they show under Waiting. */
export function staffPeople(grants: readonly StaffGrant[]): StaffMember[] {
  const byRole = (a: StaffGrant, b: StaffGrant) => a.role.name.localeCompare(b.role.name);
  return [...new Set(grants.map((g) => g.userId))]
    .map((userId) => {
      const theirs = grants.filter((g) => g.userId === userId).sort(byRole);
      const active = theirs.filter((g) => g.status === "active");
      return {
        userId,
        name: theirs[0]!.name,
        active,
        waiting: theirs.filter((g) => g.status !== "active"),
        since: active.flatMap((g) => g.startsAt ?? []).sort()[0] ?? null,
      };
    })
    .filter((p) => p.active.length)
    .sort((a, b) => (a.name && b.name ? a.name.localeCompare(b.name) : Number(!a.name) - Number(!b.name)));
}

/** The role ids ticked: those they hold or wait for, but for what was ticked or unticked by hand (`chosen`). Kept as
 * choices, so a role someone else gives or ends meanwhile shows as it is, and is never undone by this save. */
export const tickedRoles = (theirs: readonly StaffGrant[], chosen: Readonly<Record<string, boolean>>) =>
  [...new Set([...theirs.map((g) => g.role.id), ...Object.keys(chosen)])].filter((id) => chosen[id] ?? true);

export type RoleChanges = { add: StaffRole[]; end: StaffGrant[] };

/** What a save would change, from their open grants, waiting ones too (unticking one cancels it), and the ticks. Only a
 * role still offered is added. */
export const roleChanges = (theirs: readonly StaffGrant[], ticked: readonly string[], offered: readonly StaffRole[]): RoleChanges => ({
  add: offered.filter((r) => ticked.includes(r.id) && !theirs.some((g) => g.role.id === r.id)),
  end: theirs.filter((g) => !ticked.includes(g.role.id)),
});

const names = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What saving will do and who is told, as the API does it: the platform owner's adds start at once, anyone else's wait
 * for a second holder of Staff; an end or a cancel is at once and tells the person too. '' when nothing changes. */
export function roleChangeLine({ name, add, end, owner }: RoleChanges & { name: string | null; owner: boolean }) {
  const s = (xs: readonly unknown[]) => (xs.length === 1 ? "s" : "");
  const adds = add.map((r) => r.name);
  const ends = end.filter((g) => g.status === "active").map((g) => g.role.name);
  const cancels = end.filter((g) => g.status !== "active").map((g) => g.role.name);
  if (!add.length && !end.length) return "";
  const starting = adds.length ? `${names(adds)} start${s(adds)}` : "";
  const ending = ends.length ? `${names(ends)} end${s(ends)}` : "";
  const told = end.length ? `${name?.trim().split(/\s+/)[0] || "They"} and everyone with Staff get the reason by email.` : "Everyone with Staff gets the reason by email.";
  return [
    starting && !owner && `${starting} once someone else with Staff confirms ${adds.length === 1 ? "it" : "them"}.`,
    (ending || (starting && owner)) && `${[owner && starting, ending].filter(Boolean).join(" and ")} at once.`,
    cancels.length > 0 && `${names(cancels)} won’t start.`,
    told,
  ]
    .filter(Boolean)
    .join(" ");
}
