import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoginForm, Opening } from "./form";

// Sign-in in the (flow) frame (plan F53 W38; boards Login, LoginCode, LoginPhone, Take 1 and State 1, 16 Dec 2026).

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in or sign up to Orbit with a code on WhatsApp or by email.",
  alternates: { canonical: "/login" },
  robots: { index: false }, // a door, not a page to find
};

export default function Login() {
  // The form reads ?next=, a request value, so it waits behind the boundary; the first step's band shows meanwhile.
  return (
    <Suspense fallback={<Opening />}>
      <Form />
    </Suspense>
  );
}

// TURNSTILE_SITE_KEY (web.env) is read when the page is asked for, so one build serves any key. QR_SIGN_IN=1 shows the
// code to scan: off until the stores have an Orbit app with its scanner (WEB9).
async function Form() {
  await connection();
  return <LoginForm turnstile={process.env.TURNSTILE_SITE_KEY} scan={process.env.QR_SIGN_IN === "1"} />;
}
