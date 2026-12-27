// Digital Asset Links for the Android app (android/, com.threepandalabs.prosvault).
// Chrome checks this before it opens the site as a Trusted Web Activity; without a
// matching fingerprint the app shows a browser address bar.
//
// A route handler, not a file in public/: dot-directories are handled inconsistently
// by the Workers asset upload, and this guarantees `Content-Type: application/json`.
const SHA256_CERT_FINGERPRINTS = [
  // Upload key.
  "8D:8A:33:CC:14:8C:02:C0:7E:47:1B:FD:0E:09:A9:69:19:0B:3A:49:DE:AD:E5:B5:68:5C:82:A1:57:E0:8C:07",
  // Play App Signing (Google re-signs what users install). Every SHA-256 from Play Console → App signing →
  // "Copy all certificate fingerprints", taken 2026-12-26. If a key is ever changed there, add the new one too:
  // listing only some of them leaves a browser address bar on some phones.
  "BE:52:DB:80:AC:53:BF:4F:9F:E0:A7:D4:27:BC:94:8C:D3:9A:28:A5:DB:BF:83:68:9A:6C:11:68:76:8D:21:74",
  "42:AF:FE:A7:B8:4B:A7:0C:45:E6:F4:D6:76:71:60:46:B0:52:DC:26:59:40:43:94:1A:80:4B:A7:C3:26:75:34",
  "57:C1:37:75:72:34:31:AC:AB:E0:60:5F:9A:87:31:DD:06:30:75:6D:7C:9C:30:95:FB:C4:C5:0C:B2:49:42:49",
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
