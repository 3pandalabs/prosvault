// Digital Asset Links for the Android app (android/, com.threepandalabs.prosvault).
// Chrome checks this before it opens the site as a Trusted Web Activity; without a
// matching fingerprint the app shows a browser address bar.
//
// A route handler, not a file in public/: dot-directories are handled inconsistently
// by the Workers asset upload, and this guarantees `Content-Type: application/json`.
const SHA256_CERT_FINGERPRINTS = [
  // Upload key.
  "8D:8A:33:CC:14:8C:02:C0:7E:47:1B:FD:0E:09:A9:69:19:0B:3A:49:DE:AD:E5:B5:68:5C:82:A1:57:E0:8C:07",
  // Play App Signing: ADD HERE after the app is created in Play Console. Google
  // re-signs what users install. App signing → "Copy all certificate fingerprints"
  // lists several (classical, quantum-ready, maybe more): add EVERY one, then deploy
  // the web app before promoting a release. Listing only the first one left an
  // address bar on newer phones for AdVault.
];

export const dynamic = "force-static";

export function GET() {
  return new Response(
    JSON.stringify(
      [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: { namespace: "android_app", package_name: "com.threepandalabs.prosvault", sha256_cert_fingerprints: SHA256_CERT_FINGERPRINTS },
        },
      ],
      null,
      2,
    ),
    { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } },
  );
}
