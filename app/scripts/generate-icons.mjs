// Generates the ProsVault app icon PNGs from a single hammer-on-indigo master.
// The art mirrors web/src/app/icon.svg (white lucide "Hammer" on indigo #4f46e5).
//
//   cd app && npm install && node scripts/generate-icons.mjs
//
// Needs `sharp` (a devDependency). Outputs into app/assets/, overwriting the
// placeholder PNGs. Idempotent — rerun any time the master changes.

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const assets = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
const INDIGO = "#4f46e5";

// The exact lucide "Hammer" paths (24x24 viewBox), as in web/src/app/icon.svg.
const HAMMER = `
    <path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/>
    <path d="m18 15 4-4"/>
    <path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>`;

// A hammer group: scale the 24-unit art by `scale` and centre it on `size`.
const group = (size, scale) => {
  const t = (size - 24 * scale) / 2;
  return `<g transform="translate(${t} ${t}) scale(${scale})" fill="none" stroke="#ffffff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${HAMMER}</g>`;
};

// Full-bleed indigo square + centred hammer (same 20/32 inset as the web icon).
const fullBleed = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${INDIGO}"/>${group(size, size / 32 * 0.8333)}</svg>`;

// Rounded indigo square (web-favicon look) + centred hammer.
const rounded = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${size / 4}" fill="${INDIGO}"/>${group(size, size / 32 * 0.8333)}</svg>`;

// Transparent canvas + padded white hammer (~54%), for the adaptive foreground
// (indigo bg comes from app.json), the splash (indigo splash bg), and the
// Android notification silhouette.
const whiteHammer = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${group(size, size / 24 * 0.54)}</svg>`;

const png = (svg) => sharp(Buffer.from(svg)).png();

const targets = [
  { file: "icon.png", size: 1024, svg: fullBleed(1024) },
  { file: "adaptive-icon.png", size: 1024, svg: whiteHammer(1024) },
  { file: "splash-icon.png", size: 1024, svg: whiteHammer(1024) },
  { file: "favicon.png", size: 48, svg: rounded(48) },
  { file: "notification-icon.png", size: 96, svg: whiteHammer(96) },
];

for (const t of targets) {
  const out = join(assets, t.file);
  await png(t.svg).resize(t.size, t.size).toFile(out);
  const meta = await sharp(out).metadata();
  console.log(`${t.file}: ${meta.width}x${meta.height} (${meta.channels}ch)`);
}
console.log("done");
