// Draws every raster icon and the Play feature graphic from web/src/app/icon.svg.
//   web/public/icons/           PWA icons (manifest.ts)
//   android/app/src/main/res/   launcher, maskable, splash, shortcut, notification
//   android/store_icon.png      512 Play icon
//   <builds>/store/feature-graphic-1024x500.png
// Run: cd android/tools && npm install && npm run graphics
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const STORE = process.env.STORE_DIR ?? "./store";
const icon = readFileSync(join(root, "web/src/app/icon.svg"), "utf8");
const art = icon.match(/<path[\s\S]*\/>/)?.[0];
if (!art) throw new Error("icon.svg changed: no <path> artwork found");

const INDIGO = "#4f46e5";
/** The hammer (24x24 artwork) centred in a 32x32 box at `scale`, over `bg`. */
const glyph = (scale, bg = "", stroke = "#ffffff") => {
  const off = (32 - 24 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${bg}<g transform="translate(${off} ${off}) scale(${scale})" fill="none" stroke="${stroke}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`;
};
const square = `<rect width="32" height="32" fill="${INDIGO}"/>`;
const rounded = icon;
const maskable = glyph(0.62, square); // inside the 80% safe circle
const store = glyph(0.8333, square); // Play rounds the corners itself

async function png(svg, size, file) {
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(svg), { density: (72 * size) / 32 }).resize(size, size).ensureAlpha().png().toFile(file);
}

for (const s of [192, 512]) {
  await png(rounded, s, join(root, `web/public/icons/icon-${s}.png`));
  await png(maskable, s, join(root, `web/public/icons/maskable-${s}.png`));
}

const res = join(root, "android/app/src/main/res");
const SHORTCUTS = 3;
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await png(rounded, 48 * k, `${res}/mipmap-${d}/ic_launcher.png`);
  await png(maskable, Math.round(82 * k), `${res}/mipmap-${d}/ic_maskable.png`);
  await png(glyph(0.5), 300 * k, `${res}/drawable-${d}/splash.png`); // white hammer on the indigo splash colour
  await png(glyph(1.2), 24 * k, `${res}/drawable-${d}/ic_notification_icon.png`);
  for (let i = 0; i < SHORTCUTS; i++) await png(glyph(0.8, "", INDIGO), 48 * k, `${res}/drawable-${d}/shortcut_${i}.png`);
}
await png(store, 512, join(root, "android/store_icon.png"));

const FONT = "font-family=\"Segoe UI, Arial, sans-serif\"";
const feature = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#3730a3"/></linearGradient></defs>
  <rect width="1024" height="500" fill="url(#g)"/>
  <circle cx="230" cy="250" r="260" fill="#ffffff" opacity="0.06"/>
  <rect x="110" y="130" width="240" height="240" rx="56" fill="#ffffff"/>
  <g transform="translate(146 166) scale(7)" fill="none" stroke="${INDIGO}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${art}</g>
  <text x="410" y="222" ${FONT} font-size="86" font-weight="700" fill="#ffffff">ProsVault</text>
  <text x="414" y="290" ${FONT} font-size="33" font-weight="600" fill="#ffffff">Post a job. Get quotes from local pros.</text>
  <text x="414" y="344" ${FONT} font-size="26" fill="#ffffff" opacity="0.85">Home repairs, cleaning, design, IT and more</text>
</svg>`;
mkdirSync(STORE, { recursive: true });
await sharp(Buffer.from(feature)).flatten({ background: INDIGO }).removeAlpha().png().toFile(`${STORE}/feature-graphic-1024x500.png`);
await sharp(join(root, "android/store_icon.png")).toFile(`${STORE}/icon-512.png`);
console.log("graphics written");
