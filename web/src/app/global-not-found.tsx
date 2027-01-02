import type { Metadata } from "next";
// In this order, as every other page has them: the build puts the stylesheets in the order it meets them here too, and with
// the root's after the rest, globals.css outweighed rules of Home's, the Event page's and sign-in's.
import RootLayout, { metadata as site } from "./layout";
import New from "./(new)/layout";
import { Missing } from "./(new)/_missing/missing";

// Any address with no page (docs/design/website/company/, not-found-*): a real 404, whole from the server. Next makes this
// one alone, where app/not-found.tsx is made with every page of the site, and its list of what's on would have the Terms
// made again each minute. So it brings the site's own <html> and the new pages' frame. An event, a host, a performer and an
// opening that are gone have their own words.
export const metadata: Metadata = { ...site, title: "Not found · Orbit" };
export { viewport } from "./layout";

export default function NotFound() {
  return (
    <RootLayout params={Promise.resolve({})}>
      <New>
        <Missing />
      </New>
    </RootLayout>
  );
}
