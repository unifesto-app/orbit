"use client";

import { chooseRole, roleChangeLine, roleChanges, rolePages, type StaffGrant, type StaffMember, staffPeople, type StaffRole, tickedRoles } from "@orbit/contract";
import { useState } from "react";
import { Badge, day, ListTable, ui } from "../../ui";
import { Panel } from "../act";
import { changeRoles } from "../actions";
import { TickRow, TickRows } from "./tick-row";
import styles from "./tick-row.module.css";

type Who = Pick<StaffMember, "userId" | "name">;

// Everyone on staff, once each, with Change roles. Nobody changes their own roles: the API refuses it (roles/rules.ts).
// One panel for the table, holding who it's for: a save that ends someone's last role and then fails takes their row
// away, and the panel has to stay up to say so.
export function People({ grants, roles, self, owner }: { grants: StaffGrant[]; roles: StaffRole[]; self: string | null; owner: boolean }) {
  const [who, setWho] = useState<Who | null>(null);
  const people = staffPeople(grants);
  return (
    <>
      {people.length === 0 ? (
        <p className={ui.secondary}>Nobody on staff yet.</p>
      ) : (
        <ListTable label="People">
          <thead>
            <tr>
              <th>Name</th>
              <th>Roles</th>
              <th>Since</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.userId}>
                <td>{p.userId === self ? "You" : (p.name ?? "No name yet")}</td>
                <td>
                  {p.active.map((g) => g.role.name).join(", ")}
                  {p.waiting.length > 0 && <span className={ui.secondary}>{p.waiting.map((g) => `, ${g.role.name} waiting`)}</span>}
                </td>
                <td className="num">{p.since ? day(p.since) : "–"}</td>
                <td>
                  {p.userId !== self && (
                    <button type="button" className={ui.btn} aria-label={`Change roles, ${p.name ?? "No name yet"}`} onClick={() => setWho({ userId: p.userId, name: p.name })}>
                      Change roles
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </ListTable>
      )}
      {who && <ChangeRoles key={who.userId} who={who} grants={grants} roles={roles} owner={owner} onClose={() => setWho(null)} />}
    </>
  );
}

function ChangeRoles({ who, grants, roles, owner, onClose }: { who: Who; grants: StaffGrant[]; roles: StaffRole[]; owner: boolean; onClose: () => void }) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const theirs = grants.filter((g) => g.userId === who.userId);
  const ticked = tickedRoles(theirs, chosen);
  const { add, end } = roleChanges(theirs, ticked, roles);
  const side = (r: StaffRole) => {
    const held = theirs.find((g) => g.role.id === r.id);
    const on = ticked.includes(r.id);
    if (on && !held) return <span className={styles.adding}>Adding</span>;
    if (!on && held) return <span className={styles.ending}>Taking away</span>;
    return held && held.status !== "active" ? <Badge tone="info">Waiting</Badge> : null;
  };
  return (
    <Panel
      title={who.name ? `${who.name}’s roles` : "Their roles"}
      label="Save roles"
      action={changeRoles}
      ready={add.length + end.length > 0}
      line={roleChangeLine({ who, grants, add, end, owner })}
      reasonBelow
      onClose={onClose}
    >
      <input type="hidden" name="userId" value={who.userId} />
      <input type="hidden" name="add" value={JSON.stringify(add.map((r) => r.id))} />
      <input type="hidden" name="end" value={JSON.stringify(end.map((g) => g.id))} />
      <TickRows title="Roles" quiet>
        {roles.map((r) => (
          <TickRow key={r.id} title={r.name} sub={rolePages(r.permissions)} side={side(r)} checked={ticked.includes(r.id)} onChange={(e) => setChosen(chooseRole(theirs, chosen, r.id, e.target.checked))} />
        ))}
      </TickRows>
    </Panel>
  );
}
