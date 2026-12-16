import type { Me } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ask, isOut } from "../../../account";
import { deletesOn, showPhone } from "../../(flow)/login/words";
import { Band } from "../band";
import { Fact, Mono, Part } from "../detail";
import own from "./account.module.css";
import { type Deletion, Delete, Leave, Me as Corner, NoSignIn, SignOut } from "./controls";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

// The one page behind sign-in on the site (owner, 6 Dec 2026: sign-in lands on an account page): who's signed in, Sign
// out, and Delete account, which is the stores' web link for deleting an Orbit account (PM task P23). Everything else
// about the account lives in the app. proxy.ts sends anyone signed out to /login first. In Home's frame (plan F53 W41,
// boards Take 1 and States 12 and 13, 16 Dec 2026): the person's monogram where the header's Sign in was, Home's band
// with their name, the number and email they sign in with, then Delete your account as a detail page's section.
export default function Account() {
  return (
    <>
      <NoSignIn />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </>
  );
}

const none = <span className={own.none}>None yet</span>;

async function Body() {
  await connection();
  const [me, deletion] = await Promise.all([ask<Me>("GET", "/me"), ask<Deletion>("GET", "/me/deletion")]);
  // No access cookie: an action on this page just signed out or deleted the account, and it goes on by itself
  // (proxy.ts sends everyone else to sign-in before this runs).
  if (!me || !deletion) return null;
  if (isOut(me) || isOut(deletion)) return <Leave />;
  // Couldn't read it (State 13, W25's can't load): the message is the page's h1, and Try again opens it afresh.
  if (!me.ok || !deletion.ok)
    return (
      <Band title="Your account can’t load right now" lead="Try again in a minute." className={own.down}>
        <Link href="/account" prefetch={false} className={`button ${own.again}`}>
          Try again
        </Link>
      </Band>
    );
  const m = me.data;
  const initial = [...(m.name?.trim() ?? "")][0]; // the header's monogram and the big one, as the app's; [...]: a whole emoji
  return (
    <>
      {initial && <Corner letter={initial} />}
      <Band
        title={m.name ?? "Your account"}
        lead={`On Orbit since ${new Date(m.since).toLocaleDateString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" })}`}
        above={initial && <Mono name={initial} round className={own.big} />}
        className={initial ? `${own.band} ${own.with}` : own.band}
      />
      <section aria-label="Sign-in" className={own.ways}>
        <div className={own.column}>
          <div className={own.facts}>
            <Fact value={m.phone ? <span className="num">{showPhone(m.phone)}</span> : none} label="WhatsApp" />
            <Fact value={m.email ?? none} label="Email" />
          </div>
          <p className={own.note}>Change these, and add Google, Apple or a passkey, in the Orbit app.</p>
          <SignOut />
        </div>
      </section>
      <div className={own.parts}>
        <Part title="Delete your account">
          <Delete info={deletion.data} on={deletesOn()} phone={m.phone} email={m.email} turnstile={process.env.TURNSTILE_SITE_KEY} />
        </Part>
      </div>
    </>
  );
}
