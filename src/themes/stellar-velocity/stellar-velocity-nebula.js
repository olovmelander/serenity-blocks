/**
 * Stellar Velocity — the canyon and the sky behind it.
 *
 * The canyon of cloud the course runs down is painted once per frame into a reduced-resolution
 * target: gas is soft, so it does not need the screen's pixels. It is walked along the view ray,
 * front to back, with steps that grow with distance. What makes it read as a canyon lit from its
 * far end, and not as fog, is the light:
 *   - the sun stands at the end of the course, so every cloud is lit from BEHIND: a tap or two of
 *     the cloud toward the sun says how much of its light reaches a sample. Gas the light
 *     reaches glows in the palette's `glow`; gas in the cloud's own shade is dim, in its `deep`;
 *   - looking toward the sun, lit gas scatters the sun's own light forward: the silver edges;
 *   - the billows are dust: they glow less and hide more, so the heads of the walls stand dark
 *     against the lit gas behind them;
 *   - far cloud is taken by the haze the sun makes of the canyon's whole length;
 *   - every hoop on the course is a ring of light in the canyon, and every front (a lock's
 *     pulse, a clear's fronts, a level's) is a sheet of light that comes down it toward us and
 *     lights the walls as it passes.
 *
 * The backdrop then lays the target over the deep sky at the screen's own resolution: the far
 * stars (bunched forward and shifted through the starbow at speed), the sun, and, in a jump, the
 * tunnel. It reads the target through a small tent, which is what hides the march's steps: each
 * pixel of the target starts its walk at a different place, and neighbours average out.
 */

import * as THREE from 'three/webgpu';
import {
    Break,
    Fn,
    If,
    Loop,
    atan,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    positionGeometry,
    pow,
    screenCoordinate,
    screenUV,
    sin,
    smoothstep,
    sqrt,
    step,
    uniform,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    CANYON,
    CANYON_CODE_PEAK,
    CROWN_FIRE,
    FRONT_SLOTS,
    HOOP_LIGHTS,
    SUN_RING_SLOTS,
    TAU,
    svHash23,
    svPart,
    svPassMaterial,
    svBowShift,
    svShift,
    svStarbow,
    svTarget,
    svTrueRay,
    svViewRay,
} from './stellar-velocity-tsl.js';
import { BEACON_LIGHTS } from './stellar-velocity-voyage.js';

/** Canyon units of full cloud that put out 63% of the light behind them (gas, and dust). */
const EXTINCTION_GAS = 0.95;
const EXTINCTION_DUST = 0.26;
/** How far toward the sun the two shading taps reach (canyon units). */
const LIGHT_NEAR = 0.9;
const LIGHT_FAR = 3.2;
/** How steeply the cloud comes on past its edge (with the fine read, and without). */
const EDGE_FINE = 7.5;
const EDGE_COARSE = 4.0;
/** How far (in tiles) the slow field bends the place the cloud is read at. */
const WARP = 0.26;
/** The share of a lattice cell a far star spans on a desktop frame: what its light is set for. */
const STAR_SPREAD = 0.23;
/** The share of the sky's bunching the near cloud is shown with (all of it would be a fisheye). */
const CANYON_WARP = 0.5;
/** How much a long step softens the cloud's edge (per canyon unit of step). */
const EDGE_STEP_SOFT = 0.75;
/** The near wisps' read, in tiles per tile: fine enough that a wall a unit off is not magnified. */
const WISP_SCALE = 8.3;
/** The ionisation fronts' gain (the region scales it). */
const RIM_GAIN = 1.8;
/** Half the width of a level's colour wave (canyon units). */
const WAVE_EDGE = 1.6;
/** The most optical depth one coarse step may carry. */
const TAU_CAP_COARSE = 0.85;
/** Where the gas near the lens starts to thin, and where it is whole (canyon units from the eye). */
const NEAR_THIN_FROM = 0.55;
const NEAR_THIN_TO = 2.1;
/**
 * How fast a young star's light on the gas falls off (per square unit), and its gain: a tight,
 * saturated pocket round the star (spread wide, a warm light over the teal walls is grey).
 */
const BEACON_REACH = 4.5;
const BEACON_CAST = 4.0;
/** Past this distance from a ray (canyon units) a young star's light on the gas is not carried. */
const BEACON_SKIP = 2.3;

/**
 * @param {object} u  shared uniforms
 * @param {object} options
 * @param {number} options.march    steps along a ray
 * @param {boolean} options.detail  the second, finer read that frays the cloud's edges
 * @param {number} options.taps     reads of the cloud toward the sun per lit sample (0..2)
 * @param {boolean} options.lights  light the cloud with the hoops and the fronts
 * @param {number} options.skyLayers  lattices of far stars
 * @param {boolean} [options.beacons]  light the gas with the young stars in the walls (default: `lights`)
 */
