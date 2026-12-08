import { hasPage, type StaffPage } from "@orbit/contract";
import Link from "next/link";
import { cache, type ReactNode } from "react";
import { me } from "../../api";

// One read of who's looking per request, however many links a page draws.
const viewer = cache(me);

/** A link to another HQ page, only for those who hold it; anyone else reads the text. No prefetch: opening a page is
 * written to the audit log. */
export async function PageLink({ page, href, children }: { page: StaffPage; href: string; children: ReactNode }) {
  const r = await viewer();
  return hasPage(r.ok ? r.data.staff : null, page) ? (
    <Link href={href} prefetch={false}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}
