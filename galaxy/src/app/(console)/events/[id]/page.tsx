import { categories, type ContentAdmin, isAsked, type StaffEvent, type StaffLineup, type StaffPerson } from "@orbit/contract";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { galaxy, read } from "../../../../api";
import { ticketsSold } from "../../../../sold";
import { Address, Alert, Container, Facts, LoadingPage, PageHeader, Pairs, Refused, ui } from "../../../ui";
import { Act, Actions, Copy } from "../../act";
import { PageLink } from "../../page-link";
import { cancelEvent, removeQuestion, unpublishEvent } from "../../actions";
import { time } from "../../requests/status";
import { EditKindDetails, KindDetails } from "../details";
import { Acts, AddAct, AddFestItem, AddPerson, FestItems, People } from "../lineup";
import { Promote } from "../promote";
import { takes } from "../questions";
import { EventBadge } from "../status";

// One event (X1; API: GET /galaxy/events/:id): its details and ticket types with seats sold. Unpublish takes it back to
// draft while nobody has booked; Cancel cancels its bookings (not until it has ended). Both tell the host's Admins the
// reason; ticket holders aren't told yet (H13.5). Promote puts it in App content's Promoted list (needs Platform too),
// and Unpromote shows whenever it's there, whatever the status. The API refuses staff an event of a host they're on.
// People (who's on its page, with roles, in order) and, on a fest, Inside the fest are edited here too (X14), and so are
// its kind details (what its category's page shows, inRoom and the age). Questions (EVENT18, HQQuestions.dc.html): what the
// host asks at booking, one it stopped asking too while its answers are kept; Remove deletes them, on every date of a series. Answers never show here.
export const metadata: Metadata = { title: "Event" };

const rupees = (paise: number) => (paise === 0 ? "Free" : `₹${(paise / 100).toLocaleString("en-IN")}`);

