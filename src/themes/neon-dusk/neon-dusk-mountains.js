/**
 * Neon Dusk — three mountain ranges opening into a pass where the sun sets.
 *
 * Each range is a band of ridged-multifractal terrain on a polar strip around the rest camera
 * (built once on the CPU, ~17k vertices for all three), merged into ONE mesh and one draw. The
 * ranges recede in atmospheric perspective: the near flanks are near-black violet framing the
 * pass, the middle range carries the theme's signature — glowing topographic contour lines —
 * and the far range is a pale haze-washed wall. The sun sits low behind them, so every ridge
 * that turns edge-on to the view burns with a rim of sunset light, hottest near the sun.
 * Luminous mist pools along their feet above the glass floor.
 *
 * The wire net follows each range in polar coordinates. The near net is
 * lit in the colours of the floor, from the same world
 * that drew the glass. The build also hands back each range's SKYLINE as the rest camera sees it
 * (`mesh.userData.crests`): neon-dusk-ridges.js draws the neon ridgelines along them.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    atan,
    attribute,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    fract,
    fwidth,
    length,
    max,
    min,
    mix,
    normalWorld,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    step,
    vec2,
    vec3,
} from 'three/tsl';
import {
    RIG,
    ndLineAA,
    ndSkyGradient,
    ndSunAlign,
} from './neon-dusk-tsl.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

const DEG = Math.PI / 180;
/** How long the ranges' terrain runs before it yields to the page, at a column's end (ms). */
const MOUNTAIN_SLICE_MS = 6;

/**
 * Ranges, back to front. r0/r1 = the band's distance from the rest camera; peak/base = crest
 * heights (base lifts a continuous wall; cut drops the noise floor so valleys reach the ground);
 * pass = how deep the pass at azimuth 0 cuts (0..1) and passWidth its half-width (rad);
 * frame = the extra height of the two peaks framing the pass; span = azimuth half-width (°).
 * octaves = how many ridged octaves the band's mesh can hold: finer ones would be shorter than
 * two of its vertex steps, so they only alias into noise that the scan lines trace as jaggies.
 * Each farther range rises higher in angle than the one in front, so all three read in layers.
 */
export const RANGES = Object.freeze([
    {
        r0: 1800,
        r1: 2900,
        peak: 680,
        base: 160,
        cut: 0,
        pass: 0.88,
        passWidth: 0.2,
        frame: 0.25,
        freq: 1 / 560,
        span: 128,
        seg: 260,
        rows: 20,
        octaves: 4,
    },
    {
        r0: 900,
        r1: 1450,
        peak: 260,
        base: 0,
        cut: 0.1,
        pass: 0.86,
        passWidth: 0.16,
        frame: 0.45,
        freq: 1 / 280,
        span: 124,
        seg: 380,
        rows: 32,
        octaves: 4,
    },
    {
        r0: 380,
        r1: 680,
        peak: 90,
        base: 0,
        cut: 0.16,
        pass: 0.95,
        passWidth: 0.24,
        frame: 0.9,
        freq: 1 / 150,
        span: 112,
        seg: 620,
        rows: 48,
        octaves: 4,
    },
]);

/**
 * The ranges are art-directed, not random: one fixed terrain, identical for every player and
 * every visit (the old theme's mountains were deterministic too). This seed is the terrain the
 * composition was tuned on.
 */
export const TERRAIN_SEED = 0x57a21197;

/** The wire net's pitch (world units between its lines) on the middle and the near range, and its light. */
export const WIRE = Object.freeze({ mid: 0.042, near: 0.035, gain: 0.44 });

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t ^= (t + Math.imul(t ^ (t >>> 7), 61 | t));
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── CPU noise (seeded Perlin) ────────────────────────────────────────────────

function makePerlin(rand) {
    const perm = new Uint8Array(512);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i += 1) perm[i] = p[i & 255];
    const grad = (h, x, y) => {
        switch (h & 7) {
        case 0: return x + y;
        case 1: return -x + y;
        case 2: return x - y;
        case 3: return -x - y;
        case 4: return x;
        case 5: return -x;
        case 6: return y;
        default: return -y;
        }
    };
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const xf = x - xi;
        const yf = y - yi;
        const X = xi & 255;
        const Y = yi & 255;
        const u = fade(xf);
        const v = fade(yf);
        const aa = perm[perm[X] + Y];
        const ab = perm[perm[X] + Y + 1];
        const ba = perm[perm[X + 1] + Y];
        const bb = perm[perm[X + 1] + Y + 1];
        const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
        const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
        return (x1 + v * (x2 - x1)) * 0.7;
    };
}

