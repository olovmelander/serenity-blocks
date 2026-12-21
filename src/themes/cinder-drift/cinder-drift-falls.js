/**
 * Cinder Drift — running lava: the great fall, the fissure streams, the fountains, the jets.
 *
 * All of it is one instanced ribbon. A ribbon runs from a source along a ballistic curve (lava
 * falling from a lip accelerates away from it; a fountain decelerates to its crown), turns about
 * the vertical to face the camera, and carries a white-hot core in a streaked body with a halo
 * of its own light. Slot 0 is the great fall; the next STREAM_SLOTS are the streams a chain of
 * clears opens in the cliffs (each grows from its lip as the chain reaches it); then the
 * fountains a clear stands along the fissure; then the short jets a lock throws up where it
 * strikes the lake.
 *
 * Nothing is created at event time: a dormant ribbon has no width.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cross,
    exp,
    float,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    sin,
    smoothstep,
    sqrt,
    step,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    FISSURE_Z, FOUNTAIN_SLOTS, STREAM_SLOTS, cdFxMaterial, cdHeatColor, cdPart, cdQuadGeometry,
} from './cinder-drift-tsl.js';

/** The ribbon is drawn this many times wider than the lava in it: the rest is its halo. */
const HALO = 3.4;
/** The longest a fountain takes to stand up (a short jet stands faster: a third of its life). */
export const FOUNTAIN_RISE = 0.22;
/** Jets a lock throws up from the lake. */
export const JET_SLOTS = 4;

const ROLE_FOUNTAIN = 100;

/**
 * @param {object} u     shared uniforms
 * @param {object} plan  the chamber's plan (the fall and the fissure streams)
 */
