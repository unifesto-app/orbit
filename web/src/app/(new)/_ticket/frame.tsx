import { Suspense } from "react";
import { Mine, Plain } from "../_shell/plain";
import s from "./nothing.module.css";
import { signedIn } from "./read";

/** The frame of a ticket's and a claim's page, which stands while the page is read: `waiting` is where its parts will be. */
export const Frame = ({ waiting, children }: { waiting: React.ReactNode; children: React.ReactNode }) => (
  <Plain
    main={s.room}
    corner={
      <Suspense fallback={<Mine />}>
        <Corner />
      </Suspense>
    }
  >
    <Suspense fallback={waiting}>{children}</Suspense>
  </Plain>
);

const Corner = async () => <Mine signedIn={await signedIn()} />;
