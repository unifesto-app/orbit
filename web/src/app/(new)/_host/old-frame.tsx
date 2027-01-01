import { LitDefs } from "../../(home)/defs";
import old from "../../(home)/shell.module.css";
import { Skin } from "../_shell/skin";

/** What a venue's page stands in until its own drawing is built: (home)/layout.tsx's room, inside the new frame. A venue and
 * a host share one address, so one page draws them both. */
export const OldFrame = ({ children }: { children: React.ReactNode }) => (
  <div className={old.shell}>
    <LitDefs />
    <div className={old.main}>
      {children}
      <Skin tone="ww" />
    </div>
  </div>
);