export default function EventPage({ params, searchParams }: PageProps<"/events/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/events" sub facts={4} actions sections={["pairs", "pairs", "table", "table", "table"]} />}>
      <Event params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Event({ params, searchParams }: Pick<PageProps<"/events/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const sq = (await searchParams).q;
  const q = typeof sq === "string" ? sq.trim().slice(0, 80) : null; // People's picker search; null when not searched
  const [r, content, lineup, persons] = await Promise.all([
    read<StaffEvent>(`/galaxy/events/${encodeURIComponent(id)}`),
    // `galaxy`, not `read`: if these fail, only Promote, People and Inside the fest say so; the rest of the page still
    // shows (App content needs Platform, which holders of Hosts and events may not have).
    galaxy<ContentAdmin>("GET", "/galaxy/app-content"),
    galaxy<StaffLineup>("GET", `/galaxy/events/${encodeURIComponent(id)}/lineup`),
    galaxy<{ persons: StaffPerson[] }>("GET", `/galaxy/persons${q ? `?q=${encodeURIComponent(q)}` : ""}`), // 50 at most, by name
  ]);
  if (!r.ok) return <Refused title="Event" back="/events">{r.error.message}</Refused>;
  const { event: e, host, tickets, bookings, questions = [] } = r.data;
  const promoted = content.ok ? content.data.content.promoted.some((p) => p.href === `/event/${e.slug}`) : null; // null: no Platform
  const place = e.place && `${e.place.venue}, ${e.place.address}, ${e.place.area}, ${e.place.city}`;
  const ended = Date.parse(e.endsAt ?? e.startsAt ?? "") <= new Date().getTime();
  const published = e.status === "published";
  const toldThem = "The host's Admins get this; ticket holders aren't told yet";

  return (
    <div className={ui.page}>
      <PageHeader title={e.title} back="/events" sub={<Address kind="event" slug={e.slug} />} />

      <Facts
        facts={[
          ["Status", <EventBadge key="s" status={e.status} />],
          ["Starts", e.startsAt && time(e.startsAt)],
          ["Bookings", bookings.toLocaleString("en-IN")],
          ["Tickets sold", ticketsSold(tickets)],
        ]}
      />

      {(published || promoted) && (
        <Actions>
          {promoted !== null && <Promote slug={e.slug} on={promoted} />}
          {published && bookings === 0 && <Act label="Unpublish" action={unpublishEvent} hidden={{ id: e.id }} who="The host's Admins get this" />}
          {published && !ended && <Act label="Cancel event" action={cancelEvent} hidden={{ id: e.id }} who={toldThem} />}
        </Actions>
      )}

      <Container side title="Details">
        <Pairs
          pairs={[
            ...(e.cancelledAt
              ? [["Cancelled", <><span className="num">{time(e.cancelledAt)}</span>: {e.cancelReason ?? ""}</>, true] as [string, ReactNode, boolean]]
              : []),
            ["Host", <PageLink key="h" page="hosts" href={`/hosts/${host.id}`}>{host.name}</PageLink>],
            ["Category", categories.find((c) => c.slug === e.category)?.label ?? e.category],
            ["Visibility", e.visibility === "public" ? "Public" : "Link only"],
            ["Ends", e.endsAt && time(e.endsAt)],
            ["Promoted", promoted === null ? null : promoted ? "Yes" : "No"],
            ["Where", place ?? (e.online ? "Online" : null), true],
            ["Published", e.publishedAt && time(e.publishedAt)],
            ["Made", time(e.createdAt)],
            ["About", e.about, true],
            ["Id", <Copy key="i" value={e.id} />, true],
          ]}
        />
      </Container>

      <Container side title="Kind details" action={<EditKindDetails event={e} />}>
        <KindDetails event={e} />
      </Container>

      <Container side title="Tickets" count={tickets.length}>
        {tickets.length === 0 ? (
          <p className={ui.secondary}>No ticket types.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th className={ui.amount}>Price</th>
                <th className={ui.amount}>Sold</th>
                <th className={ui.amount}>Of</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className={`num ${ui.amount}`}>{rupees(t.pricePaise)}</td>
                  <td className={`num ${ui.amount}`}>{t.sold.toLocaleString("en-IN")}</td>
                  <td className={t.quantity == null ? ui.amount : `num ${ui.amount}`}>{t.quantity?.toLocaleString("en-IN") ?? "No limit"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>

      {questions.length > 0 && (
        <Container side title="Questions" count={questions.length}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Question</th>
                <th>Answer</th>
                <th>Needed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {questions.map((q) => (
                <tr key={q.id}>
                  <td>
                    {q.ask}
                    {!isAsked(q) && <span className={ui.secondary}> · No longer asked</span>}
                  </td>
                  <td>{takes(q)}</td>
                  <td>{q.must ? "Yes" : <span className={ui.secondary}>No</span>}</td>
                  <td>
                    <Act
                      label="Remove"
                      title={`Remove “${q.ask}”`}
                      action={removeQuestion}
                      hidden={{ id: e.id, questionId: q.id }}
                      who="Asks for something hosts can’t ask for"
                      note={e.series ? "It goes from every date, with its answers. This is logged." : "Its answers are deleted too. This is logged."}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Container>
      )}

      <Container
        side
        title="People"
        count={lineup.ok ? lineup.data.people.length : undefined}
        action={lineup.ok && <AddPerson eventId={e.id} lineup={lineup.data.people} persons={persons.ok ? persons.data.persons : []} q={q} />}
      >
        {lineup.ok ? <People eventId={e.id} lineup={lineup.data.people} /> : <Alert>{lineup.error.message}</Alert>}
      </Container>

      <Container side title="Acts" count={lineup.ok ? lineup.data.acts.length : undefined} action={lineup.ok && <AddAct eventId={e.id} acts={lineup.data.acts} />}>
        {lineup.ok ? <Acts eventId={e.id} acts={lineup.data.acts} /> : <Alert>{lineup.error.message}</Alert>}
      </Container>

      {e.category === "fests" && (
        <Container side title="Inside the fest" count={lineup.ok ? lineup.data.festItems.length : undefined} action={lineup.ok && <AddFestItem eventId={e.id} />}>
          {lineup.ok ? <FestItems eventId={e.id} items={lineup.data.festItems} /> : <Alert>{lineup.error.message}</Alert>}
        </Container>
      )}
    </div>
  );
}
