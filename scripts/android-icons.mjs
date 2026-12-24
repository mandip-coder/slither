// Draws the Android launcher icons from app/icon.svg.
// Run after `npx cap add android`: node scripts/android-icons.mjs
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const res = "android/app/src/main/res";
const svg = readFileSync("app/icon.svg", "utf8");
const background = svg.match(/<rect[^>]*fill="([^"]+)"/)[1];
// The artwork without its rounded tile, for the adaptive icon's foreground.
const art = svg.replace(/<rect[^>]*\/>/, "");
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const png = (s, size) =>
  sharp(Buffer.from(s), { density: 72 * (size / 64) * 2 })
    .resize(size, size)
    .png();

for (const [name, scale] of Object.entries(densities)) {
  const dir = `${res}/mipmap-${name}`;
  const legacy = Math.round(48 * scale);
  await png(svg, legacy).toFile(`${dir}/ic_launcher.png`);
  const round = svg.replace(
    /<rect[^>]*\/>/,
    `<circle cx="32" cy="32" r="32" fill="${background}"/>`,
  );
  await png(round, legacy).toFile(`${dir}/ic_launcher_round.png`);
  // Adaptive icons are 108dp with the visible part in the middle 72dp:
  // pad the 64-unit artwork so it sits inside that safe zone.
  const padded = art
    .replace('viewBox="0 0 64 64"', 'viewBox="-24 -24 112 112"')
    .replace("<svg ", '<svg overflow="hidden" ');
  await png(padded, Math.round(108 * scale)).toFile(
    `${dir}/ic_launcher_foreground.png`,
  );
}
writeFileSync(
  `${res}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${background}</color>\n</resources>\n`,
);
console.log("Android icons written");
