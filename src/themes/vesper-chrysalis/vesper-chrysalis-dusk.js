/** Terrain and cloud lighting from scripts/vesper-atmosphere.py. Linear data, bottom row first. */
import * as THREE from 'three/webgpu';
// eslint-disable-next-line import/no-unresolved -- Vite resolves the explicit inline URL.
import atlas from './assets/dusk.dat?url&inline';

const WIDTH = 2048;
const HEIGHT = 416 + 288;
const BYTES = WIDTH * HEIGHT * 4;

/** The game overlaps this read with renderer setup. The playground can fill the same map in place. */
export async function readDusk() {
    try {
        // Bundle the compressed atlas with this lazy theme. No round trip or
        // image colour conversion between selecting Vesper and its first frame.
        const encoded = atlas.slice(atlas.indexOf(',') + 1);
        let packed;
        if (Uint8Array.fromBase64) {
            packed = Uint8Array.fromBase64(encoded);
        } else {
            const raw = atob(encoded);
            packed = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) packed[i] = raw.charCodeAt(i);
        }
        const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
        const delta = new Uint8Array(await new Response(stream).arrayBuffer());
        if (delta.length !== BYTES) return null;
        // The bake writes one plane of byte differences per channel. Unpack
        // to RGBA in a single pass, with unsigned wrap on each channel.
        const pixels = new Uint8Array(BYTES);
        const plane = WIDTH * HEIGHT;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let i = 0; i < plane; i++) {
            r += delta[i];
            g += delta[plane + i];
            b += delta[2 * plane + i];
            a += delta[3 * plane + i];
            pixels[i * 4] = r;
            pixels[i * 4 + 1] = g;
            pixels[i * 4 + 2] = b;
            pixels[i * 4 + 3] = a;
        }
        return pixels;
    } catch {
        // Keep the procedural high clouds and the distant hills on a failed asset read.
        return null;
    }
}

export function duskMap(bytes) {
    const map = new THREE.DataTexture(bytes || new Uint8Array(BYTES), WIDTH, HEIGHT);
    map.name = 'VesperDusk';
    map.wrapS = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}
