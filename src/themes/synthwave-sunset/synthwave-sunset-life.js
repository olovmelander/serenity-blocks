/**
 * Synthwave Sunset — the life of the place: the people out on the pier for the evening, the
 * sailing boats crossing the bay, and the barge the fireworks rise from.
 *
 * Two draws, both on the mirror layer (the sea reflects them):
 *
 *   The PEOPLE (synthwave-sunset-people.js): modelled figures, skinned and posed by the clock,
 *   strolling the deck, leaning on the rails, looking up at the fireworks. Drawn once their
 *   model has come.
 *
 *   The BOATS. One merged mesh: three sailing boats on lanes across the bay (a dinghy close in,
 *   a sloop, a ketch far out), moved along their lanes in the vertex stage, and the fireworks'
 *   barge at anchor off the pier's end. Dark hulls, pale sails that take the sky's light and glow
 *   when they cross the sun's bearing, a masthead light after sunset.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    cameraPosition,
    cos,
    dot,
    exp,
    float,
    length,
    max,
    mix,
    normalWorld,
    normalize,
    positionGeometry,
    positionLocal,
    positionWorld,
    select,
    sin,
    smoothstep,
    sqrt,
    vec2,
    vec3,
} from 'three/tsl';
import {
    SEA_HAZE, rgb, swSkyGradient, swSunAlign,
} from './synthwave-sunset-tsl.js';
import {
    box, makeOut, pierProp, strut, toGeometry,
} from './synthwave-sunset-geo.js';
import { FIREWORKS } from './synthwave-sunset-fireworks.js';
import { SynthwavePeople } from './synthwave-sunset-people.js';

/**
 * The boats' courses. Each sails there and back along a line square to the eye (z, m): round
 * `centre` (x, m) by `reach` either way, a whole course every `period` seconds, starting at
 * `phase`; slowest where it comes about. The sea mist takes anything much past the pier's end, so
 * they sail close in: a dinghy between the beach and the pier, across the sun's road and in front
 * of the wheel; a sloop past the fireworks' barge and behind the wheel; a ketch further out.
 */
export const BOAT_LANES = Object.freeze([
    Object.freeze({
        z: -72, centre: -70, reach: 67, period: 220, phase: 0.74, length: 7.6, mast: 9.5, masts: 1,
    }),
    Object.freeze({
        z: -215, centre: -80, reach: 150, period: 380, phase: 3.6, length: 11, mast: 15, masts: 1,
    }),
    Object.freeze({
        z: -420, centre: -60, reach: 260, period: 520, phase: 5.2, length: 21, mast: 25, masts: 2,
    }),
]);

const BOAT = Object.freeze({
    hull: 0, sail: 1, light: 2, barge: 3,
});

/** Where lane `i`'s boat is along x at `time` (the vertex stage's twin). */
export function boatX(i, time) {
    const lane = BOAT_LANES[i];
    return lane.centre + lane.reach * Math.sin((time * Math.PI * 2) / lane.period + lane.phase);
}

function buildBoats() {
    const out = makeOut();
    BOAT_LANES.forEach((lane, i) => {
        const L = lane.length;
        const P = (x, y, z = 0) => new THREE.Vector3(x, y, z);
        const hull = [BOAT.hull, i, 0, 0];
        pierProp(out, 'yacht', P(0, 0), P(L, L, L), (slot) => [BOAT.hull, i, slot, 0]);
        const cloth = (slot) => [BOAT.sail, i, slot, 0];
        const rig = (at, height, reach) => {
            strut(out, P(at, L * 0.08), P(at, height), L * 0.008 + 0.03, 5, hull);
            strut(out, P(at, L * 0.195), P(at - reach, L * 0.195), L * 0.009, 4, hull);
            pierProp(out, 'canvas', P(at - L * 0.014, L * 0.2), P(-reach, height * 0.97 - L * 0.2, reach), cloth);
            box(out, P(at, height), P(0.13, 0.14, 0.13), [BOAT.light, i, 0, 0]);
        };
        const mastAt = L * (lane.masts > 1 ? 0.16 : 0.06);
        rig(mastAt, lane.mast, L * (lane.masts > 1 ? 0.39 : 0.49));
        const jib = P(L * 0.46 - mastAt, lane.mast * 0.73, L * 0.46);
        pierProp(out, 'canvas', P(mastAt + L * 0.03, L * 0.16), jib, cloth);
        if (lane.masts > 1) rig(-L * 0.27, lane.mast * 0.72, L * 0.2);
    });
    // The fireworks' barge at anchor: a low hull with its mortar racks.
    const { barge } = FIREWORKS;
    const at = (x, y, z) => new THREE.Vector3(barge.x + x, y, barge.z + z);
    const meta = [BOAT.barge, 0, 0, 0];
    box(out, at(0, 0.55, 0), new THREE.Vector3(13, 0.55, 4.2), meta);
    for (let k = -2; k <= 2; k += 1) box(out, at(k * 4.2, 1.45, 0), new THREE.Vector3(1.3, 0.4, 1.6), meta);
    box(out, at(-10.5, 1.9, 0), new THREE.Vector3(1.6, 0.85, 1.8), meta);
    return out;
}

