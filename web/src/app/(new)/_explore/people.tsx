import { HOST_KINDS, type HostCard, type PersonCard } from "@orbit/contract";
import Link from "next/link";
import { initials } from "../../format";
import { tall } from "../_home/rules";
import s from "./people.module.css";

/** A round picture: a host's logo, else the name's initials. The API has no photo of a performer yet. Its size is the
 * caller's (--face). */
export const Face = ({ name, logo }: { name: string; logo: string | null }) =>
  logo ? (
    // The API's /media link, already sized; the name is right beside it
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" width={88} height={88} loading="lazy" className={s.face} />
  ) : (
    <span aria-hidden="true" className={`${s.face} res`}>
      {initials(name)}
    </span>
  );

/** The hosts and performers the words found. Three at most stand beside one kind's card; more have a row of their own. */
export function People({ hosts, people, beside }: { hosts: HostCard[]; people: PersonCard[]; beside: boolean }) {
  const all = [
    ...hosts.map((h) => ({ href: `/h/${h.slug}`, name: h.name, logo: h.logo, line: [h.kind !== "other" && HOST_KINDS[h.kind as keyof typeof HOST_KINDS], h.city].filter(Boolean).join(", ") })),
    ...people.map((x) => ({ href: `/p/${x.id}`, name: x.name, logo: null, line: x.headline })),
  ];
  return (
    <section aria-label="People" className={s.people} data-beside={beside ? "" : undefined}>
      <h2>People</h2>
      <ul>
        {all.map((x) => (
          <li key={x.href}>
            <Link href={x.href}>
              <Face name={x.name} logo={x.logo} />
              <span className={s.words}>
                <span className={s.name} {...tall(x.name)}>{x.name}</span>
                {x.line && <span className={s.line}>{x.line}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
