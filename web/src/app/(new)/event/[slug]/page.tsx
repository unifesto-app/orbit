import { Suspense } from "react";
import { Loading } from "../../_event/down";
import { EventPage } from "../../_event/event";

// An event's page, /event/<slug> (docs/design/website/event/). What search and shared links say of it is meta.tsx, with
// the page's reads and actions in (home)/event/[slug], which Booking, the share pictures and the older pages use too.
export { generateMetadata } from "../../../(home)/event/[slug]/meta";

export default function EventScreen({ params }: PageProps<"/event/[slug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Event params={params} />
    </Suspense>
  );
}

const Event = async ({ params }: { params: PageProps<"/event/[slug]">["params"] }) => <EventPage slug={(await params).slug} />;
