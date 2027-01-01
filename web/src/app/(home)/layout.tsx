import { Suspense } from "react";
import { res } from "../res-font";
import { LitDefs } from "./defs";
import { Footer } from "./footer";
import { Header } from "./header";
import { OffHome } from "./nav-link";
import s from "./shell.module.css";
import { Young } from "./young";

export default function Home({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${res.variable} ${s.shell}`}>
      <LitDefs />
      {/* It reads the address, so its own boundary, as the root layout's Visit */}
      <Suspense fallback={null}>
        <Young />
      </Suspense>
      <OffHome>
        <Header />
      </OffHome>
      <main>{children}</main>
      <Footer />
    </div>
  );
}
