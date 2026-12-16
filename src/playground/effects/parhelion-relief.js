/**
 * The backlit mountains are a depth and illumination map, in radians. A change
 * of hour can relight the faces without redrawing the source meshes. Decode
 * once, own the two GPU textures per runtime and dispose them with the scene.
 */
import * as THREE from 'three/webgpu';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';
import {
    HEIGHT, RELIEF, SPAN, WIDTH,
} from './parhelion-relief-data.js';

export const RANGE_SPAN = SPAN;
const RAD_PER_TEXEL = SPAN / WIDTH;
export const RANGE_HEIGHT = HEIGHT * RAD_PER_TEXEL;
// Each unit of the packed skyline is one vertical texel in radians.
export const RANGE_CREST = 255 * RAD_PER_TEXEL;
const AREA = WIDTH * HEIGHT;
let decoded;

function readRelief() {
    if (decoded) return decoded;
    const raw = atob(RELIEF);
    const compressed = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) compressed[i] = raw.charCodeAt(i);
    const bytes = unzlibSync(compressed);
    const horizon = new Uint8Array(AREA * 4);
    for (let i = 0; i < AREA; i++) {
        const sample = bytes[2 * WIDTH + i];
        // Filter illumination and depth BEFORE shading. B is coverage, A is
        // the skyline, extended into the air to catch summit spindrift.
        horizon[4 * i] = (sample & 15) * 17;
        horizon[4 * i + 1] = (sample >> 4) * 17;
        horizon[4 * i + 2] = sample ? 255 : 0;
        horizon[4 * i + 3] = bytes[i % WIDTH];
    }
    decoded = { horizon, frost: bytes.slice(2 * WIDTH + AREA), skyline: bytes.slice(0, 2 * WIDTH) };
    return decoded;
}

function dataMap(name, data, w, h, format, repeat) {
    const map = new THREE.DataTexture(data, w, h, format);
    map.name = name;
    if (repeat) {
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
    }
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipMapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

export function createReliefMaps() {
    const { horizon, frost } = readRelief();
    return {
        range: dataMap('parhelion-range', horizon, WIDTH, HEIGHT, THREE.RGBAFormat, false),
        frost: dataMap('parhelion-frost', frost, 256, 256, THREE.RedFormat, true),
    };
}

/** The two actual Blender silhouettes in radians, for the composition gate. */
export function mountainHeightCpu(az) {
    const { skyline } = readRelief();
    const x = Math.max(0, Math.min(WIDTH - 1, Math.floor((az / SPAN + 0.5) * WIDTH)));
    const far = skyline[x] * RAD_PER_TEXEL;
    const near = skyline[x + WIDTH] * RAD_PER_TEXEL;
    return { far, near, top: Math.max(far, near) };
}
