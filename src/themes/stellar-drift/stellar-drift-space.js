/**
 * Stellar Drift — the giant, its rings, the moons and the sky: one full-screen pass.
 *
 * Every pixel's view ray is traced against the giant (a unit sphere at the origin), the ring
 * plane (y = 0), the two moons and the sky behind them, and the picture is composited along the
 * ray: sky and moons, the rings' far side, the giant and its limb haze, the rings' near side.
 * That buys what a mesh cannot give cheaply:
 *
 *   - the rings' shadow on the cloud tops and the giant's shadow on the rings are exact, and
 *     both are read from the same radial profile the rings are drawn from, so every gap in the
 *     rings is a line of light in their shadow;
 *   - the rings are a slab of ice with an optical depth, not a texture: thin parts let the
 *     giant and the stars through, and how bright they are follows the light's and the eye's
 *     slant through them;
 *   - every edge (the limb, the moons, the ring gaps) is anti-aliased from its own distance in
 *     pixels, on any backend, with no multisampling.
 *
 * The cloud is not a picture either. Latitude chooses a band's colour from a table; the fBm
 * texture, read along each band's own wind (two reads half a cycle apart, cross-faded, so the
 * shear never winds up), bends that latitude and so tears the bands' edges into festoons; a few
 * ovals twist the lookup into spirals; and the whole globe turns under it.
 *
 * What the board does arrives as rows of one uniform table (EVENT_ROWS): ripples and chimes in
 * the rings, jets, strikes and lightning on the cloud; the larger rewards' flourishes (a
 * cyclone, two surges round the rings, the outer strand ablaze, two shells of light) as uniforms
 * of their own. How hot play runs (`drive`) winds the ovals tighter, lights their hearts and, in
 * a fever, sets the giant's air burning along its limb: a plasma corona.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    asin,
    atan,
    clamp,
    cos,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    int,
    length,
    log2,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    sqrt,
    step,
    texture,
    uniformArray,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    CHIME_FRONT_GAP,
    CHIME_TRAVEL,
    DEG,
    EVENT_ROWS,
    GIANT,
    JET_SPEED,
    RINGS,
    RING_RATE,
    RING_TAU_MAX,
    RIPPLE_SHEAR,
    RIPPLE_SPEED,
    SHOCK_LIFE,
    SUN_RADIUS,
    TAU,
    sdBell,
    sdHash33,
    sdMax3,
    sdPart,
    sdPhase,
} from './stellar-drift-tsl.js';

/** An angle wrapped into −π..π. */
const wrapPi = (a) => fract(a.div(TAU).add(0.5)).mul(TAU).sub(Math.PI);

/**
 * The flare a large reward throws off the giant, at an age: the radius of its shell, how thick it
 * is, and how far the front it sends through the ring plane has run (that one runs on through the
 * whole system; the shell itself stays close, or it would cross the card as a giant's outline).
 */
const shockShape = (age) => [
    float(1.04).add(float(0.55).mul(float(1.0).sub(exp(age.mul(-1.8))))),
    age.mul(0.06).add(0.045),
    float(1.15).add(float(1.3).mul(float(1.0).sub(exp(age.mul(-1.3))))),
];

/** Radians of longitude the fastest jet carries the cloud over one flow cycle. */
export const FLOW_SPAN = 0.62;

/**
 * The ovals: [longitude (radians, the giant's own frame), latitude (degrees), half-width east–
 * west and north–south (radians), twist (radians at the heart), drift (radians per second in
 * the giant's frame), tint (1 = the storm's own colour, negative = a pale oval)].
 */
export const STORMS = Object.freeze([
    [1.94, 20.5, 0.245, 0.126, 4.1, 0.0007, 1.0],
    [3.99, 14.5, 0.174, 0.095, -3.8, 0.0007, 0.82],
    [-0.12, 27, 0.21, 0.107, 3.9, 0.0007, 0.94],
    [2.26, 34.0, 0.082, 0.053, -2.7, 0.0019, -0.85],
    [2.62, 33.4, 0.052, 0.036, -2.9, 0.0019, -0.62],
    [-2.6, -22.5, 0.11, 0.06, -2.4, 0.0008, 0.7],
    [1.84, 44.5, 0.067, 0.044, 2.8, -0.0013, -0.74],
    [0.61, -33, 0.15, 0.078, -3.1, 0.0015, -0.85],
]);

/** Far stars: [cells across the sphere of directions, share of cells that hold one, size, gain]. */
const STAR_LAYERS = Object.freeze([
    [46.0, 0.4, 0.031, 7.0],
    [120.0, 0.41, 0.031, 3.65],
    [270.0, 0.39, 0.03, 2.05],
]);

/**
 * @param {object} u     shared uniforms
 * @param {object} tier  content tier (stellar-drift-quality.js)
 */
