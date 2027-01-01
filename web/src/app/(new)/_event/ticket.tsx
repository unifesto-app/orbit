import { CANCELLED_REFUND, NOTHING_TO_REFUND, type PublicEvent, REFUND_BANK } from "@orbit/contract";
import Form from "next/form";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { directions } from "../../format";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { FeeNote, Join, Picks, Price, Save, Types, Waitlist } from "./mine";
import { priceParts } from "./price";
import type { Fact, nextDate, Ticket as Sale } from "./rules";
import s from "./ticket.module.css";

type Next = ReturnType<typeof nextDate>;

/** The form Book sends: the bar at the page's foot has a Book of its own, outside it. */
export const FORM = "tickets";
/** The ticket's own button: once it has scrolled by, the bar has it. */
export const BUY = "buy";

/** The ticket: where it is, what there is to pick, and the one thing to do. Gone once it's cancelled or over, when the
 * place, what happened to the money and the next date stand on the page itself. */
export function Ticket({ e, ticket, facts, spare, next }: { e: PublicEvent; ticket: Sale | null; facts: Fact[]; spare: Fact | null; next: Next }) {
  if (!ticket)
    return (
      <Section tone="ww" aria-label="What happened" className={`${s.band} ${s.over}`}>
        <Place e={e} over />
        {e.status === "cancelled" && (
          <div className={s.refund}>
            {e.tiers.some((t) => t.pricePaise > 0) ? (
              <>
                <p>{CANCELLED_REFUND}</p>
                <p>{REFUND_BANK}</p>
              </>
            ) : (
              <p>{NOTHING_TO_REFUND}</p>
            )}
          </div>
        )}
        {next && (
          <div className={s.next} {...from21(next)}>
            <p>
              {next.lead} <span className={s.date}>{next.day}</span>
            </p>
            <See next={next} tint="bright" />
          </div>
        )}
      </Section>
    );

  const middle = ticket.picks.length > 0 || facts.length > 0;
  const card = (
    <section aria-label={`Tickets for ${e.title}`} className={s.ticket} data-plain={middle ? undefined : ""}>
      <Place e={e} />
      {ticket.picks.length > 0 ? (
        <div className={s.middle}>
          {ticket.picked ? (
            <Picks picks={ticket.picks} more={ticket.more} />
          ) : (
            <Types picks={ticket.picks} more={ticket.more} />
          )}
          <Facts facts={facts} />
        </div>
      ) : (
        facts.length > 0 && (
          <div className={s.middle} data-moves={facts.every((f) => f.moves) ? "" : undefined}>
            <Facts facts={facts} spare={spare} />
          </div>
        )
      )}
      <div id={BUY} className={s.buy}>
        <div {...from21(e)}>
          <Buy e={e} ticket={ticket} next={next} />
        </div>
        {e.minAge === 21 && (
          <div data-under21="">
            <div className={s.line}>
              <p className={s.words}>21+ only</p>
              <Link href="/explore" className={`${glass.btn} ${glass.pale}`}>
                What else is on
              </Link>
            </div>
            <p className={s.small}>Your account says you’re under 21.</p>
          </div>
        )}
      </div>
    </section>
  );
  return (
    <Section tone="kk" className={s.band}>
      {ticket.picks.length > 0 && ticket.act.kind === "book" ? (
        <Form id={FORM} action={`/event/${e.slug}/book`} prefetch={false}>
          {card}
        </Form>
      ) : (
        card
      )}
    </Section>
  );
}

function Place({ e, over }: { e: PublicEvent; over?: boolean }) {
  return (
    <div className={s.where}>
      <p className={s.venue}>{e.place?.venue ?? "Online"}</p>
      <p className={s.address}>{e.place?.address ?? (over ? null : "The link comes on your ticket")}</p>
      {e.place && !over && (
        <a href={directions(e.place)} target="_blank" rel="noopener noreferrer" className={s.go}>
          <span>Directions</span>
        </a>
      )}
    </div>
  );
}

/** `spare`: what takes a 21+ line's place for someone it isn't shown to. Lines that `moves` are under About on a phone. */
function Facts({ facts, spare }: { facts: Fact[]; spare?: Fact | null }) {
  if (!facts.length) return null;
  const line = (f: Fact, rest?: { "data-21"?: ""; "data-under21"?: "" }) => (
    <li key={f.value} data-moves={f.moves ? "" : undefined} {...rest}>
      <span className="num">{f.value}</span>
      {f.label && <span>{f.label}</span>}
    </li>
  );
  const only = facts.some((f) => f.age && f.value.startsWith("21"));
  return (
    <ul role="list" className={s.facts}>
      {facts.map((f) => line(f, f.age && f.value.startsWith("21") ? { "data-21": "" } : undefined))}
      {only && spare && line(spare, { "data-under21": "" })}
    </ul>
  );
}

function Buy({ e, ticket, next }: { e: PublicEvent; ticket: Sale; next: Next }) {
  const { act, big } = ticket;
  const then = next && {
    line: (
      <span {...from21(next)}>
        {next.lead} <span className={s.date}>{next.day}</span>.
      </span>
    ),
    go: <See next={next} tint="pale" />,
  };
  if (act.kind === "waitlist") return <Waitlist note={ticket.note} free={e.tiers.every((t) => t.pricePaise === 0)} next={then} />;
  const [amount, each] = priceParts(big);
  return (
    <>
      <div className={s.line}>
        {ticket.words ? (
          <p className={big === "Sold out" ? s.words : s.long}>{big.replace(/ (?=[AP]M$)/, "\u00a0")}</p>
        ) : (
          <p className={s.cost}>
            {ticket.picks.length > 0 ? (
              <Price picks={ticket.picks} className={s.amount!} each={s.each!} />
            ) : (
              <>
                <span className={`num ${s.amount}`}>{amount}</span>
                {each && <span className={s.each}> {each}</span>}
              </>
            )}
          </p>
        )}
        {act.kind === "book" && <Book e={e} ticket={ticket} tint="ink" />}
        {act.kind === "opens" && <Save words />}
        {act.kind === "none" && then?.go}
      </div>
      {ticket.lead && <p className={`num ${s.lead}`}>{ticket.lead}</p>}
      {(ticket.note || (act.kind === "none" && then)) && (
        <p className={s.small}>
          {act.kind === "book" ? <FeeNote picks={ticket.picks} note={ticket.note} /> : ticket.note} {act.kind === "none" && then?.line}
        </p>
      )}
    </>
  );
}

/** With types to pick from it sends their form, so it takes the one picked along; else it's a link. */
export function Book({ e, ticket, tint }: { e: Pick<PublicEvent, "slug">; ticket: Sale; tint: "ink" | "bright" }) {
  if (ticket.act.kind === "waitlist") return <Join tint={tint} />;
  if (ticket.act.kind !== "book") return null;
  const look = `${glass.btn} ${glass[tint]}`;
  return ticket.picks.length > 0 ? (
    <button type="submit" form={FORM} className={look}>
      {ticket.act.label}
    </button>
  ) : (
    <Link href={`/event/${e.slug}/book`} prefetch={false} className={look}>
      {ticket.act.label}
    </Link>
  );
}

function See({ next, tint }: { next: NonNullable<Next>; tint: "pale" | "bright" }) {
  return (
    <Link href={`/event/${next.slug}`} className={`${glass.btn} ${glass[tint]}`} aria-label={`See it, ${next.day}`} {...from21(next)}>
      See it
    </Link>
  );
}
