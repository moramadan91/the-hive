// Draws every phone icon from the brand files. Run from the repo root:
// node apps/mobile/scripts/icons.mjs
import { readFileSync } from "node:fs";
import sharp from "sharp";

const brand = readFileSync("brand/logo/the-hive-app-icon-purple.svg", "utf8");
const shapes = brand.match(/<path[\s\S]*?\/>/g).join("");
const gradient = brand.match(/<defs>[\s\S]*?<\/defs>/)[0];
const white = shapes.replace(/fill="[^"]*"/g, 'fill="#FFFFFF"');
const square = (x) =>
  `<rect x="${x}" y="${x}" width="${1024 - 2 * x}" height="${1024 - 2 * x}" fill="url(#g)"/>`;

// The brand icon has an empty edge of 100 around a rounded plate. Phones cut
// their own corners, so the plate fills the picture here.
async function draw(name, size, body, edge, opaque = false) {
  const box = `${edge} ${edge} ${1024 - 2 * edge} ${1024 - 2 * edge}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${size}" height="${size}">${gradient}${body}</svg>`;
  const image = sharp(Buffer.from(svg));
  await (opaque ? image.removeAlpha() : image)
    .png()
    .toFile(`apps/mobile/assets/${name}.png`);
}

await draw("icon", 1024, square(100) + shapes, 100, true);
await draw("android-icon-background", 512, square(0), 0, true);
await draw("android-icon-foreground", 512, shapes, 0);
await draw("android-icon-monochrome", 432, white, 0);
await draw("splash-icon", 1024, shapes, 200);
await draw("favicon", 48, square(100) + shapes, 100, true);
