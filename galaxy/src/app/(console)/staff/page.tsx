import { STAFF_FEATURES, type StaffFeature, type StaffRole } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Badge, Container, day, FEATURE_NAMES, PageHeader, ui } from "../../ui";
import { Act } from "../act";
import { confirmGrant, endGrant, retireRole, saveRole } from "../actions";

// Orbit's staff (Roles flow; API: /galaxy/staff and /galaxy/staff/roles), for holders of Staff. Each person holds roles,
// and a role is a set of permissions. Only the platform owner makes, edits and retires roles; an edit reaches every
// holder at once, and a role is retired once nobody holds it. An add starts once another holder of Staff confirms it,
// never the one who added it nor the person; the platform owner's own adds start at once. Taking a role away is at once.
export const metadata: Metadata = { title: "Staff" };

type Grant = {
  id: string;
  userId: string;
  name: string | null;
  role: { id: string; name: string; permissions: StaffFeature[] };
  addedBy: string;
  status: "waitingConfirm" | "startsLater" | "active";
  startsAt: string | null;
};

const permissions = (ps: StaffFeature[]) => ps.map((f) => FEATURE_NAMES[f]).join(", ");

export default function Staff() {
  return (
    <div className={ui.page}>
      <PageHeader title="Staff" />
      <Suspense fallback={null}>
        <List />
      </Suspense>
    </div>
  );
}

// A role's name and its permissions, ticked; for a new role, or one being edited.
function RoleFields({ role }: { role?: StaffRole }) {
  return (
    <>
      <label>
        Name
        <input className={ui.input} name="name" required maxLength={60} defaultValue={role?.name} />
      </label>
      <fieldset className={ui.row}>
        <legend className={ui.secondary}>Permissions</legend>
        {STAFF_FEATURES.map((f) => (
          <label key={f} className={ui.row}>
            <input type="checkbox" name="permission" value={f} defaultChecked={role?.permissions.includes(f)} /> {FEATURE_NAMES[f]}
          </label>
        ))}
      </fieldset>
    </>
  );
}

async function List() {
  // Opening the list is written to the audit log, so it reads only for a real visit, never a link's prefetch.
  await connection();
  const [r, roles, mine] = await Promise.all([read<Grant[]>("/galaxy/staff"), read<StaffRole[]>("/galaxy/staff/roles"), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  if (!roles.ok) return <Alert>{roles.error.message}</Alert>;
  const self = mine.ok ? mine.data.id : null;
  const owner = mine.ok && !!mine.data.staff?.owner;
  const nameOf = (id: string) => (id === self ? "You" : (r.data.find((g) => g.userId === id)?.name ?? "Someone"));
  const waiting = r.data.filter((g) => g.status !== "active");
  const active = r.data.filter((g) => g.status === "active");
  // People by role, in the roles' order; a role nobody has started in isn't shown here.
  const byRole = roles.data.map((role) => ({ role, grants: active.filter((g) => g.role.id === role.id) })).filter((x) => x.grants.length > 0);
  const told = "Everyone with Staff sees this";

  return (
    <>
      <p className={ui.secondary}>
        To add someone, find them in <Link href="/users">Users</Link> and choose Give access.
      </p>

      <Container title="Roles" count={roles.data.length}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Permissions</th>
              <th>People</th>
              {owner && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {roles.data.map((role) => (
              <tr key={role.id}>
                <td>{role.name}</td>
                <td>{permissions(role.permissions)}</td>
                <td>{role.holders}</td>
                {owner && (
                  <td>
                    <div className={ui.row}>
                      <Act label="Edit" action={saveRole} hidden={{ id: role.id }} who={told}>
                        <RoleFields role={role} />
                      </Act>
                      {role.holders === 0 && <Act label="Retire" action={retireRole} hidden={{ id: role.id }} who={told} />}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {owner ? (
          <Act label="New role" action={saveRole} hidden={{}} who={told}>
            <RoleFields />
          </Act>
        ) : (
          <p className={ui.secondary}>Only the platform owner makes, edits and retires roles.</p>
        )}
      </Container>

      {waiting.length > 0 && (
        <Container title="Waiting" count={waiting.length}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Added by</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {waiting.map((g) => (
                <tr key={g.id}>
                  <td>{g.userId === self ? "You" : (g.name ?? "No name yet")}</td>
                  <td>
                    {g.role.name} <span className={ui.secondary}>{permissions(g.role.permissions)}</span>
                  </td>
                  <td>{nameOf(g.addedBy)}</td>
                  <td>
                    {g.status === "waitingConfirm" ? (
                      <Badge tone="info">Waiting to be confirmed</Badge>
                    ) : (
                      <Badge tone="warning">Starts {g.startsAt ? day(g.startsAt) : "later"}</Badge>
                    )}
                  </td>
                  <td>
                    <div className={ui.row}>
                      {g.status === "waitingConfirm" && g.addedBy !== self && g.userId !== self && (
                        <Act label="Confirm" action={confirmGrant} hidden={{ id: g.id }} who={told} />
                      )}
                      <Act label="Cancel" action={endGrant} hidden={{ id: g.id }} who={told} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Container>
      )}

      {byRole.map(({ role, grants }) => (
        <Container key={role.id} title={role.name} count={grants.length}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Since</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {grants.map((g) => (
                <tr key={g.id}>
                  <td>{g.userId === self ? "You" : (g.name ?? "No name yet")}</td>
                  <td>{g.startsAt ? day(g.startsAt) : "–"}</td>
                  <td>{g.userId !== self && <Act label="Take away" action={endGrant} hidden={{ id: g.id }} who="They and everyone with Staff see this" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Container>
      ))}
      <p className={ui.secondary}>The platform owner has every permission and isn’t listed.</p>
    </>
  );
}
