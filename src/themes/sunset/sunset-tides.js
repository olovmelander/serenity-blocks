/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Sunset — lights above the tide. One pool draws the fireflies, the airborne part of
 * each clear and its broken image in the sea. Positions are in frame heights, relative
 * to the two openings where the sun and moon cross the horizon. Each path is sampled
 * from its age so that a low frame rate cannot leave gaps or build up extra light.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, exp, max, mix, positionGeometry, uniform, vec2, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { uploadUsed } from '../shared/instance-upload.js';
import {
    clamp01, lerp, mulberry32, smooth, TAU,
} from './sunset-core.js';

const GOLD = [1, 0.53, 0.105];
const PEARL = [1, 0.84, 0.53];
const ROSE = [1, 0.14, 0.245];
const ICE = [0.18, 0.82, 1];
const LILAC = [0.65, 0.3, 1];
const DEFAULT_COLOURS = [GOLD, PEARL, ROSE];
const TRIPLE_COLOURS = [ICE, PEARL, ROSE];
const LIFE = Object.freeze({
    single: 1.65,
    double: 2.25,
    triple: 2.7,
    quad: 3.8,
    twist: 2.6,
    spin: 1.6,
    pair: 2.5,
    cascade: 1.85,
    chain: 2.9,
    break: 2.1,
    level: 3.6,
    lotus: 6.4,
});

const SLOTS = 10;
const BOTH = new Set(['lotus', 'quad', 'level', 'double']);
const STRIDE = 12;

