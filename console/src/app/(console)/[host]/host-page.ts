import type { HostPage } from "@orbit/contract";
import { cache } from "react";
import { call } from "../../../api";

// The host as its team reads it, once a request: Home, its owner line, Team, Events and Money share it. A refusal is the
// caller's to say, or to leave out.
export const hostPage = cache((host: string) => call<HostPage>("GET", `/hosts/${encodeURIComponent(host)}`));
