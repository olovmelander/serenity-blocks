/**
 * Light trails drawn in the air beyond the well. Each stroke is a cubic Bézier
 * with a moving head and a tapered, sparkling wake. The CPU writes four points
 * once per stroke. One instanced draw handles every active event.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, dot, exp, float, max, mix, positionGeometry, sin,
    smoothstep, step, uniform, uv, varying, vec2, vec4,
} from 'three/tsl';
import { hpFxMaterial, hpPart } from './himalayan-peak-tsl.js';
import { cardUnion } from './himalayan-peak-composition.js';

const ICE = [0.31, 0.79, 1.0];
const LILAC = [0.78, 0.48, 1.0];
const ROSE = [1.0, 0.32, 0.22];
const GOLD = [1.0, 0.64, 0.19];
const SILK = [1.0, 0.89, 0.64];
const DYES = [ICE, SILK, ROSE, [0.24, 1, 0.58], GOLD];

export function createTrails(u, lean) {
    const capacity = lean ? 36 : 64;
    const strip = new THREE.PlaneGeometry(1, 1, lean ? 24 : 44, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(strip.index);
    geometry.setAttribute('position', strip.getAttribute('position'));
    geometry.setAttribute('uv', strip.getAttribute('uv'));
    const channel = (name) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        a.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, a);
        return a;
    };
    const start = channel('aStart');
    const end = channel('aEnd');
    const colour = channel('aLight');
    const timing = channel('aStroke');
    const a = attribute('aStart', 'vec4');
    const b = attribute('aEnd', 'vec4');
    const c = attribute('aLight', 'vec4');
    const clock = attribute('aStroke', 'vec4');
    const card = uniform(new THREE.Vector4());
    const hud = uniform(new THREE.Vector4());
    const scale = uniform(1);
    const material = hpFxMaterial('HimalayanPeakTrails', { depthTest: false });
    const t = positionGeometry.x.add(0.5);
    const p0 = mix(a.xy, a.zw, t);
    const p1 = mix(a.zw, b.xy, t);
    const p2 = mix(b.xy, b.zw, t);
    const left = mix(p0, p1, t);
    const right = mix(p1, p2, t);
    const centre = mix(left, right, t);
    const aspect = u.viewport.x.div(max(1, u.viewport.y));
    const tangent = right.sub(left).mul(vec2(aspect, 1));
    const normal = vec2(tangent.y.negate(), tangent.x).div(max(dot(tangent, tangent), 1e-10).sqrt());
    const age = u.time.sub(clock.x).mul(clock.y);
    const live = step(0, age).mul(step(age, 1)).mul(step(0.001, clock.y));
    const width = c.w.mul(positionGeometry.y).mul(sin(t.mul(Math.PI)).mul(0.6).add(0.4));
    const point = centre.add(normal.mul(vec2(float(1).div(aspect), 1)).mul(width));
    material.vertexNode = vec4(point.mul(vec2(2, -2)).add(vec2(-1, 1)).mul(live), 0, 1);
    const at = varying(point, 'hpStrokePosition');
    const phase = varying(vec4(age, clock.z, clock.w, live), 'hpStrokeTime');
    const light = varying(c.xyz, 'hpStrokeTint');
    material.colorNode = Fn(() => {
        const s = uv().x;
        const x = abs(uv().y.sub(0.5)).mul(2);
        const d = phase.x.sub(s.mul(phase.y)).toVar();
        const gate = smoothstep(-0.04, 0.018, d).mul(smoothstep(1, 0.5, phase.x))
            .mul(smoothstep(0, 0.055, s)).mul(smoothstep(1, 0.89, s));
        const silk = exp(x.mul(-12)).add(exp(x.mul(x).mul(-5)).mul(0.15));
        const beads = smoothstep(0.92, 1, sin(s.mul(103).sub(phase.x.mul(11))));
        const head = exp(d.mul(d).mul(-490)).mul(1.7);
        const lit = silk.mul(head.add(beads.mul(0.38)).add(0.78)).mul(exp(max(d, 0).mul(-3.4)));
        const outside = (rect) => {
            const delta = max(rect.xy.sub(at), at.sub(rect.zw));
            return smoothstep(0.001, 0.021, max(delta.x, delta.y));
        };
        return vec4(light.mul(lit.mul(gate).mul(phase.z).mul(phase.w))
            .mul(outside(card)).mul(outside(hud)).mul(scale), 0);
    })();

    const part = hpPart('HimalayanPeakTrails', geometry, material, 61);
    let cursor = 0;
    const nextSlot = () => {
        const index = cursor;
        cursor = (cursor + 1) % capacity;
        return index;
    };
    part.reset = () => {
        cursor = 0;
        timing.array.fill(0);
        timing.needsUpdate = true;
        geometry.instanceCount = 0;
    };
    part.reset();
    const setRect = (target, rect) => {
        if (rect) target.value.set(rect.x0, rect.y0, rect.x1, rect.y1);
        else target.value.set(-2, -2, -1, -1);
    };
    part.layout = (layout) => {
        setRect(card, cardUnion(layout));
        setRect(hud, layout.hud);
    };
    part.intensity = (gain) => { scale.value = gain; };

    // x is measured outward from the card, in fractions of the available margin.
    part.fire = (kind, birth, {
        y = 0.74, count = 1, side = 0, rgb = ICE, impact = 1,
    } = {}) => {
        const phaseOffset = Math.sin(birth * 2.37);
        for (const sign of [-1, 1]) {
            if (side && side !== sign) continue;
            const edge = sign < 0 ? card.value.x : card.value.z;
            const room = sign < 0 ? edge : 1 - edge;
            if (room < 0.025) continue;
            const x = (v) => edge + sign * room * v;
            const stroke = (path, dye, delay, life, breadth, gain, travel = 0.55) => {
                const i = nextSlot();
                start.setXYZW(i, x(path[0]), path[1], x(path[2]), path[3]);
                end.setXYZW(i, x(path[4]), path[5], x(path[6]), path[7]);
                colour.setXYZW(i, ...dye, breadth);
                timing.setXYZW(i, birth + delay, 1 / life, travel, gain);
                geometry.instanceCount = Math.max(geometry.instanceCount, i + 1);
            };
            const bend = 0.037 * phaseOffset * sign;
            if (kind === 'lock') {
                stroke([0, y, 0.09, y - 0.07, 0.15, y + bend, 0.25, y - 0.04], rgb, 0, 0.53, 0.012, 0.62);
            } else if (kind === 'drop') {
                for (let j = 0; j < 4; j++) {
                    const d = (0.25 + 0.12 * j) * (0.61 + impact * 0.44);
                    stroke(
                        [0, 0.94, d * 0.28, 0.67 + 0.046 * j, d * 0.67, 0.81 + bend, d, 0.97],
                        j % 2 ? rgb : ICE,
                        j * 0.032,
                        0.78 + j * 0.05,
                        0.014,
                        0.96,
                    );
                }
            } else if (kind === 'single') {
                stroke([0, y, 0.28, y - 0.19, 0.54, y + bend, 0.97, y - 0.12], ICE, 0, 1.05, 0.031, 1.32);
            } else if (kind === 'double') {
                for (const j of [-1, 1]) {
                    stroke(
                        [0, y, 0.25, y - 0.13 + j * 0.24, 0.65, y - 0.13 - j * 0.29, 1, y - 0.29 + bend],
                        j === 1 ? LILAC : ICE,
                        j === sign ? 0 : 0.13,
                        1.27,
                        0.026,
                        1.45,
                    );
                }
            } else if (kind === 'triple' || kind === 'quad') {
                const quad = kind === 'quad';
                const n = quad ? 7 : 3;
                for (let j = 0; j < n; j++) {
                    const f = j / (n - 1);
                    const apex = (quad ? 0.03 : 0.35) + f * 0.41;
                    stroke(
                        [0, y, 0.52, y - 0.23 + bend, 0.15 + f * 0.61, apex, 0.43 + f * 0.64, apex - 0.1],
                        [GOLD, ROSE, SILK][j % 3],
                        0.064 * j,
                        quad ? 2.05 : 1.62,
                        0.028,
                        1.38,
                    );
                }
            } else if (kind === 'perfect' || kind === 'crown') {
                // A flower of light opens over the two landmarks. Late crowns can
                // blossom on their own, without replaying the avalanche or quad.
                const petals = lean ? 6 : 10;
                const centreX = sign < 0 ? 0.54 : 0.69;
                const cy = sign < 0 ? 0.53 : 0.40;
                const marginAspect = (room * u.viewport.value.x) / u.viewport.value.y;
                const radius = Math.min(0.235, marginAspect * 0.36);
                const rx = radius / marginAspect;
                for (let j = 0; j < petals; j++) {
                    const turn = (j * Math.PI * 2) / petals + 0.13 * phaseOffset;
                    const x0 = centreX + rx * Math.sin(turn) * 0.18;
                    const y0 = cy + radius * Math.cos(turn) * 0.18;
                    stroke(
                        [x0, y0, centreX + rx * Math.sin(turn - 0.49), cy + radius * Math.cos(turn - 0.49),
                            centreX + rx * Math.sin(turn + 0.49), cy + radius * Math.cos(turn + 0.49), x0, y0],
                        j % 2 ? GOLD : SILK,
                        j * 0.038,
                        3.2,
                        0.023,
                        1.75,
                        0.46,
                    );
                }
                for (let j = 0; j < 4; j++) {
                    stroke(
                        [centreX, cy, 0.15 + j * 0.26, cy - 0.26, 0.77, 0.17, 0.19 + j * 0.27, -0.07],
                        DYES[j],
                        0.68 + j * 0.08,
                        2.85,
                        0.023,
                        1.07,
                    );
                }
            } else if (kind === 'spin' || kind === 'twist') {
                const n = kind === 'twist' ? 3 : 1;
                for (let j = 0; j < n; j++) {
                    const offset = (j - 1) * 0.077 + bend;
                    const low = 0.68 + offset;
                    const high = 0.32 + offset;
                    stroke(
                        [0, low, 0.85, low + 0.45, 0.77, high - 0.36, 0.14, high],
                        [LILAC, ROSE, ICE][j],
                        0.09 * j,
                        1.65,
                        0.032,
                        1.58,
                    );
                }
            } else if (kind === 'cascade') {
                for (let j = 0; j < Math.min(5, count + 1); j++) {
                    const f = j * 0.14;
                    stroke(
                        [0.16 + f, 0.41, 0.36 + f, 0.68, 0.22 + f, y, 0.54 + f, 0.95],
                        j % 2 ? ICE : SILK,
                        j * 0.14,
                        1.18,
                        0.021,
                        1.17,
                    );
                }
            } else if (kind === 'b2b') {
                for (const j of [-1, 1]) {
                    stroke(
                        [0.03, 0.55, 0.36, 0.32, 0.51, 0.73, 1.01, 0.34 + 0.12 * j],
                        sign < 0 ? GOLD : ICE,
                        (sign + 1) * 0.17 + (j + 1) * 0.053,
                        1.62,
                        0.03,
                        1.6,
                    );
                }
            } else if (kind === 'chain' || kind === 'break') {
                const climbing = kind === 'chain';
                const n = Math.min(5, count);
                for (let j = 0; j < n; j++) {
                    const f = 0.06 + j * 0.08;
                    const path = climbing ? [f, 0.82, f + 0.25, 0.48, f - 0.19, 0.41, f + 0.32, 0.11 + bend]
                        : [f, 0.32, f + 0.23, 0.6, f + 0.07, 0.81, f + 0.52, 0.87];
                    stroke(path, climbing ? DYES[j] : LILAC, j * 0.087, 1.85, 0.021, climbing ? 0.94 : 0.6);
                }
            } else if (kind === 'level') {
                for (let j = 0; j < 5; j++) {
                    stroke(
                        [1.06, 0.7 - 0.05 * j, 0.59, 0.33, 0.44, 0.44 - 0.14 * j, 0, -0.01],
                        DYES[j],
                        j * 0.13,
                        2.26,
                        0.036,
                        1.25,
                    );
                }
            } else if (kind === 'over' && sign < 0) {
                stroke([0.56, 0.71, 0.81, 0.49, 0.34, 0.39, 0.58, 0.15], GOLD, 0, 3, 0.015, 0.78);
            }
        }
        for (const attr of [start, end, colour, timing]) attr.needsUpdate = true;
    };
    return part;
}
