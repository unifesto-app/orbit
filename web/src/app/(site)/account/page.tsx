import type { Me } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ask, isOut } from "../../../account";
import { Alert } from "../../(plain)/login/form";
import { deletesOn, showPhone } from "../../(plain)/login/words";
import shell from "../../shell.module.css";
import own from "./account.module.css";
import { type Deletion, Delete, Leave, NoSignIn, SignOut } from "./controls";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

// The one page behind sign-in on the site (owner, 6 Dec 2026: sign-in lands on an account page): who's signed in, Sign
// out, and Delete account, which is the stores' web link for deleting an Orbit account (PM task P23). Everything else
// about the account lives in the app. proxy.ts sends anyone signed out to /login first.
export default function Account() {
  return (
    <div className={own.account}>
      <NoSignIn />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  await connection();
  const [me, deletion] = await Promise.all([ask<Me>("GET", "/me"), ask<Deletion>("GET", "/me/deletion")]);
  // No access cookie: an action on this page just signed out or deleted the account, and it goes on by itself
  // (proxy.ts sends everyone else to sign-in before this runs).
  if (!me || !deletion) return null;
  if (isOut(me) || isOut(deletion)) return <Leave />;
  if (!me.ok) return <Alert error={me.error.message} />;
  if (!deletion.ok) return <Alert error={deletion.error.message} />;
  const m = me.data;
  const initial = m.name?.trim().charAt(0); // the header's disc and the big one, as the app's monogram
  return (
    <>
      {initial && (
        <Link href="/account" prefetch={false} aria-label="Your account" aria-current="page" className={shell.me}>
          {initial}
        </Link>
      )}
      <div className={own.who}>
        {initial && (
          <span className={own.avatar} aria-hidden="true">
            {initial}
          </span>
        )}
        <div className={own.head}>
          <h1 className={own.title}>{m.name ?? "Your account"}</h1>
          <p className={own.line}>On Orbit since {new Date(m.since).toLocaleDateString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" })}</p>
        </div>
      </div>
      {/* Value above label: the rows' own CSS turns them, so dt stays before dd. */}
      <dl className={own.facts}>
        <div>
          <dt>WhatsApp</dt>
          <dd>{m.phone ? showPhone(m.phone) : "None yet"}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{m.email ?? "None yet"}</dd>
        </div>
      </dl>
      <div className={own.out}>
        <p className={own.line}>Change these, and add Google, Apple or a passkey, in the Orbit app.</p>
        <SignOut />
      </div>

      <section className={own.section} aria-labelledby="delete-title">
        <h2 id="delete-title" className={own.heading}>
          Delete your account
        </h2>
        <Delete
          info={deletion.data}
          on={deletesOn()}
          phone={m.phone}
          email={m.email}
          turnstile={process.env.TURNSTILE_SITE_KEY}
        />
      </section>
    </>
  );
}
