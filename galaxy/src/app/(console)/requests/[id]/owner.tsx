import { HOST_STATUS_WORDS, type Me, type StaffOwnerRequest } from "@orbit/contract";
import type { ReactNode } from "react";
import { bankOpens, dayMonth, opensFrom, ownerActs, ownerWhy, toldOwner } from "../../../../requests";
import { Container, day, Facts, PageHeader, ui } from "../../../ui";
import { Act, Actions } from "../../act";
import { approveOwner, declineRequest, undoOwner } from "../../actions";
import { inr } from "../../money/paid";
import { PageLink } from "../../page-link";
import { named } from "../owners";
import { OwnerBadge, time } from "../status";

// A change of a host's owner (EVENT27, Take 31): an Admin asking for a host whose owner is gone, or an owner's own hand
// over once it landed, for Undo. The API leaves the evidence out for staff it's about or on the host, and refuses their
// answers, so they read who and why with no buttons.
export function OwnerAsk({ q, viewer }: { q: StaffOwnerRequest; viewer: Me | null }) {
  const { host: h, to, from, owner, evidence: e } = q;
  const acts = ownerActs(viewer, q);
  const opens = opensFrom(q);
  const bank = bankOpens(q);
  const open = q.status === "open";
  const staffOnly = "Staff see this; the host doesn’t";

  return (
    <div className={ui.page}>
      <PageHeader
        title={h.name}
        back="/requests?kind=owner"
        description={
          <>
            New owner, {q.why ? "asked" : "offered"} <Num>{time(q.createdAt)}</Num>
          </>
        }
      />

      <Facts
        facts={[
          ["Status", <OwnerBadge key="s" q={q} />],
          ...(q.status !== "approved"
            ? ([[open ? "New owner" : "Asked by", named(to)], ["Owner now", named(owner)]] as [string, ReactNode][])
            : ([
                ...(owner.id === to.id && !q.undoneAt ? [] : [[q.undoneAt ? "Went to" : "New owner", named(to)]]),
                ["Owner now", named(owner)],
                ...(owner.id === from.id ? [] : [["Owner before", named(from)]]),
              ] as [string, ReactNode][])),
          ["Bank account can change", bank && day(bank)],
        ]}
      />

      {acts.length > 0 && (
        <Actions>
          {acts.includes("approve") &&
            (opens ? (
              <button type="button" className={ui.btn} disabled>
                Approve from {opens}
              </button>
            ) : (
              <Act label="Approve" action={approveOwner} hidden={{ id: q.id }} who={staffOnly} />
            ))}
          {acts.includes("decline") && <Act label="Decline" action={declineRequest} hidden={{ id: q.id }} who={`${named(to)} sees this`} />}
          {acts.includes("undo") && (
            <Act label="Undo" confirm={`Give it back to ${named(from)}`} action={undoOwner} hidden={{ id: q.id }} who="Both of them read this">
              {/* It went on to someone else since, and every later change goes with this one. */}
              {owner.id !== to.id && <p>{named(owner)} has it now. Every change of owner since this one is undone too.</p>}
            </Act>
          )}
        </Actions>
      )}

      {!open && (
        <Container side title="Answer">
          <Held items={answer(q)} />
        </Container>
      )}

      <Container side title={owner.id === from.id ? "Owner now" : "Owner before"}>
        <Held
          items={[
            [<Person key="p" u={from} />, e?.ownerSince ? <>Since <Num>{day(e.ownerSince)}</Num></> : "Name"],
            e?.ownerSuspended && ["Suspended", "Account"],
            e && [e.ownerLastActiveAt ? day(e.ownerLastActiveAt) : "Not known", "Last used Orbit"],
            e && !!q.why && told(q, e.ownerTold),
          ]}
        />
      </Container>

      <Container side title={!q.why ? "Offered to" : open ? "Asking" : "Asked"}>
        <Held
          items={[
            [<Person key="p" u={to} />, q.why ? ownerWhy(q) : "Name"],
            !!e?.adminSince && [day(e.adminSince), "Admin since"],
            !!e?.addedBy && [named(e.addedBy), "Added by"],
          ]}
        />
      </Container>

      <Container side title="Host">
        <Held
          items={[
            [
              <PageLink key="h" page="hosts" href={`/hosts/${h.id}`}>
                {h.name}
              </PageLink>,
              `${HOST_STATUS_WORDS[h.status]}, ${h.verified ? "verified" : "not verified"}`,
            ],
            q.askedName !== h.name && [q.askedName, "Name when sent"],
            ...(e
              ? ([
                  [e.otherAdmins.map(named).join(", ") || "None", e.otherAdmins.length === 1 ? "Other Admin" : "Other Admins"],
                  ...e.adminsGone.map((g) => [
                    named(g),
                    <>
                      Admin until <Num>{day(g.at)}</Num>, {g.by ? `removed by ${named(g.by)}` : "left"}
                    </>,
                  ]),
                  [e.earlierAsks || "None", "Earlier requests"],
                  e.bankChangedAt ? [day(e.bankChangedAt), "Bank account last changed"] : ["None", "Bank account"],
                  e.payouts.count
                    ? [
                        inr(e.payouts.amountPaise),
                        <>
                          {e.payouts.count > 1 && <Num>{e.payouts.count} </Num>}
                          {e.payouts.count > 1 ? "payouts" : "Payout"} {open ? "on hold" : "asked for"}
                        </>,
                      ]
                    : ["None", "Payouts asked for"],
                ] as Item[])
              : []),
          ]}
        />
      </Container>
    </div>
  );
}

const Num = ({ children }: { children: ReactNode }) => <span className="num">{children}</span>;

const Person = ({ u }: { u: StaffOwnerRequest["to"] }) => (
  <PageLink page="users" href={`/users/${u.id}`}>
    {named(u)}
  </PageLink>
);

// Pairs, value first, whose label may hold a date and may come twice (two Admins gone the same day).
type Item = [value: ReactNode, label: ReactNode];
const Held = ({ items }: { items: (Item | false | undefined)[] }) => (
  <dl className={ui.pairs}>
    {items.map(
      (x, i) =>
        x && (
          <div key={i}>
            <dt>{x[1]}</dt>
            <dd>{x[0]}</dd>
          </div>
        ),
    )}
  </dl>
);

function told(q: StaffOwnerRequest, sends: NonNullable<StaffOwnerRequest["evidence"]>["ownerTold"]): Item {
  const t = toldOwner(sends);
  return [
    t.words,
    <>
      {t.went ? "Told" : "Our message"} <Num>{dayMonth(q.createdAt)}</Num>
      {t.went && q.status === "open" && ", no reply"}
    </>,
  ];
}

// What became of it. Who stopped one is only an id: named when they're someone this page names already.
function answer(q: StaffOwnerRequest): Item[] {
  const by = q.status === "withdrawn" && q.decidedBy ? [q.from, q.owner, q.to, ...(q.evidence?.otherAdmins ?? [])].find((p) => p.id === q.decidedBy) : null;
  const word = q.status === "declined" ? "Declined" : q.status === "withdrawn" ? "Stopped" : q.why ? "Approved" : "Accepted";
  return [
    [time(q.decidedAt ?? q.updatedAt), by ? `${word} by ${named(by)}` : word],
    ...(q.undoneAt ? [[time(q.undoneAt), "Undone"] as Item] : []),
    ...(q.note ? [[q.note, "Reason given"] as Item] : []),
  ];
}
