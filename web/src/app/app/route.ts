import { appStoreFor } from "../site";

// heyorbit.in/app, the link in Home's QR (owner, 7 Dec 2026): an iPhone to the App Store, an Android phone to Google
// Play, anything else to the homepage. Temporary (307), and never cached, as the answer depends on the phone.
export function GET(req: Request) {
  return new Response(null, {
    status: 307,
    headers: { location: appStoreFor(req.headers.get("user-agent")), "cache-control": "private, no-store", vary: "user-agent" },
  });
}
