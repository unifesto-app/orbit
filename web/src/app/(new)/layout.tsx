import { Suspense } from "react";
import { Young } from "../(home)/young";
import { res } from "../res-font";
import "./new.css";
import { Footer } from "./_shell/footer";
import { Navbar } from "./_shell/navbar";

// The new site's frame (docs/design/website/home-plan.md). Home is built in it at /home-next and then takes /; the other
// pages move in after that.
export default function New({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${res.variable} new`}>
      {/* It reads the address, so its own boundary, as the root layout's Visit */}
      <Suspense fallback={null}>
        <Young />
      </Suspense>
      <Navbar />
      <main>{children}</main>
      <Footer />
    </div>
  );
}
