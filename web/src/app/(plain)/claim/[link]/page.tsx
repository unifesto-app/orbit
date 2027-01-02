import type { ClaimOffer } from "@orbit/contract";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { apiFetch } from "../../../../session";
import { now } from "../../../(home)/event/[slug]/event";
import { Claim } from "../../../(new)/_claim/claim";
import { isLink } from "../../../(new)/_claim/link";
import { offerOf } from "../../../(new)/_claim/rules";
import { Waiting } from "../../../(new)/_claim/waiting";
import { DOWN, GONE } from "../../../(new)/_claim/words";
import glass from "../../../(new)/_shell/glass.module.css";
import { Frame } from "../../../(new)/_ticket/frame";
import { TryAgain, Words } from "../../../(new)/_ticket/nothing";
import { signedIn } from "../../../(new)/_ticket/read";

// A claim link someone sent, heyorbit.in/claim/<link> (docs/design/website/ticket/claim-*): who has a ticket for you, for what,
// and one button that makes it yours, by way of sign-in when signed out. On an Android phone with Orbit the link opens there
// instead (app.json's intent filter). Whoever has the link can take the ticket, so the page stays out of search and the link
// out of logs. Its parts are in (new)/_claim.

export const metadata: Metadata = { title: "A ticket for you", robots: { index: false, follow: false }, referrer: "same-origin" };

export default function ClaimScreen({ params }: PageProps<"/claim/[link]">) {
  return (
    <Frame waiting={<Waiting />}>
      <Read params={params} />
    </Frame>
  );
}

// What the link gives; "gone" when it's closed, used up or cut short; null when the API can't be reached. The link goes in
// the body, so no log there holds it. Looking takes nothing.
async function read(link: string): Promise<ClaimOffer | "gone" | null> {
  await connection();
  if (!isLink(link)) return "gone";
  const r = await apiFetch<ClaimOffer>("POST", "/public/claim", { body: { link }, xff: (await headers()).get("x-forwarded-for") });
  return r.ok ? r.data : r.status === 404 ? "gone" : null;
}

async function Read({ params }: Pick<PageProps<"/claim/[link]">, "params">) {
  const { link } = await params;
  const [offer, mine] = await Promise.all([read(link), signedIn()]);
  if (!offer)
    return (
      <Words {...DOWN}>
        <TryAgain href={`/claim/${encodeURIComponent(link)}`} />
      </Words>
    );
  if (offer === "gone")
    return (
      <Words {...GONE}>
        <a href="/explore" className={`${glass.btn} ${glass.bright}`}>
          See what’s on
        </a>
      </Words>
    );
  return <Claim link={link} offer={offerOf(offer, now())} signedIn={mine} />;
}
