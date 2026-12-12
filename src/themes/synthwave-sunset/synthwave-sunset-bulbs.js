/**
 * Synthwave Sunset — a field of static light bulbs: one instanced additive draw of camera-facing
 * quads (railing strings, garlands, lamp globes, the arch's sunburst, the domes' ribs).
 *
 * Each bulb is sized in metres with a floor of ~1.4 buffer pixels, and dimmed by the area the
 * floor added, so far bulbs keep their true average light instead of growing brighter or
 * vanishing. It writes premultiplied light with alpha 0, so it adds to the frame and leaves the
 * reflection pass's alpha alone (the sea lays that pass over its mirrored sky by alpha).
 *
 * Per bulb: position and size, colour and programme, an index in its string (for chases) and its
 * place along the pier (for the evening's power-up, `u.pierPower`: the pier lights come on from
 * the land end outward).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    cameraProjectionMatrix,
    exp,
    float,
    fract,
    length,
    max,
    min,
    mix,
    modelViewMatrix,
    positionGeometry,
    pow,
    screenSize,
    select,
    sin,
    smoothstep,
    step,
    uv,
    vec3,
    vec4,
} from 'three/tsl';
import { rgb, swHash11 } from './synthwave-sunset-tsl.js';
import { flatVarying } from '../shared/flat-varying.js';

const linearLemon = rgb(0xffe46a);

/** Bulb programmes (the iColor.w channel). */
export const BULB = Object.freeze({
    steady: 0,
    chase: 1,
    globe: 2,
    sparkle: 3,
    /** The coaster's track: `along` is the track parameter; lit as the lift meter, races on a ride. */
    track: 4,
});

/**
 * @param {object} u  world uniforms (time, pierPower, pierGlow)
 * @param {Array<{p: THREE.Vector3, size: number, color: THREE.Color, program?: number,
 *   index?: number, count?: number, along?: number, level?: number}>} rows
 * @param {object} [opts]
 * @param {string} [opts.name]
 * @param {number} [opts.mirrorLayer]
 * @param {boolean} [opts.pulses]  the pier's own field: its bulbs carry the pulses of light that
 *                                 run out along the pier (u.pulse<i>, u.pulseCol<i>)
 */
