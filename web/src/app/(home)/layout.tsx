import { Suspense } from "react";
import { Footer } from "../(new)/_shell/footer";
import { Navbar } from "../(new)/_shell/navbar";
import { Skin } from "../(new)/_shell/skin";
import { Who } from "../(new)/_shell/who";
import "../(new)/new.css";
import { res } from "../res-font";
import { LitDefs } from "./defs";
import s from "./shell.module.css";

// The pages not redrawn yet, in the new site's frame (docs/design/website/build-order.md). Each leaves this group for
// (new) when its own drawing is built, and what only it used goes with it.
export default function Older({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${res.variable} new ${s.shell}`}>
      <LitDefs />
      {/* It reads the address, so its own boundary, as the root layout's Visit */}
      <Suspense fallback={null}>
        <Who />
      </Suspense>
      <Navbar />
      <main className={s.main}>
        {children}
        {/* They're all on Charcoal, so one look for the navbar over the whole page */}
        <Skin tone="ww" />
      </main>
      <Footer />
    </div>
  );
}
