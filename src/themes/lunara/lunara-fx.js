/**
 * Lunara — gameplay effects that are their own geometry.
 *
 *  - Wisps: a lock's light leaves the board as a comet in the piece's colour and flies to a
 *    crystal — a bright head and a tail of motes strung along the same arc, each a closed-form
 *    point on a quadratic curve.
 *  - Shards: crystal dust. A spire throws a fan of it when a wisp strikes or a clear releases
 *    it: slow, floating streaks that settle onto the water. A ring of preallocated slots.
 *  - Row beams: the cleared rows leave the card as blades of moonlight at their own heights,
 *    drawn in screen space so they line up with the rows exactly (three clears' worth at once).
 *
 * Nothing is created at event time and every pool is always drawn (dormant slots collapse to
 * zero size), so the first frame compiles every pipeline.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    exp,
    float,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    select,
    sin,
    smoothstep,
    step,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    TAU, WISP_SLOTS, WISP_TAIL, luFxMaterial, luPart, luQuadGeometry, mulberry32,
} from './lunara-tsl.js';

const viewProjection = (world) => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1.0));

// ── Wisps ───────────────────────────────────────────────────────────────────────

/** How far behind the head the last mote of the tail runs, as a fraction of the flight. */
const WISP_LAG = 0.26;

/** The point of a wisp's arc at `s` (0 = the board, 1 = the crystal). CPU twin of the shader. */
export function wispPoint(from, mid, to, s, out = [0, 0, 0]) {
    const a = (1 - s) * (1 - s);
    const b = 2 * s * (1 - s);
    const c = s * s;
    for (let k = 0; k < 3; k++) out[k] = from[k] * a + mid[k] * b + to[k] * c;
    return out;
}

/** @param {object} u */
export function createWisps(u) {
    const count = WISP_SLOTS * WISP_TAIL;
    const aFrom = new Float32Array(count * 4);
    const aMid = new Float32Array(count * 4);
    const aTo = new Float32Array(count * 4);
    const aTint = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        aFrom[i * 4 + 3] = -100;
        aTo[i * 4 + 3] = 1;
        aMid[i * 4 + 3] = (i % WISP_TAIL) / (WISP_TAIL - 1);
    }
    const geometry = luQuadGeometry(count, {
        aFrom: [aFrom, 4], aMid: [aMid, 4], aTo: [aTo, 4], aTint: [aTint, 4],
    });
    ['aFrom', 'aMid', 'aTo', 'aTint'].forEach((name) => geometry.getAttribute(name).setUsage(THREE.DynamicDrawUsage));
    const from = attribute('aFrom', 'vec4');
    const mid = attribute('aMid', 'vec4');
    const to = attribute('aTo', 'vec4');
    const tint = attribute('aTint', 'vec4');

    const material = luFxMaterial('LunaraWisps', { depthTest: false });
    const lag = mid.w;
    const span = to.w;
    const age = u.time.sub(from.w);
    const raw = age.div(span).sub(lag.mul(WISP_LAG));
    const s = clamp(raw, 0.0, 1.0);
    // Ease out of the board, straight into the stone.
    const e = s.mul(s).mul(float(3.0).sub(s.mul(2.0)));
    const k = mix(s, e, 0.6);
    const a = float(1.0).sub(k).mul(float(1.0).sub(k));
    const b = k.mul(float(1.0).sub(k)).mul(2.0);
    const c = k.mul(k);
    const flutter = sin(u.time.mul(17.0).add(lag.mul(23.0))).mul(lag).mul(0.086);
    const world = from.xyz.mul(a).add(mid.xyz.mul(b)).add(to.xyz.mul(c)).add(vec3(0.0, flutter, 0.0));
    const alive = step(0.0, raw).mul(step(raw, 0.999));
    const clip = viewProjection(world);
    const half = u.viewport.mul(0.5);
    const pxPerMetre = u.viewport.y.mul(1.05).div(max(clip.w, 0.3));
    // The head is a lantern; the tail thins to dust.
    const metres = tint.w.mul(mix(float(1.25), float(0.3), lag));
    const px = clamp(metres.mul(pxPerMetre), u.viewport.y.mul(0.003), u.viewport.y.mul(0.055)).mul(alive);
    material.vertexNode = vec4(clip.xy.add(positionGeometry.xy.mul(px.mul(2.0)).div(half).mul(clip.w)), clip.z, clip.w);
    const gain = mix(float(2.6), float(0.5), lag).mul(alive).mul(smoothstep(0.0, 0.08, raw));
    const vLight = varying(mix(tint.rgb, vec3(1.0), float(0.35).mul(float(1.0).sub(lag))).mul(gain), 'luWisp');
    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).mul(2.0);
        const d = length(q);
        const star = exp(abs(q.x).mul(-16).sub(abs(q.y).mul(3.2)))
            .add(exp(abs(q.y).mul(-16).sub(abs(q.x).mul(3.2))));
        const core = exp(d.mul(d).mul(-12)).add(exp(d.mul(-4.2)).mul(0.29)).add(star.mul(0.27));
        return vec4(vLight.mul(core).mul(smoothstep(1.0, 0.75, d)), 0.0);
    })();

    const part = luPart('LunaraWisps', geometry, material, 40, false);
    /**
     * Send a wisp from `from` to `to` (world points), leaving at `time` and taking `flight`
     * seconds; `lift` bows the arc upward. It takes a slot whose wisp has landed, else the one
     * nearest its stone, so a quick hand's wisps are never pulled out of the air at the start.
     */
    part.launch = ({
        from: p0, to: p1, rgb, time, flight, lift = 2.2, size = 0.3, bow = 0,
    }) => {
        let slot = 0;
        let best = -Infinity;
        for (let w = 0; w < WISP_SLOTS; w++) {
            const i = w * WISP_TAIL * 4;
            const along = (time - aFrom[i + 3]) / (Math.max(aTo[i + 3], 1e-3) * (1 + WISP_LAG));
            const done = along >= 1 ? 2 : along;
            if (done > best) {
                best = done;
                slot = w;
            }
            if (done >= 2) break;
        }
        const mx = (p0[0] + p1[0]) * 0.5 + bow;
        const my = Math.max(p0[1], p1[1]) + lift;
        const mz = (p0[2] + p1[2]) * 0.5;
        for (let j = 0; j < WISP_TAIL; j++) {
            const i = slot * WISP_TAIL + j;
            aFrom.set([p0[0], p0[1], p0[2], time], i * 4);
            aMid.set([mx, my, mz], i * 4);
            aTo.set([p1[0], p1[1], p1[2], flight], i * 4);
            aTint.set([rgb[0], rgb[1], rgb[2], size], i * 4);
        }
        ['aFrom', 'aMid', 'aTo', 'aTint'].forEach((name) => {
            geometry.getAttribute(name).needsUpdate = true;
        });
        return slot;
    };
    part.reset = () => {
        for (let i = 0; i < count; i++) aFrom[i * 4 + 3] = -100;
        geometry.getAttribute('aFrom').needsUpdate = true;
    };
    part.count = count;
    return part;
}

