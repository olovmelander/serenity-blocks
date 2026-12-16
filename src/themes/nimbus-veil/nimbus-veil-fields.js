/**
 * Linear coefficients from scripts/nimbus-veil-scattering.py. No sRGB conversion,
 * alpha premultiplication or canvas readback. The atlas holds two angles of sun,
 * diffuse skylight and coverage. The sea holds density, low sun, high sun and sky.
 */
import * as THREE from 'three/webgpu';

const MAP_URL = new URL('./nimbus-veil-clouds.dat', import.meta.url).href;
export const TILE = 512;
export const VOLUME = 192;
export const DEPTH = 32;
const ATLAS_BYTES = TILE * TILE * 6 * 4;
const SEA_BYTES = VOLUME * VOLUME * DEPTH * 4;
const NOISE_BYTES = TILE * TILE * 4;

export async function loadCloudFields() {
    const response = await fetch(MAP_URL);
    if (!response.ok) throw new Error(`Nimbus cloud data: ${response.status}`);
    const data = await response.arrayBuffer();
    const raw = new Uint8Array(data);
    if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function setCloudData({ atlas, sea, noise }, bytes) {
    if (bytes.length !== ATLAS_BYTES + SEA_BYTES + NOISE_BYTES) {
        throw new Error('Invalid Nimbus cloud grid dimensions');
    }
    const start = ATLAS_BYTES + SEA_BYTES;
    atlas.image.data = bytes.subarray(0, ATLAS_BYTES);
    sea.image.data = bytes.subarray(ATLAS_BYTES, start);
    noise.image.data = bytes.subarray(start);
    atlas.needsUpdate = true;
    sea.needsUpdate = true;
    noise.needsUpdate = true;
}

export function cloudFields() {
    const atlas = new THREE.DataTexture(null, TILE * 3, TILE * 2);
    const sea = new THREE.Data3DTexture(null, VOLUME, VOLUME, DEPTH);
    const noise = new THREE.DataTexture(null, TILE, TILE);
    for (const map of [atlas, sea, noise]) {
        map.generateMipmaps = map !== sea;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = map === sea ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
        if (map !== atlas) {
            map.wrapS = THREE.RepeatWrapping;
            map.wrapT = THREE.RepeatWrapping;
        }
    }
    return { atlas, sea, noise };
}
