import type { Metadata } from "next";
import { Suspense } from "react";
import { generateMetadata as meta } from "../../../(home)/event/[slug]/meta";
import { Loading } from "../../_event/down";
import { EventPage } from "../../_event/event";

// The new Event page, where it's seen before it takes /event/<slug> (the Event plan, step 8). Any event opens here, search
// is kept out (next.config.ts too, from the first byte), and every link and share it makes is the real page's.
export async function generateMetadata({ params }: PageProps<"/event-next/[slug]">): Promise<Metadata> {
  return { ...(await meta({ params, searchParams: Promise.resolve({}) })), robots: { index: false, follow: false } };
}

export default function EventNext({ params }: PageProps<"/event-next/[slug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Event params={params} />
    </Suspense>
  );
}

const Event = async ({ params }: { params: PageProps<"/event-next/[slug]">["params"] }) => <EventPage slug={(await params).slug} found={false} />;