// ── Shards ──────────────────────────────────────────────────────────────────────

const SHARD_GRAVITY = 2.6;
const SHARD_DRAG = 1.3;

/** Height of a shard `tau` seconds after it leaves a point `y0` up. CPU twin of the shader. */
export function shardHeight(y0, vy, tau) {
    const h = (1 - Math.exp(-tau * SHARD_DRAG)) / SHARD_DRAG;
    return Math.max(0.03, y0 + vy * h - 0.5 * SHARD_GRAVITY * tau * tau);
}

/**
 * @param {object} u
 * @param {number} count  pool size
 */
export function createShards(u, count) {
    const aBirth = new Float32Array(count * 4);
    const aVel = new Float32Array(count * 4);
    const aTint = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) aBirth[i * 4 + 3] = -100;
    const geometry = luQuadGeometry(count, { aBirth: [aBirth, 4], aVel: [aVel, 4], aTint: [aTint, 4] });
    ['aBirth', 'aVel', 'aTint'].forEach((name) => geometry.getAttribute(name).setUsage(THREE.DynamicDrawUsage));
    const birth = attribute('aBirth', 'vec4');
    const vel = attribute('aVel', 'vec4');
    const tint = attribute('aTint', 'vec4');

    const material = luFxMaterial('LunaraShards');
    const tau = u.time.sub(birth.w);
    const span = vel.w;
    const alive = step(0.0, tau).mul(step(tau, span));
    const at = (t) => {
        const h = float(1.0).sub(exp(t.mul(-SHARD_DRAG))).div(SHARD_DRAG);
        return vec3(
            birth.x.add(vel.x.mul(h)),
            max(birth.y.add(vel.y.mul(h)).sub(t.mul(t).mul(SHARD_GRAVITY * 0.5)), 0.03),
            birth.z.add(vel.z.mul(h)),
        );
    };
    // A streak from where the shard was a moment ago to where it is.
    const t = max(tau, 0.0);
    const p1 = at(t);
    const p0 = at(max(t.sub(0.05), 0.0));
    const along = positionGeometry.x.add(0.5);
    const c0 = viewProjection(p0);
    const c1 = viewProjection(p1);
    const half = u.viewport.mul(0.5);
    const s0 = c0.xy.div(c0.w).mul(half);
    const s1 = c1.xy.div(c1.w).mul(half);
    const dir = normalize(s1.sub(s0).add(vec2(1e-4, 0.0)));
    const nrm = vec2(dir.y.negate(), dir.x);
    const clip = mix(c0, c1, along);
    const pxPerMetre = u.viewport.y.mul(1.05).div(max(clip.w, 0.3));
    const widthPx = max(tint.w.mul(pxPerMetre), u.viewport.y.mul(0.0015)).mul(alive);
    const lead = dir.mul(along.sub(0.5).mul(2.0)).mul(widthPx);
    material.vertexNode = vec4(
        clip.xy.add(nrm.mul(positionGeometry.y.mul(2.0).mul(widthPx)).add(lead).div(half).mul(clip.w)),
        clip.z,
        clip.w,
    );
    const ageK = clamp(t.div(max(span, 0.01)), 0.0, 1.0);
    const fade = float(1.0).sub(ageK).mul(float(1.0).sub(ageK));
    // Dust glitters as it turns.
    const turn = sin(t.mul(tint.w.mul(180.0).add(9.0)).add(birth.x.mul(13.0))).mul(0.35).add(0.65);
    const hot = mix(vec3(1.0, 0.96, 1.0), tint.rgb, smoothstep(0.0, 0.3, ageK));
    const vLight = varying(hot.mul(fade).mul(turn).mul(alive).mul(2.6), 'luShard');
    material.colorNode = Fn(() => {
        const st = uv();
        const across = float(1.0).sub(abs(st.y.sub(0.5)).mul(2.0));
        const tail = smoothstep(0.0, 0.8, st.x);
        return vec4(vLight.mul(across.mul(across)).mul(tail), 0.0);
    })();

    const part = luPart('LunaraShards', geometry, material, 30);
    let cursor = 0;
    let bursts = 0;
    /**
     * Throw `n` shards from a world point at `time` (which may be a moment ahead). `out` =
     * (min, max) speed outward, `up` = (min, max) speed upward.
     */
    part.emit = ({
        x, y, z, n, rgb, time, out = [0.8, 4.5], up = [0.5, 4], life = [0.8, 1.9], size = 0.035, stagger = 0,
    }) => {
        const rand = mulberry32(0x51a7 + bursts * 7919);
        bursts += 1;
        const total = Math.min(n, count);
        for (let k = 0; k < total; k++) {
            const i = cursor % count;
            cursor += 1;
            const a = rand() * TAU;
            const speed = out[0] + (out[1] - out[0]) * rand() ** 1.7;
            aBirth.set([x, y, z, time + rand() * stagger], i * 4);
            aVel.set([Math.sin(a) * speed, up[0] + (up[1] - up[0]) * rand(), Math.cos(a) * speed, life[0] + (life[1] - life[0]) * rand()], i * 4);
            const g = 0.7 + rand() * 0.6;
            aTint.set([rgb[0] * g, rgb[1] * g, rgb[2] * g, size * (0.55 + rand() * 0.9)], i * 4);
        }
        geometry.getAttribute('aBirth').needsUpdate = true;
        geometry.getAttribute('aVel').needsUpdate = true;
        geometry.getAttribute('aTint').needsUpdate = true;
    };
    part.reset = () => {
        for (let i = 0; i < count; i++) aBirth[i * 4 + 3] = -100;
        geometry.getAttribute('aBirth').needsUpdate = true;
        cursor = 0;
        bursts = 0;
    };
    part.count = count;
    return part;
}

