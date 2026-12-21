/**
 * Ribbons of light drawn between the well and the towers. All figures share a
 * single pool of cubic curves in screen fractions. The shader strokes each curve
 * in pixel space, so even a steep stroke has a hairline core on a narrow phone.
 * No per-frame path sampling on the CPU and no new pipelines on a big clear.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, exp, float, length, max, mix, positionGeometry,
    sin, smoothstep, step, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { cgFxMaterial, cgPart, cgStripGeometry } from './chiral-gold-tsl.js';

export function createTracery(u, tier) {
    const capacity = tier.shafts ? 88 : 48;
    const start = new Float32Array(capacity * 4);
    const end = new Float32Array(capacity * 4);
    const timing = new Float32Array(capacity * 4);
    const geometry = cgStripGeometry(capacity, tier.shafts ? 48 : 28, {
        aStart: [start, 4], aEnd: [end, 4], aTiming: [timing, 4],
    });
    const data = ['aStart', 'aEnd', 'aTiming']
        .map((key) => geometry.getAttribute(key).setUsage(THREE.DynamicDrawUsage));
    const a = attribute('aStart', 'vec4');
    const b = attribute('aEnd', 'vec4');
    // Birth, duration, signed gain (negative runs rose gold), width relative to 900 px.
    const clock = attribute('aTiming', 'vec4');
    const material = cgFxMaterial('ChiralGoldTracery', { depthTest: false });
    const life = clamp(u.time.sub(clock.x).div(max(clock.y, 0.01)), 0, 1);
    const on = step(0.001, abs(clock.z)).mul(step(0.001, life)).mul(step(life, 0.999));
    const s = positionGeometry.x.add(0.5);
    const p0 = mix(a.xy, a.zw, s);
    const p1 = mix(a.zw, b.xy, s);
    const p2 = mix(b.xy, b.zw, s);
    const q0 = mix(p0, p1, s);
    const q1 = mix(p1, p2, s);
    const dir = q1.sub(q0).mul(u.viewport);
    const normal = vec2(dir.y.negate(), dir.x).div(max(length(dir), 0.001));
    const width = max(clock.w.mul(0.014).mul(u.viewport.y), 6);
    const offset = normal.mul(positionGeometry.y).mul(2).mul(width).div(u.viewport);
    const xy = mix(q0, q1, s).add(offset).mul(2).sub(1)
        .mul(vec2(1, -1));
    material.vertexNode = vec4(xy.mul(on), 0, 1);
    const vClock = varying(vec2(life, clock.z), 'cgStrokeClock');
    material.colorNode = Fn(() => {
        const f = vClock.x;
        const along = uv().x.clamp(0, 1);
        const d = abs(uv().y.sub(0.5)).mul(2);
        const progress = f.mul(2.24).sub(along);
        const wake = smoothstep(-0.09, 0.045, progress).mul(float(1).sub(smoothstep(0.2, 1.53, progress)));
        const tip = exp(progress.mul(progress).mul(-540));
        const taper = sin(along.mul(Math.PI)).max(0);
        const line = exp(d.mul(d).mul(-210)).mul(taper.mul(0.75).add(0.25));
        const aura = exp(d.mul(-5.3)).mul(0.19);
        const cut = smoothstep(0, 0.045, along).mul(float(1).sub(smoothstep(0.94, 1, along)));
        const trail = line.add(aura).mul(wake).add(tip.mul(exp(d.mul(-7))).mul(2.6)).mul(cut);
        const fade = smoothstep(0, 0.08, f).mul(float(1).sub(smoothstep(0.65, 1, f)));
        const tint = mix(vec3(1, 0.27, 0.088), u.glow, step(0, vClock.y));
        const fire = mix(tint, vec3(1, 0.93, 0.72), line.mul(0.39).add(tip.mul(0.45)));
        return vec4(fire.mul(trail).mul(fade).mul(abs(vClock.y)).mul(u.emit)
            .mul(u.sparkle.mul(0.65).add(0.35)), 0);
    })();
    const part = cgPart('ChiralGoldTracery', geometry, material, 53, false);
    part.reset = () => {
        timing.fill(0);
        data[2].needsUpdate = true;
    };
    // Prefer expired space, then a short or fading stroke. A lock cannot
    // erase a wing or a long cascade that is still being drawn.
    part.stroke = (birth, span, gain, widthPx, x0, y0, x1, y1, x2, y2, x3, y3) => {
        let slot = 0;
        let least = Infinity;
        for (let i = 0; i < timing.length; i += 4) {
            const left = Math.max(0, timing[i] + timing[i + 1] - u.time.value) * Math.abs(timing[i + 2]);
            if (left < least) {
                slot = i;
                least = left;
                if (left === 0) break;
            }
        }
        if (least > span * Math.abs(gain)) return;
        start[slot] = x0;
        start[slot + 1] = y0;
        start[slot + 2] = x1;
        start[slot + 3] = y1;
        end[slot] = x2;
        end[slot + 1] = y2;
        end[slot + 2] = x3;
        end[slot + 3] = y3;
        timing[slot] = birth;
        timing[slot + 1] = span;
        timing[slot + 2] = gain;
        timing[slot + 3] = widthPx;
        for (let i = 0; i < data.length; i++) data[i].needsUpdate = true;
    };
    return part;
}

/**
 * Each figure is written in one margin, in units of the distance from the
 * card to the tower. Negative hand mirrors all four control points together.
 */