function createBoats(u, mirrorLayer) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'SynthwaveBoats';
    material.fog = false;
    material.side = THREE.DoubleSide;
    const meta = attribute('aBoat', 'vec4');
    const kind = meta.x;
    const laneOf = (key) => {
        const [l0, l1, l2] = BOAT_LANES;
        return select(meta.y.lessThan(0.5), float(l0[key]), select(meta.y.lessThan(1.5), float(l1[key]), float(l2[key])));
    };

    material.positionNode = Fn(() => {
        const phase = u.time.mul(Math.PI * 2).div(laneOf('period')).add(laneOf('phase')).toVar();
        const x = laneOf('centre').add(laneOf('reach').mul(sin(phase)));
        // The boat points the way it sails; coming about, it turns through the eye's line (its
        // length closes up and opens out the other way) instead of flipping.
        const way = cos(phase);
        const inv = float(1).div(sqrt(way.mul(way).add(0.03)));
        const heading = way.mul(inv);
        const across = inv.mul(Math.sqrt(0.03));
        // A slow pitch and heave on the swell, each boat on its own beat.
        const beat = u.gullTime.mul(0.7).add(meta.y.mul(2.1));
        const heave = sin(beat).mul(0.12).mul(u.seaState);
        const pitch = cos(beat.mul(0.83)).mul(0.02).mul(u.seaState);
        const local = positionGeometry;
        const beam = local.z.add(local.y.mul(sin(beat.mul(1.37))).mul(u.seaState).mul(0.068));
        const sailing = vec3(
            local.x.mul(heading).add(beam.mul(across)).add(x),
            local.y.add(heave).add(local.x.mul(pitch)),
            beam.mul(heading).sub(local.x.mul(across)).add(laneOf('z')),
        );
        return select(kind.greaterThan(2.5), positionLocal, sailing);
    })();

    material.colorNode = Fn(() => {
        const V = normalize(positionWorld.sub(cameraPosition)).toVar();
        const N = normalize(normalWorld).toVar();
        const dist = length(positionWorld.sub(cameraPosition));
        const hLen = max(length(vec2(V.x, V.z)), 1e-4);
        const sa = swSunAlign(dot(vec2(V.x, V.z).div(hLen), u.sunAz));
        const sunUp = smoothstep(-0.16, 0.06, u.sunDir.y);
        const accent = select(meta.y.lessThan(0.5), rgb(0xff4263), rgb(0x38eed2));
        const wood = rgb(0x150d25).mul(u.ambient).add(u.sunBand.mul(max(N.y, 0.0).mul(0.06)));
        const trim = select(meta.z.lessThan(2.5), accent.mul(0.8), rgb(0xffac65, 1.4));
        const hull = select(meta.z.lessThan(1.5), wood, trim);
        const silk = mix(rgb(0x553359), rgb(0xffc7aa), u.gold.mul(0.62)).mul(u.ambient)
            .add(u.sunWarm.mul(sa.mul(sa).mul(sunUp).mul(0.51)));
        const cloth = select(meta.z.lessThan(3.5), silk, accent.mul(0.55)).mul(N.x.mul(0.46).add(0.76));
        const lamp = rgb(0xffd9a0, 3.0).mul(smoothstep(0.25, 0.7, u.dusk));
        const col = select(kind.lessThan(0.5), hull, select(kind.lessThan(1.5), cloth, select(kind.lessThan(2.5), lamp, hull)));
        const haze = float(1.0).sub(exp(dist.mul(-SEA_HAZE)));
        const isLamp = kind.greaterThan(1.5).and(kind.lessThan(2.5));
        const hazed = mix(col, swSkyGradient(u, normalize(vec3(V.x, 0.0, V.z))).color, haze.mul(0.45));
        return select(isLamp, col, hazed);
    })();

    const mesh = new THREE.Mesh(toGeometry(buildBoats(), 'aBoat'), material);
    mesh.name = 'SynthwaveBoats';
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    if (Number.isInteger(mirrorLayer)) mesh.layers.enable(mirrorLayer);
    return mesh;
}

/**
 * @param {object} u  world uniforms (time, ambient, pierGlow, pierPower, the sun's frame, tonight's
 *                    colours, seaState, dusk)
 * @param {object} [opts]
 * @param {number} [opts.strollers=10]  people on the pier (a tier's count; 0 = none)
 * @param {number} [opts.mirrorLayer]
 * @returns {THREE.Group} with `userData.people`, the SynthwavePeople to attach the figures to
 */
export function createLife(u, opts = {}) {
    const group = new THREE.Group();
    group.name = 'SynthwaveLife';
    const people = new SynthwavePeople(u, { count: opts.strollers ?? 10, mirrorLayer: opts.mirrorLayer });
    group.add(people.group);
    group.add(createBoats(u, opts.mirrorLayer));
    group.userData.people = people;
    return group;
}
