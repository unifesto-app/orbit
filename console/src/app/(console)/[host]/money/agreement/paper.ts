import type { MyPapers, Paper } from "@orbit/contract";
import { call } from "../../../../../api";
import { signedOf } from "../../../../../money";

// The owner's signed host agreement for this host (money.ts signedOf, over /me/papers): null when there's none; `failed`
// when /me/papers didn't answer. The agreement page reads its text and typed name, the PDF route its id.
export async function signedPaper(host: string): Promise<{ failed: true } | { failed: false; paper: Paper | null }> {
  const r = await call<MyPapers>("GET", "/me/papers");
  return r.ok ? { failed: false, paper: signedOf(r.data.papers, host) } : { failed: true };
}
