/**
 * Galaxy — the disc: gas, dust and the bulge, as one volume.
 *
 * One box round the disc, shaded per view ray in the galaxy's own frame. The ray is walked
 * through the slab in layers that crowd toward the midplane (where the dust lies), front to
 * back, each layer adding its light through what the dust before it lets pass:
 *
 *   old disc    the warm light of the old stars: an exponential, a little brighter in the arms;
 *   arms        the young blue light: a two-armed logarithmic spiral whose phase is torn by
 *               noise read in the spiral's own coordinates, so its clumps run along the arms;
 *   nurseries   knots of glowing gas on the trailing, outer edge of each arm;
 *   dust        feathered lanes on the inner edge of each arm. They take the blue first, so
 *               light seen through thin dust reddens before it goes out;
 *   bar         the short bar the arms leave from.
 *
 * The bulge is not marched: its light along the ray is a closed form, split at the midplane —
 * the half in front of the dust arrives whole, the half behind it through the lanes. That split
 * is what draws the dark lanes across the near side of the bulge and hides them on the far side.
 *
 * What gameplay writes into the disc is read once per pixel, where the ray meets the midplane:
 * the rings a lock's seed sends out round its nursery, the fronts of a clear running out from
 * the nucleus, and the rings a chain of clears stands round it.
 *
 * `march: 1` is the thin-disc solution: one sample on the midplane and the layers' thicknesses
 * as closed-form path lengths.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    clamp,
    cos,
    exp,
    float,
    floor,
    length,
    log,
    log2,
    max,
    min,
    mix,
    normalize,
    positionLocal,
    screenCoordinate,
    sin,
    smoothstep,
    sqrt,
    step,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    GALAXY, MAX_RINGS, NOISE_SIZE, TAU, gxArmAngle, gxArmReach, gxBell, gxFxMaterial, gxHash21, gxHash33, gxLuma,
    gxPart,
    gxPulseLight,
    gxRippleLight,
    gxWaveLight,
} from './galaxy-tsl.js';

/** Layer thicknesses (1/e half-heights): the young gas, the old stars, the dust. */
const H_GAS = 2.3;
const H_OLD = 4.3;
const H_DUST = 1.25;
/** How many times the feather noise repeats round the disc (an integer: the seam must close). */
const FEATHER_REPEAT = 5;
/** The fine grain: tiles per light-unit. */
const FINE_SCALE = 1 / 17;
/**
 * The strands: the same noise read in the spiral's coordinates, squeezed about eight to one along
 * the arm, so its level lines run on as long filaments beside the ridge (gotcha #131: threads of an
 * isotropic field close on themselves). Tiles round the disc (integers: the seam must close) and
 * tiles per e-fold of radius.
 */
const STRAND_REPEAT = 14;
const STRAND_ALONG = 2.0;
/** The spurs: sheared out of the arm's own pitch, so they jut from the lane across the arm. */
const SPUR_REPEAT = 9;
const SPUR_SHEAR = 2.3;
const SPUR_ALONG = 1.3;
/** Emission per light-unit of path. */
const OLD_GAIN = 0.021;
const YOUNG_GAIN = 0.205;
const KNOT_GAIN = 0.52;
const BAR_GAIN = 0.06;
/** The ring of star formation where the arms leave the bar: its radius, half-width and light. */
const NUCLEAR_RING = 9.4;
const NUCLEAR_RING_WIDTH = 1.5;
const NUCLEAR_RING_GAIN = 0.138;
/** Extinction per light-unit at the heart of a lane; blue goes first. */
const DUST_GAIN = 1.0;
const DUST_RGB = [0.72, 1.0, 1.34];
/** The bulge and the cluster at its heart: face-on central brightness. */
const BULGE_PEAK = 1.8;
const CLUSTER_PEAK = 4.3;
const CLUSTER_RADIUS = 2.05;
const SQRT_PI = Math.sqrt(Math.PI);