/**
 * Ridged multifractal (Musgrave) over a lightly warped domain: knife-edge crests, branching
 * gullies, eroded valleys. Peaks are sharpened by a power. ~[0, 1].
 */
function ridged(noise, x, y, octaves = 6) {
    let sum = 0;
    let amp = 0.55;
    let weight = 1;
    let fx = x + 0.4 * noise(x * 0.5 + 5.2, y * 0.5 + 1.3);
    let fy = y + 0.4 * noise(x * 0.5 + 9.1, y * 0.5 + 4.7);
    for (let o = 0; o < octaves; o += 1) {
        let s = 1 - Math.abs(noise(fx, fy));
        s *= s;
        s *= weight;
        weight = Math.min(1, Math.max(0, s * 1.8));
        sum += s * amp;
        const nx = fx * 1.7 - fy * 1.1;
        fy = fx * 1.1 + fy * 1.7 + 3.1;
        fx = nx + 7.7;
        amp *= 0.5;
    }
    return Math.min(1, sum / 0.98) ** 1.3;
}

/**
 * One range's strip, as steps: the same vertices, yielding between columns once `clock`'s slice
 * has run (shared/build-steps.js).
 */
function* buildRangeSteps(range, index, noise, clock) {
    const { seg, rows } = range;
    const span = range.span * DEG;
    const count = (seg + 1) * (rows + 1);
    const position = new Float32Array(count * 3);
    const info = new Float32Array(count * 2);
    let v = 0;
    for (let s = 0; s <= seg; s += 1) {
        const az = -span + (2 * span * s) / seg;
        // The crest wanders across the band; peak heights vary along it.
        const spine = 0.42 + 0.2 * noise(az * 2.3 + index * 11.3, 0.5);
        const azShape = 0.62 + 0.38 * (0.5 + 0.5 * noise(az * 1.7 + index * 5.1, 4.2));
        const passCut = 1 - range.pass * Math.exp(-((az / range.passWidth) ** 2));
        const frameD = (Math.abs(az) - range.passWidth * 1.7) / (range.passWidth * 0.7);
        const frameG = Math.exp(-frameD * frameD);
        // Toward the edges of the span the range sinks away (the edges are off screen anyway).
        const edge = 1 - THREE.MathUtils.smoothstep(Math.abs(az), span * 0.86, span);
        for (let j = 0; j <= rows; j += 1) {
            const t = j / rows;
            const r = range.r0 + (range.r1 - range.r0) * t;
            const x = RIG.x + Math.sin(az) * r;
            const z = RIG.z - Math.cos(az) * r;
            const across = (t - spine) / 0.34;
            const env = (0.6 + 0.4 * Math.exp(-across * across))
                * THREE.MathUtils.smoothstep(t, 0, 0.08)
                * (1 - THREE.MathUtils.smoothstep(t, 0.86, 1));
            const n = ridged(noise, x * range.freq, z * range.freq, range.octaves);
            // Valleys reach the floor: separate peaks with gullies between them (no smooth
            // ramp anywhere — contour lines wrap real forms instead of striping a slope). The
            // massifs framing the pass are always there, textured by the same noise.
            const relief = Math.max(0, (n - range.cut) / (1 - range.cut))
                + range.frame * frameG * (0.3 + 0.7 * n);
            const h = (range.base + (range.peak - range.base) * relief) * env * azShape * passCut * edge;
            position[v * 3] = x;
            position[v * 3 + 1] = Math.max(0, h) - 0.5;
            position[v * 3 + 2] = z;
            info[v * 2] = index;
            info[v * 2 + 1] = t;
            v += 1;
        }
        if (clock.due()) {
            yield 'mountains';
            clock.restart();
        }
    }
    const indices = [];
    const col = rows + 1;
    for (let s = 0; s < seg; s += 1) {
        for (let j = 0; j < rows; j += 1) {
            const a = s * col + j;
            const b = a + col;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
        if (clock.due()) {
            yield 'mountains';
            clock.restart();
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    geometry.setIndex(indices);
    if (clock.due()) {
        yield 'mountains';
        clock.restart();
    }
    geometry.computeVertexNormals();
    if (clock.due()) {
        yield 'mountains';
        clock.restart();
    }
    return geometry;
}

/**
 * A range's skyline from the rest camera: in each column of its strip, the vertex that stands
 * highest in the lens (the greatest elevation angle). Returns [x, y, z] a column, in the strip's
 * own order (azimuth −span … +span).
 * @param {THREE.BufferGeometry} geometry  one range's strip (buildRangeSteps)
 * @param {number} seg @param {number} rows
 */
export function crestOf(geometry, seg, rows) {
    const pos = geometry.attributes.position.array;
    const out = new Float32Array((seg + 1) * 3);
    const col = rows + 1;
    for (let s = 0; s <= seg; s += 1) {
        let best = 0;
        let bestTan = -Infinity;
        for (let j = 0; j <= rows; j += 1) {
            const i = (s * col + j) * 3;
            const reach = Math.hypot(pos[i] - RIG.x, pos[i + 2] - RIG.z);
            const tan = (pos[i + 1] - RIG.height) / Math.max(1, reach);
            if (tan > bestTan) {
                bestTan = tan;
                best = i;
            }
        }
        out[s * 3] = pos[best];
        out[s * 3 + 1] = pos[best + 1];
        out[s * 3 + 2] = pos[best + 2];
    }
    return out;
}

function mergeGeometries(list) {
    let vertexCount = 0;
    let indexCount = 0;
    for (const g of list) {
        vertexCount += g.attributes.position.count;
        indexCount += g.index.count;
    }
    const position = new Float32Array(vertexCount * 3);
    const normal = new Float32Array(vertexCount * 3);
    const info = new Float32Array(vertexCount * 2);
    const index = new Uint32Array(indexCount);
    let vo = 0;
    let io = 0;
    for (const g of list) {
        position.set(g.attributes.position.array, vo * 3);
        normal.set(g.attributes.normal.array, vo * 3);
        info.set(g.attributes.aInfo.array, vo * 2);
        const src = g.index.array;
        for (let i = 0; i < src.length; i += 1) index[io + i] = src[i] + vo;
        vo += g.attributes.position.count;
        io += src.length;
        g.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(RIG.x, 0, RIG.z), 2700);
    return geometry;
}

/**
 * @param {object} u  shared world uniforms
 * @param {object} [opts]
 * @param {number} [opts.detail=1]   resolution scale for lower tiers
 * @param {boolean} [opts.contours=true]
 * @param {number} [opts.seed=TERRAIN_SEED]
 * @returns {THREE.Mesh}
 */
export function createMountains(u, opts = {}) {
    return drainSteps(createMountainsSteps(u, opts));
}

/**
 * `createMountains` as steps: the same terrain, yielding between a range's columns once a slice
 * has run (the world's build breathes there, shared/build-steps.js). Built in one piece, the
 * ranges' noise held a first visit's switch frame ~25-30 ms (2026-10-31).
 * @param {object} u
 * @param {object} [opts]  as createMountains
 * @returns {Generator<string, THREE.Mesh>}
 */
export function* createMountainsSteps(u, { detail = 1, contours = true, seed = TERRAIN_SEED } = {}) {
    const clock = stepClock(MOUNTAIN_SLICE_MS);
    const noise = makePerlin(mulberry32(seed));
    const strips = [];
    const crests = [];
    for (let i = 0; i < RANGES.length; i++) {
        const range = RANGES[i];
        const seg = Math.max(48, Math.round(range.seg * detail));
        const rows = Math.max(8, Math.round(range.rows * Math.sqrt(detail)));
        const strip = yield* buildRangeSteps({ ...range, seg, rows }, i, noise, clock);
        strips.push(strip);
        crests.push({ range: i, points: crestOf(strip, seg, rows) });
    }
    if (clock.due()) {
        yield 'mountains';
        clock.restart();
    }
    const geometry = mergeGeometries(strips);

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NeonDuskMountains';
    material.fog = false;

    const info = attribute('aInfo', 'vec2');
    material.colorNode = Fn(() => {
        const p = positionWorld;
        const id = info.x;
        const wFar = float(1.0).sub(step(0.5, id));
        const wNear = step(1.5, id);
        const wMid = float(1.0).sub(wFar).sub(wNear);
        const rel = p.sub(cameraPosition).toVar();
        const dist = length(vec2(rel.x, rel.z)).toVar();
        const V = normalize(rel).toVar();
        const n = normalize(normalWorld).toVar();
        const L = u.sunDir;

        // Scan-line coordinates up front (fwidth needs uniform control flow): distance from
        // the rest camera, so each line is a cross-section tracing the hills' real profile.
        const restDist = length(vec2(p.x.sub(RIG.x), p.z.sub(RIG.z)));
        // Projecting constant-x cuts left large bare patches on faces
        // parallel to the cuts. Wrap the grid around the actual polar strip.
        const az = atan(rel.x, rel.z.negate()).toVar();
        const spacing = mix(float(30), float(14), wNear);
        const cr = restDist.add(p.y.mul(0.69)).div(spacing).toVar();
        const fwC = fwidth(cr);
        const wx = az.div(mix(float(WIRE.mid), float(WIRE.near), wNear))
            .add(info.y.mul(4.6)).add(p.y.div(spacing).mul(0.22)).toVar();
        const fwW = fwidth(wx);

        // ── Body: silhouettes that step back in tone, near-black violet in front. The sun is
        // behind them, so the faces the eye sees are in shadow: the sky above lifts them only a
        // little, which keeps each range one flat layer instead of a lit, glossy model ──
        const m = u.mood;
        const body = mix(mix(m.rangeFar, m.rangeMid, wMid), m.rangeNear, wNear);
        const sky = clamp(n.y, 0.0, 1.0);
        const col = body.mul(float(0.72).add(sky.mul(0.3))).toVar();
        col.addAssign(m.rangeSky.mul(sky.mul(sky).mul(0.12)));
        // A cool plane faces the night, a rose plane catches the last sun.
        const facets = n.x.mul(0.5).add(0.5);
        const slope = smoothstep(0.01, 0.23, p.y.div(max(restDist, 1)));
        const sideLight = mix(u.ridgeFar, u.ridge, facets.mul(facets));
        col.addAssign(sideLight.mul(slope).mul(sky.mul(0.046).add(0.009)).mul(float(1).sub(wFar.mul(0.78))));

        // ── Backlit ridges: only facets turned fully edge-on, and only near the sun's bearing,
        // catch a thin line of its light (gold beside the sun, rose farther out) ──
        const sa = ndSunAlign(rel.z.div(max(dist, 1e-3))).toVar();
        const nv = clamp(abs(dot(n, V)), 0.0, 1.0);
        const edgeOn = float(1.0).sub(nv);
        const e2 = edgeOn.mul(edgeOn);
        const e4 = e2.mul(e2);
        const e16 = e4.mul(e4).mul(e4).mul(e4);
        const cosL = clamp(dot(V, L), 0.0, 1.0);
        const toward = cosL.mul(cosL).mul(cosL).mul(cosL).toVar();
        const close = toward.mul(toward).mul(toward).mul(toward);
        const facingSun = clamp(dot(n, vec3(L.x, 0.0, L.z)).mul(0.7).add(0.3), 0.0, 1.0);
        const rimCol = mix(m.rimFar, m.rimSun, close);
        const rim = e16.mul(facingSun).mul(close.mul(1.4).add(sa.mul(0.12)));
        col.addAssign(rimCol.mul(rim).mul(float(1.0).add(u.sunPulse.mul(0.6))));

        // ── Neon scan lines: cross-sections at fixed distances trace every hill's profile,
        // magenta at the feet turning cyan toward the crests (the laser-scanned terrain look) ──
        if (contours) {
            const d = fract(cr.add(0.5)).sub(0.5);
            // Width capped at ~2 px: on faces turned square to the camera the distance barely
            // changes across the face, and an uncapped line would flood it.
            const core = ndLineAA(d, min(float(0.046), fwC.mul(0.64)), fwC)
                .mul(float(1).sub(smoothstep(0.13, 0.38, fwC)));
            // A soft glow a few pixels wide round each line, gone where the lines crowd.
            const glow = exp(abs(d).div(max(fwC.mul(2.2), 1e-4)).negate())
                .mul(float(1.0).sub(smoothstep(0.04, 0.12, fwC))).mul(0.22);
            const line = core.add(glow.mul(0.68));
            // Line clears: waves of light roll through the ranges toward the camera (four slots,
            // (distance, energy) pairs: a cascade sends a train of sweeps, none cut short).
            const sweep = (at, energy) => {
                const wd = restDist.sub(at).div(70.0);
                return exp(wd.mul(wd).negate()).mul(energy);
            };
            const wave = sweep(u.contourA.x, u.contourA.y).add(sweep(u.contourA.z, u.contourA.w))
                .add(sweep(u.contourB.x, u.contourB.y)).add(sweep(u.contourB.z, u.contourB.w))
                .toVar();
            // The live mood's scan colours, swung by a hot hand (the world mixes them).
            const lineCol = mix(u.scanLow, u.scanHigh, smoothstep(0.014, 0.132, p.y.div(max(restDist, 1))));
            const lineW = wMid.mul(0.42).add(wNear.mul(0.86)).add(wFar.mul(0.13)).mul(smoothstep(1.0, 6.0, p.y))
                .mul(exp(dist.mul(-0.0005)))
                .toVar();
            // The lines' own light (0.8 at rest) rises as play heats: the ridges stay lit.
            const stripe = sin(cr.mul(0.73).add(u.drift.mul(0.86)).sub(abs(az).mul(5.2)));
            const waveGain = wave.div(wave.mul(0.6).add(1));
            const lineGain = u.scanGain.mul(stripe.mul(0.18).add(0.85)).add(waveGain.mul(1.62)).toVar();
            col.addAssign(lineCol.mul(line.mul(lineW).mul(lineGain)));
            col.addAssign(mix(lineCol, vec3(1), 0.28).mul(waveGain.mul(wMid.add(wNear)).mul(0.055)));
            // The wire net: thinner and dimmer than the scan lines, gone where its lines crowd
            // (a face seen edge-on), brightest where a sweep passes.
            const dWire = fract(wx.add(0.5)).sub(0.5);
            const wire = ndLineAA(dWire, min(float(0.03), fwW.mul(0.52)), fwW)
                .mul(float(1.0).sub(smoothstep(0.1, 0.34, fwW)));
            const junction = wire.mul(core).mul(0.85);
            const circuit = wire.mul(WIRE.gain).add(junction);
            col.addAssign(lineCol.mul(circuit.mul(lineW).mul(lineGain)));
        }

        // ── Mist pooling at the feet, luminous toward the sun ──
        const mistCol = mix(m.mistA, m.mistT, sa);
        const mist = exp(max(p.y, 0.0).div(mix(mix(float(40.0), float(16.0), wMid), float(8.0), wNear)).negate())
            .mul(mix(mix(float(0.55), float(0.5), wMid), float(0.45), wNear));
        col.assign(mix(col, mistCol, clamp(mist, 0.0, 1.0)));

        // ── Light in the air: toward the sun the distance glows, so the ranges beside the pass
        // stand in layers of warm haze, each paler than the one in front ──
        const ak = dist.mul(1 / 2600);
        const air = float(1.0).sub(exp(ak.mul(ak).negate()));
        const t8 = toward.mul(toward);
        const t16 = t8.mul(t8);
        col.addAssign(mix(m.airA, m.airT, t8).mul(air.mul(t16.mul(0.6).add(sa.mul(0.04)))));

        // ── Atmospheric perspective: each range fades toward the colour of the sky right
        // behind it, never past it, so even the far wall stays a silhouette darker than its sky ──
        const elev = max(rel.y.div(max(length(rel), 1e-3)), 0.0);
        const behind = ndSkyGradient(u, elev, sa).mul(0.88);
        const hazeK = mix(mix(float(1 / 2500), float(1 / 3400), wMid), float(1 / 5000), wNear);
        const fk = dist.mul(hazeK);
        const amount = min(float(1.0).sub(exp(fk.mul(fk).negate())), 0.85);
        return mix(col, behind, amount);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NeonDuskMountains';
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    mesh.userData.crests = crests;
    return mesh;
}
