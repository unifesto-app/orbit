import { type DocList, type InviteState, STAFF_FEATURES, type StaffFeature, type StaffInvite, type StaffRole } from "@orbit/contract";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Badge, Container, day, FEATURE_NAMES, PageHeader, phone, ui } from "../../ui";
import { Act } from "../act";
import { confirmGrant, endGrant, inviteStaff, retireRole, saveRole, withdrawInvite } from "../actions";

// Orbit's staff (Roles flow; API: /galaxy/staff and /galaxy/staff/roles), for holders of Staff. Each person holds roles,
// and a role is a set of permissions. Only the platform owner makes, edits and retires roles; an edit reaches every
// holder at once, and a role is retired once nobody holds it. An add starts once another holder of Staff confirms it,
// never the one who added it nor the person; the platform owner's own adds start at once. Taking a role away is at once.
// Someone new is invited by phone or email (PR 8): their roles are added that way once they've signed the papers picked.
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

// An invite's state as a pill (Galaxy staff plan, PR 8).
const INVITE_STATE: Record<InviteState, ReactNode> = {
  invited: <Badge tone="info">Invited</Badge>,
  accepted: <Badge tone="warning">Signing papers</Badge>,
  waiting: <Badge tone="info">Waiting to be confirmed</Badge>,
  active: <Badge tone="success">Active</Badge>,
  withdrawn: <Badge tone="neutral">Withdrawn</Badge>,
  declined: <Badge tone="neutral">Declined</Badge>,
  lapsed: <Badge tone="neutral">Lapsed</Badge>,
  deleted: <Badge tone="neutral">Account deleted</Badge>,
};

async function List() {
  // Opening the list is written to the audit log, so it reads only for a real visit, never a link's prefetch.
  await connection();
  const [r, roles, mine, invites, docs] = await Promise.all([
    read<Grant[]>("/galaxy/staff"),
    read<StaffRole[]>("/galaxy/staff/roles"),
    me(),
    read<StaffInvite[]>("/galaxy/staff/invites"),
    read<DocList>("/galaxy/documents"),
  ]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  if (!roles.ok) return <Alert>{roles.error.message}</Alert>;
  if (!invites.ok) return <Alert>{invites.error.message}</Alert>;
  const papers = docs.ok ? docs.data.documents.filter((d) => d.audience === "staff" && d.publishedId) : [];
  // Where an invited phone number is sent: this Galaxy's own Onboarding page.
  const h = await headers();
  const link = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}/onboarding`;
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
      <Container title="Invites" count={invites.data.length}>
        <Act
          label="Invite"
          action={inviteStaff}
          hidden={{}}
          who={told}
          note="Logged. An email address is sent Galaxy’s link; for a phone number, send them the link below. Their access starts once they’ve signed every paper."
        >
          <label>
            Phone number or email <span className={ui.secondary}>(a phone is best: signing sends a code to it)</span>
            <input className={ui.input} name="to" required maxLength={254} autoComplete="off" />
          </label>
          <fieldset className={ui.row}>
            <legend className={ui.secondary}>Roles</legend>
            {roles.data.map((role) => (
              <label key={role.id} className={ui.row}>
                <input type="checkbox" name="roleId" value={role.id} /> {role.name} <span className={ui.secondary}>{permissions(role.permissions)}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className={ui.row}>
            <legend className={ui.secondary}>Papers to sign first</legend>
            {papers.length === 0 && <span className={ui.secondary}>No published staff papers yet.</span>}
            {papers.map((d) => (
              <label key={d.slug} className={ui.row}>
                <input type="checkbox" name="documentId" value={d.publishedId!} /> {d.title} <span className={ui.secondary}>version {d.published}</span>
              </label>
            ))}
          </fieldset>
          <label>
            Role on the papers <span className={ui.secondary}>(fills {"{{role}}"})</span>
            <input className={ui.input} name="paperRole" maxLength={120} />
          </label>
        </Act>
        <p className={ui.secondary}>Invited by phone? Send them this link: {link}</p>
        {invites.data.length > 0 && (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>To</th>
                <th>Roles</th>
                <th>Papers signed</th>
                <th>Invited by</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invites.data.map((i) => (
                <tr key={i.id}>
                  <td>
                    {i.contact.startsWith("+") ? phone(i.contact) : i.contact}
                    {i.user && <span className={ui.secondary}> {i.user.name ?? "No name yet"}</span>}
                  </td>
                  <td>{i.roles.map((role) => role.name).join(", ")}</td>
                  <td>{i.papers ? `${i.signed} of ${i.papers}` : "None"}</td>
                  <td>{i.invitedBy.id === self ? "You" : (i.invitedBy.name ?? "Someone")}</td>
                  <td>
                    {INVITE_STATE[i.state]}
                    {(i.state === "invited" || i.state === "accepted") && <span className={ui.secondary}> until {day(i.expiresAt)}</span>}
                  </td>
                  <td>
                    {(i.state === "invited" || i.state === "accepted") && i.user?.id !== self && (
                      <Act label="Withdraw" action={withdrawInvite} hidden={{ id: i.id }} who={told} note="Logged. Papers they haven’t signed are withdrawn with it." />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>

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
