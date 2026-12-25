"use client";

import { useEffect, useState } from "react";
import { isIn } from "../(flow)/login/actions";
import { NavLink } from "./nav-link";

// The header's last link: Sign in, or Account once this browser is signed in. The page is the same for everyone (it's
// cached) and no script can read the sign-in cookies, so it asks after the page has drawn, as Save and Follow do
// (toggle.ts), and again whenever the page is shown again (Next keeps left pages mounted and hidden).
let last = false; // the last answer, so moving between pages doesn't flash Sign in
let asking: Promise<boolean> | null = null; // the header and the phone menu share one ask
const ask = () =>
  (asking ??= isIn()
    .then((x) => (last = x))
    .catch(() => last)
    .finally(() => (asking = null)));

export function MeLink(props: { className?: string; onClick?: () => void }) {
  const [signedIn, setSignedIn] = useState(last);
  useEffect(() => {
    let live = true;
    ask().then((x) => live && setSignedIn(x));
    return () => {
      live = false;
    };
  }, []);
  return (
    <NavLink {...props} href="/account" prefetch={false}>
      {signedIn ? "Account" : "Sign in"}
    </NavLink>
  );
}
