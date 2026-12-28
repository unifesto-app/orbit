import type { CategorySlug } from "@orbit/contract";
import type { StaticImageData } from "next/image";
import comedy from "./comedy.webp";
import comedyL from "./comedy-l.avif";
import comedyM from "./comedy-m.avif";
import comedyS from "./comedy-s.avif";
import jams from "./jams.webp";
import jamsL from "./jams-l.avif";
import jamsM from "./jams-m.avif";
import jamsS from "./jams-s.avif";
import meetups from "./meetups.webp";
import meetupsL from "./meetups-l.avif";
import meetupsM from "./meetups-m.avif";
import meetupsS from "./meetups-s.avif";
import hackathons from "./hackathons.webp";
import hackathonsL from "./hackathons-l.avif";
import hackathonsM from "./hackathons-m.avif";
import hackathonsS from "./hackathons-s.avif";
import fests from "./fests.webp";
import festsL from "./fests-l.avif";
import festsM from "./fests-m.avif";
import festsS from "./fests-s.avif";
import workshops from "./workshops.webp";
import workshopsL from "./workshops-l.avif";
import workshopsM from "./workshops-m.avif";
import workshopsS from "./workshops-s.avif";
import gaming from "./gaming.webp";
import gamingL from "./gaming-l.avif";
import gamingM from "./gaming-m.avif";
import gamingS from "./gaming-s.avif";
import sports from "./sports.webp";
import sportsL from "./sports-l.avif";
import sportsM from "./sports-m.avif";
import sportsS from "./sports-s.avif";
import runClubs from "./run-clubs.webp";
import runClubsL from "./run-clubs-l.avif";
import runClubsM from "./run-clubs-m.avif";
import runClubsS from "./run-clubs-s.avif";
import events from "./events.webp";
import eventsL from "./events-l.avif";
import eventsM from "./events-m.avif";
import eventsS from "./events-s.avif";

/** The hero's picture of each category (live.tsx): AVIF, 4:3 at 2048 (l) and 1200 wide (m), and phones' own 2:3 crop at
 * 800 (s); a WebP at 1200 for browsers without AVIF. What matters sits in the upper middle: the search covers the centre
 * and the hero's edge cuts the foot. */
export const pictures: Record<CategorySlug, Record<"l" | "m" | "s" | "webp", StaticImageData>> = {
  comedy: { l: comedyL, m: comedyM, s: comedyS, webp: comedy },
  jams: { l: jamsL, m: jamsM, s: jamsS, webp: jams },
  meetups: { l: meetupsL, m: meetupsM, s: meetupsS, webp: meetups },
  hackathons: { l: hackathonsL, m: hackathonsM, s: hackathonsS, webp: hackathons },
  fests: { l: festsL, m: festsM, s: festsS, webp: fests },
  workshops: { l: workshopsL, m: workshopsM, s: workshopsS, webp: workshops },
  gaming: { l: gamingL, m: gamingM, s: gamingS, webp: gaming },
  sports: { l: sportsL, m: sportsM, s: sportsS, webp: sports },
  "run-clubs": { l: runClubsL, m: runClubsM, s: runClubsS, webp: runClubs },
  events: { l: eventsL, m: eventsM, s: eventsS, webp: events },
};

/** The light each picture throws round the Duo (live.tsx), left and right: its own lamps, window or sky, by eye. */
export const light: Record<CategorySlug, [string, string]> = {
  comedy: ["#d99a4e", "#c77a3a"],
  jams: ["#d98a4a", "#c8543c"],
  meetups: ["#c2a064", "#a9b277"],
  hackathons: ["#d9b070", "#6fa88f"],
  fests: ["#e0a24a", "#8a6bd0"],
  workshops: ["#c9b89a", "#b8845a"],
  gaming: ["#4f6fe0", "#c05ac8"],
  sports: ["#3f9a72", "#c9b84a"],
  "run-clubs": ["#d8a45a", "#e8b878"],
  events: ["#6fa3c0", "#c9a24a"],
};
