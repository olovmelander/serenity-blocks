/**
 * The valley's star trails. Each instance is a pin of light or a tapered
 * filament between two stars. One bounded draw, parked when the sky is still.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, dot, exp, float, mix, smoothstep, uv, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';

const SILVER = [0.64, 0.83, 1.0];
const LILAC = [0.68, 0.49, 1.0];
const GOLD = [1.0, 0.6, 0.22];
const ICE = [0.26, 0.76, 1.0];
const TAU = 2 * Math.PI;
const saturate = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => saturate(x) ** 2 * (3 - 2 * saturate(x));
const LIFE = {
    howl: 6,
    perfect: 6.8,
    level: 4,
    b2b: 3.6,
    over: 7,
    triple: 3.2,
    twist: 2.8,
    combo: 2.6,
    crash: 1.8,
    double: 2.4,
    clear: 1.8,
    drop: 1.1,
    lock: 0.84,
};
// A seated singer. The outer line rises from the toes through the brisket to the
// open muzzle. The three inner chords pick out the cheek, shoulder and folded leg.
const SINGER = [
    [-0.46, -0.8], [-0.33, -0.74], [-0.31, -0.29], [-0.51, 0.06],
    [-0.53, 0.43], [-0.79, 0.69], [-0.61, 0.6], [-0.76, 0.8],
    [-0.47, 0.67], [-0.23, 0.69], [0.04, 0.84], [-0.02, 0.52],
    [0.16, 0.26], [0.27, -0.12], [0.57, -0.54], [0.57, -0.7],
    [0.91, -0.68], [1.1, -0.77], [0.41, -0.81], [0.02, -0.8], [0.22, -0.66],
    [0.09, -0.51], [0.27, -0.12], [-0.13, -0.26], [-0.19, -0.78], [-0.46, -0.8],
];
const CHORDS = [[3, 12], [3, 23], [12, 23], [4, 9], [9, 12], [15, 20], [15, 21]];

export function createWolfhourStarlight(quality, nightLight) {
    const lean = quality === 'Minimal' || quality === 'Low';
    const capacity = lean ? 240 : 720;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const lights = new THREE.InstancedBufferAttribute(new Float32Array(4 * capacity), 4);
    lights.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('starLight', lights);
    const material = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour • stars and filaments',
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const data = attribute('starLight', 'vec4');
    const p = uv().sub(0.5).mul(2);
    const radius = dot(p, p);
    const spoke = exp(p.x.mul(p.y).abs().mul(-64)).mul(float(1).sub(smoothstep(0, 1, radius)));
    const star = exp(radius.mul(-98)).add(exp(radius.mul(-9)).mul(0.16)).add(spoke.mul(0.25));
    const thread = exp(p.y.pow2().mul(-15)).mul(float(1).sub(smoothstep(0.82, 1, p.x.abs())));
    material.outputNode = vec4(data.rgb.mul(nightLight.uGlow).mul(mix(star, thread, data.w)), 0);
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = 'Wolfhour • winter constellations';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.count = 0;
    const matrix = new THREE.Matrix4();
    const events = Object.entries(LIFE).map(([name, life]) => ({
        name, life, start: -Infinity, end: -Infinity, x: 0, y: 0, strength: 1, seed: 0,
    }));
    const byName = new Map(events.map((item) => [item.name, item]));
    const hit = (name, time, x = 0, y = 0, strength = 1) => {
        const e = byName.get(name);
        if (!e || !Number.isFinite(time)) return;
        // Don't replace a visible path with the next one in a fast run.
        if (time < e.end) {
            if (name === 'howl') e.end = Math.max(e.end, time + e.life);
            return;
        }
        e.start = time;
        e.end = time + e.life;
        e.strength = Math.min(2, Math.max(0.25, strength));
        e.seed = Math.sin(time * 10.77);
        e.x = Number.isFinite(x) ? x : 0;
        e.y = Number.isFinite(y) ? y : 0;
    };
    let n = 0;
    let rim = 0;
    let gain = 1;
    const light = (x, y, width, height, angle, hue, energy, line = 0, z = -320) => {
        if (n >= capacity || energy < 0.002) return;
        const alpha = gain * energy * ease((Math.abs(x) - rim * 0.72) / (rim * 0.28));
        if (!(alpha > 0.001)) return;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        matrix.set(width * c, -height * s, 0, x, width * s, height * c, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
        mesh.setMatrixAt(n, matrix);
        lights.setXYZW(n, hue[0] * alpha, hue[1] * alpha, hue[2] * alpha, line);
        n++;
    };
    const pin = (x, y, size, hue, power, z) => light(x, y, size, size, 0, hue, power, 0, z);
    const join = (x, y, a, b, hue, alpha, width = 4, z = -320) => {
        light(
            (x + a) / 2,
            (y + b) / 2,
            Math.hypot(a - x, b - y) * 1.1,
            width,
            Math.atan2(b - y, a - x),
            hue,
            alpha,
            1,
            z,
        );
    };
    const draw = (e, t, half, moon, motion) => {
        const { name, seed } = e;
        const age = t - e.start;
        const u = motion < 0.5 ? 0.43 : saturate(age / e.life);
        const fade = ease(age / Math.min(0.65, e.life * 0.23)) * ease((e.end - t) / (e.life * 0.48));
        const side = Math.sign(e.x || seed) || 1;
        const board = Math.min(half * 0.8, 226);
        const space = half - board;
        const y0 = Math.min(190, Math.max(-255, e.y));
        // Locks near the top of the right side otherwise land under the score.
        const x0 = (board + space * (side > 0 && y0 > -135 ? 0.47 : 0.16)) * side;
        const density = lean ? 0.54 : 1;
        if (name === 'howl') {
            const size = Math.min(75, half * 0.2);
            const cx = half * 0.49;
            const cy = 399 + size * (u - 0.5) * 0.13;
            const trace = motion < 0.5 ? 1 : saturate(age / 1.5);
            const chosen = Math.floor(Math.abs(seed) * 4);
            for (let i = 0; i < SINGER.length; i++) {
                const f = fade * ease((trace - (i / SINGER.length) * 0.78) * 6);
                const x = cx + SINGER[i][0] * size;
                const y = cy + SINGER[i][1] * size;
                const main = (i + chosen) % 4 === 0;
                pin(x, y, main ? 28 : 15, i === 9 ? GOLD : SILVER, (main ? 2.7 : 1.8) * f, -2100);
                if (i > 0) {
                    join(
                        x,
                        y,
                        cx + SINGER[i - 1][0] * size,
                        cy + SINGER[i - 1][1] * size,
                        SILVER,
                        f * 0.58,
                        4.3,
                        -2110,
                    );
                }
            }
            for (const [a, b] of CHORDS) {
                join(
                    cx + SINGER[a][0] * size,
                    cy + SINGER[a][1] * size,
                    cx + SINGER[b][0] * size,
                    cy + SINGER[b][1] * size,
                    ICE,
                    fade * trace * 0.25,
                    4,
                    -2110,
                );
            }
            // The chorus carries frost from both ridges up into the stars.
            for (const dir of [-1, 1]) {
                for (let i = 0; i < 80 * density; i++) {
                    const f = (i * 0.618 + u * 1.05) % 1;
                    const x = half * dir * (0.77 - 0.34 * f + 0.058 * Math.sin(i * 11 + f * 10));
                    const y = -129 + 392 * f + 50 * Math.cos(i * 2.3);
                    pin(x, y, 6 + 13 * (i % 7 === 0), SILVER, fade * Math.sin(f * Math.PI) * 1.6);
                }
            }
        } else if (name === 'perfect' || name === 'level') {
            // A perfect clear forms an ice crown, a level sends long stars out of orbit.
            const crown = name === 'perfect';
            const count = Math.floor((crown ? 66 : 31) * density);
            for (let i = 0; i < count; i++) {
                const a = (i * TAU) / count + seed + u * (crown ? 0.24 : 0.65);
                // Leave breathing room above the disc even at its zenith.
                const upward = Math.max(0, Math.sin(a)) ** 4;
                const reach = (crown ? 13 + 82 * Math.cos(6 * a - u * 1.44) ** 8 : 68)
                    * fade * (crown ? 1 - 0.9 * upward : 1);
                const radius0 = moon.scale.x * 126 + (crown ? (16 + 32 * u) * (1 - 0.91 * upward) : 24 + 510 * ((u + i * 0.37) % 1));
                const available = 138 / Math.max(0.01, Math.sin(a)) - radius0;
                const length = crown ? Math.min(reach, Math.max(0, available)) : reach;
                const x = moon.position.x + Math.cos(a) * radius0;
                const y = moon.position.y + Math.sin(a) * radius0;
                const h = i % 3 === 0 ? GOLD : SILVER;
                const dx = Math.cos(a + (crown ? 0 : 1.3)) * length;
                const dy = Math.sin(a + (crown ? 0 : 1.3)) * length;
                join(x, y, x + dx, y + dy, h, fade * 0.75, crown ? 6.4 : 3.5, -2070);
                pin(x + dx, y + dy, crown ? 19 : 23, h, fade * 2.2, -2070);
            }
        } else if (name === 'lock' || name === 'drop' || name === 'crash') {
            const crash = name === 'crash';
            const drop = name === 'drop';
            const debris = { lock: 11, drop: 22, crash: 53 };
            const speed = { lock: 58, drop: 123, crash: 250 };
            const count = Math.ceil(debris[name] * density);
            for (let i = 0; i < count; i++) {
                const angle = i * 2.399 + seed;
                const v = (0.6 + Math.sin(i * 31) * 0.38) * speed[name];
                const x = (crash ? e.x : x0) + (crash ? Math.cos(angle) : side * (0.25 + 0.75 * Math.abs(Math.cos(angle)))) * v * u;
                const y = (crash ? e.y : y0) + v * (Math.sin(angle) * u + (drop ? 1.7 : 0.48) * u - 1.35 * u ** 2);
                const hue = crash || (drop && i % 3 === 0) ? GOLD : ICE;
                pin(x, y, crash ? 22 : 12, hue, fade * 1.5);
                if (drop || crash) {
                    join(
                        x,
                        y,
                        x - Math.cos(angle) * v * 0.08,
                        y - (1 - 2 * u) * 24,
                        hue,
                        fade * 0.47,
                        3.6,
                    );
                }
            }
        } else if (name === 'over') {
            for (let i = 0; i < 54 * density; i++) {
                const x = (board + (0.48 + 0.42 * Math.sin(i * 17)) * space) * (i % 2 ? 1 : -1);
                const y = 420 - ((i * 0.723 + u) % 1) * 850;
                pin(x, y, 25, i % 7 ? SILVER : GOLD, fade * 0.56);
            }
        } else {
            const twist = name === 'twist';
            const double = name === 'double' || name === 'b2b';
            const arms = {
                clear: 1, double: 2, b2b: 2, triple: 3, twist: 3, combo: 2,
            }[name];
            const knots = Math.ceil(32 * density);
            for (let a = 0; a < arms; a++) {
                let px;
                let py;
                const dir = double ? 1 - 2 * a : side;
                const hue = name === 'b2b' || name === 'combo' ? GOLD : [SILVER, ICE, LILAC][a];
                for (let j = 0; j <= knots; j++) {
                    const v = j / knots;
                    const f = u * 1.34 - (1 - v) * 0.46;
                    const arc = Math.sin(Math.PI * f);
                    let x = dir * (board + space * (0.04 + 0.81 * f));
                    let y = y0 + 108 * arc + 58 * f;
                    if (twist) {
                        const angle = f * 13 + (a * TAU) / 3;
                        x = dir * (board + space * 0.28 + Math.min(90, space * 0.21) * Math.cos(angle) * f);
                        y = -297 + 455 * f + 24 * Math.sin(angle);
                    } else if (name === 'triple') {
                        x = dir * (board + space * (0.06 + (0.34 + a * 0.22) * f));
                        y = -200 + (605 - a * 130) * f + 75 * arc;
                    } else if (name === 'b2b') {
                        y = -140 + 370 * f + 88 * Math.sin(f * TAU);
                    } else if (name === 'combo') {
                        x = dir * (board + space * (0.78 - f * 0.47) + 32 * Math.sin(16 * f + a * Math.PI));
                        y = 415 - f * 600 + 21 * Math.cos(16 * f + a * Math.PI);
                    }
                    const glow = fade * v * ease(f * 9) * ease((1 - f) * 7) * e.strength;
                    if (j) join(px, py, x, y, hue, glow * 0.72, 4 + v * 4);
                    if (j % 3 === 0) pin(x, y + seed * Math.sin(j) * 12, 12, hue, glow);
                    if (j === knots) pin(x, y, 34, hue, glow * 3);
                    px = x;
                    py = y;
                }
            }
        }
    };
    return {
        mesh,
        hit,
        update(t, halfWidth, moon, motion = 1) {
            n = 0;
            rim = Math.min(halfWidth * 0.45, 205);
            gain = flashScale() * (motion < 0.5 ? 0.42 : 1);
            for (const e of events) if (t >= e.start && t < e.end) draw(e, t, halfWidth, moon, motion);
            mesh.count = n;
            if (n) {
                mesh.instanceMatrix.needsUpdate = true;
                lights.needsUpdate = true;
            }
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
            mesh.dispose();
        },
    };
}
