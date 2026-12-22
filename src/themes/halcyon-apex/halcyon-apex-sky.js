/**
 * Halcyon Apex — the dawn sky.
 *
 * One depth-tested dome, drawn last among the solids. The near and far banks share a
 * baked relief, lit from the sun's side and eroded by moving noise. High cirrus and
 * low wisps move independently. The lagoon sees the same sky through its mirror.
 *
 * Chains thin the cloud cover. A four-line clear opens a ring over the Apex, with
 * room for a second ring or the perfect clear's spectrum.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    acos,
    atan,
    cameraPosition,
    clamp,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    fwidth,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    sin,
    smoothstep,
    step,
    texture,
    vec2,
    vec3,
} from 'three/tsl';
import {
    haBell, haLuma, haPart, haSkyBase,
} from './halcyon-apex-tsl.js';
import { CLOUD_BASE, CLOUD_RISE } from './halcyon-apex-cloud-field.js';

/** Radians a second the four-line ring opens across the sky, and how long it lasts. */
export const SHOCK_SPEED = 0.9;
export const SHOCK_LIFE = 2.6;
/** Radians a second a perfect clear's rings of the spectrum open across the sky, and how long they last. */
export const IRIS_SPEED = 0.46;
export const IRIS_LIFE = 4.6;
/** The giant that hangs in the dawn: its radius (radians), and how far out its rings reach (radii). */
export const PLANET_RADIUS = 0.074;
export const PLANET_RING = 2.3;

/**
 * @param {object} u  shared sanctuary uniforms
 * @param {object} [opts]
 * @param {number} [opts.decks=2]      cloud decks drawn (0 = clear sky, 1 = the low banks only)
 * @param {boolean} [opts.lit=true]    resolve fine moving relief on the sunlit edges
 * @param {boolean} [opts.planet=true] the ringed giant low in the dawn
 */
