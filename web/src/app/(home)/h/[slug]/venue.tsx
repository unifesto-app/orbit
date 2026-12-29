import { type EventCard, formatPrice, type PublicHost, type PublicSlots, type Week } from "@orbit/contract";
import Link from "next/link";
import { Suspense } from "react";
import { directions } from "../../../format";
import { Verified } from "../../../icons";
import { Band } from "../../band";
import { nearby } from "../../data";
import { Fact, Out, Part } from "../../detail";
import d from "../../detail.module.css";
import { Cards } from "../../detail-cards";
import { now as clock } from "../../event/[slug]/event";
import { Share } from "../../event/[slug]/share";
import { Figures } from "../../figures";
import { Tile } from "../../play";
import { stationLine } from "../../slots";
import w from "../../week.module.css";
import { Booker } from "./booker";
import { readSlots } from "./host";
import h from "./host.module.css";
import { cardDay } from "./parts";
import s from "./venue.module.css";
import { hoursFact, offPeakLine, openLine, priceFact, units } from "./venue.ts";

// A venue's page (WEB51; the Venue boards, Take 1 and states 1, 2, 3 and 5, 17 Dec 2026): a place booked by the hour. The
// band with what it has, where, and whether it's open; the poster over its price and hours, the picker beside it
// (booker.tsx), What's here, About, Where, and more places. No Follow and no past events, as the boards. What the API
// didn't send (an older one has no `venue`) is left out.
export async function Venue({ h: host, upcoming }: { h: PublicHost; upcoming: EventCard[] }) {
  const read = await readSlots(host.id);
  const slots = read === "missing" ? null : read;
  const stations = slots?.stations ?? [];
  const shut = read === "missing" || (slots !== null && !stations.length); // not taking bookings
  const venue = slots?.venue;
  const now = clock();
  const open = shut ? "Not taking bookings right now" : venue && openLine(venue.week, now);
  const facts = [priceFact(stations), venue && hoursFact(venue.week, now)].filter((f) => !!f);
  const about = host.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const share = (className: string) => <Share title={host.name} path={`/h/${host.slug}`} className={`button ${h.round} ${className}`} noteClassName={h.line} />;
  const factRow = facts.length > 0 && (
    <div className={s.facts}>
      {facts.map((f, i) => (
        <Fact key={i} big value={f.value} label={f.label && <Figures text={f.label} />} />
      ))}
    </div>
  );
  return (
    <>
      <Band className={s.band} title={<Name h={host} />}>
        <p className={s.area}>{stationLine(stations, venue?.area ?? host.city)}</p>
        <div className={s.state}>
          {open && (
            <p className={shut || open === "Closed" ? `${s.open} ${s.mute}` : s.open}>
              <Figures text={open} />
            </p>
          )}
          <div className={`${h.rounds} ${s.end}`}>{share(h.phone)}</div>
        </div>
      </Band>

      <div className={s.top}>
        <section aria-label={!shut && facts.length ? "Price and hours" : undefined} className={s.left}>
          <Tile name={host.name} banner={host.banner} className={s.poster} />
          {!shut && factRow}
        </section>
        {/* Not taking bookings: no picker, so the hours take its column */}
        {shut ? (
          <div className={`${s.pick} ${s.side}`}>{factRow}</div>
        ) : (
          <section aria-labelledby="book" className={s.pick}>
            <h2 id="book">Book a slot</h2>
            {slots ? (
              <Booker hostId={host.id} slug={host.slug} first={slots} now={now} share={share(h.desk)} />
            ) : (
              <div className={s.part}>
                <div role="status">
                  <p className={s.says}>Couldn’t load the times</p>
                  <p className={s.then}>Try again in a minute.</p>
                </div>
                <div className={s.acts}>
                  {/* This same address, with the pick it came with */}
                  <a href="" className={`button ${s.again}`}>
                    Try again
                  </a>
                  <span className={h.rounds}>{share(h.desk)}</span>
                </div>
              </div>
            )}
          </section>
        )}
        {stations.length > 0 && (
          <section aria-labelledby="here" className={s.here}>
            <h2 id="here">What’s here</h2>
            <Here stations={stations} week={venue?.week} />
          </section>
        )}
      </div>

      {(about.length > 0 || venue) && (
        <div className={s.parts}>
          {about.length > 0 && (
            <Part title="About">
              {about.map((p, i) => (
                <p key={i} className={h.text}>
                  {p}
                </p>
              ))}
            </Part>
          )}
          {venue && (
            <Part title="Where">
              <Fact value={host.name} label={venue.address} />
              <Out href={directions({ venue: host.name, ...venue })} className={s.go}>
                Get directions
              </Out>
            </Part>
          )}
        </div>
      )}

      {upcoming.length > 0 && (
        <Cards
          id="up"
          title="Coming up"
          events={upcoming}
          when={(e) => cardDay(e.startsAt, now)}
          place={(e) => (e.place ? [e.place.venue, e.place.area].filter(Boolean).join(", ") : "Online")}
        />
      )}

      {venue && (
        <Suspense fallback={null}>
          <More id={host.id} lat={venue.lat} lng={venue.lng} />
        </Suspense>
      )}
    </>
  );
}

/** A host's name with its badge, which stays on the line with the name's last word, never alone under it. */
export function Name({ h: { name, verified } }: { h: PublicHost }) {
  if (!verified) return name;
  const cut = name.lastIndexOf(" ") + 1;
  return (
    <>
      {name.slice(0, cut)}
      <span className={h.keep}>
        {name.slice(cut)}
        <Verified size={36} />
      </span>
    </>
  );
}

const Here = ({ stations, week }: { stations: PublicSlots["stations"]; week?: Week }) => (
  <ul role="list" className={s.rows}>
    {stations.map((st) => (
      <li key={st.id}>
        <div>
          <span className={s.name}>{st.name}</span>
          <span className={s.line}>
            <Figures text={units(st.unit, st.count)} />
            {st.games && ` · ${st.games}`}
          </span>
          {st.offPeak && (
            <span className={s.line}>
              <Figures text={offPeakLine(st.offPeak, week)} />
            </span>
          )}
        </div>
        <div className={s.cost}>
          <span className={`num ${s.price}`}>{formatPrice(st.pricePaise)}</span>
          {st.pricePaise > 0 && <span className={s.per}>an hour</span>}
        </div>
      </li>
    ))}
  </ul>
);

async function More({ id, lat, lng }: { id: string; lat: number; lng: number }) {
  const places = await nearby(id, lat, lng).catch(() => []);
  if (!places.length) return null;
  return (
    <section aria-labelledby="more" className={d.cards}>
      <h2 id="more">More places to play</h2>
      <div className={w.cards}>
        {places.map((p) => (
          <Link key={p.id} href={`/h/${p.slug}`} className={w.card}>
            <Tile name={p.name} banner={p.banner} className={s.tile} />
            <span className={`${w.title} ${s.place}`}>{p.name}</span>
            <span className={w.place}>{p.line}</span>
            {p.price && (
              <span className={s.from}>
                <Figures text={p.price} />
              </span>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
