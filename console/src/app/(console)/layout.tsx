import { me } from "../../api";
import { Shell } from "../shell";

// Every page behind sign-in (proxy.ts sends anyone else to /login), inside the Console's chrome. /me is read once and
// not awaited here, so the frame stays static: the host switcher, the nav and the account row wait for it. A failed
// read is null: no switcher, and each page shows the API's own error.
export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  const account = me().then((r) => (r.ok ? { name: r.data.name, teams: r.data.teams } : null), () => null);
  return <Shell account={account}>{children}</Shell>;
}
