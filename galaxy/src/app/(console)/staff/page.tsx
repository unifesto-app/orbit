import { type DocList, type InviteState, ONBOARDING_LINK, rolePages, type StaffGrant, type StaffInvite, staffPeople, type StaffRole } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Badge, Container, day, PageHeader, phone, ui } from "../../ui";
import { Act, Copy } from "../act";
import { confirmGrant, endGrant, retireRole, saveRole, withdrawInvite } from "../actions";
import { Invite } from "./invite";
import { PagesField } from "./pages-field";
import { People } from "./people";

// Orbit's staff (Roles flow; API: /galaxy/staff and /galaxy/staff/roles), for holders of Staff: the one place access is
// given, changed and taken away (HQ50). Each person holds roles, and a role is a set of HQ pages, each its own
// permission. Only the platform owner makes, edits and retires roles; an edit reaches every holder at once, and a role is
// retired once nobody holds it. An add starts once another holder of Staff confirms it, never the one who added it nor
// the person; the platform owner's own adds start at once. Taking a role away is at once. Someone new is invited by phone
// or email (PR 8): their roles are added that way once they've signed the papers picked.
export const metadata: Metadata = { title: "Staff" };

export default function Staff() {
  return (
    <div className={ui.page}>
      <Suspense fallback={<PageHeader title="Staff" />}>
        <List />
      </Suspense>
    </div>
  );
}

// The title, and why there's nothing under it.
const failed = (message: string) => (
  <>
    <PageHeader title="Staff" />
    <Alert>{message}</Alert>
  </>
);

// A role's name and its pages, ticked; for a new role, or one being edited.
function RoleFields({ role }: { role?: StaffRole }) {
  return (
    <>
      <label>
        Name
        <input className={ui.input} name="name" required maxLength={60} defaultValue={role?.name} />
      </label>
      {/* Keyed by the pages, so a saved edit shows the role as it now is. */}
      <PagesField key={role?.permissions.join()} held={role?.permissions} />
    </>
  );
}

// An invite's state as a pill (Galaxy staff plan, PR 8).
const INVITE_STATE: Record<InviteState, ReactNode> = {
  invited: <Badge tone="info">Invited</Badge>,
  accepted: <Badge tone="warning">Signing papers</Badge>,
  waiting: <Badge tone="info">Waiting to be confirmed</Badge>,
  active: <Badge tone="success">Active</Badge>,
  ended: <Badge tone="neutral">Access ended</Badge>,
  withdrawn: <Badge tone="neutral">Withdrawn</Badge>,
  declined: <Badge tone="neutral">Declined</Badge>,
  lapsed: <Badge tone="neutral">Lapsed</Badge>,
  deleted: <Badge tone="neutral">Account deleted</Badge>,
};

async function List() {
  // Opening the list is written to the audit log, so it reads only for a real visit, never a link's prefetch.
  await connection();
  const [r, roles, mine, invites, docs] = await Promise.all([
    read<StaffGrant[]>("/galaxy/staff"),
    read<StaffRole[]>("/galaxy/staff/roles"),
    me(),
    read<StaffInvite[]>("/galaxy/staff/invites"),
    read<DocList>("/galaxy/documents"),
  ]);
  if (!r.ok) return failed(r.error.message);
  if (!roles.ok) return failed(roles.error.message);
  if (!invites.ok) return failed(invites.error.message);
  const papers = docs.ok ? docs.data.documents.filter((d) => d.audience === "staff" && d.publishedId).map((d) => ({ id: d.publishedId!, title: d.title, version: d.published! })) : [];
  const self = mine.ok ? mine.data.id : null;
  const owner = mine.ok && !!mine.data.staff?.owner;
  const nameOf = (id: string) => (id === self ? "You" : (r.data.find((g) => g.userId === id)?.name ?? "Someone"));
  const waiting = r.data.filter((g) => g.status !== "active");
  const told = "Everyone with Staff sees this";
  const openInvite = (i: StaffInvite) => i.state === "invited" || i.state === "accepted";

  return (
    <>
      <PageHeader title="Staff" right={<Invite roles={roles.data} papers={papers} owner={owner} />} />
      {waiting.length > 0 && (
        <Container title="Waiting" count={waiting.length}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Added by</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {waiting.map((g) => (
                <tr key={g.id}>
                  <td>{g.userId === self ? "You" : (g.name ?? "No name yet")}</td>
                  <td>{g.role.name}</td>
                  <td>{nameOf(g.addedBy)}</td>
                  <td>
                    <div className={ui.row}>
                      {g.status === "startsLater" && (
                        <Badge tone="info">Starts {g.startsAt ? <span className="num">{day(g.startsAt)}</span> : "later"}</Badge>
                      )}
                      {g.status === "waitingConfirm" && g.addedBy !== self && g.userId !== self && (
                        <Act label="Confirm" action={confirmGrant} hidden={{ id: g.id }} who={told} />
                      )}
                      {/* Not your own: the API refuses it (endRule). */}
                      {g.userId !== self && <Act label="Cancel" action={endGrant} hidden={{ id: g.id }} who="They and everyone with Staff see this" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Container>
      )}

      <Container title="People" count={staffPeople(r.data).length}>
        <People grants={r.data} roles={roles.data} self={self} owner={owner} />
      </Container>

      <Container title="Invites" count={invites.data.length}>
        {invites.data.some((i) => openInvite(i) && i.contact.startsWith("+")) && (
          <p className={ui.secondary}>
            Invited by phone? Send them this link: <Copy value={ONBOARDING_LINK} />
          </p>
        )}
        {invites.data.length === 0 ? (
          <p className={ui.secondary}>No invites yet.</p>
        ) : (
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
                  <td>{i.roles.length ? i.roles.map((role) => role.name).join(", ") : "None"}</td>
                  <td>{i.papers ? `${i.signed} of ${i.papers}` : "None"}</td>
                  <td>{i.invitedBy.id === self ? "You" : (i.invitedBy.name ?? "Someone")}</td>
                  <td>
                    {INVITE_STATE[i.state]}
                    {openInvite(i) && <span className={ui.secondary}> until <span className="num">{day(i.expiresAt)}</span></span>}
                  </td>
                  <td>
                    {openInvite(i) && i.user?.id !== self && (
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
              <th>Pages</th>
              <th>People</th>
              {owner && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {roles.data.map((role) => (
              <tr key={role.id}>
                <td>{role.name}</td>
                <td>{rolePages(role.permissions)}</td>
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

      <p className={ui.secondary}>The platform owner has every page and isn’t listed.</p>
    </>
  );
}