/** A thin stroke, its softer halo, or a single four-point light. One segment per quad. */
function makeStrokes(capacity) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE);
    data.setUsage(THREE.DynamicDrawUsage);
    const row = (key, offset) => {
        geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(data, 4, offset));
        return attribute(key, 'vec4');
    };
    const line = row('aStroke', 0);
    const tint = row('aEmission', 4);
    const shape = row('aProfile', 8);
    const aspect = uniform(1);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
    });
    material.name = 'sunset-tides';
    material.vertexNode = Fn(() => {
        const axis = line.zw.sub(line.xy);
        const perp = vec2(axis.y.negate(), axis.x).div(max(axis.length(), 1e-7));
        const p = positionGeometry.xy;
        const at = mix(line.xy, line.zw, p.x.add(0.5)).add(perp.mul(p.y.mul(shape.x)));
        return vec4(at.mul(vec2(aspect.reciprocal(), 1.0)).mul(2.0).sub(1.0), 0.0, 1.0);
    })();
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    material.outputNode = Fn(() => {
        const q = abs(positionGeometry.xy).mul(2.0);
        const d2 = q.y.mul(q.y).add(q.x.mul(q.x).mul(shape.y));
        const core = exp(d2.mul(-62.0)).mul(shape.w.oneMinus());
        const veil = exp(d2.mul(-4.6)).mul(0.23);
        const star = exp(q.x.mul(q.y).mul(-96.0)).mul(clamp(d2.oneMinus(), 0.0, 1.0)).mul(shape.z);
        return vec4(tint.xyz.mul(tint.w).mul(core.add(veil).add(star)), 0.0);
    })();
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = 'sunset-tides';
    mesh.frustumCulled = false;
    mesh.renderOrder = 58;
    mesh.count = 0;
    const buffers = [data];
    return {
        mesh,
        aspect,
        stroke(x, y, x1, y1, width, colour, power, spot = 0, flare = 0, soft = 0) {
            if (mesh.count >= capacity || power < 0.003) return;
            let k = mesh.count * STRIDE;
            const a = data.array;
            a[k++] = x;
            a[k++] = y;
            a[k++] = x1;
            a[k++] = y1;
            a[k++] = colour[0];
            a[k++] = colour[1];
            a[k++] = colour[2];
            a[k++] = power;
            a[k++] = width;
            a[k++] = spot;
            a[k++] = flare;
            a[k] = soft;
            mesh.count += 1;
        },
        end() { uploadUsed(buffers, mesh.count * STRIDE); },
        dispose() {
            mesh.removeFromParent();
            mesh.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}

export function createTides(tier, seed) {
    const fine = tier.fine ? 1 : 0;
    const detail = 20 + 10 * fine;
    let steps = detail;
    const capacity = (fine ? 5400 : 3600) + tier.release * 3;
    const pool = makeStrokes(capacity);
    const { mesh, stroke } = pool;
    const slots = Array.from({ length: SLOTS }, () => ({
        at: -100, life: 0, kind: '', index: 0, phase: 0, count: 0, side: 1,
    }));
    const rand = mulberry32(seed + 804);
    const noise = Float32Array.from({ length: 1024 }, rand);
    const roll = (i) => noise[i & 1023];
    let serial = 0;
    let horizon = 0.4;
    let unit = 1 / 720;
    let clock = 0;
    let span = 1;
    let light = 1;
    let motion = 1;

    function star(x, y, r, colour, strength, flare = 0) {
        const size = Math.max(2.7 * unit, r);
        stroke(x - size, y, x + size, y, size * 2, colour, strength, 1, flare);
    }

    // One lagged arc, spiral, petal edge or spray. Specks shed along it fall under
    // gravity while the hot head continues on its way.
    function trace(e, age, cx, extent, strand, n, glow) {
        const { kind, phase } = e;
        const f = n > 1 ? strand / (n - 1) : 0.5;
        const side = strand % 2 === 0 ? e.side : -e.side;
        const flower = kind === 'lotus';
        const petal = Math.floor(strand / 2);
        const delay = flower ? (petal % 3) * 0.036 : f * 0.17;
        const life = clamp01((age - delay) / (1 - delay));
        if (life <= 0 || life >= 1) return;
        const head = Math.min(1, life * (flower ? 3.3 : 1.62));
        const tail = Math.max(0, head - (flower ? 1 : 0.68));
        const burn = glow * smooth(0, 0.12, life) * smooth(1, flower ? 0.52 : 0.64, life);
        const reach = 0.72 + 0.28 * motion;
        const shade = strand % 3;
        let colour = DEFAULT_COLOURS[shade];
        let x0 = 0;
        let y0 = 0;
        const count = kind === 'twist' || kind === 'pair' || kind === 'spin' ? steps * 2 : steps;
        // The whole strand shares one orientation.
        const inner = petal > 6;
        const angle = flower ? (inner ? (petal - 9) * 0.47 : (petal - 3) * 0.415)
            * (0.32 + 0.68 * smooth(0, 0.42, life)) : 0;
        const height = (inner ? 0.62 : 1) * (1 - 0.18 * Math.abs(angle));
        const sn = Math.sin(angle);
        const cs = Math.cos(angle);
        const tall = Math.min(span, 0.14 + extent * 1.36) * reach;
        for (let j = 0; j <= count; j += 1) {
            const progress = j / count;
            const t = lerp(tail, head, progress);
            const arch = Math.sin(t * Math.PI);
            let x;
            let y;
            if (flower) {
                // A pointed petal consists of two bowed edges that meet at the tip.
                // The outer whorl opens first, then the smaller inner one catches fire.
                const along = t * height;
                const cross = arch * (side * 0.107 - 0.05 * angle) * height;
                x = 1.12 * (sn * along + cs * cross);
                y = 0.99 * (cs * along - sn * cross);
                colour = strand % 2 ? GOLD : ROSE;
                if (inner) colour = PEARL;
            } else if (kind === 'spin') {
                // A flat pinwheel at the water's edge. The two arms open outwards.
                const a = t * TAU * 1.28 - life * 1.8 * motion + phase;
                x = side * Math.cos(a) * (0.06 + t * 0.45);
                y = 0.35 + side * Math.sin(a) * (0.035 + t * 0.27);
                colour = side < 0 ? ROSE : PEARL;
            } else if (kind === 'twist') {
                const a = t * TAU * 1.55 - life * 3 * motion + phase;
                x = Math.sin(a) * side * (0.15 + 0.37 * arch);
                y = t * 0.89 + Math.cos(a) * 0.06;
                colour = side < 0 ? LILAC : GOLD;
            } else if (kind === 'pair') {
                x = side * Math.cos(t * Math.PI) * 0.84;
                y = 0.45 + Math.sin(t * TAU) * 0.24;
                colour = side < 0 ? ICE : PEARL;
            } else if (kind === 'triple' || kind === 'quad') {
                const fan = 2 * f - 1;
                x = fan * (0.12 + 0.81 * t) + arch * 0.12 * Math.cos(phase);
                y = t * (kind === 'quad' ? 1.03 : 0.79) * (1.0 - fan * fan * 0.5) + arch * 0.2;
                if (kind === 'quad') colour = strand % 2 ? ROSE : PEARL;
                else {
                    x += fan * 0.23 * arch;
                    colour = TRIPLE_COLOURS[shade];
                }
            } else if (kind === 'chain' || kind === 'break') {
                x = e.side * (t * 1.8 - 0.9);
                y = kind === 'chain' ? 0.47 + 0.17 * Math.sin(t * TAU + phase) + f * 0.095
                    : (1 - t * t) * (0.53 + 0.12 * f);
                colour = kind === 'chain' ? GOLD : ICE;
            } else {
                // A single leap, two crossing leaps, or an advancing staircase.
                if (kind === 'double') colour = strand === 0 ? ICE : GOLD;
                const step = kind === 'cascade';
                x = step ? f * 1.28 - 0.64 + (t - 0.5) * 0.45 : side * (t - 0.5) * 1.38;
                y = 4 * t * (1 - t) * (step ? 0.25 + 0.4 * f : 0.33 + f * 0.22);
                if (step) colour = f < 0.5 ? ICE : PEARL;
            }
            const px = cx + x * extent;
            const py = horizon + 0.004 + y * tall;
            const heat = burn * (flower ? 0.38 + 0.85 * arch : progress ** 1.6);
            const key = strand * 73 + j * 3 + e.index;
            if (j > 0) {
                const w = Math.max(unit * 7, (flower ? 0.015 : 0.022) * (0.5 + 0.5 * arch));
                stroke(x0, y0, px, py, w, colour, heat * (flower ? 1.34 : 2.8));
                if (flower && strand % 2 === 0) {
                    // Wash each petal with translucent colour following the opening edges.
                    const spread = 0.24 * extent * arch;
                    const dx = spread * cs * side;
                    const dy = -spread * sn * side;
                    stroke(
                        px - dx * 1.15,
                        py - dy * 1.15,
                        px + dx * 0.12,
                        py + dy * 0.12,
                        0.046,
                        petal > 6 ? GOLD : ROSE,
                        heat * 0.51,
                        0.22,
                        0,
                        1,
                    );
                }
                const spray = roll(key);
                const fall = (1 - progress) * motion + Math.max(0, life - 0.35);
                const wander = (roll(key + 1) - 0.5) * (flower ? 0.094 : 0.053) * fall;
                star(
                    px + wander,
                    py + (spray - 0.48) * 0.12 * fall,
                    0.002 + 0.008 * roll(key + 2),
                    colour,
                    heat * (0.25 + 2.6 * spray),
                );
                // Short, wind-broken glints below the horizon. Never redraw the sky.
                if (j % 2 === 0 && py > horizon) {
                    const rx = px + 0.015 * Math.sin(j * 15 + phase + clock * 1.8);
                    const ry = horizon - (py - horizon) * 0.57;
                    stroke(rx - 0.032, ry, rx + 0.032, ry, 0.012, colour, heat * (0.26 + spray * 1.07), 1);
                }
            }
            x0 = px;
            y0 = py;
        }
        // The quad's tips break into falling stars. Their velocity is measured in
        // frame heights per second so the shower reads at every screen size.
        if (kind === 'quad' || flower) {
            const scatter = smooth(0.38, 0.92, life) * motion;
            for (let k = 0; k < (flower ? 4 : 15); k += 1) {
                const a = TAU * roll(strand * 59 + k);
                const r = scatter * (0.05 + roll(strand * 21 + k) * 0.105);
                const sx = x0 + Math.cos(a) * r;
                const sy = y0 + Math.sin(a) * r - scatter * scatter * 0.16;
                star(sx, sy, 0.008, k % 2 ? PEARL : colour, burn * 2.7 * smooth(0, 0.15, scatter), 0.35);
            }
        }
        star(x0, y0, 0.022, PEARL, burn * 4.2, 0.72);
    }

    function play(e, now, cx, room, strength) {
        const age = (now - e.at) / e.life;
        const extent = Math.min(room * 0.83, 0.345);
        const glow = light * strength;
        if (e.kind === 'level') {
            // The new hour climbs the sky in a travelling curtain of light.
            const count = 40 + fine * 32;
            for (let i = 0; i < count; i += 1) {
                const f = i / count;
                const p = (age - 0.42 * f) / 0.58;
                if (p <= 0 || p >= 1) continue;
                const x = cx + (f - 0.5) * extent * 2;
                const h = (0.22 + 0.69 * roll(i) + 0.15 * Math.cos(11 * f)) * span * smooth(0, 0.52, p);
                const power = Math.sin(p * Math.PI) * glow;
                const c = i % 3 === 0 ? ROSE : GOLD;
                stroke(x, horizon, x + 0.015, horizon + h, 0.033, c, power * 0.85, 0.12);
                star(x + 0.015, horizon + h, 0.01, c, power * 2.6);
                const ry = horizon - roll(2 * i) * 0.39 * h;
                stroke(x - 0.028, ry, x + 0.028, ry, 0.015, c, power * 0.84, 0.65);
            }
            return;
        }
        for (let i = 0; i < e.count; i += 1) trace(e, age, cx, extent, i, e.count, glow);
    }

    function embers(world, left, right) {
        const night = world.light.stars;
        const amount = 0.29 + 0.43 * night + 0.4 * world.U.sunLow.value;
        const n = Math.round(tier.release * 1.04);
        for (let i = 0; i < n; i += 1) {
            const k = i * 4;
            const a = roll(k) * TAU;
            const near = i % 3 === 0;
            const beat = clock * (0.44 + roll(k + 2) * 0.68) + a;
            const u = i % 2 ? left : right;
            const x = u + (roll(k + 1) - 0.5) * 0.9 + 0.014 * Math.sin(beat);
            const y = horizon + (near ? -0.32 : 0.19) * roll(k + 3) ** 2 + 0.013 * Math.cos(beat * 0.54);
            const glint = smooth(-0.15, 1, Math.sin(beat)) ** 2 * amount;
            star(x, y, 0.0032 + roll(k + 2) * 0.007, near ? ICE : GOLD, glint * 2.15, 0.23);
        }
    }

    return {
        mesh,
        capacity,
        slots,
        send(kind, at, count = 1) {
            // A new small clear cannot evict a crown, even in a fast cascade.
            const life = LIFE[kind];
            if (!life) return;
            let slot = slots[0];
            let lowest = Infinity;
            for (const e of slots) {
                const remaining = Math.max(0, e.at + e.life - at) * (e.kind === 'lotus' ? 20 : 1);
                if (remaining < lowest) {
                    lowest = remaining;
                    slot = e;
                }
            }
            serial += 1;
            slot.kind = kind;
            slot.at = at;
            slot.life = life;
            slot.count = count;
            slot.side = serial % 2 ? 1 : -1;
            slot.index = serial * 13;
            slot.phase = roll(slot.index) * TAU;
        },
        reset() {
            for (const e of slots) e.life = 0;
            serial = 0;
            mesh.count = 0;
        },
        update(world) {
            const {
                aspect, frame, reducedMotion, viewport,
            } = world;
            pool.aspect.value = aspect;
            unit = 1 / Math.max(1, viewport.h);
            mesh.count = 0;
            horizon = 1 - frame.horizon;
            const left = frame.setX * aspect;
            const right = frame.riseX * aspect;
            motion = reducedMotion ? 0.16 : 1;
            clock = world.driftClock;
            embers(world, left, right);
            span = Math.min(frame.horizon * 0.77, 0.44, aspect * 0.68);
            // Share the light between overlapping events. Draw a crown first.
            let weight = 0;
            let strands = 0;
            const now = world.clock;
            for (const e of slots) {
                if (e.at > now || e.at + e.life <= now) continue;
                weight += smooth(0, 0.5, e.at + e.life - now) * smooth(0, 0.22, now - e.at);
                const cost = e.kind === 'twist' || e.kind === 'pair' || e.kind === 'spin' ? 2 : 1;
                strands += cost * e.count * (BOTH.has(e.kind) ? 2 : 1);
            }
            // Spend fewer segments per arc during long chains without dropping the tips.
            steps = Math.max(8, Math.floor(detail * Math.min(1, 49 / Math.max(1, strands))));
            const gain = (reducedMotion ? 0.54 : 1) * (1 - world.light.stars * 0.32);
            light = (gain * (weight > 0 ? flashScale() : 1)) / Math.max(1, Math.sqrt(weight));
            for (let pass = 0; pass < 2; pass += 1) {
                for (const e of slots) {
                    if (e.at > now || e.at + e.life <= now || (e.kind === 'lotus') !== (pass === 0)) continue;
                    const both = BOTH.has(e.kind);
                    if (both || e.side > 0) play(e, now, left, left, 1);
                    if (both || e.side < 0) play(e, now, right, aspect - right, both ? 0.88 : 1);
                }
            }
            pool.end();
        },
        dispose: pool.dispose,
    };
}
