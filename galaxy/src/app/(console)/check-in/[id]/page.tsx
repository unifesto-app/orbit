import type { CheckInEventPage } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Container, Facts, ListTable, LoadingPage, PageHeader, Pairs, Refused, ui } from "../../../ui";
import { Act } from "../../act";
import { PageLink } from "../../page-link";
import { undoCheckIn } from "../../actions";
import { time } from "../../requests/status";

// One event's door (X5; API: GET /galaxy/check-in/:id): who's in, latest first, each with an Undo that lowers the count
// to 0 or to a number, logged with a reason. The API refuses staff on the host's own team.
export const metadata: Metadata = { title: "Check-in" };

export default function CheckInEvent({ params }: PageProps<"/check-in/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/check-in" sub facts={3} sections={["pair", "table"]} />}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: Pick<PageProps<"/check-in/[id]">, "params">) {
  const { id } = await params;
  const r = await read<CheckInEventPage>(`/galaxy/check-in/${encodeURIComponent(id)}`);
  if (!r.ok) return <Refused title="Check-in" back="/check-in">{r.error.message}</Refused>;
  const { event: e, guests } = r.data;

  return (
    <div className={ui.page}>
      <PageHeader
        title={e.title}
        back="/check-in"
        description={
          <>
            {e.hostName}, <span className="num">{time(e.startsAt)}</span>
          </>
        }
      />

      <Facts
        facts={[
          ["In", `${e.in.toLocaleString("en-IN")} of ${e.booked.toLocaleString("en-IN")}`],
          ["Starts", time(e.startsAt)],
          ["Ends", time(e.endsAt)],
        ]}
      />

      <Container side title="Door">
        <Pairs
          pairs={[
            // No prefetch: opening a host's page is written to the audit log.
            ["Host", <PageLink key="h" page="hosts" href={`/hosts/${e.hostId}`}>{e.hostName}</PageLink>],
            ["Event", <PageLink key="e" page="events" href={`/events/${e.id}`}>{e.title}</PageLink>],
          ]}
        />
      </Container>

      <Container side title="Checked in" count={guests.length}>
        {guests.length === 0 ? (
          <p className={ui.secondary}>Nobody&rsquo;s checked in yet.</p>
        ) : (
          <ListTable label="Checked in">
            <thead>
              <tr>
                <th>Guest</th>
                <th>In</th>
                <th>First in</th>
                <th>Let in by</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {guests.map((g) => (
                <tr key={g.id}>
                  <td>{g.name ?? "No name yet"}</td>
                  <td>
                    <span className="num">{g.admitted}</span> of <span className="num">{g.quantity}</span>
                  </td>
                  <td className="num">{g.checkedInAt && time(g.checkedInAt)}</td>
                  <td>{g.by ?? ""}</td>
                  <td>
                    <Act label="Undo" action={undoCheckIn} hidden={{ id: g.id, from: String(g.admitted) }} who="Staff see this; the host doesn't">
                      <label>
                        Leave in <span className={ui.secondary}>(0 checks everyone out)</span>
                        <input className={ui.input} type="number" name="total" min={0} max={g.admitted - 1} defaultValue={0} />
                      </label>
                    </Act>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </Container>
    </div>
  );
}