export function createSky(u, opts = {}) {
    const decks = opts.decks ?? 2;
    const litClouds = opts.lit !== false;
    const planet = opts.planet !== false;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'HalcyonApexSky';
    material.fog = false;
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.depthTest = true;

    material.colorNode = Fn(() => {
        const dir = normalize(positionWorld.sub(cameraPosition)).toVar();
        const up = max(dir.y, 0.0).toVar();
        const cs = dot(dir, u.sunDir).toVar();
        const toward = max(cs, 0.0);
        const col = haSkyBase(u, dir).toVar();

        // ── A world in the dawn: a pale ringed giant low over the ranges, a limb of it lit toward
        //    the sun. By day it is little more than a paler disc of sky; as the hour darkens it
        //    stands out with the stars. Drawn before the clouds, which pass in front of it. (No
        //    derivative and no texture inside the branch: it is taken per pixel.) ──
        /** How much of the sky behind a pixel the giant covers (the stars go out behind it). */
        const globe = float(0.0).toVar();
        if (planet) {
            If(dot(dir, u.planetDir).greaterThan(u.planet.y), () => {
                const px = dot(dir, u.planetRight).div(u.planet.x).toVar();
                const py = dot(dir, u.planetUp).div(u.planet.x).toVar();
                const r2 = px.mul(px).add(py.mul(py)).toVar();
                const disc = float(1.0).sub(smoothstep(0.972, 1.0, r2.sqrt())).toVar();
                const nz = max(float(1.0).sub(r2), 0.0).sqrt();
                const lit = smoothstep(-0.1, 0.34, px.mul(u.planetSun.x).add(py.mul(u.planetSun.y)).add(nz.mul(u.planetSun.z)));
                // Its bands and its rings share a tilt.
                const ct = u.planet.w.cos();
                const st = u.planet.w.sin();
                const bx = px.mul(ct).add(py.mul(st)).toVar();
                const by = py.mul(ct).sub(px.mul(st)).toVar();
                const band = by.mul(7.0).add(bx.mul(1.3)).sin().mul(0.6)
                    .add(by.mul(19.0).sin().mul(0.4))
                    .mul(0.11)
                    .add(0.89);
                const pale = mix(u.cloud, vec3(1.0, 0.95, 0.88), 0.35).toVar();
                const limb = float(1).sub(smoothstep(0.0, 0.32, nz));
                const body = mix(col.mul(vec3(0.44, 0.54, 0.78)), pale.mul(band).mul(nz.mul(0.35).add(0.72)), lit)
                    .add(pale.mul(limb).mul(lit.mul(0.38).add(0.07)));
                col.assign(mix(col, body, disc.mul(u.planet.z)));
                globe.assign(disc);
                // The rings: a flat disc seen nearly edge on, a gap in it, the far half behind the globe.
                const ry = by.div(0.21);
                const rr = bx.mul(bx).add(ry.mul(ry)).sqrt().toVar();
                const ring = smoothstep(1.36, 1.42, rr).mul(float(1.0).sub(smoothstep(PLANET_RING - 0.1, PLANET_RING, rr)))
                    .mul(float(1.0).sub(smoothstep(1.7, 1.74, rr).mul(float(1.0).sub(smoothstep(1.8, 1.84, rr))).mul(0.85)))
                    .mul(rr.mul(31.0).sin().mul(0.18).add(0.82));
                const behind = disc.mul(step(0.0, by));
                // The globe's shadow lies across the rings on the side away from the sun.
                const shade = float(1.0).sub(smoothstep(0.2, -0.5, bx.mul(u.planetSun.x).add(by.mul(u.planetSun.y))).mul(float(1.0).sub(smoothstep(0.9, 1.5, abs(by.mul(1.6))))).mul(0.7));
                col.addAssign(pale.mul(ring).mul(float(1.0).sub(behind)).mul(shade).mul(u.planet.z)
                    .mul(0.55));
            });
        }

        // ── The sun: a disc, a hot rim of air round it ──
        const edge = u.sunSize.cos();
        const disc = smoothstep(edge.sub(0.00012), edge.add(0.00004), cs);
        const t16 = toward.pow(16.0);
        const aureole = t16.pow(40.0).mul(0.36).add(t16.pow(6.0).mul(0.045));
        const sunLight = u.sun.mul(disc.mul(5.0).add(aureole)).mul(u.breath).toVar();

        // High cirrus sweeps across the wind. Its long strands shear apart at
        // different rates and fade above the standing banks.
        const veil = float(0).toVar();
        const drift = u.cloudDrift;
        const clearing = u.power;
        const dusk = float(1).sub(smoothstep(0.52, 0.9, u.cloud.r)).toVar();
        if (decks >= 2) {
            const high = dir.xz.div(up.add(0.27));
            const plane = vec2(high.x.mul(0.94).add(high.y.mul(0.34)), high.y.mul(0.94).sub(high.x.mul(0.34)));
            const air = u.noise(plane.mul(vec2(0.26, 0.42)).sub(vec2(drift.mul(0.0012), 0))).toVar();
            const driftUV = plane.mul(vec2(0.23, 1.22)).sub(vec2(drift.mul(0.0028), drift.mul(0.00055)));
            const strand = u.noise(driftUV.add(air.rg.mul(vec2(0.08, 0.24)))).toVar();
            const thread = u.noise(driftUV.mul(vec2(1.7, 3.9)).add(air.gr.mul(0.64)).add(strand.ab.mul(0.25)));
            const fibres = air.b.mul(0.43).add(strand.g.mul(0.32)).add(thread.r.mul(0.25));
            const mist = smoothstep(0.48, 0.75, fibres).mul(smoothstep(0.15, 0.37, up));
            const thin = mist.mul(0.45).mul(clearing.mul(-0.57).add(1)).toVar();
            const silk = mix(u.cloud, u.glow, toward.pow(4).mul(0.38)).mul(dusk.mul(-0.54).add(1));
            col.assign(mix(col, silk, thin));
            veil.addAssign(thin);
        }

        // Read the banks in bearing and elevation. The water mirror sees the
        // same directions, and a low view cannot flatten the crowns.
        if (decks >= 1) {
            const bearing = atan(dir.x, dir.z.negate()).toVar();
            const sunX = dir.x.mul(u.sunDir.z).sub(dir.z.mul(u.sunDir.x)).toVar();
            const sunSide = smoothstep(-0.23, 0.23, sunX).toVar();
            const nearSun = t16.toVar();
            const silver = nearSun.pow(4).toVar();
            const planetX = dir.x.mul(u.planetDir.z).sub(dir.z.mul(u.planetDir.x));
            const orb = planet ? float(1).sub(smoothstep(0.015, 0.19, abs(planetX))).toVar() : float(0);
            const air = vec2(bearing, up).toVar();
            const weather = u.noise(air.mul(vec2(0.51, 0.64)).sub(vec2(drift.mul(0.0007), 0.17))).toVar();
            const q = air.mul(2.15).sub(vec2(drift.mul(0.0047), drift.mul(0.0019)));
            const folds = u.noise(q).toVar();
            const skin = litClouds
                ? u.noise(air.mul(6.7).sub(vec2(drift.mul(0.013), drift.mul(0.0046)))).toVar()
                : folds;
            const billow = folds.rg.sub(0.5).mul(0.039).add(skin.ba.sub(0.5).mul(0.019)).toVar();
            const detail = folds.a.sub(0.5).mul(0.45).add(skin.g.sub(0.5).mul(0.32)).toVar();
            if (litClouds) {
                // A short step toward the sun picks out the smaller moving folds.
                const ruffle = u.noise(q.add(vec2(sunSide.sub(0.5).mul(0.073), 0.018))).a;
                detail.addAssign(folds.a.sub(ruffle).mul(0.86));
            }
            // The higher the head, the more it moves. Settle the banks close
            // to the sun and the planet so the disc and rings show through.
            const rise = weather.g.mul(0.53).add(0.78).sub(silver.mul(0.38))
                .sub(orb.mul(0.3))
                .sub(clearing.mul(0.22))
                .max(0.38)
                .toVar();
            const floorY = weather.r.sub(0.5).mul(0.05).add(0.126).toVar();
            const density = skin.r.sub(0.5).mul(0.29).add(folds.b.sub(0.5).mul(0.34)).toVar();
            const shade = mix(u.cloudShade.mul(0.78), u.rose.mul(0.82), nearSun.mul(0.52)).toVar();
            const sunlit = mix(u.cloud, u.glow, nearSun.mul(0.27)).mul(dusk.mul(-0.68).add(1.14)).toVar();
            const bounce = mix(u.rose.mul(1.11), u.glow, nearSun.mul(0.7).add(0.18)).toVar();
            const opacity = float(1).sub(clearing.mul(0.23)).mul(orb.mul(-0.5).add(1))
                .mul(smoothstep(0.012, 0.094, up))
                .toVar();

            // The far banks subtend a smaller angle and drift more slowly.
            const bankAt = (dist, foot, span, travel, offset, haze) => {
                const y = up.sub(foot).toVar();
                const driftX = bearing.sub(drift.mul(travel)).add(offset);
                const shape = vec2(driftX.mul(dist), y.mul(span).div(rise))
                    .add(billow.mul(vec2(1.0, smoothstep(-0.02, 0.12, y).mul(0.74).add(0.26))));
                const uv = shape.mul(vec2(1 / Math.PI, CLOUD_RISE)).add(vec2(0.5, CLOUD_BASE));
                const field = texture(u.cloudTex, uv).toVar();
                const margin = field.r.add(density).sub(clearing.mul(0.14)).toVar();
                const mass = smoothstep(0.21, 0.64, margin).mul(smoothstep(-0.055, 0.012, y)).toVar();
                const face = mix(field.b, field.a, sunSide).toVar();
                const crown = smoothstep(0.015, 0.27, y.mul(span));
                const light = clamp(face.mul(0.77).add(crown.mul(0.23)).add(detail)
                    .sub(field.g.mul(0.14))
                    .sub(nearSun.mul(0.07)), 0, 1);
                const lining = float(1).sub(smoothstep(0.43, 0.89, margin)).mul(face.mul(0.81).add(0.19));
                const glow = u.glow.mul(lining).mul(nearSun.mul(1.32).add(1.05)).mul(dusk.mul(-0.62).add(1));
                const footLight = float(1).sub(smoothstep(0.0, 0.14, y.mul(span).add(density.mul(0.15)))).toVar();
                const body = mix(mix(shade, sunlit, light).add(glow), bounce, footLight.mul(0.43))
                    .mul(u.breath.mul(0.35).add(0.65));
                const cover = mass.mul(haze).mul(opacity).mul(footLight.mul(-0.29).add(1)).toVar();
                col.assign(mix(col, body, cover));
                veil.addAssign(cover);
            };
            if (decks >= 2) bankAt(2.08, floorY.mul(0.53), 2.18, 0.00069, 0.5, 0.66);
            // Start the tallest bank between the temple and the solo board.
            bankAt(1.12, floorY, 1.13, 0.00185, 0.165, 0.95);

            // Long shreds of cloud low over the ranges, lit from beneath.
            if (decks >= 2) {
                const lane = vec2(bearing.sub(drift.mul(0.00135)), up.add(weather.r.mul(0.031)));
                const tails = u.noise(lane.mul(vec2(0.95, 10.2))).toVar();
                const tear = u.noise(lane.mul(vec2(2.9, 17.4)).add(folds.gr.mul(0.063)));
                const strands = tails.g.mul(0.52).add(tear.b.mul(0.48));
                const hem = smoothstep(0.5, 0.72, strands).mul(smoothstep(0.02, 0.09, up))
                    .mul(float(1).sub(smoothstep(0.12, 0.28, up))).mul(clearing.mul(-0.56).add(1));
                const line = mix(u.rose, sunlit.mul(1.14), smoothstep(0.25, 0.53, tails.r));
                col.assign(mix(col, line, hem.mul(0.62)));
                veil.addAssign(hem.mul(0.35));
            }
        }
        // The sun burns through thin cloud, not through a bank.
        col.addAssign(sunLight.mul(float(1.0).sub(clamp(veil, 0.0, 1.0).mul(0.8))));

        // ── Stars, where the hour's zenith is dark enough to show them (the blue hour) ──
        // One star at most in each cell of a 3D lattice of directions: round everywhere on the
        // dome, no seam. They come out overhead first and sink into the glow toward the sun.
        const dark = float(1.0).sub(smoothstep(0.035, 0.075, haLuma(u.zenith))).toVar();
        const starLayer = (scale, gain) => {
            const q = dir.mul(scale);
            const cell = floor(q);
            const h = vec3(
                fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))).mul(43758.5453)),
                fract(sin(dot(cell, vec3(269.5, 183.3, 246.1))).mul(43758.5453)),
                fract(sin(dot(cell, vec3(113.5, 271.9, 124.6))).mul(43758.5453)),
            ).toVar();
            const at = normalize(cell.add(h.mul(0.56).add(0.22)));
            const off = length(dir.sub(at)).mul(scale);
            // Never under a pixel: a sub-pixel star would shimmer as the camera breathes.
            const px = length(fwidth(dir)).mul(scale);
            const r = max(float(0.09), px.mul(0.7));
            const core = exp(off.mul(off).div(r.mul(r)).negate()).mul(float(0.09).div(r).pow(2.0));
            const mag = h.y.pow(6.0).mul(smoothstep(0.35, 0.5, h.x));
            const twinkle = sin(u.time.mul(h.z.mul(2.0).add(0.8)).add(h.x.mul(30.0))).mul(0.25).add(0.75);
            const tint = mix(vec3(1.0, 0.86, 0.74), vec3(0.76, 0.86, 1.0), h.z);
            return tint.mul(core.mul(mag).mul(twinkle).mul(gain));
        };
        // Skipped outright in the bright hours: a zero gain is not free.
        If(dark.greaterThan(0.01), () => {
            const stars = starLayer(60.0, 2.4).add(starLayer(140.0, 0.8));
            const overhead = smoothstep(0.06, 0.35, up).mul(float(1.0).sub(toward.pow(4.0).mul(0.9)));
            col.addAssign(stars.mul(dark).mul(overhead).mul(float(1.0).sub(clamp(veil.add(globe), 0.0, 1.0)))
                .mul(u.breath));
        });

        // ── A four-line clear: a ring of light opens over the sky from the Apex. Two of them, so
        //    a second one (a perfect clear's crown, a back-to-back, a level) opens beside the
        //    first instead of pulling it back to the Apex ──
        const toApex = normalize(u.apexPos.sub(cameraPosition));
        const angle = acos(clamp(dot(dir, toApex), -1.0, 1.0));
        const shockRing = (birth, strength) => {
            const age = u.time.sub(birth);
            const front = age.mul(SHOCK_SPEED);
            const live = step(0.0, age).mul(strength);
            const ringLight = haBell(angle.sub(front).div(float(0.017).add(front.mul(0.026))))
                .mul(exp(max(age, 0).mul(-1.35)));
            return ringLight.mul(1.45).mul(live);
        };
        // (One ring burns gold, the other in the ley's own colour: mixed, cyan and gold were sand.)
        const rings = vec3(1.25, 0.46, 0.17).mul(shockRing(u.shock.x, u.shock.y))
            .add(u.ley.mul(shockRing(u.shock.z, u.shock.w)));
        col.addAssign(rings.mul(u.flashScale));

        // ── A perfect clear's crown: rings of the spectrum open from the Apex, each colour a step
        //    behind the last, and a glory of rays stands round the crystal. Skipped outright at rest. ──
        const irisAge = u.time.sub(u.iris.x).toVar();
        If(irisAge.greaterThan(0.0).and(irisAge.lessThan(IRIS_LIFE)).and(u.iris.y.greaterThan(0.001)), () => {
            const env = exp(irisAge.mul(-0.7)).mul(smoothstep(0.0, 0.12, irisAge))
                .mul(float(1.0).sub(smoothstep(IRIS_LIFE - 0.9, IRIS_LIFE, irisAge)))
                .mul(u.iris.y)
                .mul(u.flashScale);
            const e1 = normalize(cross(toApex, vec3(0.0, 1.0, 0.0)));
            const e2 = cross(e1, toApex);
            const phi = atan(dot(dir, e2), dot(dir, e1)).toVar();
            // Nine unfolding petals echoed by the finer rays inside the crown.
            const petal = phi.mul(9).sub(irisAge.mul(0.65)).cos().mul(0.06)
                .add(0.92);
            const spectrumRing = (front, gain) => {
                const width = float(0.01).add(front.mul(0.013));
                const at = (lag) => haBell(angle.sub(front.sub(lag)).div(width));
                const rim = vec3(1.0, 0.68, 0.25).mul(at(0.0));
                const blend = phi.mul(6).cos().mul(0.5).add(0.5);
                const veilLight = mix(vec3(0.17, 0.76, 0.94), vec3(0.95, 0.23, 0.48), blend);
                return rim.add(veilLight.mul(at(width.mul(1.5)))).mul(gain);
            };
            const front = irisAge.mul(IRIS_SPEED);
            const spectra = spectrumRing(front, 1.1).add(spectrumRing(front.mul(petal).mul(0.77), 1.15))
                .add(spectrumRing(front.mul(float(1.43).sub(petal)), 0.8));
            const coarse = phi.mul(9.0).add(irisAge.mul(0.45)).cos().mul(0.5)
                .add(0.5);
            const fine = phi.mul(23.0).sub(irisAge.mul(0.7)).cos().mul(0.5)
                .add(0.5);
            const c2 = coarse.mul(coarse);
            const f2 = fine.mul(fine);
            const rays = c2.mul(c2).mul(c2).add(f2.mul(f2).mul(f2).mul(f2).mul(0.5));
            const glory = rays.mul(exp(angle.mul(-5.0))).mul(smoothstep(0.03, 0.1, angle)).mul(0.75);
            col.addAssign(spectra.add(mix(u.ley, vec3(1.0, 0.9, 0.72), 0.6).mul(glory)).mul(env));
        });
        // (The overdrive no longer lifts the whole dawn: a four-line clear's light is its pillars'
        // and its rings', so the sky keeps its depth at the payoff.)
        return col;
    })();

    const geometry = new THREE.SphereGeometry(9000, 48, 24);
    const part = haPart('HalcyonApexSky', geometry, material, -10);
    return part;
}
