import type { MetadataRoute } from "next";

// Web app manifest, served at /manifest.webmanifest. Used by "Add to Home screen"
// and by the Android app (android/, a Trusted Web Activity), whose
// twa-manifest.json mirrors the name, colours, icons and start URL. Change one,
// change the other, and rebuild the AAB. No service worker: nothing works offline.
//
// The PNG icons are drawn from src/app/icon.svg by android/tools/build-graphics.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ProsVault",
    short_name: "ProsVault",
    description: "Post a job and get quotes from local pros in India and the US. Free to use.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#4f46e5",
    theme_color: "#4f46e5",
    categories: ["business", "lifestyle"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