export function createFalls(u, plan) {
    const firstFountain = 1 + STREAM_SLOTS;
    const firstJet = firstFountain + FOUNTAIN_SLOTS;
    const count = firstJet + JET_SLOTS;
    const aA = new Float32Array(count * 4);
    const aB = new Float32Array(count * 4);
    const aT = new Float32Array(count * 4);
    const write = (i, from, to, width, kind, role, seed) => {
        aA.set([from[0], from[1], from[2], width], i * 4);
        aB.set([to[0] - from[0], to[1] - from[1], to[2] - from[2], kind], i * 4);
        aT.set([-100, -1, role, seed], i * 4);
    };
    write(0, plan.fall.lip, plan.fall.foot, plan.fall.width, 0, 0, 0.13);
    plan.streams.forEach((s, i) => write(1 + i, s.lip, s.foot, s.width, 0, 1 + i, 0.31 + i * 0.17));
    for (let i = firstFountain; i < count; i++) {
        write(i, [0, 0, -40], [0, 1, -40], 0, 1, ROLE_FOUNTAIN, 0.5 + i * 0.071);
        aT[i * 4 + 1] = 1;
    }
    const geometry = cdQuadGeometry(count, { aA: [aA, 4], aB: [aB, 4], aT: [aT, 4] }, 24);
    ['aA', 'aB', 'aT'].forEach((name) => geometry.getAttribute(name).setUsage(THREE.DynamicDrawUsage));
    const A = attribute('aA', 'vec4');
    const B = attribute('aB', 'vec4');
    const T = attribute('aT', 'vec4');

    const material = cdFxMaterial('CinderFalls');
    const s = uv().y;
    const kind = B.w;
    const role = T.z;
    const isFall = float(1.0).sub(step(0.5, role));
    const isFountain = step(ROLE_FOUNTAIN - 0.5, role);
    const isStream = float(1.0).sub(isFall).sub(isFountain);
    // How hard this ribbon runs: the fall with the chamber, a stream once the chain reaches it,
    // a fountain between its birth and its end.
    const streamOn = clamp(u.fissures.sub(role.sub(1.0)), 0.0, 1.0);
    const age = u.time.sub(T.x);
    const stand = clamp(age.div(min(T.y.mul(0.3), FOUNTAIN_RISE)), 0.0, 1.0);
    const fountainOn = stand.mul(float(1.0).sub(smoothstep(T.y.mul(0.62), T.y, age))).mul(step(0.0, age));
    const run = isFall.mul(u.fallGain).add(isStream.mul(streamOn)).add(isFountain.mul(fountainOn));
    // A fountain is never still: its crown rides up and down.
    const surge = sin(u.time.mul(9.0).add(T.w.mul(40.0))).mul(0.07).add(sin(u.time.mul(4.3).add(T.w.mul(17.0))).mul(0.06));
    const tall = mix(float(1.0), surge.add(0.94), kind);
    // Lava leaving a lip accelerates away from it; a fountain slows to its crown.
    const sweep = mix(s.mul(s), s.mul(float(2.0).sub(s)), kind);
    // The last quarter of a burst folds over under gravity. Horizontal travel
    // remains linear, so paired jets can cross above the fissure.
    const parabola = s.mul(float(2.92).sub(s.mul(2.04)));
    const trajectory = mix(sweep, parabola, kind.mul(smoothstep(0.1, 0.9, abs(B.x))));
    const flutter = sin(T.w.mul(17).add(s.mul(8)).sub(u.draft.z.mul(1.63))).mul(A.w).mul(0.065);
    const centre = A.xyz.add(vec3(B.x.mul(s).add(flutter.mul(s)), B.y.mul(trajectory).mul(tall), B.z.mul(s)));
    // Lava runs down (or up): the ribbon turns about the vertical to face the camera.
    const side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition.sub(centre)));
    // A fall spreads as it drops; a fountain narrows into its crown.
    const flare = mix(s.mul(0.35).add(0.82), float(1.35).sub(s.mul(0.95)), kind);
    const flood = float(1).add(isFall.mul(u.draft.y.sub(0.36)).mul(0.56))
        .add(isFall.mul(u.tide.x).mul(0.14));
    const swell = mix(run.mul(0.5).add(0.5), fountainOn.mul(0.4).add(0.6), isFountain);
    const widthNow = A.w.mul(flare).mul(flood).mul(swell).mul(step(1e-3, run));
    const world = centre.add(side.mul(positionGeometry.x.mul(widthNow).mul(HALO)));
    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1.0));

    const vRun = varying(vec4(run, kind, T.w, isStream.mul(streamOn).add(isFall).add(isFountain.mul(stand))), 'cdFallRun');
    // Each segment of a tapering ribbon is a trapezoid, and uv.x interpolated over its two
    // triangles kinks along the diagonal (a sawtooth on the edge, once per segment). The offset
    // across and the width are both linear over a triangle: their ratio is exact.
    const vAcross = varying(vec3(positionGeometry.x.mul(widthNow), widthNow, isFall), 'cdFallAcross');
    material.colorNode = Fn(() => {
        const st = uv();
        const across = vAcross.x.div(max(vAcross.y, 1e-6)).mul(HALO).toVar(); // ±0.5 = the edges of the lava
        // Clamped: MSAA can extrapolate a varying past the strip's ends, and sqrt below 0 is NaN.
        const along = clamp(st.y, 0.0, 1.0);
        const gain = vRun.x;
        const k = vRun.y;
        const seed = vRun.z;
        // Time since the lava left its source, so the texture stretches as the lava speeds up.
        // (A fountain's clock is capped short of its crown, where it would run to infinity and
        // squeeze the texture into a sawtooth.)
        const tFall = mix(along, float(1.0).sub(sqrt(float(1.0).sub(along.mul(0.8)))), k);
        const rate = mix(float(0.62), float(1.3), k);
        // Skins of cooler lava drawn out into long streaks by its own speed.
        const flow = mix(u.draft.z.mul(0.65).add(u.flow.mul(0.35)), u.time, k).mul(rate);
        const n1 = u.noise(vec2(across.mul(0.62).add(seed), tFall.mul(0.36).sub(flow.mul(0.42)))).r.toVar();
        // (Up a fountain the edge noise runs slower: it is short, and a fast edge saws.)
        const n2 = u.noise(vec2(across.mul(1.7).add(n1.mul(0.3)).add(seed.mul(3.0)), tFall.mul(mix(float(0.9), float(0.3), k)).sub(flow.mul(1.05)))).level(2.0).g;
        // A stream grows from its lip; a fountain's crown dissolves into the drops it throws.
        const reach = float(1.0).sub(smoothstep(vRun.w.mul(1.15).sub(0.2), vRun.w.mul(1.15), along));
        const jetX = across.add(n1.sub(0.5).mul(k).mul(along).mul(0.56)).toVar();
        const core = float(1.0).sub(abs(jetX).mul(2.0));
        const thin = mix(along.mul(0.08), along.mul(along).mul(0.65), k);
        // A fountain is a smooth white column at its root that tears into clots toward its crown.
        const ragged = mix(float(0.5), along.mul(0.45).add(0.3), k);
        const clotN = u.noise(vec2(across.mul(1.6).add(seed.mul(5.0)), tFall.mul(0.8).sub(flow.mul(0.9)))).level(1.0).r;
        const breakup = u.noise(vec2(across.mul(2.96).add(seed), along.mul(2.6).sub(flow.mul(0.91)))).level(1).b;
        const foam = clotN.mul(0.32).add(n2.mul(0.22)).add(breakup.mul(0.46)).add(n1.sub(0.5).mul(0.34));
        const clots = mix(float(1), smoothstep(0.39, 0.63, foam), k.mul(smoothstep(0.22, 0.69, along)));
        // The lip peels into a broad folded sheet and a side rope. The gap is deepest halfway
        // down, and closes where the ropes spread into the same pool at the foot.
        const broad = smoothstep(0.0, 0.26, core.add(n2.sub(0.5).mul(ragged)).sub(thin));
        const foldX = across.add(n1.sub(0.5).mul(0.18)).add(n2.sub(0.5).mul(0.075)).toVar();
        const valleyX = foldX.add(0.23).add(along.mul(0.11)).toVar();
        const folded = float(1.0).sub(smoothstep(0.014, 0.09, abs(valleyX)));
        const split = smoothstep(0.08, 0.48, along).mul(float(1.0).sub(smoothstep(0.77, 1.0, along)))
            .mul(folded).mul(vAcross.z);
        const ropeWidth = mix(float(0.038), float(0.075), u.draft.y);
        const rim = float(1.0).sub(smoothstep(0.016, ropeWidth, abs(valleyX.add(0.135))))
            .mul(smoothstep(0.04, 0.24, along)).mul(vAcross.z);
        // Torn offshoots on the lee side leave dark gaps to the stream. They
        // travel with the falling sheet and disappear back into the impact.
        const peel = foldX.sub(sin(along.mul(2.72)).mul(0.33)).sub(0.38).add(n2.sub(0.5).mul(0.13));
        const tendril = float(1).sub(smoothstep(0.009, 0.064, abs(peel)))
            .mul(smoothstep(0.29, 0.52, clotN)).mul(vAcross.z)
            .mul(smoothstep(0.08, 0.37, along));
        const tatters = float(1).sub(smoothstep(0.018, 0.098, abs(abs(jetX).sub(0.47))))
            .mul(smoothstep(0.41, 0.65, n2)).mul(k)
            .mul(float(1).sub(along));
        const body = max(max(broad.mul(float(1).sub(split.mul(0.96))), rim), max(tendril, tatters))
            .mul(reach).mul(clots).mul(float(1).sub(smoothstep(0.81, 1, along).mul(k)))
            .toVar();
        // Rafts of crust that skinned over on the way to the lip ride down in it, dark against the
        // white body, torn longer as the lava speeds up (a fall and its streams; not a fountain).
        const raftN = u.noise(vec2(across.mul(2.4).add(seed.mul(7.0)).add(n1.mul(0.4)), tFall.mul(1.5).sub(flow.mul(1.5)))).b;
        const raft = smoothstep(0.56, 0.74, raftN).mul(float(1.0).sub(k)).mul(smoothstep(0.04, 0.25, along))
            .mul(float(1.0).sub(max(core, 0.0).mul(0.5)));
        const ropes = min(abs(foldX.sub(along.mul(0.13)).sub(0.07)), abs(foldX.add(along.mul(0.06)).sub(0.29)));
        const threads = float(1.0).sub(smoothstep(0.006, 0.04, ropes)).mul(vAcross.z)
            .mul(float(1.0).sub(raft.mul(0.75)));
        const column = max(core, 0).toVar();
        const temp = mix(float(0.69), float(0.68), k).add(column.mul(column).mul(0.69))
            .add(n1.sub(0.5).mul(1.32)).add(n2.sub(0.5).mul(0.69))
            .sub(mix(along.mul(0.09), along.mul(along).mul(0.41), k))
            .sub(raft.mul(0.91))
            .sub(folded.mul(vAcross.z).mul(0.32))
            .add(rim.mul(0.26))
            .add(threads.mul(0.66))
            .add(tendril.mul(0.32))
            .add(vAcross.z.mul(smoothstep(0.82, 1, along)).mul(0.25))
            .mul(gain.min(1.5).mul(0.22).add(0.78));
        const incandescent = cdHeatColor(u, temp.max(0.32));
        const silver = u.tide.z.mul(k).mul(smoothstep(0.06, 0.67, along)).mul(column);
        const lava = mix(incandescent, vec3(1.16, 1.91, 3.1).mul(temp.max(0)), silver)
            .mul(u.breath.mul(0.7).add(0.3));
        // Its own light in the air round it.
        const out = max(abs(across).sub(0.4), 0.0);
        const halo = exp(out.mul(vAcross.z.mul(1.73).sub(5.0))).mul(float(1.0).sub(smoothstep(1.0, HALO * 0.5, abs(across))))
            .mul(reach).mul(smoothstep(0.0, 0.05, along))
            .mul(float(1.0).sub(smoothstep(0.86, 1.0, along)));
        const glow = u.mid.mul(0.8).add(u.hot.mul(0.2)).mul(halo.mul(vAcross.z.mul(0.088).add(0.12)).mul(gain)).mul(u.breath);
        return vec4(lava.mul(body).add(glow.mul(float(1.0).sub(body))), body);
    })();

    const part = cdPart('CinderFalls', geometry, material, 12);
    const stage = (i, {
        x, z, time, life, height, width, travel = 0,
    }) => {
        aA.set([x, -0.2, z, width], i * 4);
        aB.set([travel, height, 0, 1], i * 4);
        aT[i * 4] = time;
        aT[i * 4 + 1] = life;
        geometry.getAttribute('aA').needsUpdate = true;
        geometry.getAttribute('aB').needsUpdate = true;
        geometry.getAttribute('aT').needsUpdate = true;
    };
    let jetCursor = 0;
    /** When each fountain slot's fountain has fallen (birth + life). */
    const fountainEnds = new Float64Array(FOUNTAIN_SLOTS).fill(-Infinity);
    /**
     * Stand a fountain on the lake at (x, z) from `time` for `life` seconds, `height` metres tall.
     * It takes the slot whose fountain falls first (one already down, if any): a clear inside a
     * standing curtain takes the columns nearest their end, never the newest of it.
     * @returns {number} the slot used
     */
    part.fountain = (spec) => {
        let slot = 0;
        for (let i = 1; i < FOUNTAIN_SLOTS; i++) if (fountainEnds[i] < fountainEnds[slot]) slot = i;
        fountainEnds[slot] = spec.time + spec.life;
        stage(firstFountain + slot, spec);
        return slot;
    };
    /** The short jet a lock throws up where it strikes (its own slots: it never takes a fountain's). */
    part.jet = (spec) => {
        const slot = jetCursor % JET_SLOTS;
        jetCursor += 1;
        stage(firstJet + slot, spec);
        return slot;
    };
    part.reset = () => {
        for (let i = firstFountain; i < count; i++) aT[i * 4] = -100;
        geometry.getAttribute('aT').needsUpdate = true;
        fountainEnds.fill(-Infinity);
        jetCursor = 0;
    };
    part.count = count;
    return part;
}

