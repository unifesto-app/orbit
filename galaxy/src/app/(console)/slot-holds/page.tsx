import { SLOT_HOLDS_MAX, type StaffSlotAlert, type StaffSlotHolds } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, Container, ListTable, LoadingSections, PageHeader, ui } from "../../ui";
import { Act } from "../act";
import { capped } from "../money/tabs";
import { time } from "../requests/status";
import { releaseHold } from "./actions";

// Slot holds (Play; API: GET /galaxy/slot-holds), for holders of Hosts: players' 10-minute holds running now, each
// releasable, and the freed-slot alerts ("Hear if it frees up") of the last 7 days, newest first.
export const metadata: Metadata = { title: "Slot holds" };

const STATES: Record<StaffSlotAlert["state"], [string, "info" | "success" | "neutral"]> = {
  waiting: ["Waiting", "info"],
  sent: ["Sent", "success"],
  expired: ["Expired", "neutral"],
};

export default function SlotHolds() {
  return (
    <div className={ui.page}>
      <PageHeader title="Slot holds" />
      <Suspense fallback={<LoadingSections sections={[7, 7]} />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<StaffSlotHolds>("/galaxy/slot-holds");
  if (!r.ok)
    return (
      <div className={ui.listing}>
        <Alert>{r.error.message}</Alert>
      </div>
    );
  const full = r.data.holds.length === SLOT_HOLDS_MAX;
  const alerts = capped(r.data.alerts.length, SLOT_HOLDS_MAX);
  return (
    <>
      <Container title="Holds in progress" count={full ? undefined : r.data.holds.length}>
        {full && (
          <p className={ui.secondary}>
            The <span className="num">{SLOT_HOLDS_MAX}</span> ending soonest. Later ones aren’t here.
          </p>
        )}
        {r.data.holds.length === 0 ? (
          <p className={ui.secondary}>No holds running.</p>
        ) : (
          <ListTable label="Holds in progress">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Station</th>
                <th>Person</th>
                <th>Start</th>
                <th>Count</th>
                <th>Time left</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.holds.map((h) => (
                <tr key={h.id}>
                  <td>{h.venue}</td>
                  <td>{h.station}</td>
                  <td>{h.person ?? "No name yet"}</td>
                  <td className="num">{time(h.start)}</td>
                  <td className="num">{h.count}</td>
                  <td>
                    <span className="num">{h.minutesLeft}</span> min
                  </td>
                  <td>
                    <Act label="Release" action={releaseHold} hidden={{ id: h.id }} who="Staff see this; the player doesn't" />
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </Container>
      <Container title="Freed-slot alerts" count={alerts.count}>
        {alerts.line}
        {r.data.alerts.length === 0 ? (
          <p className={ui.secondary}>No alerts in the last 7 days.</p>
        ) : (
          <ListTable label="Freed-slot alerts">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Station</th>
                <th>Person</th>
                <th>Start</th>
                <th>Count</th>
                <th>Asked</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {r.data.alerts.map((a) => (
                <tr key={a.id}>
                  <td>{a.venue}</td>
                  <td>{a.station}</td>
                  <td>{a.person ?? "No name yet"}</td>
                  <td className="num">{time(a.start)}</td>
                  <td className="num">{a.count}</td>
                  <td className="num">{time(a.createdAt)}</td>
                  <td>
                    <Badge tone={STATES[a.state][1]}>{a.sentAt ? (
                        <>
                          {STATES.sent[0]} <span className="num">{time(a.sentAt)}</span>
                        </>
                      ) : (
                        STATES[a.state][0]
                      )}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </Container>
    </>
  );
}