// ── Row beams ───────────────────────────────────────────────────────────────────

export const BEAM_ROWS = 4;
/** Seconds a beam's head takes from the card to the edge of the frame, and its afterglow. */
export const BEAM_TRAVEL = 0.14;
export const BEAM_FADE = 0.17;
/**
 * Clears whose blades can be in flight at once: a cascade's waves come 0.36 s apart and a set of
 * blades lives about half a second, so a new clear takes the oldest set and never cuts the last.
 */
export const BEAM_SETS = 3;

/** Screen-space strips: one from each side of the card for up to four cleared rows, per set. */
export function createRowBeams(u) {
    const perSet = BEAM_ROWS * 2;
    const count = perSet * BEAM_SETS;
    const aRow = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const k = i % perSet;
        aRow.set([Math.floor(k / 2), k % 2 ? 1 : -1, Math.floor(i / perSet)], i * 3);
    }
    const geometry = luQuadGeometry(count, { aRow: [aRow, 3] });
    const row = attribute('aRow', 'vec3');
    const sets = Array.from({ length: BEAM_SETS }, () => ({
        /** Screen y (fractions, y down) of up to four rows; < 0 = unused. */
        rows: uniform(new THREE.Vector4(-1, -1, -1, -1)),
        /** (card x0, card x1, birth time, strength) */
        frame: uniform(new THREE.Vector4(0.4, 0.6, -100, 0)),
        color: uniform(new THREE.Vector3(1, 1, 1)),
    }));
    /** This strip's set's uniform (vertex stage). */
    const pick = (key) => {
        let value = sets[BEAM_SETS - 1][key];
        for (let k = BEAM_SETS - 2; k >= 0; k--) value = select(row.z.lessThan(k + 0.5), sets[k][key], value);
        return value;
    };
    const rows = pick('rows');
    const frame = pick('frame');
    const material = luFxMaterial('LunaraRowBeams', { depthTest: false });
    const rowY = mix(mix(rows.x, rows.y, step(0.5, row.x)), mix(rows.z, rows.w, step(2.5, row.x)), step(1.5, row.x));
    const used = step(0.0, rowY).mul(step(0.001, frame.w));
    const along = positionGeometry.x.add(0.5);
    // From the card's edge out to the edge of the frame.
    const edge = mix(frame.x, frame.y, step(0.0, row.y));
    const end = step(0.0, row.y);
    const sx = mix(edge, end, along);
    const thicknessPx = float(46.0);
    const sy = rowY.add(positionGeometry.y.mul(thicknessPx).div(u.viewport.y));
    material.vertexNode = vec4(sx.mul(2.0).sub(1.0).mul(used), float(1.0).sub(sy.mul(2.0)).mul(used), 0.0, 1.0);
    const vAlong = varying(along, 'luBeamT');
    const vFrame = varying(frame.zw, 'luBeamFrame');
    const vColor = varying(pick('color'), 'luBeamColor');
    material.colorNode = Fn(() => {
        const age = u.time.sub(vFrame.x);
        const head = age.div(BEAM_TRAVEL);
        const reached = step(vAlong, head);
        const dy = uv().y.sub(0.5).mul(thicknessPx);
        // A blade: a hairline core in a soft sheath that widens as it leaves the card.
        const taper = mix(float(2.2), float(0.8), vAlong);
        const core = exp(dy.mul(dy).div(taper.mul(taper)).negate()).mul(float(1.0).sub(vAlong.mul(0.8)));
        const sheath = exp(abs(dy).mul(-0.19)).mul(0.29);
        const split = abs(dy).sub(vAlong.mul(7.5));
        const refraction = exp(split.mul(split).mul(-1.6)).mul(taper).mul(0.21);
        const tip = exp(vAlong.sub(head).mul(vAlong.sub(head)).mul(-150.0)).mul(step(head, 1.25));
        const env = exp(max(age.sub(vAlong.mul(BEAM_TRAVEL)), 0.0).div(-BEAM_FADE)).mul(step(0.0, age));
        const k = core.add(sheath).add(refraction).mul(reached).mul(env)
            .add(core.add(sheath).mul(tip).mul(2.2))
            .mul(vFrame.y)
            .mul(float(1.0).sub(vAlong).mul(float(1.0).sub(vAlong)).mul(0.9)
                .add(0.1));
        const col = mix(vColor, vec3(1.0), core.mul(0.3));
        return vec4(col.mul(k).mul(2.4), 0.0);
    })();
    const part = luPart('LunaraRowBeams', geometry, material, 60, false);
    part.sets = sets;
    let latest = 0;
    /** The set fired last (what a single-slot reader sees). */
    Object.defineProperty(part, 'uniforms', { get: () => sets[latest] });
    /**
     * `ys` = screen y of each cleared row; `x0`/`x1` = the card's edges; all in screen fractions.
     * Takes the set that fired longest ago, so the blades still in flight finish.
     */
    part.fire = (ys, x0, x1, rgb, time, strength = 1) => {
        let slot = 0;
        for (let k = 1; k < BEAM_SETS; k++) if (sets[k].frame.value.z < sets[slot].frame.value.z) slot = k;
        const set = sets[slot];
        set.rows.value.set(ys[0] ?? -1, ys[1] ?? -1, ys[2] ?? -1, ys[3] ?? -1);
        set.frame.value.set(x0, x1, time, strength);
        set.color.value.set(rgb[0], rgb[1], rgb[2]);
        latest = slot;
    };
    part.reset = () => {
        sets.forEach((set) => set.frame.value.set(0.4, 0.6, -100, 0));
        latest = 0;
    };
    return part;
}
