import { notFound } from "next/navigation";

// Any address with no page of its own: a real 404, drawn by the not-found.tsx beside this. Not app/not-found.tsx: Next makes
// that one with every page of the site, and its list of what's on would have the Terms made again each minute.
export default function NoPage() {
  notFound();
}