export function drawFigure(world, figure, time, card, { y = 0.67, near = 0, count = 1 } = {}) {
    const { tracery, reducedMotion, tier } = world;
    const strength = reducedMotion ? 0.42 : 1;
    const fine = tier.shafts && !reducedMotion;
    const floor = Math.min(0.94, card.y1 ?? 0.9);
    const crown = Math.max(0.045, (card.y0 ?? 0.1) - 0.035);
    for (let side = -1; side <= 1; side += 2) {
        const edge = side < 0 ? card.x0 : card.x1;
        const axis = world.screenXOf(side * world.place.helixX);
        const gap = Math.max(0.035, (axis - edge) * side);
        const x = (k) => edge + side * gap * k;
        const stroke = (lag, span, gain, width, a, b, c, d, e, f, g, h) => {
            tracery.stroke(time + lag, span, gain * strength, width, x(a), b, x(c), d, x(e), f, x(g), h);
        };
        switch (figure) {
        case 'drop':
            // A plumb line from high on the board lands and skips off the mirror.
            stroke(0, 0.48, side === near ? 3.2 : 1.25, 1.4, 0.032, 0.19, 0.016, 0.61, 0, floor, 0.3, floor);
            stroke(0.125, 0.68, -1.7, 0.94, 0.04, floor, 0.23, floor - 0.16, 0.39, floor - 0.14, 0.76, floor);
            break;
        case 'double':
            // Two long crossing arcs, one hot and one white.
            stroke(0.04, 1.22, 2.8, 1.2, 0, floor, 0.54, y - 0.61, 0.48, y + 0.13, 1.17, y - 0.22);
            stroke(0.09, 1.22, -2.35, 1.15, 0, floor - 0.06, 0.43, y + 0.13, 0.67, y - 0.45, 1.17, y - 0.17);
            break;
        case 'triple':
            // A three-leaf spray springs back out of each tower.
            for (let j = 0; j < 3; j++) {
                stroke(
                    0.1 + j * 0.07,
                    1.58,
                    j === 1 ? -2.9 : 2.6,
                    1.32,
                    0.93,
                    y,
                    0.1 + j * 0.26,
                    y - 0.04,
                    0.04 + j * 0.46,
                    0.24,
                    0.31 + j * 0.39,
                    0.24 - j * 0.098,
                );
            }
            break;
        case 'quad':
            // Crossed swords erupt at the feet of the two towers.
            for (let j = 0; j < (fine ? 7 : 4); j++) {
                const f = j / (fine ? 6 : 3);
                stroke(
                    f * 0.21,
                    1.7 + f * 0.43,
                    j % 3 === 1 ? -2.1 : 2.6,
                    j % 2 ? 0.8 : 1.4,
                    1.26 - f * 0.6,
                    0.86,
                    0.15 + f,
                    0.56,
                    1.1 - f,
                    0.43,
                    0.03 + f * 1.48,
                    0.03,
                );
            }
            break;
        case 'twist':
        case 'spin': {
            // A pair of scrolls rolls about the axis. A dry twist draws one tight curl.
            const turns = figure === 'spin' ? 1 : 3;
            for (let j = 0; j < turns; j++) {
                const v = 0.55 - j * 0.112;
                const span = j % 2 ? -1 : 1;
                stroke(
                    j * 0.095,
                    1.46,
                    j === 1 ? -3 : 2.5,
                    1.48,
                    1,
                    v + 0.16,
                    1 - span * 1.94,
                    v - 0.02,
                    1 + span * 1.21,
                    v - 0.36,
                    1.02,
                    v + 0.035,
                );
            }
            break;
        }
        case 'cascade':
            for (let j = 0; j < count + 1; j++) {
                const h = floor - j * 0.098;
                stroke(j * 0.085, 1.1, 1.78, 1, 0.04, h - 0.11, 0.51, h + 0.025, 0.92, h + 0.025, 1.43, h - 0.21);
            }
            break;
        case 'b2b':
            // Interlocking eyes, opening at the shoulders of the arch.
            for (let j = 0; j < 2; j++) {
                const h = 0.25 + 0.106 * j;
                for (let sign = -1; sign <= 1; sign += 2) {
                    const mid = h + sign * 0.145;
                    stroke(j * 0.12, 1.92, j ? -2.8 : 3.1, 1.25, 0.03, h, 0.24, mid, 0.63, mid, 0.86, h);
                }
            }
            break;
        case 'crown': {
            // A fan of long, hollow feathers unfurls from the water. Ivory on the
            // leading edge, copper on the return. The two sides never cross the well.
            const n = fine ? 11 : 6;
            for (let j = 0; j < n; j++) {
                const f = j / (n - 1);
                const lag = f * 0.36;
                const tipX = 0.18 + 1.42 * Math.sin(f * 1.43);
                const tipY = 0.033 + 0.49 * f * f;
                stroke(lag, 2.85, 3.6 - 1.3 * f, 1.26, 0.015, 0.81, 0.11, 0.53, tipX * 0.83, 0.60, tipX, tipY);
                stroke(lag + 0.08, 3.08, -1.65, 0.81, 0.015, 0.81, 0.36, 0.55, tipX * 0.53, 0.45, tipX, tipY);
            }
            break;
        }
        case 'level':
            // A stepped fountain pours the next alloy into the top of the arch.
            for (let j = 0; j < (fine ? 5 : 3); j++) {
                const z = j * 0.112;
                stroke(j * 0.105, 2.35, 2.5, j ? 0.84 : 1.65, 1.17 - z, 0.76, 1 - z, 0.12, 0.5 - z, 0.08, 0.005, crown);
            }
            break;
        case 'chain':
            stroke(0, 0.85, 1.8, 1, 0, 0.43, 0.04, 0.18, 0.42, 0.05, 0.8, 0.14);
            break;
        case 'break':
            for (let j = 0; j < 3; j++) {
                stroke(j * 0.08, 1.42, 1.04, 0.72, 0.24 + j * 0.21, 0.18, 0.6, 0.38, 0.22, 0.49, 0.13 + j * 0.18, 0.79);
            }
            break;
        default:
            break;
        }
    }
}
