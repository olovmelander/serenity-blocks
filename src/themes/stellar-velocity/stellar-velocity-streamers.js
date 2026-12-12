/**
 * Stellar Velocity — ejecta leaving the star and the hoops.
 *
 * One instanced strip. Each trajectory is a spiral inclined to the image plane,
 * with an optional arch (material that falls back into the star). Units are
 * screen heights about the projected sun. Heads advance analytically, tails
 * taper behind them. There is no per-frame particle simulation or buffer upload.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, clamp, cos, exp, float, length, max, min, mix, positionGeometry,
    sin, smoothstep, step, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    AFTERBURN, B2B_GOLD, CROWN_FIRE, DRIVEFIRE, EMBER, TAU, mulberry32, svFxMaterial, svPart,
} from './stellar-velocity-tsl.js';

const STRIDE = 16;
const AQUA = [0.09, 0.91, 1.0];
const ROSE = [1.0, 0.11, 0.44];
const HONEY = [1.0, 0.39, 0.055];

export function createStreamers(u, detail) {
    const capacity = detail ? 192 : 112;
    const segments = detail ? 32 : 20;
    const geometry = new THREE.InstancedBufferGeometry();
    const positions = [];
    const index = [];
    for (let i = 0; i <= segments; i++) {
        const a = i * 2;
        positions.push(i / segments, -1, 0, i / segments, 1, 0);
        if (i < segments) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(STRIDE * capacity), STRIDE);
    data.setUsage(THREE.DynamicDrawUsage);
    const row = (name, offset) => {
        geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(data, 4, offset));
        return attribute(name, 'vec4');
    };
    const path = row('svOrbit', 0);
    const clock = row('svLife', 4);
    const ink = row('svFire', 8);
    const tilt = row('svTilt', 12);

    const age = u.time.sub(clock.x).div(max(clock.y, 0.01));
    const s = positionGeometry.x;
    const progress = age.sub(float(1).sub(s).mul(clock.z));
    const t = clamp(progress, 0, 1);
    const angle = path.z.add(path.w.mul(t));
    const axis = vec2(cos(angle), sin(angle));
    const radius = mix(path.x, path.y, t).add(sin(t.mul(Math.PI)).mul(clock.w));
    // The exact tangent keeps the ribbon smooth at the top of an arch.
    const slope = path.y.sub(path.x).add(cos(t.mul(Math.PI)).mul(clock.w).mul(Math.PI));
    const tangent = axis.mul(slope).add(vec2(axis.y.negate(), axis.x).mul(radius.mul(path.w)));
    const project = (v) => tilt.xy.mul(v.x).add(vec2(tilt.y.negate(), tilt.x).mul(v.y.mul(tilt.z)));
    const dir = project(tangent);
    const normal = vec2(dir.y.negate(), dir.x).div(max(length(dir), 1e-5));
    const alive = step(0, age).mul(step(age, 1.0)).mul(step(0.001, clock.y));
    const motion = u.drift.w.mul(0.6).add(0.4);
    const scale = min(1.0, u.viewport.x.div(u.viewport.y).mul(1.22)).mul(motion);
    const tip = smoothstep(0.87, 0.995, s);
    const halfWidth = max(ink.w.mul(0.001).mul(scale), float(0.64).div(u.viewport.y))
        .mul(tip.mul(1.05).add(1.0)).mul(alive);
    const local = project(axis).mul(radius.mul(scale)).add(normal.mul(halfWidth.mul(positionGeometry.y).mul(4)));
    const uv = u.sunUv.mul(2).sub(1).mul(vec2(1, -1));
    const material = svFxMaterial('StellarVelocityStreamers');
    material.vertexNode = vec4(uv.add(local.mul(2).mul(vec2(u.viewport.y.div(u.viewport.x), 1))), 0.5, 1);

    const envelope = smoothstep(0, 0.065, progress).mul(float(1).sub(smoothstep(0.74, 1, age)));
    const light = varying(ink.rgb.mul(envelope).mul(alive).mul(u.breath).mul(motion)
        .mul(tilt.w), 'svStreamLight');
    const st = varying(positionGeometry.xy, 'svStreamUv');
    const along = clamp(st.x, 0, 1);
    const y = st.y.mul(4);
    const line = exp(y.mul(y).mul(-1.6)).add(exp(y.abs().mul(-0.88)).mul(0.36));
    const jewel = smoothstep(0.88, 0.99, along);
    const hot = mix(light, vec3(max(light.r, max(light.g, light.b))), jewel.mul(0.78));
    const taper = along.mul(along).mul(jewel.mul(2.1).add(0.85)).mul(float(1).sub(smoothstep(0.96, 1.0, along)));
    material.colorNode = vec4(hot.mul(line).mul(taper), 0);
    const part = svPart(material.name, geometry, material, 26);

    // Recycle oldest first. Upload on a launch only. A single degenerate strip at
    // rest lets the first frame compile the material before gameplay begins.
    let cursor = 0;
    let end = -Infinity;
    let serial = 0;
    const emit = (start, rgb, {
        from = 0.02, to = 0.5, turn = 0, sweep = 0, arch = 0, tiltAngle = 0, flatten = 1,
        life = 0.85, tail = 0.14, width = 1.15, power = 1,
    }) => {
        const offset = (cursor % capacity) * STRIDE;
        cursor++;
        data.array.set([
            from, to, turn, sweep, start, life, tail, arch,
            rgb[0], rgb[1], rgb[2], width, Math.cos(tiltAngle), Math.sin(tiltAngle), flatten, power,
        ], offset);
        end = Math.max(end, start + life);
    };
    part.reset = () => {
        part.count = 0;
        cursor = 0;
        serial = 0;
        end = -Infinity;
        data.array.fill(0);
        data.needsUpdate = true;
        geometry.instanceCount = 1;
    };
    part.update = (time) => {
        if (time > end) cursor = 0;
        part.count = Math.min(capacity, cursor);
        geometry.instanceCount = Math.max(1, part.count);
    };
    part.launch = (kind, time, rgb = DRIVEFIRE, amount = 1) => {
        const rand = mulberry32(0x5ca7 + serial++ * 719);
        const phase = rand() * TAU;
        const sign = rand() < 0.5 ? 1 : -1;
        const count = (n) => Math.ceil(n * (detail ? 1 : 0.58));
        const spray = (n, opts) => {
            const total = count(n);
            for (let i = 0; i < total; i++) {
                const f = i / total;
                const { delay = 0, color = rgb, ...params } = opts(i, f);
                emit(time + delay, color, params);
            }
        };
        switch (kind) {
        case 'drop':
            // Hot fragments driven radially off the newly opened hoop.
            spray(32, (i, f) => ({
                from: amount,
                to: amount + 0.13 + rand() * 0.48,
                turn: phase + f * TAU,
                sweep: (rand() - 0.5) * 0.18,
                tail: 0.05 + rand() * 0.14,
                life: 0.4 + rand() * 0.41,
                width: 0.6 + rand() * 1.2,
                power: i % 4 ? 1.2 : 2.8,
            }));
            break;
        case 'clear':
            // One prominence falls back into the star, two meet across it,
            // three bloom together. Fine outliers break free of the loops.
            for (let arm = 0; arm < amount; arm++) {
                const a = (arm * TAU) / amount + phase;
                const tint = [CROWN_FIRE, AQUA, ROSE][arm];
                spray(10, (i) => ({
                    color: tint,
                    turn: a + (rand() - 0.5) * 0.21,
                    sweep: sign * (1.7 + rand() * 0.4),
                    arch: 0.17 + amount * 0.025 + rand() * 0.055,
                    to: i < 6 ? 0.02 : 0.27,
                    life: 1.05 + rand() * 0.26,
                    delay: arm * 0.065 + rand() * 0.08,
                    width: i === 0 ? 2.9 : 0.86,
                    power: i === 0 ? 2.3 : 1.1,
                    tail: i < 4 ? 0.58 : 0.095,
                }));
            }
            break;
        case 'spin':
            // A tight eddy for a spin without a clear.
            spray(17, (i, f) => ({
                from: 0.24 + rand() * 0.12,
                to: 0.025,
                turn: phase + f * TAU,
                sweep: amount * 3.8,
                tail: 0.19,
                life: 1 + rand() * 0.38,
                width: 0.9,
            }));
            break;
        case 'cascade':
            // A succession of blue fans, alternating sides with each wave.
            spray(12 + 4 * amount, (i, f) => ({
                color: i % 3 ? AFTERBURN : AQUA,
                turn: phase + f * 1.7 + (i % 2) * Math.PI,
                sweep: sign * (0.32 + f * 0.28),
                to: 0.5 + rand() * 0.56,
                delay: f * 0.38,
                life: 0.87 + rand() * 0.25,
                tail: 0.28,
                width: 1.3 + rand() * 1.3,
                power: 2.05,
            }));
            break;
        case 'gear':
            // Radiating speed lines take on the colours of the starbow.
            spray(14 + amount * 3, (i, f) => ({
                color: [AFTERBURN, AQUA, rgb, ROSE][i % 4],
                from: 0.06,
                to: 0.6 + rand() * 1.2,
                turn: TAU * f + phase,
                life: 0.55 + rand() * 0.42,
                tail: 0.22,
                width: 0.65 + rand(),
            }));
            break;
        case 'binary':
            // The second clear sends two golden suns down inclined orbits.
            for (const side of [-1, 1]) {
                spray(9, (i) => ({
                    color: i === 0 ? B2B_GOLD : HONEY,
                    turn: phase + side * 1.57 + rand() * 0.08,
                    sweep: sign * 7.4,
                    from: 0.15,
                    to: 0.4 + i * 0.009,
                    flatten: 0.56,
                    tiltAngle: side * 0.56,
                    life: 2.08 + i * 0.07,
                    tail: i < 2 ? 0.46 : 0.14,
                    width: i === 0 ? 3.5 : 0.95,
                    power: i === 0 ? 3 : 1,
                }));
            }
            break;
        case 'level':
            // The colour change travels from the deep field right past the eye.
            spray(74, (i, f) => ({
                color: i % 4 ? rgb : DRIVEFIRE,
                from: 0.04,
                to: 0.6 + rand() * 1.2,
                turn: phase + 2.4 * i,
                delay: f * 2.6,
                sweep: sign * (0.5 + rand() * 0.22),
                life: 1.45,
                tail: 0.18 + rand() * 0.16,
                width: rand() * 2.1 + 1.7,
                power: 2.15,
            }));
            break;
        case 'crown':
            // A pair of swept wings emerge in the wake of a perfect jump.
            for (const side of [-1, 1]) {
                spray(36, (i, f) => ({
                    color: i % 3 ? HONEY : CROWN_FIRE,
                    from: 0.033 + rand() * 0.07,
                    to: 0.56 + f * 0.72,
                    turn: side * (0.12 + f * 1.24),
                    sweep: side * (1.48 + f * 1.3),
                    arch: 0.07 + rand() * 0.08,
                    tiltAngle: sign * 0.21,
                    flatten: 0.82,
                    delay: f * 0.69,
                    life: 2.3 + rand() * 0.22,
                    width: i % 5 ? 1.65 : 3.2,
                    tail: i % 4 ? 0.47 : 0.14,
                    power: i % 3 ? 1.9 : 3.25,
                }));
            }
            break;
        case 'arrival':
        case 'restart':
        case 'collapse':
            spray(kind === 'arrival' ? 63 : 36, (i, f) => {
                const inward = kind === 'collapse';
                const reach = 0.33 + rand() * 0.74;
                return {
                    color: inward ? EMBER.accent : [AQUA, rgb][i % 2],
                    from: inward ? reach : 0.025,
                    to: inward ? 0 : reach,
                    turn: phase + TAU * f,
                    sweep: inward ? sign * 2.6 : 0.04,
                    delay: rand() * 0.35,
                    life: inward ? 2.6 : 0.78 + rand() * 0.68,
                    tail: inward ? 0.12 : 0.2,
                    width: 0.7 + rand() * 1.6,
                    power: inward ? 0.78 : 1.7,
                };
            });
            break;
        default: return;
        }
        data.needsUpdate = true;
    };
    part.reset();
    return part;
}