export function createCanyon(u, {
    march = 36, detail = true, taps = 2, lights = true, skyLayers = 3, beacons = lights,
} = {}) {
    const {
        tile, stretch, clear, wall, outer, near, reach,
    } = CANYON;
    const texel = uniform(new THREE.Vector2(1 / 960, 1 / 540));
    /** This tier's steps as a share of High's: what the march's edge softening is tuned for. */
    const stepShare = Math.min(1, march / 40);

    /**
     * A world point in the canyon's own frame: wound round the course by a twist, slid by how
     * far we have come, shifted by a jump. One unit is one tile of the cloud, which is drawn out
     * along the course: the walls are streamers, not puffs.
     */
    const frame = (p) => {
        const turn = u.twist.mul(p.z.negate()).add(u.drift.x);
        const c = cos(turn);
        const s = sin(turn);
        return vec3(
            p.x.mul(c).sub(p.y.mul(s)),
            p.x.mul(s).add(p.y.mul(c)),
            p.z.sub(u.travel).div(stretch),
        ).add(u.shift).div(tile);
    };
    /**
     * How much more cloud there is at a point than the canyon needs before it shows: nothing
     * reaches into the open channel round the course, the walls stand off it, a slow field
     * opens them into separate masses with the deep sky between, and past them there is nothing.
     */
    const fieldOf = (base, slow, radius) => {
        const shape = base.r.mul(0.58).add(base.b.mul(0.42));
        // The region says how far the walls stand (a gorge brings them in, a clearing pushes
        // them back) and how much cloud there is.
        const scale = u.region.x;
        const open = smoothstep(scale.mul(clear * 0.5), scale.mul(wall), radius);
        const beyond = smoothstep(wall + 0.8, outer, radius);
        const need = mix(float(1.2), float(0.57), open).add(beyond.mul(0.8)).sub(slow.sub(0.5).mul(1.05))
            .add(u.region.y);
        return shape.sub(need);
    };

    const paint = Fn(() => {
        const st = uv();
        const seenRay = svViewRay(u, st).toVar();
        // The canyon bunches forward with the sky, but less: it is near.
        const ray = svTrueRay(seenRay, u.warp.mul(CANYON_WARP)).toVar();
        const toSun = vec3(0.0, 0.0, -1.0);
        // Forward scatter: how nearly this ray looks into the sun.
        const cosSun = max(ray.z.negate(), 0.0).toVar();
        const toward = pow(cosSun, 12.0).mul(0.85).add(cosSun.mul(cosSun).mul(0.15)).toVar();
        // Four strata in each 2x2 square, exactly cancelled by canyonSoft's half-texel taps.
        // A second, 4x4 order survived those taps as a diamond grid along the silhouette.
        const cell = floor(screenCoordinate.xy).mod(2.0);
        const jitter = cell.x.mul(2.0).add(cell.y.mul(3.0)).mod(4.0).add(0.5)
            .mul(0.25)
            .toVar();
        // What the sun makes of the canyon's whole length: far cloud is taken by it, dim
        // away from the sun and bright round it.
        // The glow at full strength: the hue the gas answers a front in.
        const glowTone = u.glow.div(max(max(u.glow.x, u.glow.y), max(u.glow.z, 1e-3))).mul(1.15).toVar();
        const haze = u.deep.mul(0.035).add(u.glow.mul(0.05))
            .add(u.glow.mul(toward.mul(0.24)))
            .add(mix(u.accent, u.sunCol, 0.5).mul(toward.mul(toward).mul(toward).mul(0.105)))
            .toVar();

        // Cloud only stands between the open channel and the canyon's outer edge, so a ray is
        // walked from where it leaves the one to where it leaves the other: every step then
        // takes it the same share further from the course, whichever way it looks.
        const aside = max(length(ray.xy), 0.004).toVar();
        const t0 = clamp(u.region.x.mul(wall * 0.35).sub(0.2).div(aside), near, reach * 0.45).toVar();
        const t1 = min(float(outer).div(aside), reach).toVar();
        const ratio = pow(t1.div(t0), 1 / march).toVar();

        const col = vec3(0.0).toVar();
        const trans = float(1.0).toVar();
        const t = t0.mul(pow(ratio, jitter)).toVar();
        // Which young stars this ray passes near enough for their light on the gas to show: its
        // closest approach to each, once per pixel. Past BEACON_SKIP a star's light on the gas is
        // under a hundredth of its pocket's, so the march does not carry it for this ray.
        const nearBeacon = [];
        if (beacons) {
            for (let k = 0; k < BEACON_LIGHTS; k++) {
                const a = u.beacons.element(k * 2);
                const v = a.xyz.sub(u.camPos);
                const along = clamp(dot(v, ray), t0, t1);
                const miss = v.sub(ray.mul(along));
                nearBeacon.push(step(dot(miss, miss), float(BEACON_SKIP * BEACON_SKIP))
                    .mul(step(float(k + 0.5), float(u.beaconLightCount))).toVar());
            }
        }

        Loop(march, () => {
            const ds = t.mul(ratio.sub(1.0)).toVar();
            const p = u.camPos.add(ray.mul(t)).toVar();
            const depth = p.z.negate().toVar();
            const radius = length(p.xy).toVar();
            const n0 = frame(p).toVar();
            // A slow read of the far volume bends the place the cloud is read at (so its masses
            // curl instead of standing as puffs) and says where the walls open.
            const slow = u.cloudFar(n0.mul(0.5)).toVar();
            const n = n0.add(slow.rgb.sub(0.5).mul(WARP)).toVar();
            // A step longer than the cloud's finest features reads the volume that has none.
            const blur = smoothstep(0.3, 1.05, ds).toVar();
            const base = vec4(0.0).toVar();
            If(blur.lessThan(0.02), () => {
                base.assign(u.cloud(n));
            }).ElseIf(blur.greaterThan(0.98), () => {
                base.assign(u.cloudFar(n));
            }).Else(() => {
                base.assign(mix(u.cloud(n), u.cloudFar(n), blur));
            });
            const field = fieldOf(base, slow.a, radius).toVar();
            let threads = null;
            if (detail) {
                // Streamers: fine filaments that run along the course. They are read from the
                // mipped grain in the canyon's own cylinder (round the course, out from it, and
                // slowly along it), at a level as coarse as the step is long: nothing aliases.
                const round = atan(n.y, n.x).div(TAU);
                const lod = clamp(ds.mul(2.2).log2().add(1.0), 0.0, 5.0).toVar();
                const grain = u.fbmLod(
                    vec2(round.mul(3.0).add(n.z.mul(0.5)), radius.mul(0.16).add(n.z.mul(1.0))),
                    lod,
                ).toVar();
                field.addAssign(grain.r.sub(0.5).mul(0.3).add(grain.g.sub(0.5).mul(0.14)));
                // Where the third field crosses its middle, a thread of glowing gas drawn out
                // along the course: the walls stream past. The ridge of a blurred read is lit
                // everywhere, so the threads fade out where the step is too long to hold them.
                const ridge = float(1.0).sub(grain.b.mul(2.0).sub(1.0).abs());
                threads = pow(ridge, 7.0).mul(float(1.0).sub(smoothstep(1.2, 3.2, lod))).mul(u.region.w).toVar();
            }
            // A cloud's edge is as soft as the step is long: a ramp narrower than the step is
            // crossed between two samples, and neighbouring pixels (each starting its walk at a
            // different place) draw it as combs and bands round the opening.
            // (Scaled by the tier's steps: a short march is long-stepped everywhere, and softened
            // by as much it would lose its walls.)
            const soften = float(1.0).div(ds.mul(EDGE_STEP_SOFT * stepShare).add(1.0)).toVar();
            If(field.greaterThan(detail ? -0.09 : 0.001), () => {
                const d = clamp(field.mul(soften.mul(EDGE_COARSE)), 0.0, 1.0).toVar();
                if (detail) {
                    // Filaments ride on the masses and fray their edges, where a step is short
                    // enough to see them.
                    const room = float(1.0).sub(blur);
                    If(room.greaterThan(0.01), () => {
                        const fine = u.cloud(n.mul(3.0).add(base.rgb.sub(0.5).mul(0.2))).toVar();
                        const fray = fine.g.sub(0.4).mul(0.3).add(fine.b.sub(0.5).mul(0.16)).mul(room)
                            .toVar();
                        // Close to the lens a wall is magnified far past the volume's detail: a
                        // finer read wisps its edges there, so the near gas streams instead of
                        // standing as soft cotton.
                        const close = float(1.0).sub(smoothstep(1.6, 5.0, t)).toVar();
                        If(close.greaterThan(0.01), () => {
                            const wisp = u.cloud(n.mul(WISP_SCALE).add(fine.rgb.sub(0.5).mul(0.07)));
                            fray.addAssign(wisp.g.sub(0.45).mul(0.24).add(wisp.r.sub(0.5).mul(0.12)).mul(close));
                        });
                        d.assign(clamp(field.add(fray).mul(soften.mul(mix(float(EDGE_COARSE), float(EDGE_FINE), room))), 0.0, 1.0));
                    });
                }
                // Gas within a unit or two of the lens is magnified past any detail it has: it
                // thins as it comes, and we see past it to the walls (and fly through it).
                d.mulAssign(smoothstep(NEAR_THIN_FROM, NEAR_THIN_TO, t));
                If(d.greaterThan(0.004), () => {
                    // A level's new colour comes down the canyon from the sun: gas nearer than its
                    // wave is still in the old palette.
                    const old = float(1.0).sub(smoothstep(u.wave.sub(WAVE_EDGE), u.wave.add(WAVE_EDGE), depth)).toVar();
                    const glowS = mix(u.glow, u.glowOld, old).toVar();
                    const deepS = mix(u.deep, u.deepOld, old).toVar();
                    const accentS = mix(u.accent, u.accentOld, old).toVar();
                    // ── How much of the sun's light reaches this sample ──
                    let lit = float(0.4);
                    if (taps > 0) {
                        const toward1 = toSun.mul(LIGHT_NEAR / (tile * stretch));
                        let shade = clamp(fieldOf(u.cloudFar(n.add(toward1)), slow.a, radius).mul(EDGE_COARSE), 0.0, 1.0).mul(2.2);
                        if (taps > 1) {
                            const toward2 = toSun.mul(LIGHT_FAR / (tile * stretch));
                            shade = shade.add(
                                clamp(fieldOf(u.cloudFar(n.add(toward2)), slow.a, radius).mul(EDGE_COARSE), 0.0, 1.0).mul(3.3),
                            );
                        } else shade = shade.mul(2.3);
                        lit = exp(shade.negate()).toVar();
                    }
                    // The canyon ahead stands between the sun and the gas deep in its walls: only
                    // what faces the open channel, and what stands where the walls open, is lit.
                    const buried = smoothstep(clear * 0.9, wall + 0.6, radius).mul(smoothstep(0.25, 0.65, slow.a));
                    lit = lit.mul(float(1.0).sub(buried.mul(0.72))).toVar();
                    // The billows are dust: dark heads on the walls (more of them in a region of
                    // dust lanes).
                    const dusty = clamp(smoothstep(0.5, 0.86, base.b).mul(smoothstep(0.25, 0.9, d)).mul(u.region.z), 0.0, 1.0).toVar();
                    const clean = float(1.0).sub(dusty.mul(0.9)).toVar();
                    // The gas is lit from behind: what the sun reaches burns in the glow, the more
                    // the nearer the ray looks into the sun (the walls seen side-on are dark);
                    // what it does not is the nebula's own shade, lit only by the gas round it.
                    const phase = cosSun.mul(cosSun).mul(0.26).add(toward.mul(1.0)).add(0.07);
                    const sunlit = glowS.mul(lit.mul(phase)).mul(1.35);
                    const hot = smoothstep(0.3, 0.85, base.a).toVar();
                    const shaded = deepS.mul(float(1.0).sub(lit).mul(0.036).add(0.013)).mul(hot.mul(1.2).add(0.35));
                    // Ionised gas glows by itself: where the slow field runs hot in the glow, where
                    // it runs cool in the shade's colour, so the walls are zoned like a nebula. (Not
                    // in the third colour: laid over the glow, a complement greys it.)
                    const own = mix(deepS.mul(1.3), glowS, hot).mul(hot.mul(0.055).add(0.009));
                    // The sun's own light, scattered forward by the gas it reaches most, in the
                    // third colour: the canyon is warm round the sun and cool away from it.
                    const silver = mix(accentS, u.sunCol, 0.1).mul(lit.mul(lit).mul(lit)).mul(toward)
                        .mul(u.sunGain.mul(0.4).add(0.6))
                        .mul(1.6);
                    // Where the light grazes a dark head, its rim burns in that colour too.
                    const rim = accentS.mul(lit.mul(dusty).mul(toward.mul(1.2).add(0.07)));
                    // The threads glow in the glow, whiter where the sun reaches them.
                    const strands = threads
                        ? mix(glowS, u.sunCol.mul(0.7), lit.mul(0.15)).mul(threads)
                            .mul(lit.mul(0.6).add(0.052))
                            .mul(0.55)
                        : vec3(0.0);
                    // The ionisation front: where the sun's light still reaches gas that is thin
                    // (a cloud's sunward skin, the frayed edge of a wall), the gas burns bright
                    // in the glow and toward the sun's own white. Dense gas behind it is in its
                    // own shade, so the masses stand dark with burning edges.
                    // (Lit by how much of the sun's light reaches it, never by a band of density:
                    // a term that lives in a thin shell of density draws the march's slices as
                    // contours.)
                    const front = mix(glowS.mul(1.25), u.sunCol, lit.mul(0.13)).mul(lit.mul(lit).mul(lit))
                        .mul(toward.mul(1.6).add(0.05))
                        .mul(u.region2.y.mul(RIM_GAIN));
                    const glowing = sunlit.add(shaded).add(own).add(silver).add(strands)
                        .add(taps > 0 ? front : vec3(0.0));
                    const light = glowing.mul(clean).add(rim).toVar();
                    if (beacons) {
                        // The young stars in the walls light the gas round them from within.
                        const nursery = vec3(0.0).toVar();
                        for (let k = 0; k < BEACON_LIGHTS; k++) {
                            If(nearBeacon[k].greaterThan(0.5), () => {
                                const a = u.beacons.element(k * 2);
                                const c = u.beacons.element(k * 2 + 1);
                                const dv = p.sub(a.xyz);
                                const fall = float(1.0).div(float(1.0).add(dot(dv, dv).mul(BEACON_REACH)));
                                nursery.addAssign(c.rgb.mul(c.w.mul(fall).mul(fall)));
                            });
                        }
                        // Where a star's light is the most of what the gas holds, the gas takes its
                        // colour (added over the teal walls, a warm light is grey).
                        const held = clamp(max(max(nursery.x, nursery.y), nursery.z).mul(BEACON_CAST), 0.0, 1.0);
                        light.assign(light.mul(float(1.0).sub(held.mul(0.75)))
                            .add(nursery.mul(clean.mul(0.85).add(0.15)).mul(BEACON_CAST)));
                    }
                    if (lights) {
                        const cast = vec3(0.0).toVar();
                        const swept = vec3(0.0).toVar();
                        // Every hoop is a ring of light standing in the canyon, and every front a
                        // sheet of light coming down it. Their slots are unrolled, each behind a
                        // branch on the live count (the same for every pixel, so idle slots cost
                        // nothing): a loop nested in the march was miscompiled on ANGLE's D3D11
                        // path, which washed the WebGL2 canyon in the hoops' colours.
                        for (let k = 0; k < HOOP_LIGHTS; k++) {
                            If(u.hoopLightCount.greaterThan(k), () => {
                                const a = u.hoopLights.element(k * 2);
                                const c = u.hoopLights.element(k * 2 + 1);
                                const dz = depth.sub(a.x);
                                const dr = radius.sub(a.y);
                                const fall = float(1.0).div(float(1.0).add(dz.mul(dz).add(dr.mul(dr)).mul(1.5)));
                                cast.addAssign(c.rgb.mul(a.z.mul(fall).mul(fall)));
                            });
                        }
                        for (let k = 0; k < FRONT_SLOTS; k++) {
                            If(u.frontCount.greaterThan(k), () => {
                                const a = u.fronts.element(k * 2);
                                const c = u.fronts.element(k * 2 + 1);
                                const x = depth.sub(a.x).div(a.y);
                                swept.addAssign(c.rgb.mul(a.z.mul(exp(x.mul(x).negate()))));
                            });
                        }
                        // The gas answers a hoop in the hoop's colour, a little in its own; a
                        // front excites it, so it answers mostly in its own glow (a white front
                        // answered in white is a grey veil over the canyon).
                        light.addAssign(cast.mul(mix(vec3(1.0), glowS.add(deepS).mul(1.4), 0.5)).mul(clean).mul(0.6));
                        light.addAssign(swept.mul(mix(vec3(1.0), glowTone, 0.8)).mul(clean).mul(0.6));
                    }
                    light.assign(mix(light, haze, smoothstep(7.0, reach * 0.85, t).mul(clamp(u.region2.z.mul(0.66), 0.0, 0.85))));
                    light.mulAssign(u.breath.mul(0.75).add(0.25));
                    const extinction = mix(float(EXTINCTION_GAS), float(EXTINCTION_DUST), dusty);
                    // A long step may not be opaque by itself: a few steps share the pixel, so
                    // it is not whichever billow its jittered first step fell in.
                    const capTau = mix(float(6.0), float(TAU_CAP_COARSE / stepShare), smoothstep(0.35, 1.4, ds));
                    const a = float(1.0).sub(exp(min(d.mul(ds).div(extinction), capTau).negate()));
                    col.addAssign(light.mul(trans).mul(a));
                    trans.mulAssign(float(1.0).sub(a));
                });
            });
            t.mulAssign(ratio);
            If(trans.lessThan(0.015), () => {
                Break();
            });
        });
        // In a jump there is no canyon: we have left it.
        const there = float(1.0).sub(u.jump);
        const light = col.mul(there);
        const through = mix(float(1.0), trans, there);
        if (!u.floatTarget) return vec4(sqrt(clamp(light.div(CANYON_CODE_PEAK), 0.0, 1.0)), through);
        return vec4(light, through);
    });

    const material = svPassMaterial('StellarVelocityCanyonPass', paint());
    const quad = new THREE.QuadMesh(material);
    quad.name = 'StellarVelocityCanyonPass';
    let target = svTarget(4, 4, 'stellar-velocity-canyon-target', u.floatTarget);
    u.targetTex.value = target.texture;

    // ── The backdrop: the deep sky, the sun, the canyon laid over them, the tunnel ──

    /** Far stars on one lattice of the sky: light summed over the cell a direction falls in. */
    const starLayer = (dir, scale, seed, spread) => {
        const p = dir.mul(scale).add(seed);
        const cell = floor(p);
        const f = fract(p).sub(0.5);
        const h = svHash23(cell.xy.add(cell.z.mul(vec2(37.0, 17.0))));
        const g = svHash23(cell.xy.add(cell.z.mul(vec2(-11.0, 53.0))).add(4.7));
        const at = vec3(h.x, h.y, g.x).sub(0.5).mul(0.7);
        const away = length(f.sub(at));
        // A few bright ones, a great many faint ones.
        const mag = pow(h.z, 9.0).mul(2.6).add(pow(g.y, 3.0).mul(0.16));
        const core = float(1.0).sub(smoothstep(0.0, spread, away));
        return vec4(mix(vec3(1.0, 0.86, 0.72), vec3(0.74, 0.86, 1.0), g.z), core.mul(core).mul(mag));
    };

    /**
     * The canyon's target through a small tent: neighbours start their walks at different places.
     * Four bilinear taps half a texel off each way are a [1 2 1] × [1 2 1] filter, which cancels
     * the 2 × 2 part of the march's ordered starts exactly and halves the rest.
     */
    const canyonSoft = (st) => {
        const o = texel.mul(0.5);
        return u.canyonAt(st.add(vec2(o.x, o.y)))
            .add(u.canyonAt(st.add(vec2(o.x.negate(), o.y))))
            .add(u.canyonAt(st.add(vec2(o.x, o.y.negate()))))
            .add(u.canyonAt(st.sub(vec2(o.x, o.y))))
            .mul(0.25);
    };

    // The thin turbulent skin of the gas. Intersect the canyon in its own moving frame.
    // These reads need a pixel footprint, so do them once here, outside the volume loop.
    const skin = (ray, off, canyon) => {
        const side = max(length(ray.xy), 0.06);
        const depth = ray.z.negate().mul(2.65).div(side).toVar();
        const angle = atan(ray.y, ray.x).add(u.drift.x).add(u.twist.mul(depth)).div(TAU);
        const course = depth.add(u.travel).sub(u.shift.z).div(tile * stretch);
        const place = vec2(angle.mul(4.0).add(u.shift.x), course.add(u.shift.y)).toVar();
        const lod = clamp(float(0.45).div(side).log2().add(u.warp.mul(1.5)), 0.0, 3.0).toVar();
        const body = u.fbmLod(place, lod).toVar();
        const flow = place.add(body.rg.sub(0.5).mul(0.24)).toVar();
        const roll = u.fbmLod(flow.mul(vec2(2.0, 1.0)).add(body.ba.mul(0.14)), lod).toVar();
        const lace = u.fbmLod(flow.mul(vec2(5.0, 3.0)).add(roll.rg.mul(0.43)), lod).toVar();
        const grain = detail ? u.fbmLod(place.mul(vec2(17, 26)).add(lace.ba.mul(0.68)), lod).r : lace.g;
        const clouds = body.g.mul(0.28).add(roll.r.mul(0.25)).add(lace.b.mul(0.25)).add(grain.mul(0.22))
            .toVar();
        const fire = smoothstep(0.31, 0.72, clouds).toVar();
        const fold = roll.a.add(lace.r.sub(0.5).mul(0.28)).add(grain.sub(0.5).mul(0.11)).toVar();
        const torn = smoothstep(0.25, 0.76, body.b.add(lace.g.sub(0.5).mul(0.6)));
        const fibre = exp(fold.sub(0.5).abs().mul(-46.0)).mul(torn).mul(u.region.w);
        const dust = smoothstep(0.41, 0.59, fold).mul(u.region.z.mul(0.49));
        const shadow = float(1.0).sub(min(dust, 0.87)).mul(fire.mul(fire).mul(2.65).add(0.095));
        const old = float(1.0).sub(smoothstep(u.wave.sub(WAVE_EDGE), u.wave.add(WAVE_EDGE), depth));
        const hot = mix(u.dust, u.dustOld, old);
        const cool = mix(u.glow, u.glowOld, old);
        const tint = smoothstep(0.55, 0.79, body.a.add(roll.g.sub(0.5).mul(0.36)).add(u.drift.y.mul(0.16)));
        const edge = smoothstep(0.13, 0.35, off);
        const lamina = float(1.0).sub(canyon.a).mul(0.85).add(torn.mul(0.37))
            .mul(edge)
            .toVar();
        const light = canyon.rgb.toVar();
        const peak = max(max(light.r, light.g), light.b);
        const dye = mix(cool, hot, tint);
        const lit = mix(light, hot.mul(peak), tint.mul(0.93));
        const sparks = fire.mul(fire).mul(fire).mul(fire);
        const burn = mix(dye, u.sunCol, sparks.mul(0.12));
        const laceLight = burn.mul(fibre.mul(0.16).add(sparks.mul(0.56))).mul(lamina).mul(u.breath);
        return vec4(lit.mul(shadow).add(laceLight), canyon.a);
    };

    const backdropFn = Fn(() => {
        const st = screenUV;
        const seenRay = svViewRay(u, st).toVar();
        const seen = clamp(seenRay.z.negate(), -1.0, 1.0).toVar();
        const beta = u.warp;
        const trueRay = svTrueRay(seenRay, beta).toVar();
        // log2 of the Doppler factor: what the starbow is read from. The sky is squeezed by the
        // factor itself, so a star keeps its size on screen by growing with it in the lattice.
        const shift = svShift(seen, beta).toVar();
        const factor = pow(float(2.0), shift).toVar();

        // ── The deep sky and its far stars ──
        const around = atan(trueRay.y, trueRay.x).div(TAU);
        const far = u.fbm(vec2(around.mul(2.0), trueRay.z.mul(0.7)));
        // A few faint clouds of the nebula's own colours, far beyond the canyon.
        const sky = u.skyCol.mul(far.r.mul(0.95).add(0.24))
            .add(u.deep.mul(smoothstep(0.52, 0.9, far.g).mul(0.022)))
            .add(u.glow.mul(smoothstep(0.6, 0.95, far.b).mul(0.012)))
            .toVar();
        // A broken stream of distant suns. Its knots stay fixed on the sky
        // while gas and nearby particles slide across them at different speeds.
        const cluster = smoothstep(0.4, 0.83, far.g.add(far.a.sub(0.5).mul(0.55))).toVar();
        const stars = vec3(0.0).toVar();
        const bow = svStarbow(svBowShift(seen, beta)).toVar();
        const tinted = smoothstep(0.04, 0.5, beta);
        for (let i = 0; i < skyLayers; i++) {
            const scale = [150, 96, 62][i];
            // A star is a pixel and a bit wide whatever the buffer's size. On a small buffer (a
            // phone, a scaled-down frame) that is a large share of its lattice cell: it is held
            // inside the cell, and its light is spread over the larger pixels it now covers, or
            // the sky fills with snow.
            const want = u.pixelAngle.mul(scale * 1.25).mul(max(factor, 0.5));
            const spread = min(want, 0.4);
            const thin = min(float(STAR_SPREAD).div(want), 1.0);
            const s = starLayer(trueRay, scale, vec3(11.3 * (i + 1), 7.1 * (i + 2), 3.7 * (i + 3)), spread);
            stars.addAssign(mix(s.rgb.mul(u.starTint), bow, tinted).mul(s.a.mul(thin).mul(thin)));
        }
        // Light piles up ahead and thins out behind.
        // At speed the far stars are squeezed into a haze of points: they give way to the
        // near stars' trails and to the starbow.
        stars.mulAssign(cluster.mul(2.25).add(0.66));
        stars.mulAssign(clamp(factor, 0.5, 2.0).mul(float(1.0).sub(smoothstep(0.08, 0.6, beta).mul(0.88))));
        // Starlight too faint and too many to count: at speed it is the starbow itself.
        // A soft ring of it stands round the sun, every band in its place.
        const band = svBowShift(seen, beta);
        const hush = bow.mul(beta.mul(beta)).mul(exp(band.mul(band).mul(-1.1))).mul(0.17);

        // ── The sun ──
        const off = sqrt(max(float(2.0).sub(seen.mul(2.0)), 0.0)).toVar(); // radians off the course, about
        const disc = exp(off.mul(off).mul(-14000.0)).mul(85.0);
        const halo = float(1.0).div(float(1.0).add(off.mul(off).mul(1650.0))).mul(0.62);
        const air = float(1.0).div(float(1.0).add(off.mul(off).mul(56.0))).mul(0.011);
        // Its corona: fine rays round the disc, turning slowly, reaching out a few degrees (and
        // read only there: past them it has faded to nothing).
        const corona = float(0.0).toVar();
        If(off.lessThan(0.22), () => {
            const about = atan(seenRay.y, seenRay.x).div(TAU);
            const wind = u.time.mul(u.drift.w);
            const fan = u.fbmLod(vec2(about.mul(5.0).add(wind.mul(0.008)), off.mul(1.8).sub(wind.mul(0.07))), 1);
            const rays = pow(fan.r, 4.0).mul(3.2).add(pow(fan.g, 7.0).mul(4.4)).add(0.08);
            const fine = u.fbmLod(vec2(about.mul(23.0).add(fan.b.mul(0.32)), off.mul(2.0).sub(wind.mul(0.15))), 1);
            const plasma = rays.mul(fine.a.mul(1.5).add(0.3)).add(pow(fine.b, 6.0).mul(1.7));
            const fade = float(1.0).sub(smoothstep(0.09, 0.22, off));
            corona.assign(plasma.mul(exp(off.mul(-29.0))).mul(fade).mul(1.75));
        });
        // (Its disc is white; the light it throws into the gas is the gas's own colour.)
        const sun = u.sunCol.mul(disc).add(mix(u.sunCol, u.glow.mul(2.0), 0.62).mul(halo))
            .add(mix(u.sunCol, u.glow.mul(2.0), 0.8).mul(corona))
            .add(mix(u.sunCol, u.glow.mul(2.0), 0.8).mul(air))
            .mul(u.sunGain);

        // Rings of light leaving the sun (a comet taken, a gear, gold, an arrival, a new colour,
        // the run's end): a bright edge and a little light trailing inside it. Each slot is
        // unrolled behind a branch on the live count, as in the march.
        const flare = vec3(0.0).toVar();
        for (let k = 0; k < SUN_RING_SLOTS; k++) {
            If(u.sunRingCount.greaterThan(k), () => {
                const a = u.sunRings.element(k * 2);
                const c = u.sunRings.element(k * 2 + 1);
                const x = off.sub(a.x).div(a.y);
                const edge = exp(x.mul(x).negate());
                const inner = exp(min(x, 0.0).mul(0.35)).mul(step(x, 0.0)).mul(0.2);
                flare.addAssign(c.rgb.mul(a.z.mul(edge.add(inner))));
            });
        }
        // The channel is dark between the sun and the first billows. Its uneven,
        // breathing rim moves with the heading and stands farther out in a clearing.
        const gasRay = svTrueRay(seenRay, u.warp.mul(CANYON_WARP)).toVar();
        const raw = canyonSoft(st).toVar();
        const skinLight = skin(gasRay, off, raw);
        const rimUv = vec2(atan(gasRay.y, gasRay.x).div(TAU).mul(3.0), u.travel.div(tile * stretch));
        const rimNoise = u.fbmLod(rimUv.add(vec2(u.drift.x, off)), 1.0);
        const hole = u.region.x.mul(0.156).add(rimNoise.b.sub(0.5).mul(0.20)).add(u.drift.y.mul(0.035));
        const opening = smoothstep(hole.mul(0.62), hole.mul(1.24), off);
        const canyon = mix(vec4(0.0, 0.0, 0.0, 1.0), skinLight, opening).toVar();
        const behind = sky.add(stars.add(hush).mul(u.breath)).add(sun.mul(u.breath.mul(0.8).add(0.2))).add(flare);
        const out = behind.mul(canyon.a).add(canyon.rgb.mul(float(1).sub(min(u.crown, 1).mul(0.52)))).toVar();
        // Sparse young stars on the near side of the veil. A bright core with
        // two thin rays fades well inside its own cell on either backend.
        if (skyLayers > 1) {
            const skyPlane = seenRay.xy.div(float(1.0).add(seen).max(0.6)).mul(52.0).add(82.0);
            const seed = svHash23(floor(skyPlane));
            If(seed.z.greaterThan(0.935), () => {
                const delta = fract(skyPlane).sub(0.5).sub(seed.xy.sub(0.5).mul(0.55)).toVar();
                const d = length(delta);
                const r = max(0.026, u.pixelAngle.mul(17));
                const heart = exp(dot(delta, delta).div(r.mul(r)).negate());
                const cross = exp(min(delta.x.abs(), delta.y.abs()).mul(-68.0)).mul(exp(d.mul(-14)));
                const shine = sin(u.time.mul(1.45).add(seed.x.mul(TAU))).mul(0.26).add(0.74);
                const power = smoothstep(0.935, 1.0, seed.z).mul(shine).mul(u.breath).mul(float(1.0).sub(tinted));
                const glow = heart.mul(2.7).add(cross.mul(0.6)).add(exp(d.mul(-17.0)).mul(0.18));
                out.addAssign(mix(vec3(1.0, 0.57, 0.26), u.starTint, seed.y).mul(power).mul(glow)
                    .mul(float(1.0).sub(smoothstep(0.13, 0.22, d))));
            });
        }

        // ── The jump: a tunnel of light running out of the sun ──
        If(u.jump.greaterThan(0.002), () => {
            const crown = min(u.crown, 1.0).toVar();
            const run = u.jumpClock;
            // Under a perfect clear the lanes wind around the heading. Curvature
            // levels off outside the mouth, keeping peripheral motion readable.
            const curl = off.mul(1.9).add(0.18).log2().mul(crown.mul(0.074).add(0.022));
            const round = atan(seenRay.y, seenRay.x).div(TAU)
                .add(curl.add(run.mul(crown.mul(0.066).add(0.012))).mul(u.drift.w)).toVar();
            // How far off the course, as a depth down the tunnel: its mouth is the sun.
            const down = float(1.0).div(max(off, 0.02));
            const a1 = u.fbmLod(vec2(round.mul(3.0), down.mul(0.045).add(run.mul(0.35))), 0);
            const a2 = u.fbmLod(vec2(round.mul(9.0).add(0.37), down.mul(0.11).add(run.mul(0.81))), 0);
            const a3 = u.fbmLod(vec2(round.mul(24.0).add(0.71), down.mul(0.2).add(run.mul(1.67))), 1);
            const ropes = pow(clamp(a1.r.mul(0.6).add(a2.g.mul(0.4)), 0.0, 1.0), 4.0);
            const threads = pow(a3.b, 8.0).mul(a2.r.add(0.3));
            // Wider off the course: the walls of the tunnel are near us.
            const wallness = smoothstep(0.0, 0.9, off);
            // The tunnel is made of the nebula we left: its two glows in broad lanes round the
            // course, its third colour in streaks, and starlight in the threads.
            const lane = mix(u.glow, u.deep, smoothstep(0.36, 0.64, a1.b)).mul(2.45);
            // A perfect clear crowns the jump: the mouth flares, the threads burn gold, and the
            // streaks of the third colour become lanes of the crown's gold, wider, beside the
            // nebula's own (laid over its lanes, gold would grey them).
            const streak = smoothstep(mix(float(0.62), float(0.5), crown), mix(float(0.86), float(0.7), crown), a2.b);
            const gold = vec3(1.0, 0.36, 0.045);
            // A blue lane reaches gold by way of rose: straight across, it is grey between.
            const third = mix(u.dust.mul(2.1), gold.mul(3.7), crown);
            const way = mix(mix(lane, third, 0.5), vec3(1.0, 0.045, 0.26).mul(1.9), crown);
            const tint = mix(mix(lane, way, smoothstep(0.0, 0.5, streak)), third, smoothstep(0.5, 1.0, streak));
            const heart = mix(u.glow, gold, crown);
            const eye = float(1).div(float(1).add(off.mul(off).mul(1700)));
            const mouth = mix(u.sunCol, vec3(...CROWN_FIRE), crown).mul(eye.mul(4.5))
                .add(heart.mul(exp(off.mul(-8.0))).mul(0.76));
            // Four twisting ridges, one for each line. At the crown they split
            // into eight gilded strands with a white filament on the leading edge.
            const crest = round.mul(TAU * 4).add(a1.a.mul(0.66));
            const seam = mix(cos(crest), cos(crest.mul(2)), crown);
            const silk = exp(seam.sub(1.0).mul(18.0)).mul(a2.a.add(0.18));
            const edge = exp(seam.sub(1.0).mul(170.0)).mul(a3.g);
            const ribbon = mix(u.glow, gold, crown).mul(silk.mul(1.24))
                .add(mix(u.accent, vec3(...CROWN_FIRE), crown).mul(edge.mul(2.6)));
            const thread = mix(tint, mix(u.sunCol, vec3(...CROWN_FIRE), crown), crown.mul(0.3).add(0.16));
            const walls = tint.mul(ropes.mul(1.92)).add(thread.mul(threads.mul(crown.mul(5.0).add(7.0))))
                .mul(wallness.mul(0.94).add(0.06))
                .add(ribbon.mul(smoothstep(0.04, 0.32, off)));
            out.assign(mix(out, walls.add(mouth), u.jump));
        });
        return vec4(max(out, vec3(0.0)), 1.0);
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const backdrop = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    backdrop.name = 'StellarVelocityBackdrop';
    backdrop.fog = false;
    backdrop.vertexNode = vec4(positionGeometry.xy, 1.0, 1.0);
    backdrop.colorNode = backdropFn();
    const part = svPart('StellarVelocityBackdrop', geometry, backdrop, -100);

    part.pass = { quad, material };
    // When the tunnel covers the sky, the pass always produces black with full
    // transmission. Paint that once so nearby stars and beacons still sample a
    // valid texture, then spare the march until the first frame of the exit.
    let tunnelPainted = false;
    /** Size the target for a drawing buffer and a tier's scale. Returns true if it was rebuilt. */
    part.resize = (bufferWidth, bufferHeight, scale) => {
        const w = Math.max(2, Math.round(bufferWidth * scale));
        const h = Math.max(2, Math.round(bufferHeight * scale));
        if (target.width === w && target.height === h) return false;
        tunnelPainted = false;
        target.dispose();
        target = svTarget(w, h, 'stellar-velocity-canyon-target', u.floatTarget);
        u.targetTex.value = target.texture;
        texel.value.set(1 / w, 1 / h);
        return true;
    };
    /** Paint the canyon for this frame (the camera uniforms must be current). */
    part.render = (renderer) => {
        if (!renderer || typeof renderer.setRenderTarget !== 'function') return false;
        const tunnel = u.jump.value === 1;
        if (tunnel && tunnelPainted) return false;
        const previous = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
        renderer.setRenderTarget(target);
        quad.render(renderer);
        renderer.setRenderTarget(previous);
        tunnelPainted = tunnel;
        return true;
    };
    part.target = () => target;
    part.dispose = () => {
        target.dispose();
        material.dispose();
    };
    part.march = march;
    return part;
}
