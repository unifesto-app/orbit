"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isIn } from "../(flow)/login/actions";

// The plain frame's link (corner.tsx): Sign in, or Account once this browser is signed in. The page is the same for everyone (it's
// cached) and no script can read the sign-in cookies, so it asks after the page has drawn, as Save and Follow do
// (toggle.ts), and again whenever the page is shown again (Next keeps left pages mounted and hidden).
let last = false; // the last answer, so moving between pages doesn't flash Sign in
let asking: Promise<boolean> | null = null; // one ask at a time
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
    <Link {...props} href="/account" prefetch={false}>
      {signedIn ? "Account" : "Sign in"}
    </Link>
  );
}
