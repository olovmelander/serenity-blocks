// Write src/ui/effects/breathing/worlds/aurora-ranges-data.js from a packed strip.
//   node module.mjs <bakeDir> <out.js>
// Layout: the RGBA8 strip as four planes (R, G, B, A), each row by row from the bottom, every byte
// stored as its difference from the one before it in the plane (mod 256), then zlib, then base64.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { zlibSync } from 'three/addons/libs/fflate.module.js';

const [dir, out] = process.argv.slice(2);
const meta = JSON.parse(readFileSync(path.join(dir, 'strip.json'), 'utf8'));
const { OW: W, OH: H } = meta;
const b = new Uint8Array(readFileSync(path.join(dir, 'strip.bin')));
const planes = new Uint8Array(b.length);
for (let c = 0; c < 4; c++) {
    let prev = 0;
    for (let k = 0; k < W * H; k++) {
        const v = b[k * 4 + c];
        planes[c * W * H + k] = (v - prev) & 255;
        prev = v;
    }
}
const z = zlibSync(planes, { level: 9 });
const data = Buffer.from(z).toString('base64');
const round = (v) => Math.round(v * 1e6) / 1e6;
const json = JSON.stringify({
    version: 1,
    width: W,
    height: H,
    period: meta.LX,
    top: round(meta.top),
    keyMax: round(meta.KEYMAX),
    skyMax: round(meta.SKYMAX),
    data,
});
writeFileSync(out, `/* eslint-disable */
/**
 * Aurora Dreams' snow ranges: GENERATED from a Blender bake (do not edit by hand; decoded and described
 * in aurora-ranges.js). An alpine range grown as a heightfield that tiles across (peaks with fluted
 * faces and arêtes along a wandering divide, foothill spurs, droplet erosion; snow where the slope
 * lets it lie, rock on the ribs and bands, forest in the low valleys), seen from the front in an
 * orthographic Cycles render tipped down ${meta.tilt} degrees, and packed into a ${W} x ${H} RGBA8 strip:
 * key light, sky light, depth and crest height. Planes, delta-coded, zlib, base64.
 * To remake it: scripts/blender/aurora_ranges/README.md.
 */
export const AURORA_RANGES = ${json};
`, { encoding: 'utf8' });
console.log({ compressed: z.length, base64: data.length, file: out });