export function createBulbField(u, rows, opts = {}) {
    const count = Math.max(1, rows.length);
    const geometry = new THREE.PlaneGeometry(1, 1);
    const P = new Float32Array(count * 4);
    const C = new Float32Array(count * 4);
    const I = new Float32Array(count * 4);
    rows.forEach((b, i) => {
        P.set([b.p.x, b.p.y, b.p.z, b.size], i * 4);
        C.set([b.color.r, b.color.g, b.color.b, b.program ?? BULB.steady], i * 4);
        I.set([b.index ?? i, b.count ?? 1, b.along ?? 1, b.level ?? 1], i * 4);
    });
    geometry.setAttribute('iBulbP', new THREE.InstancedBufferAttribute(P, 4));
    geometry.setAttribute('iBulbC', new THREE.InstancedBufferAttribute(C, 4));
    geometry.setAttribute('iBulbI', new THREE.InstancedBufferAttribute(I, 4));

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = opts.name ?? 'SynthwaveBulbs';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.premultipliedAlpha = true;
    material.fog = false;

    const pAttr = attribute('iBulbP', 'vec4');
    const cAttr = attribute('iBulbC', 'vec4');
    const iAttr = attribute('iBulbI', 'vec4');

    const mv = modelViewMatrix.mul(vec4(pAttr.xyz, 1.0));
    const depth = max(mv.z.negate(), 0.1);
    const pxWorld = depth.mul(2.0).div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y));
    const size = max(pAttr.w.mul(1.95), pxWorld.mul(2.4));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(mv.xyz.add(vec3(positionGeometry.xy.mul(size), 0.0)), 1.0));
    const dim = pow(pAttr.w.mul(1.95).div(size), 1.4);

    // Each bulb's seed, hashed once and flat: from interpolated attributes it came out a little
    // different at every pixel, and the twinkle multiplies it by the time (a fizz that grew).
    const bulbSeed = flatVarying(swHash11(iAttr.x.add(cAttr.x.mul(97.0)).add(pAttr.x.mul(0.37))), 'vBulbSeed');
    material.colorNode = Fn(() => {
        const d = length(uv().sub(0.5)).mul(2.0);
        const program = cAttr.w;
        const isGlobe = program.greaterThan(1.5).and(program.lessThan(2.5));
        // A globe is a soft frosted ball; a bulb a hot point with a little halo.
        const d2 = d.mul(d);
        const shape = exp(d2.mul(-12)).add(exp(d2.mul(-4)).mul(select(isGlobe, float(0.23), float(0.095))))
            .sub(0.004).max(0);
        const idx = iAttr.x;
        const n = max(iAttr.y, 1.0);
        const t = u.time;
        const seed = bulbSeed;
        const twinkle = sin(t.mul(float(1.8).add(seed.mul(1.6))).add(seed.mul(60.0))).mul(0.1).add(0.9);
        // The chase runs on the midway's clock, which quickens as play heats.
        const pace = u.chaseTime ?? t;
        const chase = smoothstep(0.7, 1.0, fract(idx.div(n).mul(5.0).sub(pace.mul(0.35)))).mul(0.9).add(0.55);
        const sparkle = smoothstep(0.93, 1.0, fract(t.mul(0.6).add(seed.mul(17.0)))).mul(1.6).add(0.75);
        const level = select(program.lessThan(0.5), twinkle, select(
            program.lessThan(1.5),
            chase,
            select(program.lessThan(2.5), float(1.0), sparkle),
        ));
        // The evening powers the pier from the land end outward.
        const powered = smoothstep(float(1.0).sub(u.pierPower), float(1.0).sub(u.pierPower).add(0.04), iAttr.z);
        const col = cAttr.xyz.mul(level).mul(powered.mul(0.84).add(0.16)).toVar();
        if (u.coasterMeter) {
            // The coaster: bulbs from the lift's foot up to the meter burn lemon (the chain's
            // meter, as bright as its charge: it drains when the chain lets go, never snaps
            // dark); on a ride a fast chase races round the track.
            const isTrack = step(3.5, program);
            const tt = iAttr.z;
            const charge = u.coasterCharge ?? float(1.0);
            const lifted = step(u.coasterFoot, tt).mul(step(tt, u.coasterMeter)).mul(step(0.01, u.coasterMeter));
            const race = smoothstep(0.75, 1.0, fract(idx.div(n).mul(9.0).sub(t.mul(2.6)))).mul(u.coasterRide);
            const lemon = linearLemon.mul(max(charge, 1.0).mul(4.0));
            const trackCol = mix(cAttr.xyz.mul(chase), lemon, lifted.mul(min(charge, 1.0)))
                .add(cAttr.xyz.mul(race.mul(3.0)));
            col.assign(mix(col, trackCol, isTrack));
        }
        if (opts.pulses && u.pulse0) {
            // Pulses of light running out along the pier from its land end to the wheel (a hard
            // drop's, in the piece's colour; a level's, a broad wave of gold). u.pulse<i> = (start
            // time, strength, pier lengths a second, width in pier lengths). They light a bulb
            // whether or not the evening has powered it yet.
            const crest = smoothstep(0.05, 0.99, sin(idx.mul(0.68).sub(t.mul(7.5))));
            let lit = linearLemon.mul(crest.mul(u.midway.w).mul(0.62));
            for (let i = 0; u[`pulse${i}`]; i += 1) {
                const pulse = u[`pulse${i}`];
                const age = t.sub(pulse.x);
                const off = iAttr.z.sub(float(1.0).sub(age.mul(pulse.z))).div(pulse.w);
                const band = exp(off.mul(off).negate()).mul(pulse.y).mul(step(0.0, age));
                lit = lit.add(u[`pulseCol${i}`].mul(band));
            }
            col.addAssign(lit.mul(float(1.0).sub(step(3.5, program))).mul(5.0));
        }
        return col.mul(shape).mul(dim).mul(iAttr.w).mul(u.pierGlow)
            .mul(5.6);
    })();
    material.outputNode = vec4(material.colorNode, 0.0);

    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = opts.name ?? 'SynthwaveBulbs';
    mesh.frustumCulled = false;
    mesh.renderOrder = 21;
    if (Number.isInteger(opts.mirrorLayer)) mesh.layers.enable(opts.mirrorLayer);
    return mesh;
}
