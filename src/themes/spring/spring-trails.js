/**
 * The paths left in the air by sunlit spray, pollen and willow down. A single dynamic mesh
 * with a fixed number of strips. Each follows a curve in the open space beside the board.
 * Use screen coordinates here so resizing, two boards or a wide preview never put a bright
 * crest across the cells. The petal streams and rising butterflies themselves live in 3D.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, exp, float, mix, positionGeometry, sin, smoothstep, varying, vec3, vec4,
} from 'three/tsl';
import { clamp, smooth, TAU } from './spring-core.js';

const PEARL = [1, 0.9, 0.72];
const DEW = [0.19, 0.85, 1];
const GOLD = [1, 0.59, 0.09];
const IRIS = [0.87, 0.29, 1];
const PRISM = [[1, 0.25, 0.19], GOLD, [0.43, 1, 0.47], DEW, [0.46, 0.43, 1], IRIS];
const STRIPS = 16;
const STRIDE = 9;

// Number of strands per side, seconds in flight, fraction of flight still visible, intensity.
const PATHS = {
    drop: [2, 0.82, 0.44, 0.39],
    clear: [1, 1.59, 0.46, 0.41],
    double: [2, 1.85, 0.54, 0.5],
    triple: [3, 2.12, 0.52, 0.65],
    cascade: [3, 1.85, 0.55, 0.45],
    spin: [1, 1.42, 0.43, 0.53],
    twist: [2, 2.45, 0.58, 0.84],
    chain: [1, 1.55, 0.52, 0.56],
    release: [3, 1.9, 0.42, 0.57],
    quad: [3, 2.65, 0.55, 0.77],
    b2b: [2, 2.25, 0.63, 0.85],
    perfect: [6, 4.65, 0.71, 0.97],
    level: [3, 3.25, 0.56, 0.7],
    over: [3, 4.25, 0.55, 0.42],
};

function material() {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = 'SpringTrails';
    m.transparent = true;
    m.depthWrite = false;
    m.depthTest = false;
    m.premultipliedAlpha = true;
    m.side = THREE.DoubleSide;
    m.forceSinglePass = true;
    const dye = varying(vec4(0), 'spTrailDye');
    const strip = varying(vec3(0), 'spTrailSide');
    m.vertexNode = Fn(() => {
        dye.assign(attribute('spDye', 'vec4'));
        strip.assign(attribute('spSide', 'vec3'));
        return vec4(positionGeometry.xy, 0, 1);
    })();
    m.outputNode = Fn(() => {
        const d2 = strip.x.mul(strip.x);
        const shaft = exp(d2.mul(-46));
        const halo = exp(d2.mul(-4));
        const flecks = smoothstep(0.84, 1, sin(strip.z.mul(136))).mul(exp(d2.mul(-13)));
        const tip = exp(strip.y.sub(0.96).mul(strip.y.sub(0.96)).mul(-1900)).mul(halo);
        const bright = shaft.mul(0.75).add(halo.mul(0.25)).add(flecks.mul(0.7)).add(tip);
        const light = mix(dye.xyz, vec3(1), shaft.mul(0.4)).mul(bright).mul(dye.w);
        return vec4(light.mul(1.6), float(0.37).mul(bright).mul(dye.w));
    })();
    return m;
}

// x spans one free margin from the board to the outside edge, y goes from the ground to the sky.
function point(path, t, out, k) {
    const { type, lane: n, power } = path;
    let x;
    let y;
    const bow = Math.sin(t * Math.PI);
    switch (type) {
    case 'spin':
    case 'twist': {
        const tall = type === 'twist';
        x = 0.51 + (0.09 + t * 0.32) * Math.sin(t * TAU * (tall ? 2.35 : 1.55) + n * Math.PI);
        y = 0.13 + t * (tall ? 0.75 : 0.41);
        break;
    }
    case 'double': // Paired petals part and meet again, like an opening flower.
        x = 0.08 + t * 0.88;
        y = 0.14 + t * 0.32 + (n ? -0.07 : 0.18) * bow;
        break;
    case 'triple': // A widening fan from the same point in the grass.
        x = 0.11 + t * (0.84 - 0.15 * n);
        y = 0.08 + bow * 0.17 + t * (0.23 + 0.19 * n);
        break;
    case 'quad':
        x = 0.09 + t * (0.65 + n * 0.13);
        y = 0.14 + (0.59 - n * 0.075) * bow + t * 0.13;
        break;
    case 'b2b':
        x = 0.98 - 0.91 * t + 0.055 * Math.sin(t * TAU) + n * 0.036;
        y = 0.9 - t * 0.65 - bow * (0.21 - 0.047 * n);
        break;
    case 'perfect':
        x = 0.52 + (0.37 - n * 0.012) * Math.sin(t * TAU + n * 0.115);
        y = 0.09 + t * 0.94;
        break;
    case 'level':
        x = 0.29 + n * 0.14 + 0.15 * Math.sin(t * TAU + n);
        y = 0.08 + 0.96 * t;
        break;
    case 'over':
        x = 0.24 + 0.27 * n + 0.075 * Math.sin(t * 11 + n * 1.9);
        y = 0.8 - 0.75 * t * t;
        break;
    case 'drop':
        x = 0.4 + (n ? 0.36 : -0.29) * t;
        y = 0.09 + bow * (n ? 0.27 : 0.18);
        break;
    case 'release':
        x = 0.08 + 0.92 * t;
        y = 0.17 + t * (0.17 + 0.22 * n) + 0.07 * bow;
        break;
    case 'chain':
        x = 0.46 + 0.25 * Math.sin(8.5 * t);
        y = 0.16 + (0.28 + power * 0.43) * t;
        break;
    default: // The clear's outward gust. In a cascade the crest repeats farther up the bank.
        x = 0.06 + t * 0.93;
        y = 0.13 + 0.15 * t + n * 0.11 + (0.09 + 0.08 * power) * Math.sin(t * 5 + n * 0.41);
    }
    out[k] = x;
    out[k + 1] = y;
}

export class SpringTrails {
    constructor(budget) {
        this.steps = budget < 12 ? 40 : 72;
        this.slots = Array.from({ length: STRIPS }, () => ({ end: -Infinity }));
        this.curve = new Float32Array((this.steps + 1) * 2);
        const data = new Float32Array((this.steps + 1) * 2 * STRIDE * STRIPS);
        this.buffer = new THREE.InterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buffer, 2, 0));
        geo.setAttribute('spDye', new THREE.InterleavedBufferAttribute(this.buffer, 4, 2));
        geo.setAttribute('spSide', new THREE.InterleavedBufferAttribute(this.buffer, 3, 6));
        const indices = [];
        for (let n = 0; n < STRIPS; n++) {
            for (let j = 0; j < this.steps; j++) {
                const a = 2 * (n * (this.steps + 1) + j);
                indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
            }
        }
        geo.setIndex(indices);
        this.mesh = new THREE.Mesh(geo, material());
        this.mesh.name = 'SpringTrails';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 29;
        this.clear();
    }

    clear() {
        for (const slot of this.slots) slot.end = -Infinity;
        // Submit one degenerate triangle on idle frames to warm up the pipeline before play.
        this.buffer.array.fill(0, 0, 3 * STRIDE);
        this.buffer.needsUpdate = true;
        this.mesh.geometry.setDrawRange(0, 3);
    }

    emit(type, time, side = 0, rgb = PEARL, power = 1) {
        const [lanes, seconds, tail, intensity] = PATHS[type];
        if (type === 'perfect' || type === 'over') this.clear();
        for (let n = 0; n < lanes; n++) {
            for (let sign = -1; sign <= 1; sign += 2) {
                if (side && side !== sign) continue;
                let slot = this.slots[0];
                for (const candidate of this.slots) {
                    if (candidate.end < slot.end) slot = candidate;
                }
                if (slot.end > time && slot.type === 'perfect') continue;
                let colour = rgb;
                if (type === 'perfect') colour = PRISM[n];
                if (type === 'double' && n) colour = PEARL;
                if (type === 'triple' && n) colour = n === 1 ? PEARL : GOLD;
                if (type === 'quad' || type === 'cascade') colour = n === 1 ? PEARL : DEW;
                if (type === 'twist' || type === 'spin') colour = n === 0 ? IRIS : PEARL;
                if (type === 'b2b' || type === 'level') colour = n === 0 ? GOLD : PEARL;
                const start = time + n * (type === 'perfect' ? 0.055 : 0.12);
                Object.assign(slot, {
                    start, end: start + seconds, type, lane: n, sign, power, tail, intensity, colour,
                });
            }
        }
    }

    update(world) {
        const { time, aspect, margins } = world;
        const { curve, buffer, steps } = this;
        const data = buffer.array;
        let offset = 0;
        for (const path of this.slots) {
            if (time < path.start || time >= path.end || world.reducedMotion) continue;
            const margin = margins[path.sign < 0 ? 0 : 1];
            if (margin < 0.055) continue;
            const age = (time - path.start) / (path.end - path.start);
            const head = age * (1 + path.tail);
            const from = Math.max(0, head - path.tail);
            const span = Math.min(1, head) - from;
            // Keep a fine core on the bright water even on smaller surfaces.
            const radius = path.type === 'perfect' ? 0.012 : 0.0075 + path.intensity * 0.011;
            const width = radius * Math.min(1, margin * aspect * 4);
            const strength = path.intensity * smooth(0, 0.13, age) * (1 - smooth(0.62, 1, age));
            for (let j = 0; j <= steps; j++) {
                const k = j * 2;
                point(path, from + span * (j / steps), curve, k);
                curve[k] = path.sign * (1 - (1 - curve[k]) * margin * 2) * aspect;
                curve[k + 1] = curve[k + 1] * 2 - 1;
            }
            for (let j = 0; j <= steps; j++) {
                const k = j * 2;
                const a = Math.max(0, k - 2);
                const b = Math.min(steps * 2, k + 2);
                const dx = curve[b] - curve[a];
                const dy = curve[b + 1] - curve[a + 1];
                const u = j / steps;
                const taper = Math.sqrt(u) * clamp((1 - u) * 25, 0, 1);
                const size = (width * taper) / Math.max(0.00001, Math.sqrt(dx * dx + dy * dy));
                for (let s = -1; s <= 1; s += 2) {
                    data[offset++] = (curve[k] - s * dy * size) / aspect;
                    data[offset++] = curve[k + 1] + s * dx * size;
                    data[offset++] = path.colour[0];
                    data[offset++] = path.colour[1];
                    data[offset++] = path.colour[2];
                    data[offset++] = strength * taper;
                    data[offset++] = s;
                    data[offset++] = u;
                    data[offset++] = from + span * u;
                }
            }
        }
        if (offset > 0) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, offset);
            buffer.needsUpdate = true;
            this.mesh.geometry.setDrawRange(0, (offset / STRIDE / 2 / (steps + 1)) * steps * 6);
        } else if (this.mesh.geometry.drawRange.count !== 3) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, 3 * STRIDE);
            data.fill(0, 0, 3 * STRIDE);
            buffer.needsUpdate = true;
            this.mesh.geometry.setDrawRange(0, 3);
        }
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
