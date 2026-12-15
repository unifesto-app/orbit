import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LitDefs } from "../../(home)/defs";
import { LoginForm } from "./form";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in or sign up to Orbit with a code on WhatsApp or by email.",
  alternates: { canonical: "/login" },
  robots: { index: false }, // a door, not a page to find
};

export default function Login() {
  return (
    <div className={styles.panel}>
      <LitDefs />
      {/* The form reads ?next=, a request value, so it waits behind the boundary. */}
      <Suspense fallback={null}>
        <Form />
      </Suspense>
    </div>
  );
}

// TURNSTILE_SITE_KEY (web.env) is read when the page is asked for, so one build serves any key.
async function Form() {
  await connection();
  return <LoginForm turnstile={process.env.TURNSTILE_SITE_KEY} />;
}
