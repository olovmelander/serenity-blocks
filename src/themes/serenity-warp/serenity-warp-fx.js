/**
 * Serenity Warp — light the board sends into the sky (drawn in screen space, so it lines up with
 * the card and the gate exactly).
 *
 *  - Streams: the cleared rows leave the card as streams of light that run to the throat along
 *    a gentle bow, a bright bead travelling ahead of each. The gate takes them in.
 *  - Flares: a four-pointed star of light where something is born or swallowed: the edge of the
 *    card a lock's piece comes out of (in its colour), the rim a piece falls into.
 *
 *  - Wakes: the glass trails coloured filaments along its actual orbit. These use world
 *    coordinates and the glass depth buffer, so they can pass behind another piece.
 *
 * No new mesh or material is created at event time.
 */

import * as THREE from 'three/webgpu';
import {
    abs,
    attribute,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    exp,
    float,
    fract,
    int,
    length,
    max,
    min,
    mix,
    positionGeometry,
    sin,
    smoothstep,
    step,
    uniformArray,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    STREAM_LIFE, STREAM_SLOTS, swFxMaterial, swPart, swQuadGeometry,
} from './serenity-warp-tsl.js';

/** Flares held at once, and how long one lives (seconds). */
export const FLARE_SLOTS = 10;
export const FLARE_LIFE = 0.9;
/** Segments along a stream (it bows, so it is a strip, not one quad). */
const STREAM_SEGMENTS = 24;
// Two pairs reserved for hard drops. A drop immediately followed by a clear
// must leave all eight row streams available to the clear.
const DROP_SLOTS = 4;

/**
 * The slot to write next in a table of two rows a slot (birth in row A's z): a spent one, else the
 * one with the least light left (`left(slot, age)`; one not born yet keeps all of it). A burst
 * never cuts off a stream or a flare still in full light while a fading one is there to take.
 */
function weakestSlot(table, slots, time, life, left) {
    let pick = 0;
    let least = Infinity;
    for (let i = 0; i < slots; i++) {
        const age = time - table[i * 2].z;
        const light = age > life ? 0 : left(i, Math.max(0, age) / life);
        if (light < least) {
            least = light;
            pick = i;
        }
    }
    return pick;
}