export function createSpace(u, tier) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'StellarDriftSpace';
    material.fog = false;
    material.depthTest = false;
    material.depthWrite = false;
    // Clip space: the pass covers the frame whatever the camera does.
    material.vertexNode = vec4(positionGeometry.xy.mul(2.0), 0.5, 1.0);

    const storms = uniformArray(
        STORMS.slice(0, tier.storms).flatMap((s) => [
            new THREE.Vector4(s[0], s[1] * DEG, s[2], s[3]),
            new THREE.Vector4(s[4], s[5], s[6], 0),
        ]),
        'vec4',
    );
    const stormCount = Math.min(tier.storms, STORMS.length);
    const ringSpan = RINGS.to - RINGS.from;
    const ringTexel = ringSpan / u.ringSize;
    const row = (block, i, k) => u.events.element(i.mul(2).add(block + k));

    /** The rings' profile at radius r: (tau, ice, groove, dust). */
    const ringProfile = (r, lod) => {
        const p = texture(u.ringTex, vec2(r.sub(RINGS.from).div(ringSpan), 0.5)).level(lod);
        return vec4(p.r.mul(p.r).mul(RING_TAU_MAX), p.g, p.b, p.a);
    };

    /**
     * A chain's surge round the rings at a bearing (the world's frame): two arcs of light that
     * leave the bearing facing the camera and race apart round the system, behind the giant.
     * `S` is one of the two surges in flight.
     */
    const surgeAt = (bearing, S, r) => {
        // At five the two running lights split into raked secondaries,
        // at eight the crown in the outer haze joins them.
        const sweep = abs(wrapPi(bearing.sub(S.x))).sub(S.y);
        const x = sweep.add(r.sub(1.7).mul(S.w).mul(0.72)).div(0.32);
        const wake = x.add(1.62).mul(2.2);
        return exp(x.mul(x).negate()).add(exp(wake.mul(wake).negate()).mul(smoothstep(0.25, 0.6, S.w))).mul(S.z);
    };

    /** One of the two shells in flight, at this frame's time: its shape and how bright it is. */
    const shockLane = (K) => {
        const age = u.time.sub(K.x).toVar();
        const live = step(0.0, age).mul(step(age, SHOCK_LIFE));
        const [shellRadius, shellWidth, frontRadius] = shockShape(age);
        return {
            R: shellRadius.toVar(),
            W: shellWidth.toVar(),
            front: frontRadius.toVar(),
            fade: smoothstep(0.0, 0.08, age).mul(exp(age.mul(-1.6))).mul(K.y).mul(live)
                .toVar(),
        };
    };

    material.colorNode = Fn(() => {
        // ── The ray ─────────────────────────────────────────────────────────────
        const ndc = uv().mul(2.0).sub(1.0);
        const ro = u.camPos;
        const rd = normalize(
            u.camFwd.add(u.camRight.mul(ndc.x.mul(u.tanHalf.x))).add(u.camUp.mul(ndc.y.mul(u.tanHalf.y))),
        ).toVar();
        const V = rd.negate().toVar();
        const S = u.sunDir;
        const sunLight = u.sun.mul(u.sunGain).toVar();
        const col = vec3(0.0).toVar();

        // The giant: where the ray comes closest to its centre, and how far that is.
        const B = dot(ro, rd).toVar();
        const tc = B.negate().toVar();
        const imp2 = max(dot(ro, ro).sub(B.mul(B)), 0.0).toVar();
        const imp = sqrt(imp2).toVar();
        const px = u.pixelAngle.mul(max(tc, 0.05)).toVar();
        const cover = clamp(float(0.5).sub(imp.sub(1.0).div(px)), 0.0, 1.0).mul(step(0.0, tc)).toVar();
        const tP = tc.sub(sqrt(max(float(1.0).sub(imp2), 0.0))).toVar();

        // The ring plane.
        const rdy = max(abs(rd.y), 1e-4).mul(step(0.0, rd.y).mul(2.0).sub(1.0)).toVar();
        const tR = ro.y.negate().div(rdy).toVar();
        const hit = ro.add(rd.mul(tR)).toVar();
        const rr = length(hit.xz).toVar();
        const muV = max(abs(rd.y), 0.02).toVar();
        /** 1 where the ring crossing lies nearer than the giant. */
        const front = step(tR, tc).toVar();

        // The flares large rewards throw off the giant (each front lights the rings as it crosses
        // them). Two can be in flight: a second never wipes the first.
        const shockA = shockLane(u.shock);
        const shockB = shockLane(u.shockB);

        // ── The inner moon ──────────────────────────────────────────────────────
        // A small grey moon just outside the rings (stellar-drift-core.js INNER_MOON). It may stand
        // in front of the giant or behind it, and on either side of the ring plane, so it is traced
        // here and laid into the picture where its distance puts it.
        const IM = u.innerMoon;
        const ocI = ro.sub(IM.xyz).toVar();
        const bI = dot(ocI, rd).toVar();
        const d2I = max(dot(ocI, ocI).sub(bI.mul(bI)), 0.0).toVar();
        const pxI = u.pixelAngle.mul(max(bI.negate(), 0.05)).toVar();
        const covI = clamp(float(0.5).sub(sqrt(d2I).sub(IM.w).div(pxI)), 0.0, 1.0).mul(step(0.0, bI.negate())).toVar();
        const tI = bI.negate().sub(sqrt(max(IM.w.mul(IM.w).sub(d2I), 0.0))).toVar();
        const moonCol = vec3(0.0).toVar();
        If(covI.greaterThan(0.001), () => {
            const N = normalize(ro.add(rd.mul(tI)).sub(IM.xyz)).toVar();
            const mu = max(dot(N, V), 0.05).toVar();
            const cl = max(sqrt(max(float(1.0).sub(N.y.mul(N.y)), 0.0)), 1e-3).toVar();
            // It wears the rust world's map, greyed: old cratered ice under dust, one great crater.
            const st = vec2(atan(N.z, N.x).div(TAU).add(0.5), asin(clamp(N.y, -1.0, 1.0)).div(Math.PI).add(0.5));
            const lod = clamp(log2(max(pxI.div(IM.w).mul(u.moonRustSize / TAU).div(sqrt(mu)), 1.0)), 0.0, 9.0);
            const map = texture(u.moonRustTex, st).level(lod).toVar();
            const E = vec3(N.z.negate(), 0.0, N.x).div(cl).toVar();
            const North = cross(E, N);
            const slope = map.ba.mul(2.0).sub(1.0);
            const Np = normalize(N.sub(E.mul(slope.x).add(North.mul(slope.y)).mul(1.35))).toVar();
            const grey = mix(u.ringIce, vec3(0.76, 0.85, 1.0), 0.64);
            const albedo = grey.mul(map.r.mul(0.83).add(0.36).add(map.g.mul(0.28)));
            const m0 = max(dot(Np, S), 0.0);
            const day = smoothstep(-0.03, 0.07, dot(N, S));
            const diffuse = m0.mul(mix(float(1.0), pow(mu, 0.3), 0.4)).mul(day).mul(u.innerMoonLit);
            // So near the giant, its light is strong on the side that faces it.
            const shine = max(dot(Np, normalize(IM.xyz.negate())), 0.0).mul(0.14);
            moonCol.assign(albedo.mul(sunLight.mul(diffuse).mul(1.08).add(u.shine.mul(shine)).add(u.night.mul(0.28))
                .add(u.gasA.mul(0.025))));
        });
        /** 1 when the ray crosses the ring plane before it reaches the moon. */
        const ringFirst = step(0.0, tR).mul(step(tR, tI)).toVar();

        // ── The sky ─────────────────────────────────────────────────────────────
        If(cover.lessThan(0.999), () => {
            const fz = max(dot(rd, u.skyFwd), 0.25);
            const s = vec2(dot(rd, u.skyRight), dot(rd, u.skyUp)).div(fz).mul(u.skyScale).toVar();
            // Inside a branch the sampler may not choose a mip: the sheet's scale is the same all
            // over the frame, so the level follows from the uniforms.
            const skyLod = (freq) => clamp(log2(u.pixelAngle.mul(u.skyScale).mul(freq * u.fbmSize)), 0.0, 6.0);
            // The gas lives: its warp and its body drift at their own slow speeds and ways, so its
            // shapes form and melt over minutes (a frame to the next, nothing moves you could see).
            const drift = u.weather.x.mul(0.00118);
            const n1 = u.fbmLod(s.mul(0.42).add(vec2(0.13, 0.71))
                .add(vec2(drift, drift.mul(-0.6))), skyLod(0.42)).toVar();
            const sw = s.add(n1.rg.sub(0.5).mul(0.37)).toVar();
            const n2 = u.fbmLod(sw.mul(1.05).add(vec2(0.57, 0.19))
                .add(vec2(drift.mul(-0.55), drift.mul(0.4))), skyLod(1.05)).toVar();
            const n3 = (tier.nebulaDetail > 0
                ? u.fbmLod(s.mul(3.5).add(n2.rg.mul(0.34)).sub(drift.mul(1.7)), skyLod(4.0))
                : vec4(n2.b, n2.a, n2.r, n2.g)).toVar();

            // The bank: a spine of gas from one anchor to the other, with a head at each end.
            const pa = sw.sub(u.skyBank.xy).toVar();
            const ba = u.skyBank.zw.sub(u.skyBank.xy);
            const along = clamp(dot(pa, ba).div(dot(ba, ba)), 0.0, 1.0).toVar();
            const off = pa.sub(ba.mul(along));
            const pb = sw.sub(u.skyBank.zw);
            const body = clamp(
                exp(dot(off, off).mul(-9.0)).mul(0.62)
                    .add(exp(dot(pa, pa).mul(-4.2)).mul(0.95))
                    .add(exp(dot(pb, pb).mul(-6.5)).mul(0.6)),
                0.0,
                1.3,
            ).toVar();
            const cloud = smoothstep(0.31, 0.835, n1.r.mul(0.44).add(n2.g.mul(0.48)).add(n3.a.mul(0.08))).toVar();
            const dens = cloud.mul(body).toVar();
            const side = clamp(along.add(n1.b.sub(0.5).mul(0.9)), 0.0, 1.0);
            const branch = smoothstep(0.22, 0.77, side.add(n2.b.sub(0.5).mul(0.64))).toVar();
            const gas = mix(u.gasA, u.gasB, branch).toVar();
            // Thin bright threads where the fine field crosses its middle, dark lanes of dust.
            // (A tier without the fine field has no threads: a fold of the coarse one would
            // paint broad bright bands instead.)
            const fold = float(1.0).sub(abs(n3.a.mul(2.0).sub(1.0)));
            const thread = tier.nebulaDetail > 0
                ? fold.mul(fold).mul(fold).mul(smoothstep(0.28, 0.7, n2.r))
                : float(0.0);
            // Opaque foreground dust and ionised edges move separately from
            // the veil. The same field extinguishes the stars behind the cloud.
            const dust = n2.b.mul(0.53).add(n3.r.mul(0.29)).add(n1.a.mul(0.18)).toVar();
            const lane = smoothstep(0.46, 0.63, dust).mul(smoothstep(0.04, 0.42, dens)).toVar();
            const heart = dens.mul(dens).mul(dens);
            const fold2 = float(1.0).sub(abs(n2.a.mul(2.0).sub(1.0)));
            const wisp = fold2.mul(fold2).mul(smoothstep(0.2, 0.7, n1.g));
            const pulse = mix(u.weather.y, u.weather.z, branch).toVar();
            const glow = gas.mul(dens.mul(dens).mul(0.49).add(thread.mul(dens).mul(0.36)).add(wisp.mul(dens).mul(0.16)))
                .add(mix(gas, vec3(0.82, 0.94, 1.0), 0.36).mul(heart.mul(0.4)))
                .mul(pulse.mul(0.8).add(0.66)).toVar();
            if (tier.nebulaDetail > 0) {
                If(body.greaterThan(0.08), () => {
                    // Rake light across turbulent ridges at two scales. Preserve
                    // the large dark cavities between sheets, even at full heat.
                    const filaments = u.fbmLod(
                        s.mul(13.0).add(n3.ba.mul(0.68)).add(n2.gr.mul(1.1)),
                        skyLod(14.0),
                    ).toVar();
                    const edge = dust.add(filaments.r.sub(0.5).mul(0.21)).toVar();
                    const lace = sdBell(edge.sub(0.453).div(0.058)).add(sdBell(edge.sub(0.49).div(0.026)).mul(0.36));
                    const knots = smoothstep(0.38, 0.81, n3.g.mul(0.54).add(filaments.a.mul(0.46)));
                    const hot = mix(vec3(0.24, 0.87, 1.0), vec3(0.98, 0.32, 0.69), branch);
                    const crest = lace.mul(dens).mul(knots.mul(0.82).add(0.13)).mul(pulse.mul(0.5).add(0.58));
                    const relief = clamp(filaments.g.mul(2.15).add(n3.b.mul(1.46)).sub(0.89), 0.09, 2.26);
                    glow.mulAssign(mix(float(1.0), relief, smoothstep(0.08, 0.35, body)));
                    const plumes = smoothstep(0.39, 0.72, n3.a.mul(0.49).add(filaments.g.mul(0.51)));
                    glow.addAssign(mix(gas, hot, 0.54).mul(crest.mul(0.72).add(plumes.mul(dens).mul(0.18)))
                        .mul(smoothstep(0.08, 0.28, body)));
                });
            }
            // A second, far fainter veil of the other gas fills the rest of the sky.
            const veil = mix(u.gasB, u.gasA, n1.g)
                .mul(smoothstep(0.35, 0.9, n1.a.mul(0.6).add(n2.a.mul(0.4)))).mul(0.016);
            const sky = u.deep.mul(s.y.mul(0.22).add(1.0))
                .add(glow.mul(float(1.0).sub(lane.mul(0.97))).mul(tier.nebulaDetail > 0 ? 1.07 : 0.92))
                .add(veil.mul(float(1.0).sub(lane.mul(0.6))))
                .toVar();

            // The galaxy's band: the nebula lies in it. A faint river of unresolved stars along the
            // bank, split by a dark rift, thickening the far stars where it runs.
            const bandDir = normalize(u.skyBank.xy.sub(u.skyBank.zw));
            const bandMid = u.skyBank.xy.add(u.skyBank.zw).mul(0.5);
            const across = dot(s.sub(bandMid), vec2(bandDir.y.negate(), bandDir.x)).toVar();
            const milky = exp(across.mul(across).mul(-34.0)).mul(n1.g.mul(0.9).add(0.25)).toVar();
            const riftAt = across.add(0.025);
            const rift = smoothstep(0.42, 0.7, n2.b.mul(0.6).add(n1.a.mul(0.4)))
                .mul(exp(riftAt.mul(riftAt).mul(-150.0)));
            milky.mulAssign(float(1.0).sub(rift.mul(0.85)));
            sky.addAssign(mix(u.starTint, vec3(1.0, 0.88, 0.74), 0.45).mul(milky.mul(0.016)));

            // Far stars: one per cell of a lattice the sphere of directions cuts through.
            const pixel = u.pixelAngle;
            const starLayer = (scale, chance, size, gain) => {
                const p = rd.mul(scale);
                const id = floor(p);
                const h = sdHash33(id);
                const f = fract(p).sub(h.xyz.mul(0.6).add(0.2));
                const d = length(f.sub(rd.mul(dot(f, rd))));
                // Never smaller than a pixel: a sub-pixel star would shimmer as the camera drifts.
                const r = max(float(size), pixel.mul(scale).mul(0.75));
                const ratio = float(size).div(r);
                const core = exp(d.mul(d).div(r.mul(r)).mul(-3.0)).mul(ratio.mul(ratio));
                const m2 = h.z.mul(h.z);
                const mag = m2.mul(m2).mul(h.z).mul(0.95).add(0.05);
                const twinkle = sin(u.weather.x.mul(h.y.mul(1.78).add(0.48)).add(h.x.mul(40.0))).mul(0.22).add(0.78);
                const cool = u.starTint.mul(vec3(0.68, 0.83, 1.1));
                const tint = mix(cool, vec3(1.0, 0.68, 0.36), smoothstep(0.56, 1.0, h.y));
                return tint.mul(core.mul(mag).mul(twinkle)
                    .mul(step(h.x, milky.mul(1.6).add(1.0).mul(chance))).mul(gain));
            };
            let stars = vec3(0.0);
            for (let i = 0; i < Math.min(tier.starLayers, STAR_LAYERS.length); i++) {
                const [scale, chance, size, gain] = STAR_LAYERS[i];
                stars = stars.add(starLayer(scale, chance, size, gain));
            }
            // A few bright stars, a pixel across with a halo and, the brightest, short lens spikes
            // (sized in pixels, so a star is a point at any lens and resolution).
            if (tier.starLayers >= 3) {
                const p = rd.mul(15.0);
                const h = sdHash33(floor(p).add(71.0)).toVar();
                const f = fract(p).sub(h.xyz.mul(0.5).add(0.25));
                const g = f.sub(rd.mul(dot(f, rd)));
                const gx = dot(g, u.camRight).div(15.0).toVar();
                const gy = dot(g, u.camUp).div(15.0).toVar();
                const bright = vec3(0.0).toVar();
                // Only a quarter of the cells hold one: the rest skip the work.
                If(h.x.lessThan(0.24), () => {
                    const pxl = pixel.mul(1.1);
                    const d2 = gx.mul(gx).add(gy.mul(gy));
                    const h6 = h.z.mul(h.z).mul(h.z);
                    const mag = h6.mul(h6).mul(0.9).add(0.1);
                    const core = exp(d2.div(pxl.mul(pxl)).negate()).mul(2.2);
                    const halo = exp(sqrt(d2).div(pxl.mul(3.5)).negate()).mul(0.2);
                    const spikes = exp(abs(gy).div(pxl.mul(0.55)).negate()).mul(exp(abs(gx).div(pxl.mul(8.0)).negate()))
                        .add(exp(abs(gx).div(pxl.mul(0.55)).negate()).mul(exp(abs(gy).div(pxl.mul(8.0)).negate())))
                        .mul(smoothstep(0.72, 0.9, h.z).mul(0.45));
                    const tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.8, 0.58), h.y);
                    const scintillation = sin(u.weather.x.mul(0.63).add(h.z.mul(410.0))).mul(0.24).add(0.94);
                    bright.assign(tint.mul(core.add(halo).add(spikes)).mul(mag).mul(scintillation));
                });
                stars = stars.add(bright);
            }
            sky.addAssign(stars.mul(max(float(0.09), float(1.0).sub(dens.mul(0.35)).sub(lane.mul(0.48)))));

            // In the nebula's head a cluster of young stars burns blue-white, and the gas round it
            // is lit pale by them: the picture's far focal point.
            if (tier.nebulaDetail > 0) {
                const toHead = s.sub(u.skyBank.xy.add(vec2(-0.03, 0.012))).toVar();
                const near = dot(toHead, toHead).toVar();
                If(near.lessThan(0.05), () => {
                    sky.addAssign(mix(gas, vec3(0.86, 0.93, 1.0), 0.55).mul(exp(near.mul(-78.0)))
                        .mul(dens.mul(0.48).add(0.053)).mul(u.weather.w.mul(1.2).add(0.65)));
                    // A nursery of tiny blue suns, thinned where foreground dust
                    // cuts through it. The five bright members anchor the cluster.
                    const sp = u.pixelAngle.mul(u.skyScale).mul(1.25);
                    const cell = toHead.mul(91.0);
                    const h = sdHash33(vec3(floor(cell).add(64.0), 81.0)).toVar();
                    const inset = fract(cell).sub(h.xy.mul(0.64).add(0.18));
                    const radius = max(sp.mul(58.0), 0.06);
                    const pin = exp(dot(inset, inset).div(radius.mul(radius)).mul(-1.6));
                    const group = exp(near.mul(-81.0)).mul(h.z.mul(h.z)).mul(float(1.0).sub(lane.mul(0.82)));
                    sky.addAssign(vec3(0.56, 0.79, 1.0).mul(pin).mul(group).mul(1.55));
                    let cluster = float(0.0);
                    for (const [ox, oy, b] of [
                        [0, 0, 2.2], [0.034, 0.026, 0.55], [-0.028, 0.038, 0.4],
                        [0.018, -0.032, 0.65], [-0.046, -0.012, 0.3],
                    ]) {
                        const d = toHead.sub(vec2(ox, oy));
                        const dd = dot(d, d);
                        const spikes = exp(abs(d.y).div(sp.mul(0.6)).negate()).mul(exp(abs(d.x).div(0.018).negate()))
                            .add(exp(abs(d.x).div(sp.mul(0.6)).negate()).mul(exp(abs(d.y).div(0.018).negate())));
                        const star = exp(dd.div(sp.mul(sp)).negate()).mul(3.0);
                        const aura = exp(dd.div(0.0004).negate()).mul(0.1);
                        cluster = cluster.add(star.add(aura).add(spikes.mul(b > 1 ? 0.58 : 0.16)).mul(b));
                    }
                    sky.addAssign(vec3(0.69, 0.86, 1.0).mul(cluster).mul(u.weather.w.mul(0.88).add(0.72)));
                });
            }

            // A comet crossing the far sky: a bright head in its coma, a broad dust tail that curves
            // as it widens, and a straight, narrow ion tail of blue streamers, both away from the sun.
            If(u.cometB.x.greaterThan(0.003), () => {
                const v = s.sub(u.cometA.xy).toVar();
                const dir = u.cometA.zw;
                const tailAlong = dot(v, dir).toVar();
                const tailAcross = v.x.mul(dir.y).sub(v.y.mul(dir.x)).toVar();
                const L = u.cometB.y;
                If(tailAlong.greaterThan(-0.06).and(tailAlong.lessThan(L.mul(1.8)))
                    .and(abs(tailAcross).lessThan(L.mul(0.5))), () => {
                    const a = max(tailAlong, 0.0).toVar();
                    const sheetPx = u.pixelAngle.mul(u.skyScale);
                    const curl = a.mul(a).mul(0.6);
                    const dx = tailAcross.sub(curl);
                    const dw = max(a.mul(0.17).add(0.003), sheetPx.mul(1.5));
                    const dustTail = exp(dx.mul(dx).div(dw.mul(dw)).negate()).mul(exp(a.div(L.mul(0.5)).negate()))
                        .mul(smoothstep(-0.004, 0.025, tailAlong));
                    const iw = max(a.mul(0.028).add(0.0018), sheetPx.mul(1.2));
                    const ionCore = exp(tailAcross.mul(tailAcross).div(iw.mul(iw)).negate()).mul(exp(a.div(L).negate()))
                        .mul(smoothstep(-0.002, 0.04, tailAlong));
                    const tailUV = vec2(tailAcross.mul(55.0).add(u.cometB.z), a.mul(2.5).sub(u.time.mul(0.12)));
                    const streak = u.fbmLod(tailUV, 1.0).r;
                    // The broad dust tail curls. A level comet also sheds a pair
                    // of narrow blue ion filaments and a glint across the head.
                    const split = abs(tailAcross.add(sin(a.mul(38.0).sub(u.weather.x)).mul(a).mul(0.014)))
                        .sub(a.mul(0.064)).div(iw.mul(0.46));
                    const forks = exp(split.mul(split).negate()).mul(exp(a.div(L).mul(-1.7)))
                        .mul(smoothstep(0.0, 0.03, tailAlong)).mul(u.cometB.w);
                    const ion = ionCore.mul(streak.mul(1.8).add(0.3)).add(forks.mul(0.68));
                    const r2 = dot(v, v);
                    const coma = exp(r2.div(0.00003).negate()).mul(2.2).add(exp(r2.div(0.0005).negate()).mul(0.3));
                    const glint = exp(abs(v.y).div(sheetPx).mul(-1.2)).mul(exp(abs(v.x).mul(-44.0)))
                        .add(exp(abs(v.x).div(sheetPx).mul(-1.2)).mul(exp(abs(v.y).mul(-44.0))));
                    const light = vec3(1.0, 0.8, 0.57).mul(dustTail.mul(0.62))
                        .add(vec3(0.76, 0.92, 1.0).mul(glint).mul(u.cometB.w))
                        .add(vec3(0.29, 0.75, 1.0).mul(ion.mul(0.91)))
                        .add(vec3(0.88, 0.97, 1.0).mul(coma));
                    sky.addAssign(light.mul(sunLight).mul(u.cometB.x).mul(float(1.0).sub(dens.mul(0.3))));
                });
            });

            // The sun's own disc (only an eclipse brings it into the frame): the bead of a diamond
            // ring where it stands at the giant's limb (the giant's own edge cuts it, pixel by pixel).
            If(u.sunShow.y.greaterThan(0.002), () => {
                const th = sqrt(max(float(2.0).mul(float(1.0).sub(dot(rd, S))), 0.0));
                const disc = float(1.0)
                    .sub(smoothstep(float(SUN_RADIUS).sub(u.pixelAngle), u.pixelAngle.add(SUN_RADIUS), th));
                const bead = disc.mul(40.0).add(exp(th.div(0.004).negate()).mul(3.0));
                sky.addAssign(sunLight.mul(bead).mul(u.sunShow.y));
            });
            // Cascades ionise successive folds in the nebula around the blue
            // cluster. Successive waves feed the same decaying light reservoir.
            If(u.drive.w.greaterThan(0.003), () => {
                const d = s.sub(u.skyBank.xy.add(vec2(-0.03, 0.012))).toVar();
                const dd = dot(d, d).toVar();
                If(dd.lessThan(0.18), () => {
                    const radius = sqrt(dd).toVar();
                    const ray = atan(d.y, d.x).div(TAU);
                    const theta = ray.mul(16).add(n3.a.mul(0.1));
                    const rays = u.fbmLod(vec2(theta, radius.sub(u.weather.x.mul(0.072))), 1.8);
                    const flare = smoothstep(0.47, 0.83, rays.x);
                    const reach = exp(radius.mul(-11.0)).mul(flare.mul(1.2).add(0.12));
                    const echo = sin(radius.mul(94.0).sub(u.weather.x.mul(4.0)).add(n3.a.mul(4.2))).mul(0.5).add(0.5);
                    const crest = echo.mul(echo).mul(dens).mul(exp(dd.mul(-18.0)));
                    // (The cluster's own blue: blended with a gold accent the spokes were grey.)
                    const tint = mix(vec3(0.13, 0.5, 1.0), u.accent, 0.12);
                    const fade = float(1.0).sub(smoothstep(0.05, 0.18, dd));
                    sky.addAssign(tint.mul(reach.mul(2.4).add(crest.mul(0.82))).mul(u.drive.w).mul(fade));
                });
            });
            sky.mulAssign(float(1.0).sub(u.sunShow.w.mul(0.46)));
            col.assign(sky);

            // ── The moons ───────────────────────────────────────────────────────
            // Each wears a baked map (stellar-drift-moon-bake.js): its bright and dark ground, its one
            // special material (the ice's brown cracks, the rust world's polar frost) and its relief,
            // turning slowly about its own axis and lit per pixel in its own (turned) frame.
            const moon = (M, kind) => {
                const oc = ro.sub(M.xyz).toVar();
                const b = dot(oc, rd).toVar();
                const d2 = max(dot(oc, oc).sub(b.mul(b)), 0.0).toVar();
                const mpx = u.pixelAngle.mul(max(b.negate(), 0.05)).toVar();
                const dm = sqrt(d2).toVar();
                const cov = clamp(float(0.5).sub(dm.sub(M.w).div(mpx)), 0.0, 1.0).mul(step(0.0, b.negate())).toVar();
                // The rust world's thin air reaches a little past its limb.
                const reach = kind === 1 ? M.w.mul(1.16).add(mpx.mul(2.0)) : M.w.add(mpx.mul(2.0));
                If(dm.lessThan(reach).and(b.lessThan(0.0)), () => {
                    // Its own turn, about its own axis (the world's +Y).
                    const ang = u.weather.x.mul(kind === 0 ? 0.008 : 0.013).add(kind === 0 ? 2.2 : 0.6);
                    const cs = cos(ang).toVar();
                    const sn = sin(ang).toVar();
                    const turn = (v) => vec3(v.x.mul(cs).sub(v.z.mul(sn)), v.y, v.x.mul(sn).add(v.z.mul(cs)));
                    const Sb = turn(S).toVar();
                    If(cov.greaterThan(0.001), () => {
                        const tm = b.negate().sub(sqrt(max(M.w.mul(M.w).sub(d2), 0.0)));
                        const N = normalize(ro.add(rd.mul(tm)).sub(M.xyz)).toVar();
                        const Nb = turn(N).toVar();
                        const mu = max(dot(N, V), 0.05).toVar();
                        const cl = max(sqrt(max(float(1.0).sub(Nb.y.mul(Nb.y)), 0.0)), 1e-3).toVar();
                        const longitude = atan(Nb.z, Nb.x).div(TAU).add(0.5);
                        const st = vec2(longitude, asin(clamp(Nb.y, -1.0, 1.0)).div(Math.PI).add(0.5));
                        // Texels of the map that one pixel spans (wider across the slant of the limb).
                        const size = kind === 0 ? u.moonIceSize : u.moonRustSize;
                        const lod = clamp(log2(max(mpx.div(M.w).mul(size / TAU).div(sqrt(mu)), 1.0)), 0.0, 9.0);
                        const map = texture(kind === 0 ? u.moonIceTex : u.moonRustTex, st).level(lod).toVar();
                        // The relief: the map's slopes east and north tilt the normal.
                        const E = vec3(Nb.z.negate(), 0.0, Nb.x).div(cl).toVar();
                        const North = cross(E, Nb);
                        const slope = map.ba.mul(2.0).sub(1.0);
                        const Np = normalize(Nb.sub(E.mul(slope.x).add(North.mul(slope.y))
                            .mul(kind === 0 ? 1.05 : 1.0))).toVar();
                        const albedo = vec3(0.0).toVar();
                        if (kind === 0) {
                            // Young ice: bright plains, blue-grey provinces, brown cracks and chaos.
                            const dark = u.moonIce.mul(vec3(0.072, 0.24, 0.58));
                            const stain = u.moonIce.mul(vec3(0.15, 0.31, 0.46));
                            const frost = smoothstep(0.23, 0.95, map.r);
                            albedo.assign(mix(mix(dark, u.moonIce, frost), stain, map.g.mul(0.93)));
                        } else {
                            // Old dust: ochre plains, dark basalt, white frost at the poles.
                            const dark = u.moonRust.mul(vec3(0.26, 0.13, 0.16));
                            const frost = mix(vec3(0.94, 0.94, 0.96), u.moonIce, 0.25);
                            const rust = u.moonRust.mul(vec3(1.56, 1.05, 0.92));
                            albedo.assign(mix(mix(dark, rust, smoothstep(0.15, 0.92, map.r)), frost, map.g));
                        }
                        const m0 = dot(Np, Sb).toVar();
                        const m0c = max(m0, 0.0);
                        // A crisp terminator, read from the true sphere so the relief cannot speckle past it.
                        const day = smoothstep(-0.03, 0.07, dot(Nb, Sb));
                        // Bright ice is lit almost flat to its limb (Lommel–Seeliger); dust darkens toward it.
                        const diffuse = kind === 0
                            ? mix(m0c, m0c.mul(2.0).div(m0c.add(mu)), 0.21)
                            : m0c.mul(pow(mu, 0.47));
                        // The giant's own light on the side that faces it, and the sky's on the rest.
                        const toGiant = turn(normalize(M.xyz.negate()));
                        const shine = max(dot(Np, toGiant), 0.0).mul(0.05);
                        const light = sunLight.mul(diffuse.mul(day)).mul(1.08)
                            .add(u.shine.mul(shine)).add(u.night.mul(0.02));
                        const surface = albedo.mul(light).toVar();
                        if (kind === 0) {
                            // Blue ice transmits light along the fractures. The jets
                            // pressurise the same faults before they vent at the pole.
                            const edge = float(1.0).sub(mu);
                            const cracks = smoothstep(0.45, 0.93, map.g);
                            const frost = edge.mul(edge).mul(day.mul(0.54).add(0.075));
                            const glint = pow(clamp(dot(Np, normalize(Sb.add(turn(V)).add(vec3(0.0001)))), 0, 1), 38);
                            surface.addAssign(vec3(0.17, 0.67, 1.0).mul(frost.add(cracks.mul(u.plume).mul(1.2))))
                                .addAssign(vec3(0.68, 0.9, 1.0).mul(glint.mul(day).mul(0.41)))
                                .addAssign(albedo.mul(u.gasA).mul(0.048));
                        } else {
                            // Its thin air veils the day side's limb.
                            const rim = float(1.0).sub(mu);
                            const airVeil = rim.mul(rim).mul(rim).mul(0.45).mul(smoothstep(-0.2, 0.3, dot(Nb, Sb)));
                            const airHue = mix(u.moonRust, vec3(1.0, 0.88, 0.76), 0.55);
                            surface.assign(mix(surface, airHue.mul(sunLight).mul(0.7), airVeil));
                        }
                        col.assign(mix(col, surface, cov));
                    });
                    if (kind === 1) {
                        // ...and stands off its limb as a thin bright shell, bluish toward its dusk.
                        const T = turn(normalize(oc.add(rd.mul(b.negate()))));
                        const h = max(dm.sub(M.w), 0.0).div(M.w);
                        const air = exp(h.div(0.045).negate()).mul(float(1.0).sub(cov)).mul(step(M.w, dm.add(mpx)));
                        const facing = dot(T, Sb);
                        const lit = smoothstep(-0.3, 0.25, facing);
                        const forward = pow(max(dot(rd, S), 0.0), 4.0).mul(2.0).add(0.45);
                        const colour = mix(u.moonRust, vec3(1.0, 0.86, 0.72), 0.6);
                        const twilight = float(1.0).sub(smoothstep(-0.15, 0.3, facing));
                        const hue = mix(colour, vec3(0.55, 0.72, 1.0), twilight.mul(0.6));
                        col.addAssign(hue.mul(sunLight).mul(air.mul(lit).mul(forward).mul(1.26)));
                    }
                });
            };
            moon(u.moonA, 0);
            moon(u.moonB, 1);

            // The icy moon vents: a fan of fine jets from its south, lit from behind.
            If(u.plume.greaterThan(0.004), () => {
                const M = u.moonA;
                const oc = ro.sub(M.xyz).toVar();
                const tca = dot(oc, rd).negate();
                const near = oc.add(rd.mul(tca)).toVar(); // the ray's closest point, from the moon's centre
                // The impact parameter is perpendicular to the ray. Project
                // the axis there too, or the tilted vent misses its own cone.
                const axis = normalize(u.plumeDir.sub(rd.mul(dot(rd, u.plumeDir)))).toVar();
                const up = dot(near, axis).div(M.w).toVar();
                const lateral = length(near.sub(axis.mul(dot(near, axis)))).div(M.w).toVar();
                const rise = max(up.sub(0.75), 0.0).toVar();
                const wide = rise.mul(0.26).add(0.16);
                const fan = exp(lateral.mul(lateral).div(wide.mul(wide)).negate());
                // Fine separate jets across the fan.
                const strands = float(0.0).toVar();
                If(fan.greaterThan(0.01).and(up.greaterThan(0.9)).and(up.lessThan(7.0)), () => {
                    // Shearing jets carry clumps of reflective dust. Sample
                    // across the signed width of the plume, never mirror it.
                    const crossJet = dot(near, u.camRight).div(M.w).div(wide);
                    const vapour = u.fbmLod(vec2(crossJet.mul(1.6), rise.mul(0.45).sub(u.weather.x.mul(0.29))), 1.4);
                    const stroke = crossJet.mul(13.0).add(vapour.r.mul(3.4))
                        .add(sin(rise.mul(4.0).sub(u.weather.x)).mul(0.47));
                    strands.assign(pow(cos(stroke).mul(0.5).add(0.5), 3.0).mul(vapour.g.mul(1.6).add(0.18)));
                });
                const geyser = smoothstep(0.3, 0.96, u.plume);
                const fall = exp(rise.mul(-0.96)).mul(smoothstep(0.91, 1.04, up));
                const fwd = sdPhase(dot(rd, S), float(0.6)).mul(0.5).add(0.5);
                col.addAssign(mix(u.moonIce, vec3(0.26, 0.74, 1.0), geyser).mul(sunLight)
                    .mul(fan.mul(fall).mul(strands.mul(0.91).add(0.21)))
                    .mul(fwd)
                    .mul(u.plume)
                    .mul(geyser.mul(1.26).add(0.28))
                    .mul(step(0.0, tca)));
            });
        });

        // ── The rings (one crossing per ray) ────────────────────────────────────
        const ringCol = vec3(0.0).toVar();
        const ringGlow = vec3(0.0).toVar();
        const ringA = float(0.0).toVar();
        If(tR.greaterThan(0.0).and(rr.greaterThan(RINGS.from)).and(rr.lessThan(RINGS.hazeOuter)), () => {
            // Is this point of the plane in the giant's shadow?
            const along = dot(hit, S).negate().toVar();
            const away = sqrt(max(dot(hit, hit).sub(along.mul(along)), 0.0)).toVar();
            const pen = max(along, 0.0).mul(SUN_RADIUS).add(u.pixelAngle.mul(tR));
            const shade = mix(float(1.0), smoothstep(float(1.0).sub(pen), float(1.0).add(pen), away), step(0.0, along))
                .toVar();
            // The inner moon's shadow, when it falls on the rings.
            const toMR = IM.xyz.sub(hit);
            const alongMR = dot(toMR, S).toVar();
            const offMR = sqrt(max(dot(toMR, toMR).sub(alongMR.mul(alongMR)), 0.0));
            const penMR = max(alongMR, 0.0).mul(SUN_RADIUS).add(u.pixelAngle.mul(tR).mul(1.5));
            shade.mulAssign(mix(float(1.0), smoothstep(IM.w.sub(penMR), IM.w.add(penMR), offMR), step(0.0, alongMR)));
            // The last light through the giant's air, along the shadow's edge.
            const ember = sdBell(away.sub(1.0).div(pen.mul(2.2))).mul(step(0.0, along));
            const cosA = dot(S, V).toVar();
            const theta = atan(hit.z, hit.x).toVar();

            If(rr.lessThan(RINGS.to), () => {
                // A pixel's footprint across the rings, in texels of the profile.
                const foot = u.pixelAngle.mul(tR).div(muV).mul(0.42).div(ringTexel);
                const lod = clamp(log2(max(foot, 1.0)), 0.0, 9.0);
                const prof = ringProfile(rr, lod).toVar();
                const tau = prof.x.toVar();
                const mu0 = max(abs(S.y), 0.04);
                // Light scattered once by a slab of ice, seen from the lit side.
                const refl = float(1.0).sub(exp(tau.mul(float(1.0).div(mu0).add(float(1.0).div(muV))).negate()))
                    .mul(mu0.div(mu0.add(muV)));
                // Ice shines back toward the light; dust throws it on, past the eye.
                const back = pow(clamp(cosA.mul(0.5).add(0.5), 0.0, 1.0), 2.5).mul(0.85).add(0.5);
                const forward = sdPhase(cosA.negate(), float(0.7)).mul(0.55);
                const phase = mix(back, forward.add(0.25), prof.w);
                // Spokes: faint radial smudges that ride round with the giant's field.
                const spoke = u.fbmLod(vec2(theta.div(TAU).mul(5.0).add(u.spin.mul(0.16)), rr.mul(0.7)), 2.0);
                const smudge = smoothstep(0.52, 0.8, spoke.r).mul(smoothstep(1.55, 1.7, rr))
                    .mul(float(1.0).sub(smoothstep(1.86, 1.95, rr))).mul(u.ringGlow.y.add(u.weather.y.mul(0.44)));
                const rake = theta.div(TAU).mul(24.0).sub(u.weather.x.mul(0.004));
                const grain = u.fbmLod(vec2(rake, rr.mul(9.0)), 1.0).g.toVar();
                // Each part of the rings has its own cast: the thin inner ring greyer, the broad one
                // warm, the outer ring cooler.
                const dustMix = smoothstep(RINGS.cInner, RINGS.bInner, rr);
                const inner = mix(vec3(0.58, 0.7, 1.0), vec3(1.12, 0.94, 0.83), dustMix);
                const cast = mix(inner, vec3(0.65, 0.84, 1.15), smoothstep(RINGS.bOuter, RINGS.aInner, rr));
                const ice = mix(u.ringDust, u.ringIce, prof.y).mul(cast)
                    .mul(prof.z.mul(1.16).add(0.23))
                    .mul(grain.mul(0.29).add(0.855))
                    .mul(float(1.0).sub(smudge.mul(0.3)));
                // Lit from the face the camera does not see (an eclipse puts the sun below the rings),
                // light comes through: the thin rings glow and the thick ones stand dark.
                const unlit = step(S.y.mul(V.y), 0.0);
                const through = refl.mul(exp(tau.mul(-1.15))).mul(1.6);
                const lit = sunLight.mul(mix(refl, through, unlit)).mul(phase).mul(shade).mul(1.48);
                // In the shadow the rings keep the giant's own light and the sky's.
                // Warm reflected light falls away from the globe. Out in the
                // umbra the outer ice picks up the blue of the nebula instead.
                const dim = u.shine.mul(0.083).div(rr.mul(rr)).add(u.gasA.mul(0.016)).add(u.gasB.mul(0.018))
                    .mul(float(1.0).sub(exp(tau.mul(-2.0))));
                ringCol.assign(ice.mul(lit.add(dim))
                    .add(u.haze.mul(vec3(1.0, 0.42, 0.18)).mul(ember).mul(refl).mul(0.78)));
                const rimIce = sdBell(rr.sub(RINGS.bOuter - 0.018).div(0.008))
                    .add(sdBell(rr.sub(RINGS.aInner + 0.018).div(0.006)));
                ringCol.addAssign(sunLight.mul(rimIce).mul(shade).mul(0.76));
                if (tier.cloudDetail >= 2) {
                    // A procession of glints on exposed ice facets. The narrow
                    // glints run along the grain and die in the planet's shadow.
                    const glints = smoothstep(0.68, 0.85, grain).mul(smoothstep(0.44, 0.8, prof.z));
                    const sweep = sin(theta.mul(3.0).sub(u.weather.x.mul(0.17)).add(rr.mul(2.0)));
                    const frost = glints.mul(smoothstep(0.25, 1.0, sweep)).mul(shade).mul(prof.y);
                    ringCol.addAssign(vec3(0.64, 0.89, 1.0).mul(frost).mul(u.ringGlow.x.add(1.0)));
                }
                ringA.assign(float(1.0).sub(exp(tau.div(muV).negate())));

                // What carries light in the rings is their ice: gaps stay dark under any event.
                const body = float(1.0).sub(exp(tau.mul(-2.6))).toVar();
                // Light that runs through the rings lights them ringlet by ringlet, like the grooves
                // of a record, never as a smooth wash.
                const grooves = prof.z.mul(prof.z).mul(1.3).add(0.25).toVar();
                // How much the passing waves crowd the ice: a crest brightens the rings themselves,
                // the trough behind it thins them.
                const crowd = float(0.0).toVar();

                // Ripples: a lock's density wave, wound into a spiral by the rings' own shear.
                const omega = pow(max(rr, 1.0), -1.5).mul(RING_RATE).toVar();
                Loop({
                    start: int(0), end: int(u.counts.x), type: 'int', condition: '<', name: 'rp',
                }, ({ rp }) => {
                    const A = row(EVENT_ROWS.ripple, rp, 0);
                    const C = row(EVENT_ROWS.ripple, rp, 1);
                    const age = max(u.time.sub(A.z), 0.0).toVar();
                    const born = step(A.z, u.time).mul(A.w).toVar();
                    // Unwind the shear since the lock: inner ice has run ahead, outer ice has fallen behind.
                    const turn = omega.sub(C.w).mul(age).mul(-RIPPLE_SHEAR).toVar();
                    const cs = cos(turn);
                    const sn = sin(turn);
                    const q = vec2(hit.x.mul(cs).sub(hit.z.mul(sn)), hit.x.mul(sn).add(hit.z.mul(cs))).toVar();
                    const d = length(q.sub(A.xy)).toVar();
                    const reach = age.mul(RIPPLE_SPEED);
                    // A density wave: the ice crowds at the front and thins behind it, so the rings
                    // themselves brighten and dim as it passes; only its first crest carries colour.
                    const x = d.sub(reach).div(age.mul(0.025).add(0.018)).toVar();
                    const envelope = exp(x.mul(x).mul(mix(float(-0.3), float(-1.0), step(0.0, x))));
                    const wave = cos(x.mul(2.2)).mul(envelope).mul(exp(age.mul(-0.75))).mul(born)
                        .toVar();
                    crowd.addAssign(wave.mul(0.5));
                    const crest = max(wave, 0.0).mul(grooves).mul(exp(age.mul(-1.5))).mul(1.04);
                    // The impact: a white-hot point, and the ringlet it falls on lit along its orbit
                    // both ways (the unwound frame above carries that light round at its own pace):
                    // an arc that lies along the rings' own grain, never a hoop across it.
                    const r0 = length(A.xy).toVar();
                    const flash = exp(d.mul(d).div(age.mul(0.012).add(0.0005)).negate())
                        .mul(exp(age.mul(-5.0))).mul(4.5);
                    const dr = rr.sub(r0).div(age.mul(0.003).add(0.0058));
                    const arcLen = atan(A.x.mul(q.y).sub(A.y.mul(q.x)), dot(A.xy, q)).mul(r0);
                    const glint = exp(dr.mul(dr).negate()).mul(exp(abs(arcLen).div(age.mul(0.6).add(0.04)).negate()))
                        .mul(exp(age.mul(-0.9))).mul(smoothstep(0.0, 0.04, age))
                        .mul(3.0);
                    // What the lock leaves in the ice: a stain of its colour, drawn out into an
                    // arc by the shear and fading over a quarter of a minute.
                    const stain = exp(d.mul(d).mul(-170.0)).mul(exp(age.mul(-0.12)))
                        .mul(smoothstep(0.0, 0.5, age)).mul(1.1);
                    ringGlow.addAssign(C.rgb.mul(crest.add(stain.mul(grooves).mul(born)))
                        .add(mix(C.rgb, vec3(1.0), 0.3).mul(flash.add(glint).mul(born))));
                });

                // Chimes: a clear's light running out through the whole system, one front per line.
                Loop({
                    start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'ch',
                }, ({ ch }) => {
                    const A = row(EVENT_ROWS.chime, ch, 0);
                    const C = row(EVENT_ROWS.chime, ch, 1);
                    // A cascade answers from the outer edge, in sweeping segments.
                    const radius = rr.sub(RINGS.cInner).div(RINGS.aOuter - RINGS.cInner);
                    const echo = step(0.5, C.w).toVar();
                    const transit = mix(radius, float(1.0).sub(radius), echo).mul(CHIME_TRAVEL);
                    const since = u.time.sub(A.x).sub(transit).toVar();
                    let fronts = float(0.0);
                    let lead = float(0.0);
                    for (let k = 0; k < 4; k++) {
                        const on = step(k + 0.5, A.z);
                        const at = since.sub(k * CHIME_FRONT_GAP);
                        fronts = fronts.add(sdBell(at.div(0.05)).mul(on));
                        // Its leading edge burns white.
                        lead = lead.add(sdBell(at.add(0.016).div(0.018)).mul(on));
                    }
                    const after = exp(max(since, 0.0).mul(-1.1)).mul(step(0.0, since)).mul(0.3);
                    // A twist's chime is a spiral: two arms of light wound through the rings,
                    // winding tighter as they turn.
                    const age = max(u.time.sub(A.x), 0.0).toVar();
                    const arm = fract(theta.div(TAU).mul(A.w).sub(rr.sub(RINGS.cInner).mul(age.mul(1.4).add(2.0)))
                        .add(age.mul(0.5))).toVar();
                    const spiralEnv = exp(age.mul(-0.55)).mul(smoothstep(0.0, 0.2, age));
                    const spiral = sdBell(arm.sub(0.5).div(0.06)).mul(2.4).add(sdBell(arm.sub(0.5).div(0.2)).mul(0.35))
                        .mul(spiralEnv);
                    const spiralEdge = sdBell(arm.sub(0.535).div(0.022)).mul(spiralEnv);
                    const isSpiral = step(0.5, A.w);
                    crowd.addAssign(fronts.mul(0.45).add(spiral.mul(0.2)).mul(A.y));
                    const ripple = sin(theta.mul(C.w.add(4.0)).sub(age.mul(3.7)).add(rr.mul(10.0)));
                    const scallop = mix(float(1.0), ripple.mul(0.79).add(1.25), echo);
                    const light = mix(fronts.mul(1.63).add(after).mul(scallop), spiral, isSpiral).toVar();
                    // A broken chain releases one long, diffuse sweep. It
                    // travels at half speed, leaving a fading train of ice.
                    If(C.w.lessThan(-0.5), () => {
                        const wave = age.mul(0.5).sub(transit);
                        const release = sdBell(wave.div(0.28)).mul(smoothstep(0.0, 0.42, age));
                        light.assign(release.mul(1.42));
                    });
                    ringGlow.addAssign(C.rgb.mul(light).mul(grooves)
                        .add(vec3(1.0).mul(mix(lead, spiralEdge, isSpiral)).mul(1.2).mul(step(-0.5, C.w)))
                        .mul(A.y));
                });

                // A chain's glow: the rings hum in the chain's colour, brightest in the dense ice.
                // (slow swells running outward: a standing hum, not a wash).
                const swell = sin(rr.mul(34.0).sub(u.ringGlow.z.mul(1.7))).mul(0.5).add(0.5);
                ringGlow.addAssign(u.accent.mul(u.ringGlow.x).mul(prof.z.mul(0.6).add(0.4))
                    .mul(swell.mul(swell).mul(0.55).add(0.1)));
                // A milestone of the chain: two arcs of its light race round the rings, leaving a
                // wake that lights the ringlets as it passes.
                If(u.surge.z.add(u.surgeB.z).greaterThan(0.002), () => {
                    const surged = surgeAt(theta, u.surge, rr).toVar();
                    const surgedB = surgeAt(theta, u.surgeB, rr).toVar();
                    ringGlow.addAssign(u.surgeTint.mul(surged).mul(u.surge.w.mul(0.8).add(1.6))
                        .add(u.surgeTintB.mul(surgedB).mul(u.surgeB.w.mul(0.8).add(1.6)))
                        .mul(grooves));
                    crowd.addAssign(surged.add(surgedB).mul(0.35));
                });
                // The shells a large reward throws off the giant light the rings as they cross them.
                const crossA = rr.sub(shockA.front).div(0.07);
                const crossB = rr.sub(shockB.front).div(0.07);
                const crossingA = exp(crossA.mul(crossA).negate()).mul(shockA.fade).toVar();
                const crossingB = exp(crossB.mul(crossB).negate()).mul(shockB.fade).toVar();
                ringGlow.addAssign(u.shockTint.mul(crossingA).add(u.shockTintB.mul(crossingB)).mul(grooves).mul(1.4));
                crowd.addAssign(crossingA.add(crossingB).mul(0.6));
                // Many lights at once (a storm, a long chain) must not burn the rings white: the
                // sum is rolled off on its brightest channel, so each light keeps its colour.
                ringGlow.mulAssign(body.div(sdMax3(ringGlow).mul(0.6).add(1.0)));
                ringCol.mulAssign(clamp(crowd.add(1.0), 0.4, 2.4));

                // A back-to-back clear sets the outer strand ablaze: two threads braided round
                // each other, with knots of light running along them. (Not held back by the ice:
                // it burns in the strand's own gaps.) Its light is the world's: a second blaze feeds
                // the one still burning, and a streak of them keeps it smouldering.
                const strandAge = u.time.sub(u.strand.x).toVar();
                If(strandAge.greaterThan(0.0).and(u.strand.y.greaterThan(0.003)), () => {
                    const env = u.strand.y;
                    // Never thinner than a pixel and a half across the plane.
                    const w = max(u.pixelAngle.mul(tR).div(muV).mul(0.75), 0.0028);
                    const wob = sin(theta.mul(13.0).add(strandAge.mul(2.2)).add(u.strand.z)).mul(0.023);
                    const a = rr.sub(RINGS.strand).sub(wob).div(w);
                    const b = rr.sub(RINGS.strand).add(wob).div(w);
                    const silk = exp(a.mul(a).negate()).toVar();
                    const fire = exp(b.mul(b).negate()).toVar();
                    const sheathX = rr.sub(RINGS.strand).div(0.032);
                    const sheath = exp(sheathX.mul(sheathX).negate()).mul(0.22);
                    const knotWave = sin(theta.mul(6.0).sub(strandAge.mul(2.6)).add(u.strand.z)).mul(0.5).add(0.5);
                    const k2 = knotWave.mul(knotWave);
                    const knots = k2.mul(k2).mul(k2).mul(3.1).add(0.62);
                    ringGlow.addAssign(u.strandTint.mul(silk.mul(knots).add(sheath))
                        .add(vec3(1.0, 0.57, 0.2).mul(fire).mul(k2.add(0.48)))
                        .mul(env).mul(3.1));
                });
            }).Else(() => {
                // The haze of ice beyond the rings: seen only by the light it throws forward.
                const span = smoothstep(RINGS.hazeInner, RINGS.hazePeak, rr)
                    .mul(float(1.0).sub(smoothstep(RINGS.hazePeak, RINGS.hazeOuter, rr)));
                const column = span.mul(RINGS.hazeThickness).div(muV).min(3.0);
                // (Capped: lit from behind, as in an eclipse, the lobe would wash the whole frame.)
                const forward = min(sdPhase(cosA.negate(), float(0.72)), 3.2).mul(0.5).add(0.12);
                ringCol.assign(mix(u.ringIce, u.haze, 0.3).mul(sunLight).mul(forward).mul(shade)
                    .mul(0.085));
                ringA.assign(float(1.0).sub(exp(column.mul(-0.5))));
                // (Faint: this haze covers much of the sky, and a lift there veils the whole frame.)
                ringGlow.assign(u.accent.mul(u.ringGlow.x).mul(ringA).mul(0.012));
                // The second milestone lifts luminous ridges of ice clear of
                // the outer ring. Both overtaking waves can be in flight.
                If(max(u.surge.w, u.surgeB.w).greaterThan(0.26).and(rr.lessThan(3.63)), () => {
                    const fan = (wave, tint) => {
                        const r = rr.sub(RINGS.to);
                        const arc = abs(wrapPi(theta.sub(wave.x))).sub(wave.y.mul(0.81)).add(r.mul(0.7));
                        const spokes = sin(arc.mul(31.0).add(r.mul(4.0))).mul(0.5).add(0.5);
                        const spray = pow(spokes, 5.0).mul(1.25).add(0.38).mul(sdBell(arc.div(0.53)));
                        return tint.mul(spray).mul(smoothstep(0.26, 0.59, wave.w)).mul(wave.z);
                    };
                    const fade = smoothstep(RINGS.to, 2.5, rr).mul(float(1.0).sub(smoothstep(2.56, 3.63, rr)));
                    ringGlow.addAssign(fan(u.surge, u.surgeTint).add(fan(u.surgeB, u.surgeTintB)).mul(fade));
                });
                // A chain's crown: the haze lights in the chain's colour, and soft waves of it, torn
                // by the haze's own clumps, roll out through it past the camera.
                If(u.halo.y.greaterThan(0.003), () => {
                    const age = max(u.time.sub(u.halo.x), 0.0).toVar();
                    const env = smoothstep(0.0, 0.35, age).mul(exp(age.mul(-0.42))).mul(u.halo.y).toVar();
                    const tear = u.fbmLod(vec2(theta.div(TAU).mul(11.0), rr.mul(0.45).sub(age.mul(0.25))), 1.0).toVar();
                    let waves = float(0.0);
                    for (let k = 0; k < 3; k++) {
                        const since = age.sub(k * 0.6);
                        const crest = since.mul(1.55).add(RINGS.hazeInner);
                        const x = rr.sub(crest).div(since.mul(0.05).add(0.15));
                        waves = waves.add(exp(x.mul(x).negate()).mul(step(0.0, since)).mul(1.0 - k * 0.22));
                    }
                    const torn = smoothstep(0.25, 0.75, tear.r.mul(0.7).add(tear.g.mul(0.3)));
                    const threads = sdBell(tear.b.sub(0.5).div(0.09)).mul(waves);
                    const crest = waves.mul(torn.mul(0.8).add(0.2)).mul(1.86).add(0.1);
                    const foam = mix(u.haloTint, vec3(0.62, 0.8, 1.0), 0.74);
                    ringGlow.addAssign(u.haloTint.mul(crest).add(foam.mul(threads)).mul(span).mul(env)
                        .mul(ringA.mul(0.7).add(0.1)));
                });
            });
        });

        // The inner moon, where a far crossing of the rings stands in front of it.
        const moonEarly = covI.mul(ringFirst).mul(float(1.0).sub(front)).toVar();
        col.assign(mix(col, moonCol, moonEarly));
        // The rings' far side goes in before the giant.
        const far = ringA.mul(float(1.0).sub(front));
        col.assign(mix(col, ringCol, far).add(ringGlow.mul(float(1.0).sub(front))));

        // ── The giant ───────────────────────────────────────────────────────────
        If(cover.greaterThan(0.001), () => {
            const P = normalize(ro.add(rd.mul(tP))).toVar();
            const mu = max(dot(P, V), 0.03).toVar();
            const mu0 = dot(P, S).toVar();
            const sinLat = clamp(P.y, -0.9999, 0.9999).toVar();
            const cosLat = sqrt(float(1.0).sub(sinLat.mul(sinLat))).toVar();
            const lat0 = asin(sinLat).toVar();
            const lonSky = atan(P.z, P.x).toVar();
            const lon0 = lonSky.add(u.spin).toVar();

            // The ovals twist the lookup into spirals.
            const lon = lon0.toVar();
            const lat = lat0.toVar();
            const tint = float(0.0).toVar();
            const pale = float(0.0).toVar();
            const collar = float(0.0).toVar();
            const churn = float(0.0).toVar();
            const wall = float(0.0).toVar();
            const vortex = float(0.0).toVar();
            if (stormCount > 0) {
                Loop({
                    start: int(0), end: int(stormCount), type: 'int', condition: '<', name: 'st',
                }, ({ st }) => {
                    const A = storms.element(st.mul(2));
                    const C = storms.element(st.mul(2).add(1));
                    const dl = fract(lon0.sub(A.x).sub(C.y.mul(u.time)).div(TAU).add(0.5)).mul(TAU).sub(Math.PI);
                    const dx = dl.mul(cosLat).div(A.z).toVar();
                    const dy = lat0.sub(A.y).div(A.w).toVar();
                    const r2 = dx.mul(dx).add(dy.mul(dy)).toVar();
                    If(r2.lessThan(7.0), () => {
                        const fall = exp(r2.mul(-0.85)).toVar();
                        // Hot play winds them tighter.
                        const ang = C.x.mul(fall).mul(u.drive.x).toVar();
                        const cs = cos(ang);
                        const sn = sin(ang);
                        const rx = dx.mul(cs).sub(dy.mul(sn));
                        const ry = dx.mul(sn).add(dy.mul(cs));
                        lon.addAssign(rx.sub(dx).mul(A.z).div(max(cosLat, 0.2)));
                        lat.addAssign(ry.sub(dy).mul(A.w));
                        // The fast inner eye shears against slower outer streamers. Shape
                        // the wall in the storm frame before wind distorts the cloud lookup.
                        const radius = sqrt(r2).toVar();
                        const heart = exp(r2.mul(-1.18));
                        const phase = atan(ry, rx).mul(2.0).add(radius.mul(6.2)).sub(u.flow.mul(9.0).mul(C.x));
                        const curl = sin(phase).mul(0.5).add(0.5);
                        wall.addAssign(sdBell(radius.sub(0.97).div(0.19)).mul(curl.mul(0.58).add(0.42)));
                        vortex.addAssign(heart.mul(curl.mul(curl).sub(0.48)).sub(exp(r2.mul(-42.0)).mul(0.75)));
                        tint.addAssign(heart.mul(max(C.z, 0.0)));
                        pale.addAssign(heart.mul(max(C.z.negate(), 0.0)));
                        const edge = sqrt(r2).sub(1.3);
                        collar.addAssign(exp(edge.mul(edge).mul(-7.0)).mul(0.6));
                        churn.addAssign(fall);
                    });
                });
            }
            // A twist's cyclone: where it was spun the bands are wound into a storm that tightens
            // for a few seconds and then lets go; two arms of light are wound with them. Its
            // strength is the world's: a second spin feeds the storm still turning.
            const cycloneLight = float(0.0).toVar();
            const cyAge = u.time.sub(u.cyclone.z).toVar();
            If(cyAge.greaterThan(0.0).and(u.cyclone.w.greaterThan(0.004)), () => {
                const size = 0.207;
                const dx = wrapPi(lon0.sub(u.cyclone.x)).mul(cosLat).div(size).toVar();
                const dy = lat0.sub(u.cyclone.y).div(size).toVar();
                const r2 = dx.mul(dx).add(dy.mul(dy)).toVar();
                If(r2.lessThan(10.0), () => {
                    const env = u.cyclone.w.toVar();
                    // Tapered to nothing before the edge of the test, or the bands would step there.
                    const fall = exp(r2.mul(-0.55)).mul(float(1.0).sub(smoothstep(5.0, 10.0, r2))).toVar();
                    const ang = u.cycloneTint.w.mul(smoothstep(0.0, 3.0, cyAge).mul(5.5).add(1.0))
                        .mul(env).mul(fall).toVar();
                    const cs = cos(ang);
                    const sn = sin(ang);
                    const rx = dx.mul(cs).sub(dy.mul(sn));
                    const ry = dx.mul(sn).add(dy.mul(cs));
                    lon.addAssign(rx.sub(dx).mul(size).div(max(cosLat, 0.2)));
                    lat.addAssign(ry.sub(dy).mul(size));
                    churn.addAssign(fall.mul(env));
                    // The arms follow the cloud's own spiral: a feature at angle φ is carried to φ − ang.
                    const armPhase = atan(dy, dx).add(ang).mul(2.0)
                        .sub(u.cycloneTint.w.mul(sqrt(r2).mul(5.2).add(cyAge.mul(0.79))));
                    const armWave = cos(armPhase).mul(0.5).add(0.5);
                    const arms = armWave.mul(armWave).mul(armWave).mul(armWave);
                    const band = exp(r2.mul(-0.32)).mul(float(1.0).sub(exp(r2.mul(-4.0))));
                    const eye = exp(r2.mul(-26.0));
                    cycloneLight.assign(arms.mul(band).add(eye.mul(1.3)).mul(env));
                    collar.addAssign(exp(r2.mul(-0.3)).mul(env).mul(0.25));
                });
            });

            // A six-sided jet rings the north pole.
            lat.addAssign(cos(lon.mul(6.0)).mul(0.014).mul(smoothstep(1.2, 1.3, lat0))
                .mul(float(1.0).sub(smoothstep(1.38, 1.47, lat0))));

            const latN = lat.div(Math.PI).add(0.5).toVar();
            const meta = texture(u.bandMetaTex, vec2(latN, 0.5)).level(0).toVar();
            const wind = meta.g.mul(2.0).sub(1.0).toVar();
            const shear = clamp(meta.b.add(churn.mul(0.5)), 0.0, 1.2).toVar();

            // The cloud, read along each band's own wind: two reads half a cycle apart.
            const arc = u.pixelAngle.mul(tP).div(sqrt(mu)).toVar();
            const lodOf = (cyclesPerTurn) => clamp(log2(arc.mul((cyclesPerTurn / TAU) * u.fbmSize)), 0.0, 6.0);
            const nA = vec4(0.0).toVar();
            const nB = vec4(0.0).toVar();
            const nC = vec4(0.0).toVar();
            const norm = float(0.0).toVar();
            const reads = tier.cloudDetail >= 1 ? 2 : 1;
            for (let k = 0; k < reads; k++) {
                const ph = reads === 2 ? fract(u.flow.add(k * 0.5)) : float(0.5);
                const w = reads === 2 ? float(1.0).sub(abs(ph.mul(2.0).sub(1.0))) : float(1.0);
                const L = lon.sub(wind.mul(ph.sub(0.5)).mul(FLOW_SPAN)).div(TAU).toVar();
                const a = u.fbmLod(vec2(L.mul(2.0), latN.mul(1.7).add(k * 0.37)), lodOf(2.6)).sub(0.5).toVar();
                const b = u.fbmLod(
                    vec2(L.mul(6.0).add(a.r.mul(0.2)), latN.mul(5.6).add(a.g.mul(0.14)).add(k * 0.61)),
                    lodOf(8.0),
                ).sub(0.5).toVar();
                nA.addAssign(a.mul(w));
                nB.addAssign(b.mul(w));
                if (tier.cloudDetail >= 2) {
                    const c = u.fbmLod(
                        vec2(L.mul(11.0).add(b.r.mul(0.16)), latN.mul(38.0).add(b.g.mul(0.07)).add(k * 0.13)),
                        lodOf(34.0),
                    ).sub(0.5);
                    nC.addAssign(c.mul(w));
                }
                norm.addAssign(w.mul(w));
            }
            // A cross-fade of two fields loses contrast half-way: give it back.
            const gain = float(1.0).div(sqrt(max(norm, 1e-3))).toVar();
            nA.mulAssign(gain);
            nB.mulAssign(gain);
            nC.mulAssign(gain);

            // Bent latitude → the band's colour. Each band takes the next palette at its own moment.
            const bend = nA.r.mul(0.152).add(nB.g.mul(0.108)).mul(shear)
                .add(nC.b.mul(0.041).mul(shear.mul(0.6).add(0.4)))
                .toVar();
            const latB = clamp(lat.add(bend).div(Math.PI).add(0.5), 0.003, 0.997).toVar();
            const when = clamp(meta.a.mul(0.6).add(nA.g.mul(0.14)).add(0.03), 0.0, 0.66);
            const stagger = smoothstep(when, when.add(0.34), fract(u.bandPlace));
            const bandV = floor(u.bandPlace).add(0.5).add(stagger).div(u.bandRows)
                .toVar();
            const sharp = texture(u.bandTex, vec2(latB, bandV)).level(0).toVar();
            // Where a band is thinner than a pixel (the limb, the poles) read the blurred table.
            const thin = smoothstep(0.7, 2.2, arc.mul(u.bandSize / Math.PI).mul(float(1.0).div(sqrt(mu))));
            const band = mix(sharp, texture(u.bandFarTex, vec2(latB, bandV)).level(0), thin).toVar();

            const mottle = nB.b.mul(0.91).add(nC.r.mul(1.05)).mul(churn.mul(1.4).add(1.0)).toVar();
            const albedo = band.rgb.mul(max(float(0.18), mottle.mul(band.a.mul(0.56).add(0.72)).add(1.0))).toVar();
            // High white cloud in the zones, torn by the fine field.
            const wisp = smoothstep(0.1, 0.42, nC.g.add(nB.a.mul(0.6))).mul(float(1.0).sub(band.a)).mul(0.22);
            albedo.assign(mix(albedo, band.rgb.mul(1.22).add(0.04), wisp));
            albedo.assign(mix(albedo, u.storm.mul(mottle.mul(0.58).add(1.08)), clamp(tint.mul(1.45), 0.0, 1.0)));
            albedo.assign(mix(albedo, vec3(0.92, 0.9, 0.86), clamp(pale, 0.0, 1.0).mul(0.6)));
            albedo.mulAssign(max(float(0.16), vortex.mul(0.82).add(1.0).sub(collar.mul(0.56))));
            albedo.addAssign(mix(u.haze, vec3(1.0), 0.58).mul(wall).mul(clamp(nB.r.add(nC.g).add(0.45), 0.08, 0.92)));
            if (tier.cloudDetail >= 2) {
                // Thin convection fronts curl round the same ovals as the deep
                // bands. A dark lee and a warm crest give the tops their relief.
                const folds = nB.a.add(nC.g.mul(0.72)).add(nA.g.mul(0.56)).toVar();
                const ridge = sdBell(folds.sub(0.08).div(0.055));
                const shadow = sdBell(folds.add(0.01).div(0.08));
                const lift = shear.mul(0.6).add(churn.mul(0.64)).mul(float(1.0).sub(thin));
                albedo.mulAssign(float(1.0).sub(shadow.mul(lift).mul(0.28)));
                albedo.addAssign(u.haze.mul(ridge).mul(lift).mul(0.21));
            }

            // A great white storm (by the clock: stellar-drift-core.js OUTBREAK): a bright head of
            // convection that grows, and its clouds spreading downwind round the band in puffs.
            If(u.outbreak.w.greaterThan(0.003), () => {
                const dyO = lat0.sub(u.outbreak.y).toVar();
                If(abs(dyO).lessThan(0.17), () => {
                    const age = u.outbreak.z;
                    const xO = wrapPi(lon0.sub(u.outbreak.x)).mul(cosLat).toVar();
                    const hs = min(age.mul(0.003).add(0.014), 0.075);
                    const head = exp(xO.mul(xO).add(dyO.mul(dyO)).div(hs.mul(hs)).negate());
                    const down = xO.mul(u.outbreakDir).toVar();
                    const reach = age.mul(0.0105).add(0.01);
                    const inTail = smoothstep(-0.02, 0.04, down)
                        .mul(float(1.0).sub(smoothstep(reach.mul(0.65), reach, down)));
                    const k = clamp(down.div(reach), 0.0, 1.0);
                    const width = k.mul(0.06).add(0.026).toVar();
                    const wave = dyO.sub(sin(down.mul(23.0).add(nA.r.mul(4.0))).mul(0.016).mul(k)).toVar();
                    const tail = exp(wave.mul(wave).div(width.mul(width)).negate()).mul(inTail);
                    const puffs = smoothstep(-0.28, 0.22, nB.a.mul(0.8).add(nC.g.mul(0.7)).add(0.08)).toVar();
                    const body = clamp(head.mul(1.4).add(tail.mul(0.95)).mul(u.outbreak.w), 0.0, 1.0);
                    // High, sunlit convection: brighter than any zone, with dark lanes between its puffs.
                    const towers = vec3(1.36, 1.32, 1.24).mul(puffs.mul(0.62).add(0.52)).mul(mottle.mul(0.2).add(1.0));
                    // Its edges are drawn dark, where the storm's downdrafts clear the haze.
                    const edge = abs(wave).sub(width.mul(1.15)).div(width.mul(0.45));
                    const rim = exp(edge.mul(edge).negate()).mul(inTail).mul(u.outbreak.w).mul(0.28);
                    albedo.mulAssign(float(1.0).sub(rim));
                    albedo.assign(mix(albedo, towers, body.mul(0.9)));
                });
            });

            // The rings' shadow on the cloud tops: the same profile, seen through from below.
            const ringShade = float(1.0).toVar();
            const ts = P.y.negate().div(max(abs(S.y), 0.03).mul(step(0.0, S.y).mul(2.0).sub(1.0))).toVar();
            If(ts.greaterThan(0.0).and(mu0.greaterThan(-0.12)), () => {
                const sh = P.add(S.mul(ts));
                const rs = length(sh.xz).toVar();
                const blur = ts.mul(SUN_RADIUS).add(arc.mul(0.94)).div(ringTexel);
                const prof = ringProfile(rs, clamp(log2(max(blur, 1.0)), 0.0, 9.0));
                const inside = step(RINGS.from, rs).mul(step(rs, RINGS.to));
                ringShade.assign(mix(float(1.0), exp(prof.x.div(max(abs(S.y), 0.05)).negate()), inside));
            });

            // The inner moon's shadow: a black dot with a soft edge, wherever it falls.
            const toM = IM.xyz.sub(P);
            const alongM = dot(toM, S).toVar();
            const offM = sqrt(max(dot(toM, toM).sub(alongM.mul(alongM)), 0.0));
            const penM = max(alongM, 0.0).mul(SUN_RADIUS).add(arc.mul(1.2));
            const moonShade = mix(float(1.0), smoothstep(IM.w.sub(penM), IM.w.add(penM), offM), step(0.0, alongM))
                .toVar();

            // Sunlight: a soft terminator that reddens, a limb that darkens.
            const day = smoothstep(-0.1, 0.2, mu0).toVar();
            const diffuse = pow(max(mu0, 0.0), 0.78).mul(mix(float(1.0), pow(mu, 0.42), 0.72));
            const dusk = mix(vec3(1.0, 0.6, 0.4), vec3(1.0), smoothstep(0.0, 0.3, mu0));
            const light = sunLight.mul(dusk).mul(diffuse.mul(day).mul(1.12)).mul(ringShade.mul(0.93).add(0.07))
                .mul(moonShade);
            // The night side keeps the sky's light and the rings' (on the hemisphere that sees their lit face).
            const dark = float(1.0).sub(day);
            const ringshine = max(P.y.mul(step(0.0, S.y).mul(2.0).sub(1.0)).add(0.25), 0.0).mul(0.02);
            const nightLight = u.night.mul(0.13).add(u.ringIce.mul(sunLight).mul(ringshine))
                .add(u.gasB.mul(0.04).mul(float(1.0).sub(mu))).mul(dark.mul(0.8).add(0.2));
            const surface = albedo.mul(light.add(nightLight)).toVar();

            // The air: a veil toward the limb on the day side.
            const rim = float(1.0).sub(mu);
            const rim2 = rim.mul(rim);
            surface.assign(mix(surface, u.haze.mul(sunLight).mul(day).mul(0.42), rim2.mul(rim2).mul(0.5)));
            // The night side's own air: a thin glow that keeps its limb apart from the sky.
            const twilight = sdBell(mu0.sub(0.04).div(0.24));
            surface.addAssign(u.gasB.mul(rim2.mul(rim2)).mul(dark).mul(0.074))
                .addAssign(u.haze.mul(sunLight).mul(twilight).mul(0.038).mul(ringShade));
            surface.addAssign(u.haze.mul(sunLight).mul(rim2.mul(rim2)).mul(day).mul(0.58)
                .mul(ringShade));

            // ── What the board has written on the cloud ──
            const emit = vec3(0.0).toVar();
            const glow = vec3(0.0).toVar();
            const under = mottle.mul(0.6).add(0.8).toVar(); // light from below shows the cloud's structure
            // Light inside the cloud shows its relief more strongly still, and breaks a line of it
            // into brighter and fainter pieces where the cloud is thick and thin.
            const relief = clamp(under.mul(under), 0.2, 2.2).toVar();
            const lumps = clamp(nC.r.mul(2.4).add(nB.b.mul(1.4)).add(0.75), 0.15, 1.6).toVar();

            // The cyclone's arms, lit in the colour of the piece that spun it.
            glow.addAssign(u.cycloneTint.xyz.mul(cycloneLight).mul(relief.add(0.3)).mul(lumps.add(0.35)).mul(1.53));
            // In a fever the great storms burn in their hearts.
            glow.addAssign(u.storm.mul(clamp(tint, 0.0, 1.0)).mul(lumps).mul(u.drive.y));

            // Jets: a cleared row is written round the giant on its own latitude: a hairline of
            // light with a white-hot head, racing from the limb, the line behind it lit through
            // the cloud and cooling from its far end.
            Loop({
                start: int(0), end: int(u.counts.z), type: 'int', condition: '<', name: 'jt',
            }, ({ jt }) => {
                const A = row(EVENT_ROWS.jet, jt, 0);
                const C = row(EVENT_ROWS.jet, jt, 1);
                const age = max(u.time.sub(A.y), 0.0).toVar();
                // It hugs the band's festoons, as the wind that carries it would.
                const dLat = lat0.add(bend.mul(0.45)).sub(A.x).toVar();
                // Nothing of it shows more than a few degrees off its latitude.
                If(abs(dLat).lessThan(0.12), () => {
                    // Never thinner than a pixel and a half on the cloud.
                    const w = max(arc.mul(1.6), 0.0065);
                    const lx = dLat.div(w);
                    const line = exp(lx.mul(lx).negate()).toVar();
                    const halo = exp(dLat.mul(dLat).mul(-1400.0)).toVar();
                    const dl = abs(wrapPi(lonSky.sub(A.w))).toVar();
                    const reach = age.mul(JET_SPEED);
                    const ahead = dl.sub(reach);
                    const hot = exp(ahead.mul(ahead).mul(-180.0)).mul(exp(age.mul(-0.5))).toVar();
                    const trail = exp(max(reach.sub(dl), 0.0).mul(-0.98)).mul(step(dl, reach)).mul(exp(age.mul(-0.4)))
                        .toVar();
                    const fade = step(A.y, u.time).mul(A.z);
                    const core = C.rgb.mul(trail.mul(lumps).mul(2.4))
                        .add(mix(C.rgb, vec3(1.0), 0.75).mul(hot.mul(3.5)));
                    const lit = C.rgb.mul(trail.mul(0.46).add(hot.mul(1.1))).mul(relief);
                    glow.addAssign(core.mul(line).add(lit.mul(halo)).mul(fade));
                });
            });

            // Strikes, as the comet that hit Jupiter in 1994 struck: a blinding fireball, a shock
            // running out through the cloud tops and lighting them, heat cooling to embers, then a
            // dark scar with a crescent of ejecta thrown downrange, sheared by the band's own wind.
            const scar = float(0.0).toVar();
            Loop({
                start: int(0), end: int(u.counts.w), type: 'int', condition: '<', name: 'sk',
            }, ({ sk }) => {
                const A = row(EVENT_ROWS.strike, sk, 0);
                const C = row(EVENT_ROWS.strike, sk, 1);
                const age = max(u.time.sub(A.z), 0.0).toVar();
                const s = A.w.mul(0.03).add(0.035).toVar(); // strikeSize()
                // The scar rides its band's wind (a few times faster than the cloud's, so it shows):
                // each latitude through it drifts its own way, and it shears.
                const drift = wind.mul(age).mul((FLOW_SPAN * 4) / GIANT.flowCycle);
                const dl = wrapPi(lon0.sub(A.x).sub(drift)).mul(cosLat).toVar();
                const dy = lat0.sub(A.y).toVar();
                const d2 = dl.mul(dl).add(dy.mul(dy)).toVar();
                const k = sqrt(d2).div(s).toVar();
                const born = step(A.z, u.time).mul(min(A.w, 1.5)).toVar();
                // Nothing of it reaches past six of its sizes.
                If(k.lessThan(6.0), () => {
                    const s2 = s.mul(s);
                    const fire = exp(d2.div(s2.mul(age.mul(0.6).add(0.04))).negate()).mul(exp(age.mul(-11.0))).mul(7.0);
                    const heat = exp(d2.div(s2.mul(age.mul(0.8).add(0.3))).negate()).mul(exp(age.mul(-1.2))).mul(lumps);
                    const ember = exp(d2.div(s2.mul(0.4)).negate()).mul(exp(age.mul(-0.31)))
                        .mul(smoothstep(0.3, 1.0, age))
                        .mul(lumps);
                    // One broad front, seen only in the cloud it lights (its thick parts catch it).
                    const r1 = float(1.0).sub(exp(age.mul(-1.6))).mul(2.6).add(0.5);
                    const x1 = k.sub(r1).add(mottle.mul(0.54)).div(age.mul(0.28).add(0.24));
                    const shock = exp(x1.mul(x1).negate()).mul(exp(age.mul(-1.7))).mul(smoothstep(0.0, 0.05, age))
                        .mul(relief)
                        .mul(relief);
                    const hotCol = mix(
                        mix(vec3(1.0, 0.92, 0.8), C.rgb, smoothstep(0.1, 0.7, age)),
                        vec3(1.0, 0.45, 0.15),
                        smoothstep(0.7, 2.0, age),
                    );
                    glow.addAssign(vec3(1.0).mul(fire).add(hotCol.mul(heat.mul(2.2)))
                        .add(vec3(1.0, 0.32, 0.08).mul(ember.mul(0.8)))
                        .add(mix(C.rgb, vec3(1.0), 0.35).mul(shock).mul(1.12))
                        .mul(born));
                    // Downrange: the way the meteor was crossing the cloud when it hit.
                    const down = dl.mul(cos(C.w)).add(dy.mul(sin(C.w))).div(max(sqrt(d2), 1e-4));
                    const cx = k.sub(2.2).div(0.75);
                    const crescent = exp(cx.mul(cx).negate()).mul(smoothstep(-0.25, 0.85, down));
                    const heart = exp(k.mul(k).mul(-0.9));
                    scar.addAssign(heart.mul(1.1).add(crescent.mul(0.8)).mul(exp(age.div(-11.0)))
                        .mul(smoothstep(0.25, 1.4, age))
                        .mul(born));
                });
            });
            surface.mulAssign(mix(vec3(1.0), vec3(0.2, 0.15, 0.14), clamp(scar, 0.0, 1.0)));

            // Lightning under the cloud: a flash that lights the cloud from below, and in its heart
            // the branching channels themselves (where a fine field crosses its middle).
            Loop({
                start: int(0), end: int(u.bolts), type: 'int', condition: '<', name: 'bl',
            }, ({ bl }) => {
                const A = row(EVENT_ROWS.bolt, bl, 0);
                const C = row(EVENT_ROWS.bolt, bl, 1);
                If(A.w.greaterThan(0.002), () => {
                    const dl = wrapPi(lon0.sub(A.x)).mul(cosLat);
                    const dy = lat0.sub(A.y);
                    const s2 = C.x.mul(C.x).toVar();
                    const d2 = dl.mul(dl).add(dy.mul(dy)).toVar();
                    // Only the cloud round the cell is lit (four of its radii; beyond, nothing shows).
                    If(d2.lessThan(s2.mul(64.0)), () => {
                        const flare = exp(d2.div(s2).negate()).mul(0.7)
                            .add(exp(d2.div(s2.mul(16.0)).negate()).mul(relief).mul(0.18))
                            .toVar();
                        // The channels themselves (Medium and up): one fetch, only near the heart.
                        if (tier.cloudDetail >= 2) {
                            If(d2.lessThan(s2.mul(16.0)), () => {
                                const n = u.fbmLod(vec2(dl, dy).div(C.x).mul(0.07)
                                    .add(vec2(C.y.mul(7.31), C.y.mul(3.17))), 0.0);
                                const ra = float(1.0).sub(abs(n.r.mul(2.0).sub(1.0)));
                                const rb = float(1.0).sub(abs(n.g.mul(2.0).sub(1.0)));
                                const ra2 = ra.mul(ra);
                                const ra4 = ra2.mul(ra2);
                                const rb2 = rb.mul(rb);
                                const veins = ra4.mul(ra4).mul(ra4).mul(ra2).mul(1.6)
                                    .add(rb2.mul(rb2).mul(rb2).mul(rb2).mul(0.5));
                                flare.addAssign(veins.mul(exp(d2.div(s2.mul(4.0)).negate())));
                            });
                        }
                        emit.addAssign(u.bolt.mul(flare.mul(A.w)).mul(under));
                    });
                });
            });
            // Lightning reads on the night side; by day the sun drowns it. What the board
            // writes is seen on both.
            // Nightfall leaves embers along the giant's storm tracks and
            // a copper limb. Overlap with an eclipse stays in shadow.
            const banked = u.sunShow.w.mul(float(1.0).sub(u.sunShow.z));
            const embers = clamp(tint.add(collar.mul(0.26)).add(wall.mul(0.25)), 0.0, 1.0);
            surface.addAssign(vec3(1.0, 0.25, 0.06).mul(embers).mul(lumps).mul(banked)
                .mul(0.23));
            surface.addAssign(emit.mul(dark.mul(0.8).add(0.2))).addAssign(glow.mul(dark.mul(0.5).add(1.0)).mul(1.5));

            // A chain is felt in the air itself: a breath of the chain's colour in the limb.
            surface.addAssign(u.accent.mul(u.ringGlow.x).mul(rim2).mul(0.05));
            col.assign(mix(col, surface, cover));
        });

        // ── The limb's haze, against the sky ────────────────────────────────────
        If(tc.greaterThan(0.0).and(imp.lessThan(1.0 + GIANT.hazeHeight * 9.0)), () => {
            const T = normalize(ro.add(rd.mul(tc))); // the point the ray passes nearest
            const height = max(imp.sub(1.0), 0.0);
            const air = exp(height.div(u.hazeHeight).negate()).mul(float(1.0).sub(cover));
            const facing = dot(T, S).toVar();
            const sunny = smoothstep(-0.3, 0.2, facing);
            // Looking toward the sun through the air, it blazes: the thin bright arc of a crescent.
            const forward = pow(max(dot(rd, S), 0.0), 5.0).mul(u.sunShow.z.mul(3.5).add(2.6)).add(0.3);
            const dusk = mix(vec3(1.0, 0.62, 0.4), vec3(1.0), smoothstep(-0.05, 0.3, facing));
            col.addAssign(u.haze.mul(sunLight).mul(dusk).mul(air.mul(sunny).mul(forward).mul(0.92))
                .add(u.gasB.mul(air).mul(float(1.0).sub(sunny)).mul(0.068)));
        });

        // ── The plasma corona: hot play sets the giant's air burning along its limb ──
        // Fine streamers of the chain's colour, each its own reach (a ridge of noise across the
        // limb, the same all the way out along each ray from the giant, drifting slowly), white-hot
        // where they leave the cloud, brightest over the night side (the day side's own air
        // already shines there).
        If(u.drive.z.greaterThan(0.003).and(tc.greaterThan(0.0)).and(imp.lessThan(1.45)), () => {
            const T = normalize(ro.add(rd.mul(tc)));
            const h = max(imp.sub(1.0), 0.0).toVar();
            const n = u.noise3(T.mul(6.0).add(vec3(1.7, u.time.mul(0.04), 0.4)));
            const ridge = float(1.0).sub(abs(n.x.mul(2.0).sub(1.0)));
            const streamer = ridge.mul(ridge).mul(ridge).toVar();
            const reach = streamer.mul(0.12).add(n.y.mul(0.03)).add(0.018);
            const air = exp(h.div(reach).negate()).mul(float(1.0).sub(cover));
            const nightward = float(1.0).sub(smoothstep(-0.3, 0.25, dot(T, S)).mul(0.6));
            const hue = mix(u.accent, vec3(1.0), exp(h.mul(-90.0)).mul(0.5));
            col.addAssign(hue.mul(air.mul(streamer.mul(0.9).add(0.25)).mul(nightward).mul(u.drive.z).mul(0.55)));
        });

        // Totality reveals structure in the corona long after the impact
        // shell has passed. Radial streamers bend in the outflow, alternating
        // with low prominence loops. Only the thin annulus pays for the noise.
        If(u.sunShow.z.greaterThan(0.02).and(imp.greaterThan(1.0)).and(imp.lessThan(1.77)), () => {
            const h = imp.sub(1.0).toVar();
            const p = ro.add(rd.mul(tc));
            const az = atan(dot(p, u.camUp), dot(p, u.camRight)).div(TAU).toVar();
            const drift = u.weather.x.mul(0.038);
            const flux = u.fbmLod(vec2(az.mul(5.0).add(h.mul(0.13)), h.mul(0.37).sub(drift)), 1.0).toVar();
            const tip = flux.r.mul(flux.r).mul(0.36).add(0.046);
            const ray = exp(h.div(tip).negate()).mul(smoothstep(0.31, 0.79, flux.g));
            const loop = abs(sin(az.mul(TAU * 5.0).add(flux.b.mul(1.56)).add(drift)))
                .mul(flux.g.mul(0.14).add(0.02));
            const arch = sdBell(h.sub(loop).div(0.022)).mul(smoothstep(0.51, 0.78, flux.a));
            const flame = vec3(1.0, 0.24, 0.045).mul(arch.mul(1.8).add(exp(h.mul(-42.0))));
            const light = vec3(1.0, 0.69, 0.32).mul(ray.mul(1.5)).add(flame);
            const fade = float(1.0).sub(smoothstep(0.5, 0.77, h)).mul(float(1.0).sub(cover));
            col.addAssign(light.mul(fade).mul(u.sunShow.z.mul(u.sunShow.z)));
        });

        // The inner moon, in front of the giant.
        const moonLate = covI.mul(float(1.0).sub(ringFirst.mul(float(1.0).sub(front))))
            .mul(float(1.0).sub(cover.mul(step(tP, tI)))).toVar();
        col.assign(mix(col, moonCol, moonLate));
        /** What of the rings' near side still shows: none of a crossing behind the moon. */
        const nearShows = front.mul(float(1.0).sub(moonLate.mul(float(1.0).sub(ringFirst))));

        // ── The rings' near side ────────────────────────────────────────────────
        col.assign(mix(col, ringCol, ringA.mul(nearShows)).add(ringGlow.mul(nearShows)));

        // ── The flare a large reward throws off the giant ───────────────────────
        // A shell of plasma with a soft Gaussian profile, seen through: brightest where the ray
        // runs along it (just off the limb), with no hard line at either edge, torn into
        // filaments by 3D noise, and its far half hidden by the giant.
        // Two shells may be in flight (a crown inside a four-line clear's): one tear of noise
        // serves both.
        If(shockA.fade.add(shockB.fade).greaterThan(0.002).and(tc.greaterThan(0.0)), () => {
            const shellOf = (K) => {
                const twoRw = K.R.mul(K.W).mul(2.0);
                const inside = sqrt(twoRw.div(max(K.R.mul(K.R).sub(imp2), 0.0).add(twoRw)));
                // Outside the shell its light thins out slowly, so it has no rim to trace.
                const g = imp.sub(K.R).div(K.W.mul(3.0));
                return mix(inside, exp(g.mul(g).negate()), step(K.R, imp));
            };
            const shellA = shellOf(shockA).toVar();
            const shellB = shellOf(shockB).toVar();
            // Over the disc only a breath of it shows: the giant's face must stay readable.
            const open = float(1.0).sub(cover.mul(0.97));
            const shownA = shellA.mul(shockA.fade).mul(open).toVar();
            const shownB = shellB.mul(shockB.fade).mul(open).toVar();
            const shown = shownA.add(shownB).toVar();
            If(shown.greaterThan(0.004), () => {
                const T = normalize(ro.add(rd.mul(tc)));
                const n = u.noise3(T.mul(8.0).add(vec3(u.time.mul(0.6), 0.0, 1.3)));
                const ridge = float(1.0).sub(abs(n.x.mul(2.0).sub(1.0)));
                const r2 = ridge.mul(ridge);
                const filaments = r2.mul(r2).mul(1.8).add(n.y.mul(0.3)).add(0.1);
                const s = max(shellA, shellB);
                const s4 = s.mul(s).mul(s.mul(s));
                const light = u.shockTint.mul(shownA).add(u.shockTintB.mul(shownB));
                col.addAssign(mix(light, vec3(shown), s4.mul(0.16)).mul(filaments).mul(0.72));
            });
        });

        // ── The sun's glare, when an eclipse brings it out past the giant's limb ───────
        If(u.sunShow.y.greaterThan(0.002).and(u.sunShow.x.greaterThan(0.002)), () => {
            const th = sqrt(max(float(2.0).mul(float(1.0).sub(dot(rd, S))), 0.0));
            const ox = dot(rd, u.camRight).sub(dot(S, u.camRight));
            const oy = dot(rd, u.camUp).sub(dot(S, u.camUp));
            const glare = exp(th.div(0.008).negate()).mul(1.4).add(exp(th.div(0.04).negate()).mul(0.25))
                .add(exp(th.div(0.15).negate()).mul(0.05));
            const spikes = exp(abs(oy).div(0.0014).negate()).mul(exp(abs(ox).div(0.1).negate()))
                .add(exp(abs(ox).div(0.0014).negate()).mul(exp(abs(oy).div(0.1).negate())));
            col.addAssign(sunLight.mul(glare.add(spikes.mul(0.7))).mul(u.sunShow.x).mul(u.sunShow.y).mul(1.8));
        });

        return vec4(max(col, vec3(0.0)), 1.0);
    })();

    return sdPart('StellarDriftSpace', geometry, material, -100);
}
