import { HOST_AGREEMENT, type MyPapers, type Paper } from "@orbit/contract";
import { call } from "../../../../../api";

// The owner's signed host agreement for this host, the newest from /me/papers (newest first); null when there's none or
// it didn't load. The agreement page reads its text and typed name, the PDF route its id.
export async function signedPaper(host: string): Promise<Paper | null> {
  const r = await call<MyPapers>("GET", "/me/papers");
  return r.ok ? (r.data.papers.find((p) => p.slug === HOST_AGREEMENT && p.host?.id === host && p.signedAt) ?? null) : null;
}