/** A strip of `segments` quads along x (0..1) for `count` instances, with an instance index. */
function stripGeometry(count, segments, slots = true) {
    const geometry = new THREE.InstancedBufferGeometry();
    const position = [];
    const uvs = [];
    const index = [];
    for (let i = 0; i <= segments; i++) {
        const x = i / segments;
        position.push(x, -0.5, 0, x, 0.5, 0);
        uvs.push(x, 0, x, 1);
        if (i < segments) {
            const a = i * 2;
            index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
    }
    geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (slots) {
        const ids = new Float32Array(count);
        for (let i = 0; i < count; i++) ids[i] = i;
        geometry.setAttribute('aSlot', new THREE.InstancedBufferAttribute(ids, 1));
    }
    geometry.instanceCount = count;
    return geometry;
}

/** A tapered wake per live piece. Interpolate the unwrapped azimuth, not a
 * chord through the gate. The tail follows the same bend while being pulled in. */
export function createWakes(u, count) {
    const geometry = stripGeometry(count, 14, false);
    const data = new Float32Array(count * 12);
    const buffer = new THREE.InstancedInterleavedBuffer(data, 12, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aHead', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('aTail', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    geometry.setAttribute('aDye', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
    const a = attribute('aHead', 'vec4');
    const b = attribute('aTail', 'vec4');
    const dye = attribute('aDye', 'vec4');
    const k = positionGeometry.x;
    const at = mix(a.xyz, b.xyz, k);
    const radial = vec2(cos(at.y), sin(at.y));
    const tangent = vec2(radial.y.negate(), radial.x);
    const axis = vec3(radial.mul(at.x), -1.0);
    const delta = b.xyz.sub(a.xyz);
    const slope = radial.mul(delta.x).add(tangent.mul(at.x.mul(delta.y)));
    const vp = cameraProjectionMatrix.mul(cameraViewMatrix);
    const pos = vp.mul(vec4(axis.mul(at.z), 1.0));
    const dir = vp.mul(vec4(vec3(slope, 0.0).mul(at.z).add(axis.mul(delta.z)), 0.0));
    const screen = dir.xy.mul(pos.w).sub(pos.xy.mul(dir.w)).mul(u.viewport);
    const side = vec2(screen.y.negate(), screen.x).div(max(length(screen), 1e-5));
    const width = clamp(a.w.mul(u.viewport.y).div(max(pos.w.mul(u.tanHalf.y), 0.01)), 3.0, 17.0);
    const shift = side.mul(positionGeometry.y.mul(2.0)).mul(width).mul(float(1.0).add(k.mul(0.7)));
    const material = swFxMaterial('SerenityWarpWakes', { depthTest: true });
    material.vertexNode = vec4(pos.xy.add(shift.mul(pos.w).div(u.viewport)), pos.z, pos.w);
    const light = varying(dye.rgb.mul(dye.w).mul(u.breath), 'swWakeLight');
    const seed = varying(b.w, 'swWakeSeed');
    const st = uv();
    const q = st.y.mul(2.0).sub(1.0);
    const fade = float(1.0).sub(smoothstep(0.04, 1.0, st.x));
    const spine = exp(q.mul(q).mul(-24.0));
    const dust = fract(st.x.mul(4.0).sub(u.time.mul(0.9)).add(seed)).sub(0.5);
    const sparks = exp(dust.mul(dust).mul(-150.0)).mul(exp(abs(q.sub(0.45)).mul(-11.0)));
    const trail = spine.add(exp(q.mul(q).mul(-4.5)).mul(0.28)).add(sparks.mul(1.3));
    material.colorNode = vec4(light.mul(trail).mul(fade), 0.0);

    const part = swPart('SerenityWarpWakes', geometry, material, 55);
    let used = 0;
    part.begin = () => { used = 0; };
    part.write = (p, tail, scale, gain) => {
        const i = used * 12;
        data[i] = Math.tan(Math.min(p.seen.theta, 1.45));
        data[i + 1] = p.seen.phi;
        data[i + 2] = p.seen.depth;
        data[i + 3] = scale;
        data[i + 4] = Math.tan(Math.min(tail.theta, 1.45));
        data[i + 5] = tail.phi;
        data[i + 6] = tail.depth;
        data[i + 7] = p.seed;
        data.set(p.rgb, i + 8);
        data[i + 11] = gain;
        used++;
    };
    part.commit = () => {
        geometry.instanceCount = used;
        if (used > 0) buffer.needsUpdate = true;
    };
    return part;
}

export function createStreams(u) {
    const count = STREAM_SLOTS + DROP_SLOTS;
    const geometry = stripGeometry(count, STREAM_SEGMENTS);
    // Two rows a stream: (where it leaves the card, UV y down; birth; strength), (colour, bow).
    const table = Array.from({ length: count * 2 }, () => new THREE.Vector4(0, 0, -100, 0));
    const rows = uniformArray(table, 'vec4');
    const slotId = attribute('aSlot', 'float');
    const base = int(slotId.add(0.5)).mul(2);
    const impact = step(STREAM_SLOTS, slotId);
    const A = rows.element(base);
    const C = rows.element(base.add(1));
    const age = u.time.sub(A.z);
    const life = mix(float(STREAM_LIFE), float(0.72), impact);
    const k = clamp(age.div(life), 0.0, 1.0);
    const live = step(0.0, age).mul(step(age, life)).mul(step(1e-3, A.w));
    // Screen heights, y up: the way from where it leaves to the gate.
    const aspect = u.viewport.x.div(u.viewport.y);
    const start = vec2(A.x.mul(aspect), float(1.0).sub(A.y));
    const gate = vec2(u.gateUv.x.mul(aspect), float(1.0).sub(u.gateUv.y));
    const way = gate.sub(start);
    const far = max(length(way), 1e-3);
    const dir = way.div(far);
    const side = vec2(dir.y.negate(), dir.x);
    // Clears converge on the eye. A hard drop splits out into two short
    // prongs that open as the echo leaves the well, then burn off at the tip.
    const reach = far.mul(float(1.0).sub(exp(k.mul(-7.0)))).mul(float(0.97).sub(impact.mul(0.23)));
    const along = positionGeometry.x;
    const run = along.mul(reach);
    const bow = sin(along.mul(float(Math.PI).sub(impact.mul(1.15)))).mul(C.w).mul(reach).mul(0.21);
    const widthPx = clamp(u.viewport.y.mul(0.011), 5.0, 14.0).mul(live)
        .mul(float(1.0).sub(along.mul(0.34)).add(impact.mul(0.28)));
    const at = start.add(dir.mul(run)).add(side.mul(bow))
        .add(side.mul(positionGeometry.y.mul(2.0).mul(widthPx).div(u.viewport.y)));
    const material = swFxMaterial('SerenityWarpStreams');
    material.vertexNode = vec4(at.x.div(aspect).mul(2.0).sub(1.0), at.y.mul(2.0).sub(1.0), 1.0, 1.0);
    const fade = float(1.0).sub(k);
    const vLight = varying(C.rgb.mul(A.w).mul(fade).mul(live).mul(u.iris), 'swStreamLight');
    const vAge = varying(k, 'swStreamAge');
    const vImpact = varying(impact, 'swStreamImpact');
    const st = uv();
    const q = clamp(st.y.sub(0.5).mul(2.0), -1.0, 1.0);
    const across = exp(q.mul(q).mul(-32.0)).add(exp(q.mul(q).mul(-4.2)).mul(0.24));
    const beadAt = min(vAge.mul(1.9).add(vImpact.mul(0.34)), 0.94);
    const dist = st.x.sub(beadAt);
    const bead = exp(dist.mul(dist).mul(-185.0));
    const root = smoothstep(0.0, 0.05, st.x);
    const tip = float(1.0).sub(smoothstep(0.82, 1.0, st.x));
    const glow = vLight.mul(across.mul(float(0.81).add(bead.mul(2.9))))
        .add(vec3(max(vLight.r, max(vLight.g, vLight.b))).mul(bead).mul(exp(q.mul(q).mul(-6.0))).mul(0.6));
    material.colorNode = vec4(glow.mul(root).mul(tip), 0.0);

    const part = swPart('SerenityWarpStreams', geometry, material, 80);
    let impactSlot = 0;
    const streamLeft = (i, gone) => table[i * 2].w * (1 - gone) * (1 - gone);
    /**
     * One stream per point. `points` are where the rows leave the card (UV, y down).
     * @param {{ x: number, y: number, rgb?: number[] }[]} points
     */
    part.fire = (points, rgb, time, strength = 1) => {
        for (let i = 0; i < points.length && i < 4; i++) {
            const slot = weakestSlot(table, STREAM_SLOTS, time, STREAM_LIFE, streamLeft);
            const lean = points.length === 1 ? 0.58 : 1 - (2 * i) / (points.length - 1);
            const tint = points[i].rgb || rgb;
            table[slot * 2].set(points[i].x, points[i].y, time + i * 0.04, strength);
            table[slot * 2 + 1].set(tint[0], tint[1], tint[2], lean);
        }
    };
    part.impact = (x, y, rgb, time, strength) => {
        for (let i = 0; i < 2; i++) {
            const row = (STREAM_SLOTS + impactSlot) * 2;
            table[row].set(x, y, time, strength);
            table[row + 1].set(rgb[0] + 0.2, rgb[1] + 0.23, rgb[2] + 0.3, i ? -1.9 : 1.9);
            impactSlot = (impactSlot + 1) % DROP_SLOTS;
        }
    };
    part.reset = () => {
        impactSlot = 0;
        for (let i = 0; i < count; i++) table[i * 2].set(0, 0, -100, 0);
    };
    part.table = table;
    return part;
}

export function createFlares(u) {
    const ids = new Float32Array(FLARE_SLOTS);
    for (let i = 0; i < FLARE_SLOTS; i++) ids[i] = i;
    const geometry = swQuadGeometry(FLARE_SLOTS, { aSlot: [ids, 1] });
    // Two rows a flare: (UV y down, birth, size in frame heights), (colour, strength).
    const table = Array.from({ length: FLARE_SLOTS * 2 }, () => new THREE.Vector4(0, 0, -100, 0));
    const rows = uniformArray(table, 'vec4');
    const base = int(attribute('aSlot', 'float').add(0.5)).mul(2);
    const A = rows.element(base);
    const C = rows.element(base.add(1));
    const age = u.time.sub(A.z);
    const k = clamp(age.div(FLARE_LIFE), 0.0, 1.0);
    const live = step(0.0, age).mul(step(age, FLARE_LIFE)).mul(step(1e-4, C.w));
    const aspect = u.viewport.x.div(u.viewport.y);
    const size = A.w.mul(float(0.6).add(k.mul(0.8))).mul(live);
    const centre = vec2(A.x.mul(2.0).sub(1.0), float(1.0).sub(A.y.mul(2.0)));
    const material = swFxMaterial('SerenityWarpFlares');
    material.vertexNode = vec4(centre.add(positionGeometry.xy.mul(size.mul(2.0)).mul(vec2(float(1.0).div(aspect), 1.0))), 1.0, 1.0);
    const fade = float(1.0).sub(k);
    const vLight = varying(C.rgb.mul(C.w).mul(fade.mul(fade).mul(fade)).mul(live).mul(u.iris), 'swFlareLight');
    const p = uv().sub(0.5).mul(2.0);
    const r = length(p);
    const core = exp(r.mul(r).mul(-60.0)).mul(3.0);
    const halo = exp(r.mul(-5.0)).mul(0.35);
    // Four long, thin points of light, and four shorter ones between them.
    const ax = abs(p.x);
    const ay = abs(p.y);
    const spikes = exp(ay.mul(-90.0)).add(exp(ax.mul(-90.0))).mul(float(1.0).sub(smoothstep(0.0, 1.0, r)));
    const d1 = abs(p.x.add(p.y)).mul(0.707);
    const d2 = abs(p.x.sub(p.y)).mul(0.707);
    const minor = exp(d1.mul(-110.0)).add(exp(d2.mul(-110.0))).mul(float(1.0).sub(smoothstep(0.0, 0.5, r))).mul(0.4);
    const edge = float(1.0).sub(smoothstep(0.85, 1.0, r));
    material.colorNode = vec4(vLight.mul(core.add(halo).add(spikes.mul(1.3)).add(minor)).mul(edge).mul(mix(float(1.0), float(0.6), k)), 0.0);

    const part = swPart('SerenityWarpFlares', geometry, material, 90);
    const flareLeft = (i, gone) => table[i * 2 + 1].w * (1 - gone) ** 3;
    /** A flare at a screen point (UV, y down), `span` in frame heights. */
    part.fire = (x, y, rgb, time, span = 0.08, strength = 1) => {
        const slot = weakestSlot(table, FLARE_SLOTS, time, FLARE_LIFE, flareLeft);
        table[slot * 2].set(x, y, time, span);
        table[slot * 2 + 1].set(rgb[0], rgb[1], rgb[2], strength);
    };
    part.reset = () => {
        for (let i = 0; i < FLARE_SLOTS; i++) {
            table[i * 2].set(0, 0, -100, 0);
            table[i * 2 + 1].set(0, 0, 0, 0);
        }
    };
    part.table = table;
    return part;
}
