import { type Me, type MyStaffInvite, inviteUnderWay } from "@orbit/contract";
import { Suspense } from "react";
import { galaxy, me } from "../../api";
import type { Result } from "../../session";
import { signOut } from "../login/actions";
import { Shell } from "../shell";
import styles from "../shell.module.css";

// Every page behind sign-in (proxy.ts sends anyone else to /login), inside the console's chrome. /me is read once and
// not awaited here, so the chrome stays static: the top bar's name, and the access the nav and the page wait for.
export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  const signedIn = me();
  // Only a read that worked can say "no access" (staff null). A failed one is undefined: an empty nav, and each page
  // shows the API's error. Sign-in's redirect is Account's to throw. The hq app's demo account reads as staff null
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
        <Suspense fallback={null}>
          <Account signedIn={signedIn} />
        </Suspense>
      }
    >
      {children}
    </Shell>
  );
}

// The top bar's right end, as on the AWS console: who's signed in, and Sign out.
async function Account({ signedIn }: { signedIn: Promise<Result<Me>> }) {
  const r = await signedIn;
  return (
    <form action={signOut} className={styles.account}>
      {r.ok && <span className={styles.accountName}>{r.data.name ?? "Signed in"}</span>}
      <button className={styles.topLink}>Sign out</button>
    </form>
  );
}
