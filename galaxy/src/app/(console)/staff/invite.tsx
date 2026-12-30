"use client";

import { ONBOARDING_LINK, readContact, rolePages, type StaffRole } from "@orbit/contract";
import { useState } from "react";
import { ui } from "../../ui";
import act from "../act.module.css";
import { Panel } from "../act";
import { inviteStaff } from "../actions";
import { TickRow, TickRows } from "./tick-row";

type Paper = { id: string; title: string; version: number };

// Invite, beside the page's title. The API needs a role and a paper at least, so Send waits for them.
export function Invite(props: { roles: StaffRole[]; papers: Paper[]; owner: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={ui.btn} onClick={() => setOpen(true)}>
        Invite
      </button>
      {open && <InvitePanel {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function InvitePanel({ roles, papers, owner, onClose }: { roles: StaffRole[]; papers: Paper[]; owner: boolean; onClose: () => void }) {
  const [to, setTo] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [paperIds, setPaperIds] = useState<string[]>([]);
  const flip = (ids: string[], id: string, on: boolean) => (on ? [...ids, id] : ids.filter((x) => x !== id));
  const contact = readContact(to); // null until it reads as one, "abroad" a phone the API will refuse
  // Signed, the platform owner's invite starts; anyone else's waits as their adds do (startInvite in api/src/roles/access.ts).
  const starts = `Access starts once every paper is signed${owner ? "" : " and someone else with Staff confirms it"}.`;
  return (
    <Panel
      title="Invite"
      label="Send invite"
      action={inviteStaff}
      ready={!!to.trim() && roleIds.length > 0 && paperIds.length > 0}
      line={contact === null || contact === "abroad" ? starts : contact.kind === "email" ? `We’ll email them the link. ${starts}` : `Send them this link: ${ONBOARDING_LINK.replace("https://", "")}. ${starts}`}
      onClose={onClose}
    >
      <label className={act.label}>
        Phone number or email
        <input className={ui.input} name="to" required maxLength={254} autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      <TickRows title="Roles">
        {roles.map((r) => (
          <TickRow key={r.id} name="roleId" value={r.id} title={r.name} sub={rolePages(r.permissions)} checked={roleIds.includes(r.id)} onChange={(e) => setRoleIds(flip(roleIds, r.id, e.target.checked))} />
        ))}
      </TickRows>
      <TickRows title="Papers to sign">
        {papers.length === 0 && <p className={ui.secondary}>No published staff papers yet.</p>}
        {papers.map((p) => (
          <TickRow
            key={p.id}
            name="documentId"
            value={p.id}
            title={p.title}
            sub={
              <>
                Version <span className="num">{p.version}</span>
              </>
            }
            checked={paperIds.includes(p.id)}
            onChange={(e) => setPaperIds(flip(paperIds, p.id, e.target.checked))}
          />
        ))}
      </TickRows>
      <label className={act.label}>
        Job title on the papers
        <input className={ui.input} name="paperRole" maxLength={120} />
      </label>
    </Panel>
  );
}
