import { type PublicEvent, refundAnswer } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { tall } from "../_home/rules";
import { Section } from "../_shell/section";
import s from "./body.module.css";
import { IfFull } from "./mine";
import { agendaWords, type Fact, letters, type moreDates, ruler } from "./rules";

/** Everything under the ticket, in the order it's drawn. Each part is left out when the host gave nothing for it. */
export function Body({ e, now, ended, cancelled, facts, dates, full }: { e: PublicEvent; now: number; ended: boolean; cancelled: boolean; facts: { ticket: Fact[]; about: Fact[] }; dates: ReturnType<typeof moreDates>; full: ReturnType<typeof moreDates> | null }) {
  const over = ended || cancelled;
  const photos = e.photos ?? [];
  return (
    <Section tone="ww" className={s.body}>
      {photos.length > 0 && <Photos photos={photos} />}
      {!!e.setlist?.length && (
        <Part title="What they played">
          <ol role="list" className={s.songs}>
            {e.setlist.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        </Part>
      )}
      <About e={e} facts={facts} />
      {!over && <Goes e={e} />}
      <Kind e={e} />
      {e.inRoom && !over && (
        <Part title="Meet people here">
          <p className={s.text}>See who’s here once you’re checked in, join the room and swap ways to reach each other. It stays open for a week after.</p>
        </Part>
      )}
      <Stage e={e} />
      {!over && <Know e={e} now={now} />}
      {full ? <IfFull full={<Dates dates={full} />}>{<Dates dates={dates} />}</IfFull> : <Dates dates={dates} />}
    </Section>
  );
}

/** A part's heading and, beside it on a laptop, what it holds. `wide`: under it there too. */
function Part({ title, wide, children, ...rest }: { title: string; wide?: boolean; children: React.ReactNode; "data-21"?: "" }) {
  return (
    <div {...rest} className={wide ? undefined : s.part}>
      <h2>{title}</h2>
      <div className={s.in}>{children}</div>
    </div>
  );
}

function About({ e, facts }: { e: PublicEvent; facts: { ticket: Fact[]; about: Fact[] } }) {
  const words = e.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const moved = facts.ticket.filter((f) => f.moves); // on the ticket, but under here on a phone
  if (!words.length && !facts.about.length && !moved.length) return null;
  // A 21+ event's first line here is on the ticket, for someone its 21+ line isn't shown to (ticket.tsx, spare)
  const spare = facts.ticket.some((f) => f.age && f.value.startsWith("21")) && !e.tiers[1] ? facts.about.find((f) => f.moves) : undefined;
  const line = (f: Fact, where?: "phone" | "spare") => (
    <li key={f.value} className={where && s[where]}>
      <span className="num">{f.value}</span>
      {f.label && <span>{f.label}</span>}
    </li>
  );
  return (
    <div className={s.about} data-alone={!words.length || undefined} data-moved={!facts.about.length || undefined}>
      {words.length > 0 && (
        <div className={s.words}>
          {words.map((p, i) => (
            <p key={i} {...tall(p)}>
              {p}
            </p>
          ))}
        </div>
      )}
      {(facts.about.length > 0 || moved.length > 0) && (
        <ul role="list" className={s.facts}>
          {moved.map((f) => line(f, "phone"))}
          {facts.about.map((f) => line(f, f === spare ? "spare" : undefined))}
        </ul>
      )}
    </div>
  );
}

/** How it goes: the host's hours on a ruler from the start to the end, or as a list when they stand too close on it. */
function Goes({ e }: { e: PublicEvent }) {
  if (!e.agenda.length) return null;
  const r = ruler(e);
  const when = agendaWords(e);
  if (!r)
    return (
      <Part title="How it goes">
        <ul role="list" className={s.hours}>
          {[...e.agenda].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((a, i) => (
            <li key={i}>
              <span className="num">{when(a.at)}</span>
              <span>{a.item}</span>
            </li>
          ))}
        </ul>
      </Part>
    );
  return (
    <Part title="How it goes" wide>
      <div className={s.ruler} style={{ "--n": r.ticks.length - 1 } as React.CSSProperties}>
        <div aria-hidden="true" className={s.ticks}>
          {r.ticks.map((t, i) => (
            <i key={i} data-k={t} style={{ "--at": i / (r.ticks.length - 1) } as React.CSSProperties} />
          ))}
          {r.marks.map((m, i) => (
            <i key={`m${i}`} data-k="mark" style={{ "--at": m.at } as React.CSSProperties} />
          ))}
        </div>
        <ol role="list">
          {r.marks.map((m, i) => (
            <li key={i} style={{ "--at": m.at, "--from": m.from, "--to": m.to } as React.CSSProperties} data-end={m.end ? "" : undefined}>
              <span className="num">{when(m.when)}</span>
              <span>{m.item}</span>
            </li>
          ))}
        </ol>
      </div>
    </Part>
  );
}

/** Whether its longest word fits a phone's tile as wide as what it counts for: about 6.6 a letter at 16. */
const fits = (c: { name: string; weight: number }) => Math.max(...c.name.split(/\s+/).map((x) => x.length)) * 6.6 <= (c.weight / 100) * 334 - 28;

/** What only its own kind of event has: a hackathon's rounds, tracks, prizes and judging, a fest's line-up. */
function Kind({ e }: { e: PublicEvent }) {
  const d = e.details;
  if (e.category === "hackathons")
    return (
      <>
        {!!d.rounds?.length && (
          <Part title="How it goes">
            <ul role="list" className={s.pairs}>
              {d.rounds.map((x, i) => (
                <li key={i}>
                  <span>{x.name}</span>
                  <p>{x.when}</p>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {!!d.tracks?.length && (
          <Part title="What to build">
            <ul role="list" className={s.pairs}>
              {d.tracks.map((t, i) => (
                <li key={i}>
                  <span>{t.name}</span>
                  <p>{t.brief}</p>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {!!d.prizes?.length && (
          <Part title="Prizes">
            <ul role="list" className={s.prizes}>
              {d.prizes.map((p, i) => (
                <li key={i}>
                  <span className="num">{p.prize}</span>
                  <span>{p.place}</span>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {!!d.criteria?.length && (
          <Part title="Judged on">
            <ul role="list" className={s.judged} data-many={d.criteria.length > 3 || d.criteria.some((c) => c.weight < 15) ? "" : undefined} data-thin={d.criteria.some((c) => !fits(c)) ? "" : undefined}>
              {d.criteria.map((c, i) => (
                <li key={i} style={{ "--w": c.weight } as React.CSSProperties}>
                  <span className="num">{c.weight}%</span>
                  <span>{c.name}</span>
                </li>
              ))}
            </ul>
          </Part>
        )}
      </>
    );
  if (e.category === "fests" && e.festItems.length > 0)
    return (
      <Part title="What’s on" wide>
        <ul role="list" className={s.fest}>
          {e.festItems.map((x) => {
            const more = [x.team, x.prize && `${x.prize} to win`].filter(Boolean).join(", ");
            return (
              <li key={x.id}>
                <span className="num">{x.when}</span>
                <span>{x.act ? <Link href={`/h/${x.act.slug}`}>{x.title}</Link> : x.title}</span>
                <p>{[x.kind, x.where].filter(Boolean).join(", ")}</p>
                {more && <p>{more}</p>}
              </li>
            );
          })}
        </ul>
      </Part>
    );
  return null;
}

const STAGES = ["comedy", "events", "jams", "fests"];

function Stage({ e }: { e: PublicEvent }) {
  const all = [
    ...e.people.map((p) => ({ id: p.id, name: p.name, line: p.role, href: `/p/${p.id}`, act: false })),
    ...e.acts.map((h) => ({ id: h.id, name: h.name, line: "", href: `/h/${h.slug}`, act: true })),
  ];
  if (!all.length) return null;
  const title = e.category === "workshops" ? (all.length === 1 ? "Your teacher" : "Your teachers") : !e.category || STAGES.includes(e.category) ? "On stage" : "With";
  return (
    <Part title={title}>
      <ul role="list" className={s.stage}>
        {all.map((p) => (
          <li key={p.id} data-act={p.act ? "" : undefined}>
            <Link href={p.href}>
              <span aria-hidden="true" className={`res ${s.face}`}>
                {letters(p.name)}
              </span>
              <span className={s.who}>
                <span {...tall(p.name)}>{p.name}</span>
                {p.line && <span>{p.line}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Know({ e, now }: { e: PublicEvent; now: number }) {
  const refund = e.tiers.some((t) => t.pricePaise > 0) ? refundAnswer(e, e.host.name, now) : null;
  const all = [...e.faq, ...(refund ? [{ q: "Can I get a refund?", a: refund }] : []), ...(e.terms.length ? [{ q: "House rules", a: e.terms.map((x) => (/[.!?…।]$/.test(x.trim()) ? x.trim() : `${x.trim()}.`)).join(" ") }] : [])];
  if (!all.length) return null;
  return (
    <Part title="Good to know">
      <ul role="list" className={s.know}>
        {all.map((x, i) => (
          <li key={i}>
            <h3>{x.q}</h3>
            <p>{x.a}</p>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Dates({ dates: { title, rows } }: { dates: ReturnType<typeof moreDates> }) {
  if (!rows.length) return null;
  return (
    <Part title={title} {...from21(...rows)}>
      <ul role="list" className={s.dates}>
        {rows.map((r) => (
          <li key={r.slug} {...from21(r)}>
            <Link href={`/event/${r.slug}`}>
              <span className="num">{r.day}</span>
              <span className={s.what}>
                <span {...tall(r.title)}>{r.title}</span>
                <span>
                  {r.line}
                  {r.minAge === 21 && <span className="num">, 21+</span>}
                </span>
              </span>
              {r.price && <span className="num">{r.price}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Photos({ photos }: { photos: NonNullable<PublicEvent["photos"]> }) {
  return (
    <div>
      <h2>How it went</h2>
      {/* The last one fills what's left of its line, beside the large first one */}
      <ul role="list" className={s.photos} data-n={photos.length} style={{ "--last": ((4 - ((photos.length + 3) % 4)) % 4) + 1 } as React.CSSProperties}>
        {photos.map((p, i) => (
          <li key={p.id} data-upright={p.ratio === "3:4" ? "" : undefined} style={{ background: /^#[0-9a-f]{6}$/i.test(p.tone) ? p.tone : undefined }}>
            {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`A photo from the night, ${i + 1} of ${photos.length}`} loading="lazy" decoding="async" />
          </li>
        ))}
      </ul>
    </div>
  );
}

