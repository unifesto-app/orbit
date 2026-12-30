import type { RequestStatus, StaffOwnerRequest } from "@orbit/contract";
import Link from "next/link";
import { opensFrom, ownerWhy } from "../../../requests";
import { day, ListTable, phone, ui } from "../../ui";
import { time } from "./status";

/** A person on a change of owner, masked contacts standing in for a name. */
export const named = (u: { name: string | null; phone?: string | null; email?: string | null }) => u.name ?? (u.phone ? phone(u.phone) : u.email) ?? "No name yet";

// Changes of a host's owner, by status (EVENT27, Take 31). Only an open ask has a day to decide from; the rest say when they
// were answered. Approved holds the owners' own hand overs too, and shows who had the host before each.
const ANSWERED: Partial<Record<RequestStatus, string>> = { approved: "Approved", declined: "Declined", withdrawn: "Stopped" };

export function OwnerTable({ status, requests }: { status: RequestStatus; requests: StaffOwnerRequest[] }) {
  const landed = status === "approved";
  return (
    <ListTable label="Changes of owner">
      <thead>
        <tr>
          <th>Host</th>
          <th>{landed || status === "open" ? "New owner" : "Asked by"}</th>
          <th>{landed ? "Owner before" : "Owner now"}</th>
          <th>Why</th>
          <th>{landed ? "Sent" : "Asked"}</th>
          <th>{ANSWERED[status] ?? "Decide from"}</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((q) => {
          const from = opensFrom(q);
          return (
            <tr key={q.id}>
              <td>
                <Link href={`/requests/${q.id}`} prefetch={false}>
                  {q.host.name}
                </Link>
              </td>
              <td>{named(q.to)}</td>
              <td>{named(landed ? q.from : q.owner)}</td>
              <td>{ownerWhy(q)}</td>
              <td className="num">{time(q.createdAt)}</td>
              {status === "open" ? (
                <td className={from ? "num" : undefined}>{from ?? "Now"}</td>
              ) : (
                <td>
                  <span className="num">{day(q.decidedAt ?? q.updatedAt)}</span>
                  {q.undoneAt && (
                    <span className={ui.secondary}>
                      , undone <span className="num">{day(q.undoneAt)}</span>
                    </span>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </ListTable>
  );
}
