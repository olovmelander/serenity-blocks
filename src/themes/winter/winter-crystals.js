/**
 * Winter — ice growing out from the playfield. A frond, a radial crystal
 * and the frost that creeps in when a game ends all use the same tapered
 * strokes. Each has its own clock, so a second clear can overlap the first.
 * Only the endpoints are laid out on the CPU. The tip grows and fades on
 * the GPU. Coordinates are fractions of the frame with Y increasing down.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, exp, float, length, max, positionGeometry,
    smoothstep, step, uv, varying, vec2, vec4,
} from 'three/tsl';
import {
    mulberry32, TAU, wFxMaterial, wPart, wQuadGeometry, wSq,
} from './winter-tsl.js';

const ICE = [0.34, 0.79, 1.0];
const OPAL = [0.85, 0.47, 1.0];
const GOLD = [1.0, 0.68, 0.27];

export function createCrystals(u, rich) {
    // At most two full flowers, 6 arms with 7 side branches and forks each,
    // plus the clear under them. Lower tiers omit the smallest forks.
    const count = rich ? 768 : 384;
    const points = new Float32Array(count * 4);
    const times = new Float32Array(count * 4).fill(1);
    const colors = new Float32Array(count * 4);
    const geometry = wQuadGeometry(count, {
        aEnds: [points, 4], aGrowth: [times, 4], aFrost: [colors, 4],
    });
    const ends = attribute('aEnds', 'vec4');
    const growth = attribute('aGrowth', 'vec4');
    const frost = attribute('aFrost', 'vec4');
    const material = wFxMaterial('WinterIceFlowers', { depthTest: false });
    const age = u.time.sub(growth.x);
    const grown = clamp(age.mul(growth.y), 0.0, 1.0);
    const opacity = step(0.0, age).mul(float(1).sub(smoothstep(growth.z.mul(0.25), growth.z, age)));
    const from = ends.xy.mul(u.viewport);
    const delta = ends.zw.sub(ends.xy).mul(u.viewport);
    const normal = vec2(delta.y.negate(), delta.x).div(max(length(delta), 0.01));
    const radius = max(1.7, growth.w.mul(u.viewport.y).div(720.0));
    const across = normal.mul(positionGeometry.y.mul(2.0)).mul(radius);
    const px = from.add(delta.mul(positionGeometry.x.add(0.5).mul(grown))).add(across);
    const live = step(0.001, opacity.mul(frost.w));
    material.vertexNode = vec4(px.div(u.viewport).mul(vec2(2, -2)).add(vec2(-1, 1)).mul(live), 0, 1);
    const vTint = varying(vec4(frost.rgb.mul(frost.w).mul(opacity), grown), 'wCrystal');
    material.colorNode = Fn(() => {
        const pos = clamp(uv(), 0.0, 1.0);
        const d = abs(pos.y.sub(0.5)).mul(2.0);
        const core = exp(wSq(d).mul(-19.0));
        const ice = core.add(exp(wSq(d).mul(-3.1)).mul(0.23));
        const tip = smoothstep(0.58, 1.0, pos.x).mul(float(1).sub(vTint.w)).mul(2.5);
        const taper = float(1).sub(pos.x.mul(0.53)).add(tip);
        return vec4(vTint.rgb.mul(ice).mul(taper).mul(u.breath), 0.0);
    })();
    const part = wPart('WinterIceFlowers', geometry, material, 56);
    const buffers = ['aEnds', 'aGrowth', 'aFrost'].map((key) => geometry.getAttribute(key));
    buffers.forEach((buffer) => buffer.setUsage(THREE.DynamicDrawUsage));
    let cursor = 0;
    let seed = 0;
    let lastMelt = -Infinity;
    // Keep an idle instance for prewarming. A new pattern uploads only the
    // arrays already owned by this mesh, never another geometry or material.
    const upload = () => {
        geometry.instanceCount = Math.max(1, Math.min(cursor, count));
        buffers.forEach((buffer) => { buffer.needsUpdate = true; });
    };
    // Retire the entire batch together. Keep one invisible quad ready.
    part.update = (time) => {
        if (cursor && time >= lastMelt) {
            cursor = 0;
            geometry.instanceCount = 1;
        }
    };
    part.reset = () => {
        lastMelt = -Infinity;
        cursor = 0;
        seed = 0;
        colors.fill(0);
        upload();
    };
    part.reset();

    /** Draw a trunk and alternating pairs of smaller needles, each born
     * only once the trunk reaches it. All lengths are in frame heights. */
    function frond(x, y, angle, reach, at, {
        speed, life, rgb, strength, pairs, rand, aspect,
    }) {
        const dx = Math.cos(angle) / aspect;
        const dy = Math.sin(angle);
        const travel = reach / speed;
        function line(ax, ay, bx, by, time, duration, width, gain) {
            const off = (cursor % count) * 4;
            cursor += 1;
            lastMelt = Math.max(lastMelt, time + life);
            points[off] = ax;
            points[off + 1] = ay;
            points[off + 2] = bx;
            points[off + 3] = by;
            times[off] = time;
            times[off + 1] = 1 / Math.max(0.04, duration);
            times[off + 2] = life;
            times[off + 3] = width;
            colors[off] = rgb[0];
            colors[off + 1] = rgb[1];
            colors[off + 2] = rgb[2];
            colors[off + 3] = strength * gain;
        }
        line(x, y, x + dx * reach, y + dy * reach, at, travel, 4.8, 1.3);
        for (let k = 0; k < pairs; k++) {
            const f = (k + 1) / (pairs + 1);
            const a = x + dx * reach * f;
            const b = y + dy * reach * f;
            const delay = at + f * travel;
            const size = reach * (0.32 - 0.15 * f) * (0.65 + 0.55 * rand());
            for (let side = -1; side <= 1; side += 2) {
                const ray = angle + side * (0.76 + 0.21 * rand());
                const sx = (Math.cos(ray) * size) / aspect;
                const sy = Math.sin(ray) * size;
                line(a, b, a + sx, b + sy, delay, size / speed, 3.2, 0.84);
                if (rich && k % 2 === 0 && size > 0.017) {
                    const off = size * 0.38;
                    const ox = a + sx * 0.5;
                    const oy = b + sy * 0.5;
                    const bud = delay + (size * 0.5) / speed;
                    line(ox, oy, ox + dx * off, oy + dy * off, bud, off / speed, 2.3, 0.71);
                }
            }
        }
    }

    part.play = (kind, {
        at, card, aspect, row = 0.85, color = ICE, side = 1, lines = 1, depth = 1, reduced = false, flash = 1,
    }) => {
        if (!card || !(aspect > 0)) return;
        const rand = mulberry32(0x61ce + seed * 239);
        seed += 1;
        const gain = (reduced ? 0.48 : 1) * (0.36 + 0.64 * flash);
        for (let sign = -1; sign <= 1; sign += 2) {
            const edge = sign < 0 ? card.x0 : card.x1;
            const space = Math.max(0, sign < 0 ? edge : 1 - edge);
            const room = Math.min(1, (space * aspect) / 0.46);
            if (room < 0.07) continue;
            const tilt = sign < 0 ? Math.PI : 0;
            const point = (fraction) => edge + sign * space * fraction;
            if (kind === 'perfect') {
                // Both banks open like ice flowers. The little satellite arms
                // grow last, between the first six, in the opposite colour.
                const size = Math.min(0.164, space * aspect * 0.37);
                const phase = rand() * TAU;
                for (let k = 0; k < 12; k++) {
                    const short = k % 2 === 1;
                    const cool = short === (sign < 0);
                    const angle = phase + k * (TAU / 12);
                    const start = at + (short ? 0.63 : 0.19);
                    frond(point(0.53), 0.555, angle, size * (short ? 0.56 : 1), start, {
                        speed: 0.23,
                        life: 2.75,
                        rgb: cool ? ICE : OPAL,
                        strength: gain * (short ? 0.86 : 1.52),
                        pairs: short ? 3 : 7,
                        rand,
                        aspect,
                    });
                }
            } else if (kind === 'over') {
                for (let k = 0; k < 5; k++) {
                    const angle = tilt + Math.PI + sign * (0.1 + k * 0.34);
                    const reach = room * (0.14 + 0.15 * rand());
                    frond(point(1), 1.01, angle, reach, at + k * 0.38, {
                        speed: 0.074, life: 9.5, rgb: ICE, strength: gain * 0.49, pairs: 8, rand, aspect,
                    });
                }
            } else if (kind === 'drop' && sign === side) {
                for (let k = 0; k < 4; k++) {
                    const angle = tilt - sign * (0.06 + k * 0.35);
                    const reach = room * (0.095 + 0.065 * rand());
                    frond(point(0.015), Math.min(0.93, row + 0.05), angle, reach, at + k * 0.023, {
                        speed: 0.87, life: 0.67, rgb: color, strength: gain, pairs: 3, rand, aspect,
                    });
                }
            } else if (kind === 'clear') {
                const n = Math.min(lines, 3);
                const rising = row > 0.5 ? -1 : 1;
                for (let k = 0; k < n; k++) {
                    const angle = tilt + sign * rising * (k * 0.38 + 0.08 + rand() * 0.12);
                    const reach = room * (0.11 + 0.042 * lines + 0.025 * rand());
                    frond(point(0.015), row, angle, reach, at + 0.044 * k, {
                        speed: 0.82,
                        life: 0.77 + lines * 0.095,
                        rgb: k === 1 ? OPAL : ICE,
                        strength: gain * 0.89,
                        pairs: 5,
                        rand,
                        aspect,
                    });
                }
                // Follow-up waves climb the frame in a sequence of gold stars.
                for (let i = 0; i < Math.min(4, depth - 1); i++) {
                    const x = point(0.29 + 0.11 * i);
                    for (let j = 0; j < 6; j++) {
                        const angle = j * (TAU / 6) + i * 0.21;
                        frond(x, 0.69 - 0.11 * i, angle, 0.044 * room, at + i * 0.14, {
                            speed: 0.24, life: 1.12, rgb: GOLD, strength: gain * 1.38, pairs: 1, rand, aspect,
                        });
                    }
                }
            }
        }
        upload();
    };
    return part;
}
