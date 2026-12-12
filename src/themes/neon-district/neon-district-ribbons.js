/**
 * The district writes a short-lived sign in the air on either side of the game.
 * Sample the pen paths once at the hit. One strip per stroke, with shared vertices at
 * the bends. The clock moves the hot nib and cools its trail entirely on the GPU.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, exp, float, fract, mix, positionGeometry, smoothstep, step, varying, vec3, vec4,
} from 'three/tsl';
import { ndFxMaterial } from './neon-district-tsl.js';

const TAU = Math.PI * 2;
const STEPS = 120;
const SLOTS = 3;
const PER_SLOT = 6; // at most three strokes either side
const VERTICES = (STEPS + 1) * 2;
const TRIANGLES = STEPS * 2;
const GOLD = [1, 0.53, 0.085];
const ICE = [0.09, 0.87, 1];

// x is measured outward from the board. Circular strokes are fitted in pixels,
// even when one side has much less space than the other. y increases downward.
const strokes = {
    single(p, t) {
        p.set(0.06 + t * 0.88, 0.77 - 0.15 * t - 0.046 * Math.sin(t * TAU));
    },
    double(p, t, i) {
        p.set(0.06 + t * 0.88, 0.76 - 0.24 * t + (i ? 1 : -1) * 0.078 * Math.sin(t * TAU));
    },
    triple(p, t, i) {
        p.set(0.06 + t * (0.53 + i * 0.16), 0.8 - t * (1.13 - 0.28 * i) + t * t * 0.61);
    },
    cascade(p, t, i) {
        // Three nested ascending chevrons, sprung from the kerb.
        p.set(0.12 + t * 0.76, 0.55 + i * 0.1 + 0.25 * Math.abs(t - 0.5) ** 1.15);
    },
    link(p, t, i, ratio) {
        const a = TAU * t;
        p.set(0.5 + 0.38 * Math.sin(a), 0.69 + ratio * 0.16 * Math.sin(2 * a));
    },
    spin(p, t, i, ratio) {
        const a = TAU * t * 1.32;
        const r = 0.32 - 0.25 * t;
        p.set(0.51 + r * Math.cos(a), 0.58 + ratio * r * Math.sin(a));
    },
    twist(p, t, i, ratio) {
        const a = TAU * (t + i / 3);
        const r = 0.42 - 0.36 * t;
        p.set(0.5 + r * Math.cos(a), 0.55 + ratio * r * Math.sin(a));
    },
    gate(p, t, i) {
        p.set(0.51 + (0.39 - t * 0.17) * Math.sin(TAU * (t + i * 0.5)), 0.92 - 0.84 * t);
    },
    crown(p, t, i, ratio) {
        // Six petals in a double halo.
        const a = TAU * t;
        const r = i ? 0.39 + 0.032 * i : 0.28 + 0.127 * Math.cos(a * 6);
        p.set(0.5 + r * Math.cos(a), 0.46 + ratio * r * Math.sin(a));
    },
    rise(p, t, i) {
        p.set(0.5 + (i ? 1 : -1) * (0.36 - t * 0.29) * Math.sin(t * TAU * 1.7), 0.87 - 0.63 * t);
    },
};

// Stroke count, travel time, height of the glow in thousandths of the viewport.
const INK = {
    single: [1, 0.42, 17],
    double: [2, 0.48, 18],
    triple: [3, 0.55, 20],
    spin: [1, 0.41, 18],
    twist: [3, 0.58, 22],
    cascade: [3, 0.38, 21],
    link: [1, 0.57, 25],
    rise: [2, 0.71, 23],
    gate: [2, 0.67, 25],
    crown: [3, 0.79, 24],
};

export function createRibbons(u) {
    const geometry = new THREE.BufferGeometry();
    const capacity = SLOTS * PER_SLOT * VERTICES;
    function stream(name, size) {
        const attr = new THREE.BufferAttribute(new Float32Array(capacity * size), size);
        geometry.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
        return attr;
    }
    const points = stream('position', 3); // screen anchor, progress
    const wings = stream('aWing', 4); // offset in pixels, start time, inverse duration
    const colours = stream('aInk', 4); // linear colour and signed width coordinate
    const indices = new Uint16Array(SLOTS * PER_SLOT * TRIANGLES * 3);
    for (let j = 0; j < SLOTS * PER_SLOT; j++) {
        for (let i = 0; i < STEPS; i++) {
            const v = j * VERTICES + i * 2;
            indices.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], (j * STEPS + i) * 6);
        }
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const material = ndFxMaterial('NeonDistrictRibbons', { depthTest: false });
    const wing = attribute('aWing', 'vec4');
    const ink = varying(attribute('aInk', 'vec4'), 'ndInk');
    const elapsed = u.time.sub(wing.z).mul(wing.w);
    const age = varying(elapsed.sub(positionGeometry.z.mul(0.49)), 'ndInkAge');
    const live = step(0, elapsed).mul(step(elapsed, 1));
    const screen = positionGeometry.xy.add(wing.xy.div(u.viewport).mul(live));
    material.vertexNode = vec4(screen.x.mul(2).sub(1), float(1).sub(screen.y.mul(2)), 0, 1);
    material.colorNode = Fn(() => {
        const d = abs(ink.w);
        const trail = float(1).sub(smoothstep(0.08, 0.51, age)).mul(smoothstep(-0.02, 0.01, age));
        const nib = exp(age.mul(age).mul(-2100));
        const core = exp(d.mul(d).mul(-40));
        const glow = exp(d.mul(-3.9));
        const dash = step(0.82, fract(age.mul(41)));
        const line = core.mul(1.7).add(glow.mul(0.58)).add(dash.mul(glow).mul(0.6));
        const hot = mix(ink.rgb, vec3(ink.r.add(ink.g).add(ink.b).mul(0.55)), 0.6);
        return vec4(ink.rgb.mul(line).mul(trail).add(hot.mul(nib).mul(glow).mul(4)), 0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 39;

    const ends = new Float64Array(SLOTS);
    const path = Array.from({ length: STEPS + 1 }, () => new THREE.Vector2());
    const reset = () => {
        ends.fill(-Infinity);
        wings.array.fill(0);
        wings.clearUpdateRanges();
        wings.addUpdateRange(0, wings.array.length);
        wings.needsUpdate = true;
        geometry.setDrawRange(0, 3); // keep one degenerate triangle for pipeline warmup
    };
    reset();
    function update(time) {
        let n = SLOTS;
        while (n && ends[n - 1] <= time) n--;
        geometry.setDrawRange(0, Math.max(3, n * PER_SLOT * TRIANGLES * 3));
    }
    function fire(kind, time, zones, aspect, rgb, gain) {
        const [count, duration, width] = INK[kind];
        let slot = 0;
        for (let j = 1; j < SLOTS; j++) if (ends[j] < ends[slot]) slot = j;
        const start = slot * PER_SLOT * VERTICES;
        let v = start;
        const height = u.viewport.value.y;
        for (const side of [-1, 1]) {
            const room = side < 0 ? zones.left : zones.right;
            if (room * aspect < 0.09) continue;
            const ratio = Math.min(0.77, room * aspect);
            const radius = Math.max(3, height * width * 0.00053);
            for (let i = 0; i < count; i++) {
                const delay = kind === 'cascade' ? (2 - i) * 0.073 : 0.042 * i;
                let colour = rgb;
                if (kind === 'link' || i === 1) colour = GOLD;
                if (i === 2) colour = ICE;
                for (let j = 0; j <= STEPS; j++) {
                    const p = path[j];
                    strokes[kind](p, j / STEPS, i, ratio);
                    p.x = (side < 0 ? room * 0.5 : 1 - room * 0.5) + ((p.x - 0.5) * side * ratio) / aspect;
                }
                for (let j = 0; j <= STEPS; j++) {
                    const a = path[Math.max(0, j - 1)];
                    const b = path[Math.min(STEPS, j + 1)];
                    const dx = (b.x - a.x) * aspect;
                    const dy = b.y - a.y;
                    const scale = radius / Math.max(1e-5, Math.hypot(dx, dy));
                    for (let k = -1; k <= 1; k += 2) {
                        points.setXYZ(v, path[j].x, path[j].y, j / STEPS);
                        wings.setXYZW(v, dy * scale * k, -dx * scale * k, time + delay, 1 / duration);
                        colours.setXYZW(v, colour[0] * gain, colour[1] * gain, colour[2] * gain, k);
                        v++;
                    }
                }
            }
        }
        // Clear any spare strips left by a larger sign in the same slot.
        wings.array.fill(0, v * 4, (start + PER_SLOT * VERTICES) * 4);
        for (const attr of [points, wings, colours]) {
            attr.addUpdateRange(start * attr.itemSize, PER_SLOT * VERTICES * attr.itemSize);
            attr.needsUpdate = true;
        }
        ends[slot] = time + duration + 0.15;
        update(time);
    }
    return {
        mesh, geometry, material, fire, update, reset,
    };
}
