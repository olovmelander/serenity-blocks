/** A single angular map for the horizon, occultation and the lake's reflection.
 * The Blender bake projects onto azimuth and sine of elevation. R = coverage,
 * G = distance through the air, B = exposed ridges and snow. No colour grading here.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, atan, float, smoothstep, texture, vec2,
} from 'three/tsl';
import { loadBitmapTexture } from '../shared/decoded-texture.js';

export const RANGE_TOP = 0.2;
const SPAN = 2.56;

// A low rolling silhouette until the map decodes, or if it can't be fetched.
function foothills() {
    const data = new Uint8Array(256 * 32 * 4);
    for (let x = 0; x < 256; x += 1) {
        const h = 6 + 2 * Math.cos(x * 0.17) + Math.sin(x * 0.58);
        for (let y = 0; y < h; y += 1) {
            data.set([255, y * 12, 0, 255], (y * 256 + x) * 4);
        }
    }
    const map = new THREE.DataTexture(data, 256, 32);
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
}

export function createRange() {
    const map = texture(foothills());
    let disposed = false;
    const ready = loadBitmapTexture(new URL('./assets/starlight-range.png', import.meta.url).href)
        .then((asset) => {
            if (!asset) return;
            if (disposed) {
                asset.dispose();
                return;
            }
            // All the reads target level zero, including the vertex reads for occlusion.
            asset.generateMipmaps = false;
            asset.minFilter = THREE.LinearFilter;
            map.value.dispose();
            map.value = asset;
        }, () => { /* Keep the fallback silhouette. */ });
    return {
        map,
        ready,
        dispose() {
            if (disposed) return;
            disposed = true;
            map.value.dispose();
        },
    };
}

export const rangeAt = (u, az, up) => u.range.sample(vec2(az.div(SPAN).add(0.5), up.div(RANGE_TOP))).level(0);

// Only low stars need the read. The body of a long trail can span the treeline.
export const aboveHills = (u, d) => Fn(([ray]) => {
    const seen = float(1).toVar();
    If(ray.y.lessThan(RANGE_TOP), () => {
        const cover = rangeAt(u, atan(ray.x, ray.z.negate()), ray.y).r;
        seen.assign(cover.oneMinus().mul(smoothstep(0, 0.01, ray.y)));
    });
    return seen;
})(d);