/** How far the fissure runs either side of the board, and the tallest its wall of fire stands. */
export const FISSURE_HALF = 46;
export const WALL_HEIGHT = 11;

/**
 * The fissure itself: a low wall of fire along the crack a clear opens across the lake, out of
 * which the fountains stand. One upright sheet; `u.curtain` is how much of it is alight (a single
 * line lights a hem of flame, four lines a wall). Drawn only where there is fire.
 * @param {object} u
 */
export function createFissure(u) {
    const geometry = new THREE.BufferGeometry();
    const z = FISSURE_Z - 2.5;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -FISSURE_HALF, 0, z, FISSURE_HALF, 0, z, FISSURE_HALF, WALL_HEIGHT, z, -FISSURE_HALF, WALL_HEIGHT, z,
    ], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const material = cdFxMaterial('CinderFissure');
    // At rest the sheet has no area: nothing is shaded, and its pipeline is still compiled.
    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix)
        .mul(vec4(positionGeometry.mul(step(0.004, u.curtain)), 1.0));
    material.colorNode = Fn(() => {
        const st = uv();
        const x = st.x.sub(0.5).mul(FISSURE_HALF * 2);
        const y = st.y.mul(WALL_HEIGHT);
        // Tongues of flame, each with its own height, climbing and tearing.
        const climb = u.time.mul(1.5);
        const tongues = u.noise(vec2(x.mul(0.045), climb.mul(0.05))).r;
        const lick = u.noise(vec2(x.mul(0.13).add(tongues), y.mul(0.07).sub(climb.mul(0.16)))).g;
        const tear = u.noise(vec2(x.mul(0.34), y.mul(0.2).sub(climb.mul(0.34)).add(lick.mul(0.4)))).b;
        const height = u.curtain.mul(tongues.mul(0.95).add(0.3)).mul(WALL_HEIGHT * 0.86).add(0.01);
        const up = y.div(height);
        const body = float(1.0).sub(smoothstep(0.35, 1.0, up.add(lick.sub(0.5).mul(0.9)).add(tear.sub(0.5).mul(0.6))));
        const ends = float(1.0).sub(smoothstep(0.78, 1.0, abs(st.x.sub(0.5)).mul(2.0)));
        const temp = float(1.11).sub(up.mul(0.82)).add(lick.sub(0.5).mul(1.16)).add(tear.sub(0.5).mul(0.79));
        const k = body.mul(ends).mul(smoothstep(0.0, 0.08, u.curtain)).mul(u.breath)
            .mul(tongues.mul(0.86).add(0.18));
        return vec4(cdHeatColor(u, temp).mul(k).mul(0.8), k.mul(0.35));
    })();
    return cdPart('CinderFissure', geometry, material, 11);
}
