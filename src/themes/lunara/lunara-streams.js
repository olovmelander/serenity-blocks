/**
 * The two tall spires conduct light between the lake and the sky. Each strand
 * follows a bowed path in world space with a variable number of turns about it.
 * The water sees the same geometry. Only event intake writes the instance data.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp,
    float, max, mix, positionGeometry, sin, smoothstep, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { TAU, MOONFIRE } from './lunara-core.js';
import { luFxMaterial, luPart } from './lunara-tsl.js';

const STRIDE = 16;
const SEGMENTS = 28;
const ROSE = [1, 0.095, 0.22];
const ICE = [0.19, 0.94, 1];

function streamMaterial(u) {
    const m = luFxMaterial('LunaraStreams');
    const start = attribute('luStart', 'vec4');
    const end = attribute('luEnd', 'vec4');
    const bend = attribute('luBend', 'vec4');
    const tint = attribute('luTint', 'vec4');
    const age = u.time.sub(start.w).div(max(end.w, 0.01));
    const s = positionGeometry.x;
    const t = clamp(age.mul(1.38).sub(s.mul(0.38)), 0, 1);
    const envelope = smoothstep(0, 0.09, age).mul(float(1).sub(smoothstep(0.69, 1, age)));
    const path = (v) => {
        const angle = v.mul(bend.z).add(bend.w);
        const turn = vec3(cos(angle).mul(bend.x), bend.y, sin(angle).mul(bend.x));
        const p = mix(start.xyz, end.xyz, v).add(turn.mul(sin(v.mul(Math.PI))));
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1));
    };
    const clip = path(t);
    const ahead = path(t.add(0.002));
    const half = u.viewport.mul(0.5);
    const delta = ahead.xy.mul(clip.w).sub(clip.xy.mul(ahead.w)).mul(half);
    const normal = vec2(delta.y.negate(), delta.x).div(max(delta.length(), 0.001));
    // Close both edges at the leading vertex. The next few segments form
    // a teardrop, followed by a much thinner filament of the original colour.
    const head = exp(s.sub(0.054).mul(s.sub(0.054)).mul(-460));
    const taper = float(1).sub(s);
    const width = taper.mul(0.85).add(head.mul(0.46)).add(0.32)
        .mul(smoothstep(0, 0.048, s))
        .mul(max(u.viewport.y.mul(0.006), 3))
        .mul(tint.w)
        .mul(envelope);
    const offset = normal.mul(positionGeometry.y).mul(width).div(half).mul(clip.w);
    m.vertexNode = vec4(clip.xy.add(offset), clip.z, clip.w);
    const colour = mix(tint.rgb, vec3(1), head.mul(0.68));
    const energy = taper.mul(envelope).mul(head.mul(2.25).add(1.18));
    const light = varying(colour.mul(energy), 'luStreamLight');
    const edge = varying(positionGeometry.y, 'luStreamEdge');
    m.colorNode = Fn(() => {
        const d = abs(edge);
        const falloff = exp(d.mul(d).mul(-32)).add(exp(d.mul(-4.2)).mul(0.46));
        return vec4(light.mul(falloff).mul(u.breath), 0);
    })();
    return m;
}

export function createStreams(u, plan, count) {
    const g = new THREE.InstancedBufferGeometry();
    const points = [];
    const indices = [];
    for (let k = 0; k <= SEGMENTS; k++) {
        const a = k * 2;
        points.push(k / SEGMENTS, -1, 0, k / SEGMENTS, 1, 0);
        if (k) indices.push(a - 2, a - 1, a, a, a - 1, a + 1);
    }
    g.setIndex(indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const data = new Float32Array(count * STRIDE);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
    buffer.setUsage(THREE.DynamicDrawUsage);
    ['luStart', 'luEnd', 'luBend', 'luTint'].forEach((name, i) => {
        g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    });
    g.instanceCount = count;
    const part = luPart('LunaraStreams', g, streamMaterial(u), 25);
    const banks = plan.crystals.filter((c) => c.main && c.cluster >= 0 && c.cluster < 2);
    let cursor = 0;
    part.reset = () => {
        cursor = 0;
        data.fill(0);
        buffer.needsUpdate = true;
    };
    const strand = (from, to, birth, life, radius, lift, turns, phase, rgb, width) => {
        const i = cursor * STRIDE;
        cursor = (cursor + 1) % count;
        data.set(from, i);
        data[i + 3] = birth;
        data.set(to, i + 4);
        data[i + 7] = life;
        data[i + 8] = radius;
        data[i + 9] = lift;
        data[i + 10] = turns * TAU;
        data[i + 11] = phase;
        data.set(rgb, i + 12);
        data[i + 15] = width;
    };
    part.play = (cue, time, squeeze, palette, sequence) => {
        const { bed, auroraHigh, moon } = palette;
        for (const c of banks) {
            const side = Math.sign(c.x);
            const x = c.x * squeeze;
            const [tx, y, z] = c.tip;
            const tip = [tx + x - c.x, y, z];
            const foot = [x, 0.05, c.z];
            const colour = side < 0 ? bed : auroraHigh;
            const phase = sequence * 2.4 + side;
            const inward = -side * squeeze;
            if (cue === 'double') {
                // Skipping low from the water to the shore in two beats.
                const point = [x + inward * 5, 0.08, z - 1.5];
                strand(point, foot, time + (side < 0 ? 0.04 : 0.21), 0.76, 0, 2.15, 0, 0, colour, 1.25);
            } else if (cue === 'triple') {
                // Three streamers thrown from one summit. Alternate shores on successive clears.
                if (side === (sequence % 2 ? -1 : 1)) {
                    for (let k = 0; k < 3; k++) {
                        const high = [x + inward * (1.8 + k * 2.3), y + 4.2, z - 5];
                        strand(tip, high, time + k * 0.13, 1.25, 1.3, 0.35, side * 0.39, phase, k ? bed : moon, 1.5);
                    }
                }
            } else if (cue === 'turn' || cue === 'twist') {
                // A short coil for an empty turn. A twist clear braids two opposite colours.
                const clear = cue === 'twist';
                strand(foot, tip, time, clear ? 1.34 : 1.08, clear ? 2.55 : 1.78, 0, 1.65 * side, phase, ICE, 1.45);
                if (clear) strand(foot, tip, time + 0.08, 1.34, 2.55, 0, 1.65 * side, phase + Math.PI, ROSE, 1.4);
            } else if (cue === 'b2b') {
                // Twin crimson prominences remain visible even on an occultation.
                for (let k = 0; k < 2; k++) {
                    const land = [x + inward * (4 + k), 0.1, z - 6 - k];
                    strand(tip, land, time + k * 0.16, 1.44, 1.24, 2.6, side * 0.6, phase, k ? MOONFIRE : ROSE, 1.65);
                }
            } else if (cue === 'cascade') {
                const delay = side === (sequence % 2 ? 1 : -1) ? 0 : 0.19;
                const end = [x + inward * 4.3, y * 0.95, z - 4];
                strand(foot, end, time + delay, 1.1, 1.2, 1.5, side * 0.47, phase, colour, 1.4);
            } else if (cue === 'break') {
                for (let k = 0; k < 3; k++) {
                    const fall = [x + inward * (k + 1.8), 0.1, z + 2.1];
                    strand(tip, fall, time + k * 0.12, 1.6, 1.5, 0.7, side * 0.28, phase + k, moon, 0.81);
                }
            } else if (cue === 'dawn' || cue === 'over') {
                const rise = cue === 'dawn';
                for (let k = 0; k < 7; k++) {
                    const line = x + inward * (k - 1) * 1.15;
                    const low = [line, 0.06, z - 2];
                    const high = [line + inward * 1.8, y * (1.3 + k * 0.08), z - 4];
                    const delay = time + k * (rise ? 0.14 : 0.21);
                    strand(
                        rise ? low : high,
                        rise ? high : low,
                        delay,
                        rise ? 1.55 : 3.1,
                        rise ? 0.55 : 1.1,
                        0,
                        0.55 * side,
                        k,
                        rise ? MOONFIRE : ICE,
                        rise ? 1 : 0.58,
                    );
                }
            } else if (cue === 'quad') {
                // Four rising bows frame each shore, opening in sequence from the waterline.
                for (let k = 0; k < 4; k++) {
                    const launch = [x + inward * (6.2 - k), 0.04, z + 2];
                    strand(
                        launch,
                        tip,
                        time + k * 0.115,
                        1.3,
                        1.2 + k * 0.5,
                        1.35,
                        side * 0.53,
                        phase + k * 0.72,
                        k % 2 ? colour : MOONFIRE,
                        1.7,
                    );
                }
            } else if (cue === 'crown') {
                // The bows blossom into a fan of gold and ice beyond the points.
                const petals = count >= 40 ? 11 : 7;
                for (let k = 0; k < petals; k++) {
                    const a = k / (petals - 1);
                    const end = [x + inward * (a * 13 - 5), y * (0.19 + a * 0.25), z - 3 - a * 6];
                    strand(
                        tip,
                        end,
                        time + 0.17 + a * 0.47,
                        1.85 + 0.3 * Math.sin(k),
                        1.55,
                        3.6 + Math.sin(a * Math.PI) * 2.45,
                        side * 0.42,
                        phase + a,
                        k % 3 ? MOONFIRE : ICE,
                        1.48,
                    );
                }
            }
        }
        buffer.needsUpdate = true;
    };
    return part;
}
