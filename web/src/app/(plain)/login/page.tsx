import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { safeNext } from "../../../session";
import { Came, Coming } from "../../(new)/_login/came";
import { doorTitle } from "../../(new)/_login/data";
import { cameFor, SIGN_IN } from "../../(new)/_login/rules";
import { SignIn } from "../../(new)/_login/sign-in";
import { Waiting } from "../../(new)/_login/waiting";
import { Close, Plain } from "../../(new)/_shell/plain";

// Sign-in, /login (docs/design/website/login/). Its parts are in (new)/_login, and the frame is _shell/plain.tsx, which the
// booking pages take as each is rebuilt.

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in or sign up to Orbit with a code on WhatsApp or by email.",
  alternates: { canonical: "/login" },
  robots: { index: false }, // a door, not a page to find
};

export default function Login({ searchParams }: PageProps<"/login">) {
  // The form reads ?next=, a request value, so it waits behind the boundary; the empty field stands meanwhile.
  return (
    <Plain corner={<Close href="/" />}>
      <Suspense fallback={<Waiting title={SIGN_IN} />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </Plain>
  );
}

// TURNSTILE_SITE_KEY (web.env) is read when the page is asked for, so one build serves any key. QR_SIGN_IN=1 shows the
// code to scan: off until the stores have an Orbit app with its scanner (WEB9).
async function Form({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const [{ next: given }] = await Promise.all([searchParams, connection()]);
  const next = safeNext(Array.isArray(given) ? given[0] : given);
  const { kind, key, title, done } = cameFor(next);
  return (
    <SignIn next={next} title={kind === "door" ? doorTitle(key, title) : title} done={done} turnstile={process.env.TURNSTILE_SITE_KEY} scan={process.env.QR_SIGN_IN === "1"}>
      <Suspense fallback={<Coming />}>
        <Came next={next} />
      </Suspense>
    </SignIn>
  );
}