/**
 * @param {object} u  shared galaxy uniforms
 * @param {object} opts
 * @param {number} opts.march   layers walked through the slab (1 = thin disc)
 * @param {number} opts.detail  noise reads per pixel (1 or 2)
 */
export function createDisc(u, { march = 10, detail = 2 } = {}) {
    const B = GALAXY.bound;
    const H = GALAXY.halfHeight;
    const R = GALAXY.radius;
    const RD = GALAXY.scaleLength;
    const material = gxFxMaterial('GalaxyDisc');
    material.side = THREE.FrontSide;
    const steps = Math.max(1, Math.round(march));

    /**
     * The grain of the disc where the ray meets the midplane: two reads of the noise, shared by
     * every layer of the walk. Read per layer instead, a cloud is a column through the whole slab
     * and a leaning view smears it along the ray; read once, the clouds keep their edges.
     */
    const grainAt = (pm) => {
        const r = length(pm.xz).toVar();
        const theta = atan(pm.z, pm.x);
        const footprint = length(pm.sub(u.camLocal)).mul(u.pixelAngle).toVar();
        // The spiral's own coordinates: across the arms, and along them (so clumps follow them).
        const across = theta.sub(gxArmAngle(r, u.winding)).toVar();
        const along = log(max(r, 1.0)).toVar();
        const turnPx = footprint.mul(NOISE_SIZE).div(max(r, 5.0).mul(TAU)).toVar();
        const lodS = clamp(log2(turnPx.mul(FEATHER_REPEAT)), 0.0, 7.0);
        const uvS = vec2(
            across.mul(FEATHER_REPEAT / TAU).sub(u.time.mul(0.0014)),
            along.mul(0.86).sub(u.time.mul(0.0009)),
        );
        const coarse = u.noiseLod(uvS, lodS).toVar();
        // Strands and spurs: two more reads of the same noise, never finer than its third mip
        // (a thread is drawn from a SMOOTH field; its sharpness is the shader's).
        const strand = u.noiseLod(vec2(
            across.mul(STRAND_REPEAT / TAU).add(u.time.mul(0.0011)).add(0.21),
            along.mul(STRAND_ALONG).sub(u.time.mul(0.0017)).add(0.63),
        ), clamp(log2(turnPx.mul(STRAND_REPEAT)).add(0.6), 1.6, 7.0)).toVar();
        const spur = u.noiseLod(vec2(
            across.mul(SPUR_REPEAT / TAU).add(along.mul(SPUR_SHEAR)).add(0.77),
            along.mul(SPUR_ALONG).add(u.time.mul(0.0013)).add(0.19),
        ), clamp(log2(turnPx.mul(SPUR_REPEAT)).add(0.6), 1.6, 7.0)).toVar();
        const threadOf = (n, sharp) => {
            const k = max(float(1.0).sub(abs(n.mul(2.0).sub(1.0)).mul(sharp)), 0.0);
            return k.mul(k);
        };
        // Fine grain, the same everywhere: what breaks the arms into clouds, knots and filaments.
        let fine = coarse.gbar;
        if (detail >= 2) {
            const lodF = clamp(log2(footprint.mul(NOISE_SIZE * FINE_SCALE)).sub(0.5), 0.0, 7.0);
            fine = u.noiseLod(pm.xz.mul(FINE_SCALE).add(vec2(0.37, 0.11)), lodF).toVar();
        }
        // Nothing here is cut with a hard threshold: the light swells and fades, and it is the
        // dust — whose shadow is exponential in what it holds — that draws the edges.
        const swell = smoothstep(0.18, 0.86, coarse.b.mul(0.55).add(fine.r.mul(0.45)));
        const glow = smoothstep(0.5, 0.94, fine.b.mul(0.62).add(coarse.g.mul(0.38)));
        const thread = float(1.0).sub(abs(fine.a.mul(2.0).sub(1.0)));
        // Star-forming knots: one at most in each cell of a lattice in the galaxy's own frame, so
        // they turn with the pattern. A hot compact heart in a soft halo of glowing gas; the arm's
        // trailing edge (sampleAt) decides which ones show, so they string along it like beads.
        // A knot smaller than a pixel settles to its own average, so none of them shimmers.
        const knotLattice = (scale, salt, share) => {
            const g = pm.xz.div(scale);
            const id = floor(g);
            const h = gxHash33(vec3(id, salt)).toVar();
            const d = length(g.sub(id.add(h.xy.mul(0.5).add(0.25)))).mul(scale);
            const rad = h.z.mul(0.5).add(0.3).mul(scale * 0.11).toVar();
            const q = d.div(rad);
            const heart = exp(q.mul(q).negate());
            const haloQ = q.div(2.6);
            // The halo dies out inside its own cell: it may not be cut by the cell's edge.
            const f = abs(g.sub(id).sub(0.5));
            const inCell = float(1.0).sub(smoothstep(0.3, 0.48, max(f.x, f.y)));
            const halo = exp(haloQ.mul(haloQ).negate()).mul(0.34).mul(inCell);
            const present = step(1.0 - share, h.x).mul(h.y.mul(h.y).mul(0.8).add(0.2));
            const sharp = smoothstep(0.5, 1.6, rad.div(max(footprint, 1e-4)));
            const mean = float(Math.PI * 0.0045 * (1 + 0.34 * 2.6 * 2.6) * 0.44 * share);
            return {
                heart: mix(mean.mul(0.2), heart.mul(present), sharp),
                all: mix(mean, heart.add(halo).mul(present), sharp),
            };
        };
        const big = knotLattice(4.6, 3.0, 0.42);
        const small = knotLattice(2.3, 11.0, 0.32);
        // Knots gather in complexes: the arm's clumps hold most of them.
        const gather = coarse.g.mul(0.9).add(fine.b.mul(0.5)).add(0.1);
        // A second, thinner layer between the eye and the hot face of the arm.
        // Work in the turning disc, once per ray, so the jagged leading edges
        // survive the integration through the much thicker star-forming gas.
        const shear = across.mul(GALAXY.arms).add(coarse.r.sub(0.5).mul(0.85))
            .add(fine.g.sub(0.5).mul(0.24)).toVar();
        const lane = cos(shear.sub(0.95)).toVar();
        const grain = strand.b.mul(0.44).add(spur.g.mul(0.28)).add(fine.a.mul(0.28));
        const bank = smoothstep(0.22, 0.95, lane).mul(smoothstep(0.26, 0.74, grain));
        const split = smoothstep(0.89, 0.995, cos(shear.sub(1.58).add(spur.r.mul(0.54))));
        const screen = bank.mul(1.7).add(split.mul(fine.r))
            .mul(smoothstep(4.5, 14.0, r)).mul(float(1.0).sub(smoothstep(60.0, 103.0, r)));
        // Two independent waves of star formation move in opposite directions.
        const front = sin(along.mul(5.2).sub(u.flow.mul(0.25)).add(coarse.g.mul(2.3)))
            .mul(0.22).add(sin(along.mul(2.7).add(u.flow.mul(0.17)).add(theta)).mul(0.2)).add(0.93);
        return {
            screen: screen.mul(u.dustGain).toVar(),
            front: front.toVar(),
            blue: smoothstep(0.25, 0.93, cos(shear.sub(0.19))).mul(strand.g).toVar(),
            warp: coarse.r.sub(0.5).mul(1.7).add(fine.g.sub(0.5).mul(0.22)).toVar(),
            /** Clouds of young light: 0..1, soft. */
            clump: swell.mul(swell).toVar(),
            /** Glowing gas: a faint diffuse glow, and the knots' halos and hearts. */
            knots: glow.mul(glow).mul(0.3).add(big.all.add(small.all.mul(0.7)).mul(gather)).toVar(),
            hearts: big.heart.add(small.heart.mul(0.7)).mul(gather).toVar(),
            /** Threads of dust: thin lines where the fine grain crosses its own middle. */
            threads: thread.mul(thread).mul(thread).toVar(),
            /** Where the dust gathers, on the scale of an arm. */
            patches: smoothstep(0.28, 0.74, coarse.a).toVar(),
            /** Long filaments of dust beside the ridge, switched on and off along their length. */
            filaments: threadOf(strand.r, 2.6).mul(smoothstep(0.34, 0.6, strand.b))
                .add(threadOf(strand.g, 3.4).mul(smoothstep(0.4, 0.66, strand.a)).mul(0.8))
                .toVar(),
            /** Spurs: feathers of dust that leave the lane and cross the arm. */
            spurs: threadOf(spur.r, 2.2).mul(smoothstep(0.42, 0.7, spur.b)).toVar(),
            /** Wisps of young light strung along the arm, and its slow swell. */
            wisps: threadOf(strand.a, 1.8).mul(smoothstep(0.3, 0.75, spur.g)).toVar(),
            streak: smoothstep(0.25, 0.8, strand.b.mul(0.6).add(spur.a.mul(0.4))).toVar(),
        };
    };

    /**
     * Light and dust at a point of the galaxy's frame. `layered` applies the layers' vertical
     * profiles (the march); without it the values are the midplane's (the thin disc).
     */
    const sampleAt = (p, layered, grain, tone) => {
        const r = length(p.xz).toVar();
        const phase = atan(p.z, p.x).sub(gxArmAngle(r, u.winding)).mul(GALAXY.arms).add(grain.warp)
            .toVar();
        // Two arms, and further out a fainter pair between them: the arms fork toward the rim.
        const fork = smoothstep(R * 0.3, R * 0.62, r).mul(0.3);
        const a = cos(phase).mul(0.5).add(0.5).add(cos(phase.mul(2.0).add(1.4)).mul(0.5).add(0.5).mul(fork))
            .toVar();
        const a2 = a.mul(a).toVar();
        const lane = cos(phase.sub(0.86)).mul(0.5).add(0.5).toVar();
        const knot = cos(phase.add(0.5)).mul(0.5).add(0.5).toVar();
        const armOn = smoothstep(GALAXY.armStart * 0.55, GALAXY.armStart * 1.7, r).toVar();
        const rim = float(1.0).sub(smoothstep(R * 0.8, R * 1.07, r)).toVar();

        const y2 = p.y.mul(p.y);
        const vGas = layered ? exp(y2.div(-H_GAS * H_GAS)) : float(1.0);
        const vOld = layered ? exp(y2.div(-H_OLD * H_OLD)) : float(1.0);
        const vDust = layered ? exp(y2.div(-H_DUST * H_DUST)) : float(1.0);

        // The old disc takes a little of the arms' colour away from the bulge.
        const oldTone = mix(tone.core, mix(tone.core, tone.armInner, 0.6), smoothstep(R * 0.1, R * 0.55, r));
        const old = oldTone.mul(exp(r.div(-RD)).mul(a2.mul(0.5).add(0.42)).mul(grain.clump.mul(0.5).add(0.75)).mul(vOld)
            .mul(OLD_GAIN));
        // The young light keeps to the ridge: narrower than the old stars' swell, and strung out
        // along it in wisps (the strands' bright side).
        const young = tone.young
            .mul(a2.mul(a2).mul(armOn)
                .mul(grain.clump.mul(1.25).add(0.16).add(grain.wisps.mul(grain.clump.add(0.35)).mul(0.9)))
                .mul(grain.streak.mul(0.7).add(0.62))
                .mul(exp(r.div(-RD * 2.4)))
                .mul(vGas)
                .mul(YOUNG_GAIN));
        const edge = knot.mul(knot).mul(knot).mul(a).mul(armOn)
            .mul(exp(r.div(-RD * 2.8)))
            .mul(vGas)
            .toVar();
        // A knot's halo glows in the nursery's colour; its heart burns nearly white.
        const knots = tone.nursery.mul(grain.knots.mul(edge).mul(KNOT_GAIN).mul(grain.front))
            .add(mix(tone.nursery, vec3(1.0, 0.92, 0.96), 0.6).mul(grain.hearts.mul(edge).mul(KNOT_GAIN * 1.6)));
        const bar = tone.core.mul(exp(p.z.mul(p.z).div(-9.0)).mul(exp(r.mul(r).div(-150.0))).mul(vOld).mul(BAR_GAIN));
        // Where the arms leave the bar the gas piles up and burns: a ring of young light, beaded.
        const ringQ = r.sub(NUCLEAR_RING).div(NUCLEAR_RING_WIDTH);
        const ring = mix(tone.core, tone.nursery, 0.32)
            .mul(exp(ringQ.mul(ringQ).negate()).mul(grain.clump.mul(1.3).add(grain.wisps.mul(0.8)).add(0.22))
                .mul(vGas)
                .mul(NUCLEAR_RING_GAIN));
        const emission = old.add(young).add(knots).add(bar).add(ring)
            .mul(rim);

        const window = smoothstep(4.0, 13.0, r).mul(float(1.0).sub(smoothstep(R * 0.7, R, r)));
        // Lanes on the inner edge of each arm, threaded; long filaments beside them, thinning into
        // the gap between the arms; spurs that leave the lane and cross the arm.
        const lane2 = lane.mul(lane);
        // (the strands thin out before the rim: out there they would only smear the sky behind)
        const inner = float(1.0).sub(smoothstep(R * 0.5, R * 0.84, r));
        const sigma = lane2.mul(lane2).mul(1.35).mul(grain.threads.mul(grain.patches.add(0.35)).mul(1.9).add(0.3))
            .add(grain.threads.mul(grain.patches).mul(a).mul(0.55))
            .add(grain.filaments.mul(lane2.mul(1.8).add(0.05)).mul(grain.patches.mul(grain.patches).mul(1.3).add(0.1)).mul(inner))
            .add(grain.spurs.mul(a).mul(lane.mul(0.6).add(0.4)).mul(inner.mul(0.9)))
            .mul(window)
            .mul(vDust)
            .mul(u.dustGain.mul(DUST_GAIN));
        return { emission, sigma };
    };

    /** The light of a spheroid of core radius `a` along the ray: (in front of the midplane, behind it). */
    const spheroid = (o, d, tMid, a, flat) => {
        const os = vec3(o.x, o.y.div(flat), o.z);
        const ds = vec3(d.x, d.y.div(flat), d.z);
        const m2 = ds.dot(ds);
        const m = sqrt(m2);
        const od = os.dot(ds);
        const c2 = os.dot(os).sub(od.mul(od).div(m2)).add(a * a).toVar();
        const c = sqrt(c2).toVar();
        const s = tMid.add(od.div(m2)).toVar();
        const F = s.div(c2.mul(2.0).mul(c2.add(m2.mul(s).mul(s))))
            .add(atan(m.mul(s).div(c)).div(c2.mul(c).mul(m).mul(2.0)));
        const half = float(Math.PI * 0.25).div(c2.mul(c).mul(m));
        const norm = m.mul((2 * a * a * a) / Math.PI);
        return vec2(F.add(half).mul(norm), half.sub(F).mul(norm));
    };

    material.colorNode = Fn(() => {
        const ro = vec3(positionLocal).toVar();
        const rd = normalize(ro.sub(u.camLocal)).toVar();
        const sgn = step(0.0, rd).mul(2.0).sub(1.0).toVar();
        const rs = sgn.mul(max(abs(rd), 1e-4)).toVar();
        const tx = sgn.mul(vec3(B, H, B)).sub(ro).div(rs).toVar();
        const tExit = max(min(tx.x, min(tx.y, tx.z)), 0.0).toVar();
        const tMid = clamp(ro.y.negate().div(rs.y), 0.0, tExit).toVar();
        const pm = ro.add(rd.mul(tMid)).toVar();
        const rm = length(pm.xz).toVar();
        const slope = max(abs(rd.y), 0.1).toVar();

        const grain = grainAt(pm);
        // A new level's colours sweep out from the nucleus: beyond the front the disc still wears
        // the ones it had. Read once per pixel, where the ray meets the midplane.
        const worn = smoothstep(u.wipe.x.sub(10.0), u.wipe.x, rm).toVar();
        const tone = {
            core: mix(u.core, u.oldCore, worn).toVar(),
            armInner: mix(u.armInner, u.oldArmInner, worn).toVar(),
            armOuter: mix(u.armOuter, u.oldArmOuter, worn).toVar(),
            nursery: mix(u.nursery, u.oldNursery, worn).toVar(),
        };
        // Light on the blue ridge scatters farther than the red knots. Evaluate
        // its slowly changing spectrum just once for all layers of this ray.
        const blue = smoothstep(R * 0.12, R * 0.75, rm).add(grain.blue.mul(0.48)).min(1.0);
        tone.young = mix(tone.armInner, tone.armOuter, blue).mul(grain.front).toVar();
        const acc = vec3(0.0).toVar();
        const T = vec3(1.0).toVar();
        const dustRgb = vec3(DUST_RGB[0], DUST_RGB[1], DUST_RGB[2]);
        if (steps === 1) {
            const s = sampleAt(pm, false, grain, tone);
            const tau = s.sigma.mul((H_DUST * SQRT_PI)).div(slope).toVar();
            // Light born evenly through the dust escapes as (1 − e^−τ)/τ: under thick dust it
            // fades as 1/τ, not exponentially, so a lane is a shadow and not a black crack.
            // (τ is floored before both uses: with no dust the escape is 1, not 0/ε.)
            const tauRgb = max(tau.mul(dustRgb), vec3(1e-3)).toVar();
            const through = float(1.0).sub(exp(tauRgb.negate())).div(tauRgb);
            acc.assign(s.emission.mul(float(H_GAS * SQRT_PI).div(slope)).mul(through));
            T.assign(exp(tau.negate().mul(dustRgb)));
        } else {
            const jitter = gxHash21(floor(screenCoordinate).add(vec2(11.0, 47.0)));
            Loop(steps, ({ i }) => {
                // Layers crowd toward the midplane: y = ±H · (¼ξ + ¾ξ³), ξ from −1 to 1.
                const xi = float(i).add(jitter).mul(2 / steps).sub(1.0)
                    .toVar();
                const y = sgn.y.mul(H).mul(xi.mul(0.25).add(xi.mul(xi).mul(xi).mul(0.75)));
                const t = y.sub(ro.y).div(rs.y).toVar();
                const inside = step(0.0, t).mul(step(t, tExit));
                const dt = float((H * 2) / steps).mul(xi.mul(xi).mul(2.25).add(0.25)).div(slope).mul(inside);
                const s = sampleAt(ro.add(rd.mul(t)), true, grain, tone);
                acc.addAssign(T.mul(s.emission).mul(dt));
                T.mulAssign(exp(s.sigma.mul(dt).negate().mul(dustRgb)));
            });
        }

        // ── The bulge and the cluster at its heart: in front of the dust, and behind it ──
        const bulge = spheroid(ro, rd, tMid, GALAXY.bulge, GALAXY.bulgeFlat).toVar();
        const cluster = spheroid(ro, rd, tMid, CLUSTER_RADIUS, 1.0).toVar();
        const heat = u.power.mul(0.5).add(u.surge.mul(0.6)).add(1.0);
        // The analytic spheroid has infinite support. Fade it before the square proxy
        // ends, especially along its upper edge in the most inclined view.
        const centre = tone.core.mul(float(1.0).sub(smoothstep(42.0, 98.0, rm)).mul(BULGE_PEAK));
        const near = centre.mul(bulge.x).add(u.nucleus.mul(cluster.x.mul(CLUSTER_PEAK)).mul(heat));
        const far = centre.mul(bulge.y).add(u.nucleus.mul(cluster.y.mul(CLUSTER_PEAK)).mul(heat));
        const screen = exp(dustRgb.mul(grain.screen).negate()).toVar();
        const col = near.add(acc.add(far.mul(T)).mul(screen)).toVar();
        const gas = gxLuma(acc.mul(screen)).toVar();
        const veil = T.x.add(T.y).add(T.z).div(3.0).toVar();

        // ── A chain of clears stands rings round the nucleus, one per step ──
        If(u.rings.greaterThan(0.01), () => {
            const round = atan(pm.z, pm.x).toVar();
            const halo = vec3(0.0).toVar();
            for (let k = 0; k < MAX_RINGS; k++) {
                const lit = clamp(u.rings.sub(k), 0.0, 1.0);
                const at = 12.5 + k * 6.2;
                const turn = (k % 2 === 0 ? 1 : -1) * (0.5 + k * 0.07);
                const lobes = k % 3 === 0 ? 2.0 : 3.0;
                const angle = round.mul(lobes).add(u.flow.mul(turn * 0.35)).add(k * 1.7);
                const arcs = sin(angle).mul(0.45).add(0.55);
                const line = gxBell(rm.sub(at).div(0.42)).add(gxBell(rm.sub(at).div(2.1)).mul(0.16));
                const bead = gxBell(rm.sub(at).div(1.18)).mul(smoothstep(0.95, 1.0, sin(angle)));
                const ringTone = k % 2 === 0 ? u.jet.add(u.nucleus.mul(0.5)) : u.nursery.add(u.nucleus.mul(0.35));
                halo.addAssign(ringTone.mul(line.mul(arcs).add(bead.mul(1.8))).mul(lit).mul(1.0 - k * 0.08));
            }
            col.addAssign(halo.mul(veil.mul(0.6).add(0.4)).mul(1.5));
        });

        // ── The board's light: ripples round the nurseries, the fronts of a clear ──
        If(u.ripplesLive.greaterThan(0.5), () => {
            col.addAssign(gxRippleLight(u, pm.xz).mul(gas.mul(7.0).add(0.008)));
        });
        If(u.wavesLive.greaterThan(0.5), () => {
            const wave = gxWaveLight(u, rm).toVar();
            const reach = float(1.0).sub(smoothstep(R * 0.86, R * 1.12, rm));
            col.addAssign(wave.rgb.mul(gas.mul(2.0).add(0.014)).mul(reach));
            col.addAssign(acc.mul(screen).mul(wave.a.mul(0.18)));
        });
        // Light running along the arms like a fuse: out from the bar on a clear, in on a twist.
        If(u.pulsesLive.greaterThan(0.5), () => {
            const reach = gxArmReach(rm).toVar();
            const off = atan(pm.z, pm.x).sub(gxArmAngle(rm, u.winding)).toVar();
            const which = cos(off).toVar();
            const ridge = cos(off.mul(GALAXY.arms).add(grain.warp)).mul(0.5).add(0.5).toVar();
            const inArm = ridge.mul(ridge).toVar();
            const outer = float(1.0).sub(smoothstep(R * 0.9, R * 1.1, rm));
            col.addAssign(gxPulseLight(u, reach, which)
                .mul(gas.mul(2.85).add(inArm.mul(0.028)))
                .mul(inArm.mul(0.88).add(0.12))
                .mul(outer));
        });
        // The edge of the new colours, as they pass.
        If(u.wipe.y.greaterThan(0.001), () => {
            col.addAssign(u.nucleus.mul(gxBell(rm.sub(u.wipe.x).div(4.5)).mul(u.wipe.y)).mul(gas.mul(5.0).add(0.03)));
        });

        return vec4(col.mul(u.breath), float(1.0).sub(veil));
    })();

    const geometry = new THREE.BoxGeometry(B * 2, H * 2, B * 2);
    return gxPart('GalaxyDisc', geometry, material, -10);
}
