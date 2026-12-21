/**
 * Short-lived living light on the banks. Curves are sampled once at the event,
 * not per frame. A single reusable mesh carries all the leaves, curls and wakes,
 * including their reflections. Each ribbon grows from the water and frays to
 * points of light from the base up.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cos, exp, float, fract, mix, positionGeometry,
    sin, smoothstep, uniform, varying, vec3, vec4,
} from 'three/tsl';
import {
    blBell, blFxMaterial, blPart, TAU,
} from './bioluminescence-tsl.js';

const SLOTS = 36;
const GOLD = [1, 0.46, 0.074];

// Each curve returns its position in the bank's local frame and its half-width.
// x points outwards on either bank, y up and z towards the viewer.
function trace(shape, s, k, power, phase) {
    const arc = Math.sin(Math.PI * s);
    const bend = Math.sin(s * 5 + phase);
    switch (shape) {
    case 'drop': {
        const rise = (1 - 0.53 * Math.abs(k)) * (0.36 + 0.64 * power);
        return [s * k * 0.68, s * (1.74 - 0.95 * s) * rise, 0.12 * arc, 0.036];
    }
    case 'ripple':
        return [s * 1.64 - 0.82, arc * (0.07 + 0.06 * k), -arc * 0.45, 0.038];
    case 'arch':
        return [s * 1.84 - 0.92, arc * (0.68 + k * 0.14) * (1.21 - s * 0.41), -arc * 0.38, 0.062];
    case 'fan':
        return [k * s * (0.92 + 0.08 * bend) - arc * 0.12, s * (1.25 - k * k * 0.49) + 0.19 * arc,
            -0.22 * s, 0.15 - 0.043 * Math.abs(k)];
    case 'coil': {
        const a = TAU * s * 1.48 + k * Math.PI;
        return [0.76 * (1 - 0.68 * s) * Math.cos(a), s * 1.42, 0.39 * Math.sin(a), 0.065];
    }
    case 'cascade':
        return [(s - 0.5) * 1.6, (0.17 + 0.46 * power) * (1 - s) + arc * (0.54 + k * 0.18),
            -0.21 * s, 0.055];
    case 'echo': {
        const a = (s * 1.93 - 0.5) * Math.PI;
        return [0.57 * Math.cos(a) + k * 0.23, 0.53 + 0.48 * Math.sin(a) + k * s * 0.23,
            k * 0.21 * Math.cos(a), 0.046];
    }
    case 'quad':
        return [k * s * 0.84 + arc * 0.21 * bend, s * (1.67 - k * k * 0.67),
            0.2 * arc, 0.083];
    case 'crown': {
        const a = s * 5.2 + k * 1.38;
        return [Math.sin(a) * (s * 0.69 + 0.16), s * 1.83, Math.cos(a) * 0.53, 0.028];
    }
    case 'level':
        return [arc * (0.51 + k * 0.25) * bend + s * k * 0.84, 1.85 * s, -s * 0.2, 0.083];
    case 'chain':
        return [k * s * (0.43 + power * 0.48) + bend * arc * 0.18, s * (1 - k * k * 0.34)
            * (0.33 + power * 0.92), 0.16 * arc, 0.095];
    case 'release':
        return [s * k * 0.91, (1 - s) * (0.31 + 0.36 * power) + arc * 0.24, s * 0.16, 0.043];
    case 'settle':
        return [bend * 0.19 + k * s * 0.37, (1 - s) ** 1.5 * (1.35 - k * k * 0.31),
            s * 0.35, 0.055];
    default:
        throw new Error(`Unknown grotto curve ${shape}`);
    }
}

export function createFronds(u, fine) {
    const steps = fine ? 44 : 26;
    const stride = 2 * (steps + 1);
    const geometry = new THREE.BufferGeometry();
    const indices = [];
    for (let i = 0; i < SLOTS; i++) {
        for (let j = 0; j < steps; j++) {
            const a = i * stride + 2 * j;
            indices.push(a, a + 1, a + 2, a + 1, a + 2, a + 3);
        }
    }
    geometry.setIndex(indices);
    const buffer = new THREE.InterleavedBuffer(new Float32Array(SLOTS * stride * 14), 14);
    buffer.setUsage(THREE.DynamicDrawUsage);
    const attr = (name, width, offset) => geometry.setAttribute(
        name,
        new THREE.InterleavedBufferAttribute(buffer, width, offset),
    );
    attr('position', 3, 0);
    attr('aWing', 4, 3);
    attr('aBud', 4, 7);
    attr('aPigment', 3, 11);
    const wing = attribute('aWing', 'vec4');
    const bud = attribute('aBud', 'vec4');
    const pigment = attribute('aPigment', 'vec3');
    const calm = uniform(0);
    const age = u.time.sub(bud.x).div(bud.y.max(0.01));
    const s = wing.z;
    const grow = smoothstep(0, 0.42, age).mul(1.13);
    const opening = mix(smoothstep(s.sub(0.04), s.add(0.13), grow), float(1), calm);
    const live = smoothstep(0, 0.12, age).mul(smoothstep(0.49, 1, age).oneMinus());
    const sway = sin(s.mul(6).sub(age.mul(5)).add(bud.z)).mul(s).mul(calm.oneMinus());
    const material = blFxMaterial('BioluminescenceFronds');
    material.positionNode = positionGeometry.add(vec3(wing.xy, 0).mul(opening).mul(live))
        .add(vec3(sway.mul(bud.w).mul(0.24), 0, 0));
    const coords = varying(vec4(wing.zw, age, live.mul(opening)), 'blLeaf');
    const tone = varying(pigment, 'blLeafHue');
    material.colorNode = Fn(() => {
        const t = coords.x.clamp(0, 1).toVar();
        const q = abs(coords.y).clamp(0, 1).toVar();
        const ageK = coords.z.toVar();
        const env = coords.w.mul(u.breath).toVar();
        const rib = exp(q.mul(q).mul(-76));
        const vein = fract(t.mul(13).sub(q.mul(1.29)).add(sin(t.mul(16)).mul(0.3)));
        const barbs = blBell(vein.sub(0.5).mul(4.3)).mul(smoothstep(0.05, 0.26, q));
        const fringe = smoothstep(0.42, 0.94, q).oneMinus();
        const flicker = cos(t.mul(64).sub(ageK.mul(8))).mul(0.5).add(0.5);
        const pearl = blBell(t.sub(0.93).mul(14)).mul(exp(q.mul(q).mul(-5)));
        const head = blBell(t.sub(ageK.mul(2.4)).mul(4)).mul(calm.oneMinus());
        const ink = rib.mul(0.82).add(barbs.mul(0.64)).add(0.082).mul(fringe);
        const hue = mix(tone, vec3(1, 0.63, 0.18), t.mul(t).mul(0.68));
        const light = hue.mul(ink).mul(head.mul(1.36).add(flicker.mul(0.47)).add(0.78))
            .add(vec3(2.9, 1.62, 0.55).mul(pearl));
        return vec4(light.mul(env), fringe.mul(env).mul(0.16));
    })();

    const part = blPart('BioluminescenceFronds', geometry, material, 31);
    const ends = new Float64Array(SLOTS);
    const draw = (count) => geometry.setDrawRange(0, Math.max(1, count) * steps * 6);
    part.setReducedMotion = (reduced) => { calm.value = reduced ? 1 : 0; };
    part.reset = () => {
        ends.fill(-1);
        buffer.array.fill(0);
        buffer.needsUpdate = true;
        draw(0);
    };
    part.update = (time) => {
        let n = SLOTS;
        while (n && ends[n - 1] < time) n--;
        draw(n);
    };
    part.plant = ({
        shape, x, y, z, width, height, side, at, rgb, count, life, power = 1, delay = 0.06, phase = 0,
    }) => {
        for (let i = 0; i < count; i++) {
            // Recycle the earliest finish. A long-lived crown survives rapid locks.
            let slot = 0;
            for (let j = 1; j < SLOTS; j++) if (ends[j] < ends[slot]) slot = j;
            const k = count === 1 ? 0 : (2 * i) / (count - 1) - 1;
            const birth = at + Math.abs(k) * delay + i * 0.017;
            ends[slot] = birth + life;
            const tint = i % 2 ? GOLD : rgb;
            const offset = slot * stride * 14;
            let here = trace(shape, 0, k, power, phase);
            let prev = here;
            for (let j = 0; j <= steps; j++) {
                const t = j / steps;
                const next = j === steps ? here : trace(shape, (j + 1) / steps, k, power, phase);
                const dx = (next[0] - prev[0]) * width * side;
                const dy = (next[1] - prev[1]) * height;
                const taper = 0.12 + Math.sin(t * Math.PI) ** 0.58 + 0.45 * Math.exp(-(((t - 0.93) * 22) ** 2));
                const radius = Math.min(width, height) * here[3];
                const r = (taper * radius) / Math.max(0.0001, Math.hypot(dx, dy));
                for (let e = 0; e < 2; e++) {
                    const edge = 2 * e - 1;
                    buffer.array.set([
                        x + side * here[0] * width, y + here[1] * height, z + here[2] * width,
                        -dy * r * edge, dx * r * edge, t, edge, birth, life, phase, radius,
                        ...tint,
                    ], offset + (j * 2 + e) * 14);
                }
                prev = here;
                here = next;
            }
        }
        buffer.needsUpdate = true;
    };
    part.reset();
    return part;
}
