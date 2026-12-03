/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Aurora Dreams' snow ranges as one small texture, made in code from numbers (no file is loaded).
 *
 * A painted skyline run down a face cannot put one ridge in front of another, and its faces come out
 * as flat planes: the ranges are therefore a modelled landform. An alpine range was grown (in Node)
 * as a heightfield that tiles across: peaks along a wandering divide, each face fluted into ribs and
 * gullies that run down from the summit, arêtes where the faces meet, foothill spurs, droplet
 * erosion; snow where the slope lets it lie, bare rock on the steep ribs and bands, dark forest up
 * the low valleys. Blender rendered it from the front in Cycles (orthographic, tipped down a few
 * degrees, which is how a range many kilometres off is seen) twice, once lit only by a broad key from
 * high on the left (the brightest curtains) and once only by the night sky, and its depth taken in a
 * third pass. The four numbers per texel, bottom row first:
 *
 *   R  sqrt(key light / keyMax): the key's light on the albedo, cast shadows and all (0..1)
 *   G  sqrt(sky light / skyMax): what the sky lights, occlusion in every gully (0..1)
 *   B  how deep the visible point lies (0 the front, 1 the back): the air between ridges
 *   A  the crest of the column (0..1 of the strip's height), the same all the way down it, so the
 *      one sample that lights a pixel also says whether the pixel is under the skyline
 *
 * Above the crest R, G and B repeat the column's top face value, so filtering at the skyline never
 * reads the empty sky. The strip repeats across (u wraps) and is `period` hero units wide when drawn
 * at span 1; its frame is `top` periods tall. The data (aurora-ranges-data.js) is the bytes as four
 * planes, each byte the difference from the one before it in its plane, zlib, base64: 40 KB.
 * The pipeline that makes it: scripts/blender/aurora_ranges/README.md.
 */
import * as THREE from 'three/webgpu';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { AURORA_RANGES } from './aurora-ranges-data.js';

/** The strip's size and scales: texels, the period across (hero units), its height (hero units), light scales. */
export const RANGE_STRIP = Object.freeze({
    width: AURORA_RANGES.width,
    height: AURORA_RANGES.height,
    period: AURORA_RANGES.period,
    top: AURORA_RANGES.top,
    keyMax: AURORA_RANGES.keyMax,
    skyMax: AURORA_RANGES.skyMax,
});

let decoded = null;

/** The strip's RGBA bytes, bottom row first (decoded once, shared). */
export function rangeStripBytes() {
    if (decoded) return decoded;
    const binary = atob(AURORA_RANGES.data);
    const packed = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) packed[i] = binary.charCodeAt(i);
    const planes = unzlibSync(packed);
    const n = RANGE_STRIP.width * RANGE_STRIP.height;
    const bytes = new Uint8Array(n * 4);
    for (let c = 0; c < 4; c++) {
        let value = 0;
        for (let k = 0; k < n; k++) {
            value = (value + planes[c * n + k]) & 255;
            bytes[k * 4 + c] = value;
        }
    }
    decoded = bytes;
    return bytes;
}

/**
 * A new texture of the strip for one world (it disposes it with itself): wraps across, clamps at the
 * top and bottom, filtered, no mipmaps (it is drawn at or above its own size; a sample is read at
 * level 0, which is also what lets it sit inside a branch).
 */
export function createRangeStrip() {
    const texture = new THREE.DataTexture(
        rangeStripBytes(),
        RANGE_STRIP.width,
        RANGE_STRIP.height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
    );
    texture.name = 'aurora-ranges';
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
}
