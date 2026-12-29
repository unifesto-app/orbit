import { type Me, type MyStaffInvite, inviteUnderWay } from "@orbit/contract";
import Link from "next/link";
import { Suspense } from "react";
import { galaxy, me } from "../../api";
import type { Result } from "../../session";
import { signOut } from "../login/actions";
import { Shell } from "../shell";
import styles from "../shell.module.css";
import ui from "../ui.module.css";

// Every page behind sign-in (proxy.ts sends anyone else to /login), inside the console's chrome. /me is read once and
// not awaited here, so the chrome stays static: the header's initial, and the access the nav and the page wait for.
export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  const signedIn = me();
  // Only a read that worked can say "no access" (staff null). A failed one is undefined: an empty nav, and each page
  // shows the API's error. Sign-in's redirect is Person's to throw. The hq app's demo account reads as staff null
  // here (me(), api.ts), so it gets No access too.
  const staff = signedIn.then((r) => (r.ok ? r.data.staff : undefined), () => undefined);
  // No access, but a staff invite still under way: Onboarding instead of "No access" (Galaxy staff plan, PR 8).
  const onboarding = staff
    .then(async (s) => {
      if (s !== null) return false;
      const r = await galaxy<MyStaffInvite | null>("GET", "/me/staff-invite");
      return r.ok && !!r.data && inviteUnderWay(r.data.state);
    })
    .catch(() => false);
  return (
    <Shell
      staff={staff}
      onboarding={onboarding}
      account={
        <>
          <Site />
          <Suspense fallback={<span className={styles.disc} />}>
            <Person signedIn={signedIn} />
          </Suspense>
          <SignOut />
        </>
      }
      menuAccount={
        <>
          <Suspense fallback={null}>
            <Person signedIn={signedIn} menu />
          </Suspense>
          <Site />
          <SignOut />
        </>
      }
    >
      {children}
    </Shell>
  );
}

// Who's signed in: their initial, the way to their own papers. The phone's menu has room for the name.
async function Person({ signedIn, menu }: { signedIn: Promise<Result<Me>>; menu?: boolean }) {
  const r = await signedIn;
  if (!r.ok) return null;
  const name = r.data.name?.trim() || "Signed in";
  const initial = [...name][0]!.toUpperCase();
  if (!menu)
    return (
      <Link href="/papers" className={styles.disc} aria-label={`${name}, My papers`}>
        {initial}
      </Link>
    );
  return (
    <div className={styles.person}>
      <span className={styles.disc} aria-hidden>
        {initial}
      </span>
      <div>
        <p>{name}</p>
        <Link href="/papers">My papers</Link>
      </div>
    </div>
  );
}

const Site = () => (
  <a className={styles.site} href="https://heyorbit.in" target="_blank" rel="noreferrer">
    heyorbit.in
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
    </svg>
  </a>
);

const SignOut = () => (
  <form action={signOut}>
    <button className={ui.btn}>Sign out</button>
  </form>
);
