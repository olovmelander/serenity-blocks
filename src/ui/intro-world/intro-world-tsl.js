/**
 * First Light — shared TSL building blocks.
 *
 * Rules (from the fleet's perf sweeps, see the webgpu-threejs-tsl skill):
 *  - every helper called more than once carries `setLayout` and is pure (no captured uniforms
 *    or textures), so it is emitted once as a real shader function;
 *  - no MaterialX noise: the slow cloud grain is one small tileable texture baked on the CPU;
 *  - nothing is lit by scene lights: every part writes its own scene-linear light, and the
 *    post stack owns the one tone map.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    dot,
    fract,
    max,
    vec3,
} from 'three/tsl';
import { mulberry32 } from './intro-world-core.js';

// ── Hashes ──────────────────────────────────────────────────────────────────────

/** vec2 → [0,1) */
export const flHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'fl_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec3 → vec3 in [0,1) */
export const flHash33 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(pIn.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yxz.add(33.33)));
    return fract(p3.xxy.add(p3.yxx).mul(p3.zyx));
}).setLayout({ name: 'fl_hash33', type: 'vec3', inputs: [{ name: 'pIn', type: 'vec3' }] });

// ── Small maths ─────────────────────────────────────────────────────────────────

export const flLuma = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));
export const flMax3 = (c) => max(c.x, max(c.y, c.z));

// ── Baked grain ─────────────────────────────────────────────────────────────────

/**
 * A small tileable fBm texture (value noise, four octaves), baked once: the soft structure in
 * the haze and in the veils' silk. Linear, repeat-wrapped, mipmapped.
 * @param {number} [size]
 * @returns {THREE.DataTexture}
 */
export function bakeGrainTexture(size = 128) {
    const rnd = mulberry32(1913);
    const lattice = (n) => {
        const g = new Float32Array(n * n);
        for (let i = 0; i < g.length; i++) g[i] = rnd();
        return g;
    };
    const octaves = [4, 8, 16, 32].map((n) => ({ n, g: lattice(n) }));
    const data = new Uint8Array(size * size * 4);
    const fade = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let v = 0;
            let amp = 0.5;
            let norm = 0;
            const ch = [];
            for (const { n, g } of octaves) {
                const fx = (x / size) * n;
                const fy = (y / size) * n;
                const x0 = Math.floor(fx);
                const y0 = Math.floor(fy);
                const tx = fade(fx - x0);
                const ty = fade(fy - y0);
                const at = (i, j) => g[((j + n) % n) * n + ((i + n) % n)];
                const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
                const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
                const o = a + (b - a) * ty;
                ch.push(o);
                v += o * amp;
                norm += amp;
                amp *= 0.5;
            }
            const i = (y * size + x) * 4;
            data[i] = Math.round((v / norm) * 255); // fBm
            data[i + 1] = Math.round(ch[1] * 255); // one octave (8), for the silk's fibres
            data[i + 2] = Math.round(ch[3] * 255); // the finest (32)
            data[i + 3] = 255;
        }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
}
