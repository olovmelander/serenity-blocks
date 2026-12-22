/**
 * Fluid Dreams — the liquid: one material that traces every view ray through the dreaming sea.
 *
 * Everything liquid in the picture is ONE distance field: the sea (a height field), the balls of
 * the choreography's table and the thread that holds the Great Drop up, joined by an exponential
 * smooth minimum. Nothing is painted on — drops bridging to the sea, necks thinning until they
 * pinch off, a droplet sinking into its own splash all fall out of the union. The same union
 * hands the shading a blend weight ("how much drop, how much sea") and a softmax-weighted normal,
 * tint and lens, so two merged drops share one surface, one colour and one refracted image.
 *
 * A ray is followed for a few bounces: sea → drop → sky gives the Drop its mirror image in the
 * sea, drop → sea → sky gives the sea back in the Drop's belly. A drop is a lens: the ray is bent
 * in, carried across the blended sphere and bent out again, so each one holds the horizon and the
 * dream sun upside down.
 *
 * Cost: balls are grouped, and a ray only marches through the interval where it passes a ball of a
 * group it crosses, within that ball's reach (GROUP_MARGIN), or crosses the thread's own bound. It
 * evaluates only those groups' balls. Everywhere else the sea is the plane settled onto its swell
 * in closed form. Inside the interval a stride looks ahead: every term of the union is bounded a
 * stride on, and the ray steps as far as those bounds prove clear (see the march below). A ray
 * that skims a drop, or leaves one after a bounce, crosses it in a few strides; it used to creep
 * the whole of its outline, and those rays were most of the frame's cost.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, abs, cameraPosition, clamp, cos, dot, exp, float, floor, int, length,
    log, log2, max, min, mix, normalize, positionWorld, pow, reflect, refract, select, sin, smoothstep,
    sqrt, texture, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import {
    FLUID_PALETTES, GROUP_BLEND, GROUP_COUNT, GROUP_HERO, GROUP_MARGIN, GROUP_START, SMOOTH_K, TAU,
} from './fluid-dreams-core.js';
import { NOISE_SIZE, fdHash33, fdMax3 } from './fluid-dreams-tsl.js';
import { createSkyColour } from './fluid-dreams-sky-tsl.js';
import { FAR_COUNT } from './fluid-dreams-sky.js';

const INV_K = 1 / SMOOTH_K;
/** The sea term is a height, not a distance: scale it so a sloped swell stays conservative. */
const SEA_LIP = 0.75;
const HIT_EPS = 0.004;
/** The deepest trough the sea can show (metres below its rest level). */
const SEA_REACH = 1.6;
/**
 * How far ahead a marching stride looks, metres: its first reach, and the most it grows to while
 * the way stays clear. (Past five metres the tightest union's terms leave the range they are
 * held to.)
 */
const LOOK_FIRST = 1.5;
const LOOK_MOST = 5.0;
/** Shading attributes (tint, lens) blend across a union over about this many metres. */
const SHADE_WIDTH = 1.0;
/**
 * Air between the camera and what it sees (per metre). Thinner than the 0.0034 it was: the air
 * is now the sky's own colour at the sea line, brighter than the hand-mixed one it replaced.
 */
const HAZE = 0.00185;
/**
 * The swell: three trains of long waves (wave vector, amplitude, rate), each with its phase
 * bent by a slow sine across the sea (warp: wave vector, amplitude in radians, phase), so the
 * crests curve and wander instead of lying in straight rows: two straight-crested trains seen
 * in perspective drew the open sea as regular horizontal stripes. The wavelengths and headings
 * are incommensurate, so the three never lock into a lattice either.
 */
const SWELL = Object.freeze([
    {
        k: [0.31, 0.17], amp: 0.1, rate: 0.55, warp: [0.043, -0.031, 2.1, 0.7],
    },
    {
        k: [-0.21, 0.43], amp: 0.065, rate: -0.47, warp: [-0.027, 0.052, 1.8, 2.3],
    },
    {
        k: [0.14, -0.36], amp: 0.04, rate: 0.63, warp: [0.036, 0.039, 2.4, 4.1],
    },
]);
/** The second wind-ripple layer is read turned by this angle, so the two tiles never repeat in step. */
const RIPPLE_TURN = (37 * Math.PI) / 180;
/**
 * Light running in the sea itself: threads of the palette's glow under the surface, seen
 * through the ripples (the "liquid light" the sea is meant to be). Gain, and the tile scale.
 */
const VEINS = Object.freeze({ GAIN: 0.22, SCALE: 0.11 });
/**
 * The key light: behind the viewer, up and to the left. Normalised here, not with `.normalize()`:
 * a node built outside any Fn became a WGSL var assigned only in the branch that first built it
 * (a drop's lens), and every later sky read on a sea-only pixel took it as zero
 * (tests/unit/fluid-dreams-shaders.test.js, "unassigned").
 */
const KEY_DIR = (() => {
    const [x, y, z] = [-0.42, 0.52, 0.74];
    const size = Math.hypot(x, y, z);
    return vec3(x / size, y / size, z / size);
})();
/** Crests inside a ring train's envelope. */
const RING_CRESTS = 3.3;

/**
 * Every uniform the liquid reads. The world owns the values; the material only reads.
 * @param {{ balls: object[], groups: object[], rings: object[], dye: object[], waves: object[] }} tables
 * @param {THREE.Texture} noise
 * @param {object[]} skyRows the sky's table (fluid-dreams-sky.js): two rows per far form, then two per bubble
 */
export function createLiquidUniforms(tables, noise, skyRows) {
    const p = FLUID_PALETTES[0];
    const v3 = (a) => uniform(new THREE.Vector3(a[0], a[1], a[2]));
    return {
        noise,
        time: uniform(0),
        /** Drawing buffer, pixels (the sprites size themselves in it). */
        viewport: uniform(new THREE.Vector2(1920, 1080)),
        sprayGain: uniform(1),
        moteGain: uniform(1),
        /**
         * Seconds of the motes' own climb: the world advances it faster as the sea charges, so they
         * rise faster without leaping (time × a changing rate moved every mote at once).
         */
        moteClock: uniform(0),
        /** Radians one pixel subtends: picks the ripple texture's mip, sizes the stars. */
        pixelAngle: uniform(0.001),
        /** Two rows per ball: (x, y, z, radius), (r, g, b, glow). */
        balls: uniformArray(tables.balls, 'vec4'),
        /**
         * Two rows per group: (centre, bound radius), (live balls, of which the first n are one
         * body, the reach of the thread's bound from its axis, the height that bound ends at).
         */
        groups: uniformArray(tables.groups, 'vec4'),
        /** Two rows per ring train: (x, z, radius, amplitude), (r, g, b, width). */
        rings: uniformArray(tables.rings, 'vec4'),
        /** Two rows per stain: (x, z, radius, strength), (r, g, b, -). */
        dye: uniformArray(tables.dye, 'vec4'),
        /** Two rows per wave packet: (x, z, radius, amplitude), (width, crests, light, -). */
        waves: uniformArray(tables.waves, 'vec4'),
        /**
         * The sky's table, one array (a stage binds twelve uniform buffers, gotcha #102). Far forms:
         * (unit direction of the body, its radius as an angle), (wide, tall, bead, flare). Bubbles
         * after them: (unit direction from the eye, radius as an angle), (film phase, hue, light, -).
         */
        sky: uniformArray(skyRows, 'vec4'),
        /** (bubbles drawn, -, -, -). */
        skyCounts: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** The ink's own clock: the air's wind, quicker as play heats, racing on an event. */
        skyClock: uniform(0),
        /** The air: (how much ink, the bars on the sea line, mist, the stars). */
        air: uniform(new THREE.Vector4(0.5, 0.35, 0.06, 1)),
        /** (vein light, tide, water's response to the Drop, dusk at run end). */
        air2: uniform(new THREE.Vector4(1, 0, 0, 0)),
        /** The sun's rings: (mist, outer halo, perfect-clear corona, -). */
        sunLook: uniform(new THREE.Vector4(0.02, 0, 0, 0)),
        /** The sun's bearing (unit, x and z), and where it lies in the ink's own plane. */
        sunFlat: uniform(new THREE.Vector2(0.33, -0.94)),
        sunDeck: uniform(new THREE.Vector2(1, -2.6)),
        /** The star river: the pole of its great circle. */
        river: uniform(new THREE.Vector3(-0.5, 0.62, 0.6).normalize()),
        /** A level's front of light opening from the sun: (angle, strength, width, -). */
        front: uniform(new THREE.Vector4(0, 0, 0.1, 0)),
        /** A four-line clear's pillar of light: (bearing x, bearing z, strength, width). */
        pillar: uniform(new THREE.Vector4(0, -1, 0, 0.03)),
        /** The ring it drives through the ink, in the ink's own plane: (x, z, radius, strength). */
        shock: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** A twist turning the ink over its funnel: (x, z, angle, radius). */
        swirl: uniform(new THREE.Vector4(0, 0, 0, 0.55)),
        /** A falling star: (its head, strength), (the way it travels, the length of its tail). */
        starHead: uniform(new THREE.Vector4(0, 1, 0, 0)),
        starTail: uniform(new THREE.Vector4(1, 0, 0, 0.2)),
        /** A shoal of light passing under the surface: (x, z, radius, strength). */
        shoal: uniform(new THREE.Vector4(0, 0, 5, 0)),
        /** Live rows: rings, stains, packets. */
        counts: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** The thread: foot (x, z), the height its top flare begins, the height it is cut at. */
        stem: uniform(new THREE.Vector4(0, 0, 5, 8)),
        /** Waist radius, foot radius, top radius, and an offset that pushes the thread out of the field. */
        stemShape: uniform(new THREE.Vector4(0.2, 1.1, 0.9, 9)),
        /** Two beads of liquid climbing the thread: (height, swell) each. */
        stemBeads: uniform(new THREE.Vector4(-10, 0, -10, 0)),
        stemTint: uniform(new THREE.Vector4(0.6, 0.3, 1.0, 0)),
        /** A funnel in the sea: (x, z, depth, radius). */
        vortex: uniform(new THREE.Vector4(0, 0, 0, 6)),
        /** Its spiral arms: (phase, strength, corkscrew radius, light in the upper spiral). */
        vortexSpin: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** The Great Drop: centre and radius (its lens, the light it pools on the sea). */
        hero: uniform(new THREE.Vector4(-10, 9.5, -23, 3.3)),
        /**
         * Its body is a union of its own, far softer than the sea's: (blend radius, that radius
         * over SMOOTH_K, the weight that takes the union's swelling back out, glow).
         */
        heroBlend: uniform(new THREE.Vector4(1.5, 3, 0.05, 0)),
        /** Direction from the camera to the Great Drop: where the prism ring opens from. */
        heroDir: uniform(new THREE.Vector3(-0.38, 0.28, -0.88).normalize()),
        sunDir: uniform(new THREE.Vector3(0.33, 0.07, -0.94).normalize()),
        zenith: v3(p.zenith),
        mid: v3(p.mid),
        horizon: v3(p.horizon),
        sun: v3(p.sun),
        inkA: v3(p.inkA),
        inkB: v3(p.inkB),
        inkC: v3(p.inkC),
        deep: v3(p.deep),
        glow: v3(p.glow),
        /** 0..1.4: the sea's own motion (a hush stills it). */
        swell: uniform(1),
        /** 0..1: the charge a chain of clears builds. */
        charge: uniform(0),
        /** 0..1.3: the overdrive after a four-line clear. */
        surge: uniform(0),
        /** A prismatic ring crossing the sky: (angular radius, strength, width, -). */
        prism: uniform(new THREE.Vector4(0, 0, 0.06, 0)),
        /** The film on every drop: (strength, thickness shift µm, -, -). */
        film: uniform(new THREE.Vector4(1, 0, 0, 0)),
        skyFlash: uniform(0),
        /**
         * The heat of play (src/themes/shared/gameplay-surge.js): (level, fever, -, -). The veins
         * in the sea burn with it (a fever sets them alight), the ink in the sky and in the drops
         * a little.
         */
        heat: uniform(new THREE.Vector4(0, 0, 0, 0)),
    };
}

/**
 * @param {object} options
 * @param {object} options.uniforms from createLiquidUniforms()
 * @param {number} options.steps march budget of a view ray
 * @param {number} options.bounceSteps march budget of a reflected ray
 * @param {number} options.bounces rays followed per pixel (1 = no inter-reflection)
 * @param {boolean} options.stars resolve stars
 * @param {boolean} options.warp fold the sky's ink through itself (two more fetches)
 * @param {boolean} options.dispersion a drop's lens splits red and blue (two more sky reads per drop pixel)
 * @param {boolean} options.farDrops draw the drops far out on the sea
 * @param {boolean} options.mirrorExtras a mirrored ray also meets the Great Drop's satellites and crown
 *   (off: only its body and thread, a fraction of the balls)
 * @param {boolean} options.skyLit the ink is lit from the sun's side and torn at its edges (two more fetches)
 * @param {boolean} options.strata the bars of cloud lying along the sea line (one more fetch)
 * @param {boolean} options.bubbles draw the bubbles adrift overhead
 * @param {boolean} options.mirrorSky the sea also mirrors the bars of cloud (and, with mirrorExtras, the bubbles)
 */
export function createLiquidMaterial({
    uniforms: u, steps = 56, bounceSteps = 24, bounces = 2, stars = true, warp = true, dispersion = false,
    farDrops = true, mirrorExtras = true, skyLit = true, strata = true, bubbles = true, mirrorSky = true,
}) {
    const material = new THREE.MeshBasicNodeMaterial({
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
    });
    material.name = 'Fluid Dreams — liquid';

    const noiseAt = (uvNode, lod = 0) => texture(u.noise, uvNode).level(lod);

    // ── The sea ─────────────────────────────────────────────────────────────────

    /** The bend in a train's phase at a point (a slow sine across the sea). */
    const warpArg = (xz, w) => xz.x.mul(w.warp[0]).add(xz.y.mul(w.warp[1])).add(w.warp[3]);
    const swellPhase = (xz, w) => xz.x.mul(w.k[0]).add(xz.y.mul(w.k[1])).add(u.time.mul(w.rate))
        .add(sin(warpArg(xz, w)).mul(w.warp[2]));
    /** d(phase)/d(xz): the train's own wave vector plus the warp's, by the chain rule. */
    const swellGrad = (xz, w) => vec2(w.k[0], w.k[1])
        .add(vec2(w.warp[0], w.warp[1]).mul(cos(warpArg(xz, w)).mul(w.warp[2])));

    /** The sea's height at a point: the swell, the packets a clear sends out, a funnel. */
    const seaHeight = (xz) => {
        const h = sin(swellPhase(xz, SWELL[0])).mul(SWELL[0].amp)
            .add(sin(swellPhase(xz, SWELL[1])).mul(SWELL[1].amp))
            .add(sin(swellPhase(xz, SWELL[2])).mul(SWELL[2].amp))
            .mul(u.swell)
            .toVar();
        Loop({
            start: int(0), end: int(u.counts.z), type: 'int', condition: '<', name: 'wv',
        }, ({ wv }) => {
            const A = u.waves.element(wv.mul(2));
            const S = u.waves.element(wv.mul(2).add(1));
            const x = length(xz.sub(A.xy)).sub(A.z).div(S.x).toVar();
            h.addAssign(exp(x.mul(x).negate()).mul(cos(x.mul(S.y))).mul(A.w));
        });
        If(u.vortex.z.greaterThan(0.001), () => {
            const v = xz.sub(u.vortex.xy);
            h.subAssign(exp(dot(v, v).div(u.vortex.w.mul(u.vortex.w)).negate()).mul(u.vortex.z));
        });
        return h;
    };

    /**
     * The sea's slope and the light running in it at a point: everything in seaHeight, the ring
     * trains (too fine to march) and two layers of wind ripple. `foot` = metres a pixel covers.
     */
    const seaDetail = (xz, foot) => {
        const slope = vec2(0).toVar();
        const light = vec3(0).toVar();
        slope.assign(swellGrad(xz, SWELL[0]).mul(cos(swellPhase(xz, SWELL[0])).mul(SWELL[0].amp))
            .add(swellGrad(xz, SWELL[1]).mul(cos(swellPhase(xz, SWELL[1])).mul(SWELL[1].amp)))
            .add(swellGrad(xz, SWELL[2]).mul(cos(swellPhase(xz, SWELL[2])).mul(SWELL[2].amp)))
            .mul(u.swell));
        Loop({
            start: int(0), end: int(u.counts.z), type: 'int', condition: '<', name: 'wd',
        }, ({ wd }) => {
            const A = u.waves.element(wd.mul(2));
            const S = u.waves.element(wd.mul(2).add(1));
            const v = xz.sub(A.xy).toVar();
            const rho = max(length(v), 1e-3).toVar();
            const x = rho.sub(A.z).div(S.x).toVar();
            const env = exp(x.mul(x).negate()).toVar();
            const c = cos(x.mul(S.y)).toVar();
            const dh = A.w.mul(env).mul(x.mul(-2).mul(c).sub(S.y.mul(sin(x.mul(S.y))))).div(S.x);
            slope.addAssign(v.div(rho).mul(dh));
            const crest = c.mul(0.5).add(0.5);
            light.addAssign(mix(u.horizon, u.glow, crest).mul(env.mul(S.z).mul(crest.mul(crest).mul(1.7))));
        });
        Loop({
            start: int(0), end: int(u.counts.x), type: 'int', condition: '<', name: 'rg',
        }, ({ rg }) => {
            const R = u.rings.element(rg.mul(2));
            const C = u.rings.element(rg.mul(2).add(1));
            const v = xz.sub(R.xy).toVar();
            const rho = max(length(v), 1e-3).toVar();
            const x = rho.sub(R.z).div(C.w).toVar();
            const env = exp(x.mul(x).negate()).toVar();
            const c = cos(x.mul(RING_CRESTS)).toVar();
            const dh = R.w.mul(env).mul(x.mul(-2).mul(c).sub(sin(x.mul(RING_CRESTS)).mul(RING_CRESTS))).div(C.w);
            slope.addAssign(v.div(rho).mul(dh));
            // (dark between its crests: a skirt of thin colour under a whole train was mud)
            const crest = c.mul(0.5).add(0.5);
            light.addAssign(C.xyz.mul(env.mul(R.w).mul(crest.mul(crest)).mul(6.0)));
        });
        If(u.vortex.z.greaterThan(0.001), () => {
            const v = xz.sub(u.vortex.xy).toVar();
            const r2 = u.vortex.w.mul(u.vortex.w);
            const e = exp(dot(v, v).div(r2).negate()).toVar();
            slope.addAssign(v.mul(e.mul(u.vortex.z).mul(2).div(r2)));
            // spiral arms: ridges that wind into the funnel
            const rho = max(length(v), 0.05).toVar();
            const dirR = v.div(rho).toVar();
            const dirT = vec2(dirR.y.negate(), dirR.x);
            const wide = exp(dot(v, v).div(r2.mul(5.0)).negate());
            const ph = rho.mul(1.5).sub(u.vortexSpin.x)
                .add(dirR.x.mul(3.0)).add(dirR.y.mul(1.7)); // a cheap winding without atan
            const s = sin(ph).mul(u.vortexSpin.y).mul(wide);
            slope.addAssign(dirR.mul(1.5).add(dirT.mul(float(1.2).div(rho.add(1.0)))).mul(s));
            const curl = cos(ph).mul(0.5).add(0.5);
            light.addAssign(mix(u.inkA, u.glow, curl).mul(curl.mul(curl).mul(curl).mul(wide).mul(u.vortexSpin.y)));
        });
        // A meniscus at the stem sends out fine paired capillary waves. They only
        // affect the shading normal, keeping them out of the distance march.
        const fromFoot = xz.sub(u.stem.xy).toVar();
        const r2 = dot(fromFoot, fromFoot).toVar();
        If(r2.lessThan(225.0), () => {
            const r = sqrt(max(r2, 0.001)).toVar();
            const phase = r.mul(3.2).sub(u.time.mul(2.35)).add(u.air2.y.mul(1.7)).toVar();
            const fade = exp(r2.mul(-0.027)).mul(float(1.0).sub(smoothstep(0.17, 0.49, foot)))
                .mul(u.air2.z).toVar();
            const capillary = cos(phase).add(cos(phase.mul(1.86).add(1.1)).mul(0.52));
            slope.addAssign(fromFoot.mul(fade.mul(capillary).mul(0.074).div(r)));
            light.addAssign(mix(u.inkA, u.glow, smoothstep(0.0, 0.95, sin(phase)))
                .mul(smoothstep(0.72, 1.48, capillary)).mul(fade).mul(0.66));
        });
        // wind ripple: stored slopes, read at the mip the pixel's footprint asks for
        const lodA = log2(max(foot.mul(NOISE_SIZE * 0.085), 1.0));
        const lodB = log2(max(foot.mul(NOISE_SIZE * 0.31), 1.0));
        const nA = noiseAt(xz.mul(0.085).add(vec2(u.time.mul(0.011), u.time.mul(0.007))), lodA).yz.sub(0.5);
        // The finer layer is read in turned coordinates and its slope turned back: the tile
        // repeats every 3.2 m, and read square to the first one the two repeated in step and
        // ruled the middle distance with bands.
        const cT = Math.cos(RIPPLE_TURN);
        const sT = Math.sin(RIPPLE_TURN);
        const turned = vec2(xz.x.mul(cT).sub(xz.y.mul(sT)), xz.x.mul(sT).add(xz.y.mul(cT)));
        const nBt = noiseAt(turned.mul(0.31).add(vec2(u.time.mul(-0.019), u.time.mul(0.023))), lodB).yz.sub(0.5);
        const nB = vec2(nBt.x.mul(cT).add(nBt.y.mul(sT)), nBt.y.mul(cT).sub(nBt.x.mul(sT)));
        slope.addAssign(nA.mul(0.31).add(nB.mul(0.16)).mul(u.swell.mul(0.78).add(0.22)));
        return { slope, light };
    };

    // ── The sky ─────────────────────────────────────────────────────────────────

    /** The sky in a direction, read four ways: 'full', 'mirror', 'lens', 'air' (fluid-dreams-sky-tsl.js). */
    const skyColour = createSkyColour({
        u,
        noiseAt,
        keyDir: KEY_DIR,
        stars,
        warp,
        lit: skyLit,
        strata,
        farForms: farDrops,
        bubbles,
        mirrorSky,
        // (a bubble in the mirror is a loop on every pixel of sea: the tiers that mirror the extras)
        mirrorBubbles: mirrorExtras,
    });

    // ── The field ───────────────────────────────────────────────────────────────

    /**
     * The groups this ray can meet. A group's balls are joined by a soft union of their own
     * (GROUP_BLEND), and that union is handed on as ONE term of the sea's:
     * each(weight in the group, offset, distance, index, signed distance, group accumulator) per
     * ball, then done(the group's term, its accumulator, the most that term can be a stride on).
     *
     * `ahead` ({ dir, reach }) asks for that last value: the group's term at `reach` metres along
     * `dir`, with every ball taken at its tangent (never nearer than it can truly be).
     */
    const ballTerms = (p, flags, primary, each, done, ahead = null) => {
        for (let g = 0; g < GROUP_COUNT; g += 1) {
            // (a mirrored ray may be spared the Great Drop's satellites and crown)
            const crossed = flags[g].greaterThan(0.5);
            If(g === GROUP_HERO && !mirrorExtras ? crossed.and(primary) : crossed, () => {
                const row = u.groups.element(int(g * 2 + 1));
                const end = int(row.x).add(GROUP_START[g]);
                // the Great Drop's body (the first balls of its group) is a term of its own
                const start = g === GROUP_HERO ? int(row.y).add(GROUP_START[g]) : int(GROUP_START[g]);
                const sum = float(1e-30).toVar();
                const on = ahead ? float(1e-30).toVar() : null;
                const acc = each ? vec3(0).toVar() : null;
                Loop({
                    start, end, type: 'int', condition: '<', name: 'bi',
                }, ({ bi }) => {
                    const B = u.balls.element(bi.mul(2));
                    const v = p.sub(B.xyz).toVar();
                    const len = length(v).toVar();
                    const e = exp(clamp(B.w.sub(len).mul(1 / GROUP_BLEND[g]), -60.0, 30.0)).toVar();
                    sum.addAssign(e);
                    if (ahead) {
                        const then = len.add(dot(v, ahead.dir).div(max(len, 1e-4)).mul(ahead.reach));
                        on.addAssign(exp(clamp(B.w.sub(then).mul(1 / GROUP_BLEND[g]), -60.0, 30.0)));
                    }
                    if (each) each(e, v, len, bi, len.sub(B.w), acc);
                });
                // exp(−d/k) with d = −kg·log(sum)
                done(pow(sum, GROUP_BLEND[g] / SMOOTH_K), acc, ahead ? pow(on, GROUP_BLEND[g] / SMOOTH_K) : null);
            });
        }
    };

    /**
     * The Great Drop's body: its balls joined by a soft union of their own, then handed on as
     * ONE term of the sea's union. each(weight, offset, distance) per ball; done(term weight, the
     * most it can be a stride on, when `ahead` asks: see ballTerms).
     */
    const bodyTerm = (p, flags, each, done, ahead = null) => {
        const live = u.groups.element(int(GROUP_HERO * 2 + 1)).y;
        If(flags[GROUP_HERO].greaterThan(0.5).and(live.greaterThan(0.5)), () => {
            const sum = float(1e-30).toVar();
            const on = ahead ? float(1e-30).toVar() : null;
            Loop({
                start: int(GROUP_START[GROUP_HERO]),
                end: int(live).add(GROUP_START[GROUP_HERO]),
                type: 'int',
                condition: '<',
                name: 'hb',
            }, ({ hb }) => {
                const B = u.balls.element(hb.mul(2));
                const v = p.sub(B.xyz).toVar();
                const len = length(v).toVar();
                const e = exp(clamp(B.w.sub(len).div(u.heroBlend.x), -60.0, 20.0)).toVar();
                sum.addAssign(e);
                if (ahead) {
                    const then = len.add(dot(v, ahead.dir).div(max(len, 1e-4)).mul(ahead.reach));
                    on.addAssign(exp(clamp(B.w.sub(then).div(u.heroBlend.x), -60.0, 20.0)));
                }
                if (each) each(e, v, len);
            });
            // exp(−d/k) with d = −kh·log(sum) + bias
            done(
                pow(sum, u.heroBlend.y).mul(u.heroBlend.z),
                ahead ? pow(on, u.heroBlend.y).mul(u.heroBlend.z) : null,
            );
        });
    };

    const stemRadius = (y) => {
        const x1 = y.sub(u.stemBeads.x).div(0.6);
        const x2 = y.sub(u.stemBeads.z).div(0.6);
        const rope = sin(y.mul(2.6).sub(u.time.mul(2.1))).mul(0.3)
            .add(sin(y.mul(1.1).sub(u.time.mul(1.3)).add(1.7)).mul(0.25))
            .add(1.0);
        return u.stemShape.x.add(min(u.stemShape.x, 0.16).mul(rope.sub(1.0)))
            .add(u.stemShape.y.sub(u.stemShape.x).mul(exp(max(y, 0.0).mul(-0.62))))
            .add(u.stemShape.z.sub(u.stemShape.x).mul(exp(max(u.stem.z.sub(y), 0.0).mul(-2.3))))
            .add(exp(x1.mul(x1).negate()).mul(u.stemBeads.y))
            .add(exp(x2.mul(x2).negate()).mul(u.stemBeads.w));
    };

    /**
     * The thread under the Great Drop: cb(weight, axis offset, axis distance, radius, signed
     * distance, the most the weight can be a stride on, when `ahead` asks: see ballTerms).
     */
    const stemTerm = (p, flags, cb, ahead = null) => {
        If(flags[GROUP_HERO].greaterThan(0.5).and(u.stemShape.w.lessThan(4.0)), () => {
            const span = clamp(p.y.div(max(u.stem.z, 0.1)), 0.0, 1.0).toVar();
            const bow = span.mul(float(1.0).sub(span)).toVar();
            const sway = vec2(
                sin(p.y.mul(0.55).add(u.time.mul(0.8))),
                cos(p.y.mul(0.47).add(u.time.mul(0.63))),
            ).mul(bow.mul(1.1)).toVar();
            // a twist winds it into a corkscrew that climbs
            const wind = p.y.mul(1.7).sub(u.vortexSpin.x.mul(1.25));
            sway.addAssign(vec2(cos(wind), sin(wind)).mul(bow.mul(u.vortexSpin.z).mul(4.0)));
            const a = p.xz.sub(u.stem.xy).sub(sway).toVar();
            const la = max(length(a), 1e-4).toVar();
            const r = stemRadius(p.y).toVar();
            // (a corkscrew leans: the same distance stands for less of the way to it)
            const lean = float(0.8).div(u.vortexSpin.z.mul(1.5).add(1.0)).toVar();
            const dd = max(la.sub(r), p.y.sub(u.stem.w)).mul(lean).add(u.stemShape.w).toVar();
            let on = null;
            if (ahead) {
                // The thread's axis is a line, and a ray's distance to a line never falls below
                // its tangent; its girth and its sway change with height by no more than this
                // per metre climbed. Never faster than the field itself can fall (one in one).
                const drift = u.vortexSpin.z.mul(2.4).add(2.35).mul(abs(ahead.dir.y));
                const closing = clamp(drift.sub(dot(a, ahead.dir.xz).div(la)), 0.0, float(1.0).div(lean));
                const then = max(
                    la.sub(r).sub(closing.mul(ahead.reach)),
                    p.y.sub(u.stem.w).add(ahead.dir.y.mul(ahead.reach)),
                ).mul(lean).add(u.stemShape.w);
                on = exp(clamp(then.mul(-INV_K), -60.0, 60.0));
            }
            cb(exp(clamp(dd.mul(-INV_K), -60.0, 60.0)), a, la, r, dd, on);
        });
    };

    // ── One ray, a few bounces ──────────────────────────────────────────────────

    material.fragmentNode = Fn(() => {
        const o = cameraPosition.toVar();
        const d = normalize(positionWorld.sub(cameraPosition)).toVar();
        const view = d.toVar();
        const col = vec3(0).toVar();
        const thr = vec3(1).toVar();
        const primaryMiss = float(0).toVar();
        const haze = float(0).toVar();
        const travel = float(0).toVar();

        Loop({
            start: int(0), end: int(bounces), type: 'int', condition: '<', name: 'bn',
        }, ({ bn }) => {
            // ── which liquid can this ray meet, and where ──
            const tA = float(1e5).toVar();
            const tB = float(-1).toVar();
            const flags = [];
            for (let g = 0; g < GROUP_COUNT; g += 1) {
                const flag = float(0).toVar();
                flags.push(flag);
                const G = u.groups.element(int(g * 2));
                const row = u.groups.element(int(g * 2 + 1));
                const oc = o.sub(G.xyz).toVar();
                const b = dot(oc, d).toVar();
                const disc = b.mul(b).sub(dot(oc, oc).sub(G.w.mul(G.w))).toVar();
                If(disc.greaterThan(0.0).and(row.x.greaterThan(0.5)), () => {
                    If(sqrt(disc).sub(b).greaterThan(0.0), () => {
                        // Inside the group's sphere, the reach of each ball it holds: the sphere
                        // spans the whole group (the Great Drop, its thread and its crown), and
                        // most rays through it pass nothing.
                        const count = g === GROUP_HERO && !mirrorExtras
                            ? select(bn.equal(int(0)), row.x, row.y) : row.x;
                        Loop({
                            start: int(GROUP_START[g]),
                            end: int(count).add(GROUP_START[g]),
                            type: 'int',
                            condition: '<',
                            name: 'bb',
                        }, ({ bb }) => {
                            const B = u.balls.element(bb.mul(2));
                            const bc = o.sub(B.xyz).toVar();
                            const bh = dot(bc, d).toVar();
                            const reach = B.w.add(GROUP_MARGIN[g]);
                            const bd = bh.mul(bh).sub(dot(bc, bc).sub(reach.mul(reach))).toVar();
                            If(bd.greaterThan(0.0), () => {
                                const bs = sqrt(bd).toVar();
                                If(bs.sub(bh).greaterThan(0.0), () => {
                                    flag.assign(1.0);
                                    tA.assign(min(tA, max(bh.negate().sub(bs), 0.0)));
                                    tB.assign(max(tB, bs.sub(bh)));
                                });
                            });
                        });
                        if (g === GROUP_HERO) {
                            // the thread: an upright cylinder from the sea to the Drop
                            If(row.z.greaterThan(0.0), () => {
                                const a = o.xz.sub(u.stem.xy).toVar();
                                const flat = max(dot(d.xz, d.xz), 1e-6).toVar();
                                const ab = dot(a, d.xz).toVar();
                                const cd = ab.mul(ab).sub(flat.mul(dot(a, a).sub(row.z.mul(row.z)))).toVar();
                                If(cd.greaterThan(0.0), () => {
                                    const cs = sqrt(cd).toVar();
                                    const dy = select(abs(d.y).lessThan(1e-5), 1e-5, d.y).toVar();
                                    const y0 = float(-0.8).sub(o.y).div(dy).toVar();
                                    const y1 = row.w.sub(o.y).div(dy).toVar();
                                    const t0 = max(max(ab.negate().sub(cs).div(flat), min(y0, y1)), 0.0).toVar();
                                    const t1 = min(cs.sub(ab).div(flat), max(y0, y1)).toVar();
                                    If(t1.greaterThan(t0), () => {
                                        flag.assign(1.0);
                                        tA.assign(min(tA, t0));
                                        tB.assign(max(tB, t1));
                                    });
                                });
                            });
                        }
                    });
                });
            }
            const down = d.y.lessThan(-1e-4).toVar();
            // Nothing under the sea is seen: a falling ray's march ends just below the surface
            // (and never starts if the ray meets the sea before it reaches any group).
            If(down, () => {
                tB.assign(min(tB, o.y.add(SEA_REACH).div(d.y.negate())));
            });
            const t = tA.toVar();
            const hit = float(0).toVar(); // 1 = the field, 2 = the open sea
            // The last point found above the surface (its distance; none yet under zero) and the
            // first found through it (none yet under zero).
            const tLo = tA.toVar();
            const fLo = float(-1).toVar();
            const tHi = float(-1).toVar();
            const fHi = float(0).toVar();
            // how far ahead a stride looks (metres), and how fast a falling ray nears the sea
            const look = float(LOOK_FIRST).toVar();
            const fall = max(d.y.negate(), 1e-3).toVar();
            If(tB.greaterThan(tA), () => {
                Loop({
                    start: int(0),
                    end: select(bn.equal(int(0)), int(steps), int(bounceSteps)),
                    type: 'int',
                    condition: '<',
                    name: 'st',
                }, () => {
                    const p = o.add(d.mul(t)).toVar();
                    const hs = p.y.sub(seaHeight(p.xz)).toVar();
                    // A march that begins under the surface met the sea before it reached this
                    // liquid: that is the open sea's to shade, whatever stands beyond.
                    If(down.and(hs.lessThan(-0.04)).and(t.lessThan(tA.add(1e-3))), () => {
                        Break();
                    });
                    // a rising ray cannot meet the sea: only the liquid above it
                    const eSea = select(down, exp(clamp(hs.mul(-SEA_LIP * INV_K), -60.0, 60.0)), 0.0).toVar();
                    const eB = float(1e-30).toVar();
                    // What each term can have grown to a stride ahead. A ball's: its distance
                    // along a ray is convex, so it is never nearer than its tangent says (a ball
                    // the ray is passing, or leaving, cannot close in). The sea's: the ray falls
                    // to it at its own slope.
                    const eOn = select(down, exp(clamp(
                        look.mul(fall).mul(1 / 0.9).sub(hs).mul(SEA_LIP * INV_K),
                        -60.0,
                        60.0,
                    )), 0.0).toVar();
                    const ahead = { dir: d, reach: look };
                    ballTerms(p, flags, bn.equal(int(0)), null, (e, acc, on) => {
                        eB.addAssign(e);
                        eOn.addAssign(on);
                    }, ahead);
                    bodyTerm(p, flags, null, (e, on) => {
                        eB.addAssign(e);
                        eOn.addAssign(on);
                    }, ahead);
                    stemTerm(p, flags, (e, a, la, r, dd, on) => {
                        eB.addAssign(e);
                        eOn.addAssign(on);
                    }, ahead);
                    const dAll = log(eB.add(eSea)).mul(-SMOOTH_K).toVar();
                    const eps = t.mul(0.04).add(1.0).mul(HIT_EPS).toVar();
                    If(dAll.lessThan(eps), () => {
                        // On the surface, or (a stride to the sea is a reckoning) through it.
                        If(dAll.greaterThan(eps.mul(-2.0)).or(fLo.lessThan(0.0)), () => {
                            // A march that begins under the surface met the sea before it
                            // reached this group: that is the open sea's to shade.
                            hit.assign(select(hs.lessThan(-0.04).and(t.lessThan(tA.add(1e-3))), 0.0, 1.0));
                            Break();
                        });
                        tHi.assign(t);
                        fHi.assign(dAll);
                    }).Else(() => {
                        tLo.assign(t);
                        fLo.assign(dAll);
                    });
                    If(tHi.greaterThan(0.0), () => {
                        // The surface lies between the two: where the line through them crosses.
                        t.assign(tLo.add(tHi.sub(tLo).mul(fLo.div(max(fLo.sub(fHi), 1e-6)))));
                    }).Else(() => {
                        // The union is the sum of its terms, and the surface is where that sum
                        // reaches one. Its logarithm is convex along the ray, so the chord from
                        // here to the look-ahead crosses zero short of the surface: that far is
                        // safe. (The union's own distance is the same reckoning with every ball
                        // closing head-on: a ray skimming a drop then crept past it, and spent
                        // the whole march on its outline.)
                        const g0 = dAll.mul(-INV_K).toVar();
                        const gOn = log(eOn).toVar();
                        const clear = gOn.lessThanEqual(0.0).toVar();
                        const reach = look.mul(g0.div(min(g0.sub(gOn), -1e-6)));
                        // (pinned: the look-ahead it read is about to change)
                        const stride = select(clear, look, max(reach.mul(0.95), dAll.mul(0.92))).toVar();
                        look.assign(select(clear, min(look.mul(2.0), LOOK_MOST), LOOK_FIRST));
                        t.addAssign(max(stride, 0.012));
                        If(t.greaterThan(tB), () => {
                            Break();
                        });
                    });
                });
            });
            If(hit.lessThan(0.5).and(down), () => {
                // the open sea: the plane, settled onto its swell
                t.assign(max(o.y.negate().div(min(d.y, -1e-4)), 0.0));
                Loop({
                    start: int(0), end: int(2), type: 'int', condition: '<', name: 'rf',
                }, () => {
                    const q = o.add(d.mul(t));
                    t.addAssign(clamp(q.y.sub(seaHeight(q.xz)).div(max(d.y.negate(), 0.06)), -2.5, 2.5));
                });
                hit.assign(2.0);
            });
            If(hit.lessThan(0.5), () => {
                If(bn.equal(int(0)), () => {
                    primaryMiss.assign(1.0);
                });
                Break();
            });

            // ── what is here: how much drop, how much sea ──
            const p = o.add(d.mul(t)).toVar();
            const eSea = float(1).toVar();
            const eB = float(0).toVar();
            const grad = vec3(0).toVar();
            const tint = vec3(0).toVar();
            const glow = float(0).toVar();
            const radius = float(0).toVar();
            const wide = float(1e-30).toVar();
            If(hit.lessThan(1.5), () => {
                eSea.assign(exp(clamp(p.y.sub(seaHeight(p.xz)).mul(-SEA_LIP * INV_K), -60.0, 60.0)));
                ballTerms(p, flags, bn.equal(int(0)), (e, v, len, index, dd, acc) => {
                    const B = u.balls.element(index.mul(2));
                    const C = u.balls.element(index.mul(2).add(1));
                    const ws = exp(clamp(dd.mul(-1 / SHADE_WIDTH), -60.0, 60.0)).toVar();
                    acc.addAssign(v.div(max(len, 1e-4)).mul(e));
                    wide.addAssign(ws);
                    tint.addAssign(C.xyz.mul(ws));
                    glow.addAssign(C.w.mul(ws));
                    radius.addAssign(B.w.mul(ws));
                }, (e, acc) => {
                    const w = e.toVar();
                    eB.addAssign(w);
                    grad.addAssign(acc.div(max(length(acc), 1e-30)).mul(w));
                });
                const bodyGrad = vec3(0).toVar();
                bodyTerm(p, flags, (e, v, len) => {
                    bodyGrad.addAssign(v.div(max(len, 1e-4)).mul(e));
                }, (e) => {
                    // one body: one normal field, and ONE lens (no seam where its lobes meet)
                    const w = e.toVar();
                    const ws = pow(w, SMOOTH_K / SHADE_WIDTH).toVar();
                    eB.addAssign(w);
                    grad.addAssign(bodyGrad.div(max(length(bodyGrad), 1e-30)).mul(w));
                    wide.addAssign(ws);
                    tint.addAssign(u.stemTint.xyz.mul(ws));
                    glow.addAssign(u.heroBlend.w.mul(ws));
                    radius.addAssign(u.hero.w.mul(ws));
                });
                stemTerm(p, flags, (e, a, la, r, dd) => {
                    const w = e.toVar();
                    const ws = exp(clamp(dd.mul(-1 / SHADE_WIDTH), -60.0, 60.0)).toVar();
                    const dr = stemRadius(p.y.add(0.06)).sub(stemRadius(p.y.sub(0.06))).div(0.12);
                    eB.addAssign(w);
                    grad.addAssign(normalize(vec3(a.x.div(la), dr.negate(), a.y.div(la))).mul(w));
                    wide.addAssign(ws);
                    tint.addAssign(u.stemTint.xyz.mul(ws));
                    glow.addAssign(u.stemTint.w.mul(ws));
                    radius.addAssign(r.mul(ws));
                });
            });
            // how much drop: a hair of it is no drop at all (no halo where a group's bound ends)
            const blob = smoothstep(0.02, 0.98, eB.div(eB.add(eSea))).toVar();
            const inv = float(1.0).div(wide).toVar();
            tint.mulAssign(inv);
            glow.mulAssign(inv);
            radius.mulAssign(inv);
            travel.addAssign(t);

            // ── the surface ──
            const n = vec3(0, 1, 0).toVar();
            const seaLight = vec3(0).toVar();
            If(blob.lessThan(0.995), () => {
                const foot = travel.mul(u.pixelAngle).div(max(abs(d.y), 0.04));
                const { slope, light } = seaDetail(p.xz, foot);
                n.assign(normalize(vec3(slope.x.negate(), 1.0, slope.y.negate())));
                seaLight.assign(light);
            });
            If(blob.greaterThan(0.005), () => {
                n.assign(normalize(mix(n, normalize(grad), blob)));
            });
            const ndv = clamp(dot(n, d.negate()), 0.0, 1.0).toVar();
            const f1 = float(1.0).sub(ndv).toVar();
            const f5 = f1.mul(f1).mul(f1).mul(f1).mul(f1)
                .toVar();

            // ── the sea's own light ──
            const seaLocal = vec3(0).toVar();
            const seaFilm = vec3(1).toVar();
            If(blob.lessThan(0.995), () => {
                const xz = p.xz.toVar();
                // Where stains overlap the strongest gives the hue (weights cubed) and the level is
                // capped on its own: summed, seven piece colours averaged to a milky white.
                const stainHue = vec3(0).toVar();
                const stainCube = float(1e-6).toVar();
                const stainSum = float(0).toVar();
                Loop({
                    start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'dy',
                }, ({ dy }) => {
                    const D = u.dye.element(dy.mul(2));
                    const C = u.dye.element(dy.mul(2).add(1));
                    const v = xz.sub(D.xy);
                    const w = exp(dot(v, v).div(D.z.mul(D.z)).negate()).mul(D.w).toVar();
                    const w3 = w.mul(w).mul(w);
                    stainHue.addAssign(C.xyz.mul(w3));
                    stainCube.addAssign(w3);
                    stainSum.addAssign(w);
                });
                // One stain at full strength reads about as it did (0.6 of its colour, 0.645 before);
                // a sea full of them reaches 1.05, not white.
                const stainLevel = stainSum.div(stainSum.add(0.75)).toVar();
                // (pieces of two colours that land in one place mix to a grey: what is grey in the
                // mix is taken out again)
                const ink = stainHue.div(stainCube).toVar();
                const inkGrey = min(min(ink.x, ink.y), ink.z).mul(0.6).toVar();
                const inkTop = fdMax3(ink).toVar();
                ink.assign(ink.sub(inkGrey).mul(inkTop.div(max(inkTop.sub(inkGrey), 1e-4))));
                const stain = ink.mul(stainLevel.mul(1.05)).toVar();
                // the colours lie in the water as marbled ink, not as discs
                const foot = travel.mul(u.pixelAngle).div(max(abs(d.y), 0.04));
                const marble = noiseAt(
                    xz.mul(0.07).add(vec2(u.time.mul(0.008), u.time.mul(-0.006))),
                    log2(max(foot.mul(NOISE_SIZE * 0.07), 1.0)).add(1.0),
                ).w.toVar();
                const veins = smoothstep(0.3, 0.75, marble).mul(1.25).add(0.2);
                const seaOpd = marble.mul(0.9).add(0.25).add(u.film.y).mul(2.66)
                    .mul(sqrt(float(1.0).sub(float(1.0).sub(ndv.mul(ndv)).mul(0.5653))));
                const seaIr = cos(vec3(1 / 0.65, 1 / 0.532, 1 / 0.45).mul(seaOpd).mul(TAU)).mul(0.5).add(0.5);
                seaFilm.assign(mix(vec3(1.0), seaIr.mul(1.5).add(0.25), u.film.x.mul(0.34)));
                // Coloured liquid mirrors in its own colour. Gold laid thin over a violet mirror was
                // brown; now the violet goes where the gold lies.
                const inked = clamp(stainLevel.mul(veins).mul(1.3), 0.0, 0.86);
                seaFilm.mulAssign(mix(vec3(1.0), ink.mul(0.9).add(0.04), inked));
                const hv = xz.sub(u.hero.xz);
                const pool = exp(dot(hv, hv).div(u.hero.w.mul(u.hero.w).mul(7.0)).negate());
                // what glows under the surface is seen through its ripples
                const shimmer = clamp(float(1.35).sub(length(n.xz).mul(4.5)), 0.4, 1.35);
                // Liquid light: thin threads where a slow field, warped by the marble, crosses its
                // middle. They fade out with the pixel's footprint: blurred far out, the field
                // sits at its middle everywhere, and the same ridge would light the whole sea.
                const vLod = log2(max(foot.mul(NOISE_SIZE * VEINS.SCALE), 1.0)).toVar();
                const vDrift = vec2(u.time.mul(-0.017), u.time.mul(0.012));
                const vField = noiseAt(xz.mul(VEINS.SCALE).add(vDrift).add(vec2(marble, marble).mul(0.45)), vLod).w;
                const ridge = float(1.0).sub(abs(vField.mul(2.0).sub(1.0))).toVar();
                const ridge2 = ridge.mul(ridge);
                const ridge8 = ridge2.mul(ridge2).mul(ridge2).mul(ridge2);
                const thread = ridge8.mul(ridge8).mul(0.85).add(ridge8.mul(0.15));
                const room = float(1.0).sub(smoothstep(1.8, 3.6, vLod));
                const veinHue = mix(u.glow, u.inkC, smoothstep(0.23, 0.69, marble));
                // A shoal of light. Thin currents separate and rejoin as they
                // pass under the ripples. Reuse the vein field for the glints.
                const shoal = float(0.0).toVar();
                If(u.shoal.w.greaterThan(0.001), () => {
                    const sv = xz.sub(u.shoal.xy).div(u.shoal.z).toVar();
                    const path = sv.y.add(sin(sv.x.mul(3.2).add(u.skyClock.mul(1.35))).mul(0.23))
                        .add(n.x.mul(0.45)).toVar();
                    const strands = cos(path.mul(16.0).add(marble.mul(3.2))).mul(0.5).add(0.5).toVar();
                    const school = exp(sv.x.mul(sv.x).mul(-0.74).sub(path.mul(path).mul(2.4)));
                    shoal.assign(school.mul(u.shoal.w).mul(strands.mul(strands).mul(1.8).add(0.38)));
                });
                const veinLight = veinHue.mul(thread.mul(room).mul(shimmer))
                    .mul(u.charge.mul(1.1).add(u.surge.mul(0.6)).add(1.0)
                        .add(u.heat.x.mul(0.7))
                        .add(u.heat.y.mul(1.8))
                        .mul(u.air2.x)
                        .add(shoal.mul(5.0))
                        .mul(VEINS.GAIN))
                    .add(u.glow.mul(shoal.mul(shimmer).mul(0.24)));
                // The colour play leaves on the water. A dark yellow is olive to the eye: as a gold
                // thins out it leans to amber and rose, as a sunset does, and never turns khaki.
                const paint = stain.mul(veins).mul(shimmer).add(seaLight).toVar();
                const paintTop = fdMax3(paint).toVar();
                const warm = clamp(paint.x.sub(paint.z).div(max(paintTop, 1e-4)), 0.0, 1.0);
                const thin = float(1.0).sub(smoothstep(0.15, 0.95, paintTop));
                const lean = max(paint.y.sub(paint.z), 0.0).mul(warm).mul(thin).mul(0.66);
                // (and a ring that rolls in under the lens fills it with one crest: held to a colour,
                // on a phone it was a white floor)
                const held = float(1.0).div(max(paintTop.sub(0.8), 0.0).mul(0.9).add(1.0));
                paint.assign(vec3(paint.x, paint.y.sub(lean), paint.z).mul(held));
                seaLocal.assign(u.deep.mul(ndv.mul(0.9).add(0.35))
                    .add(veinLight)
                    .add(u.glow.mul(pool).mul(u.charge.mul(0.8).add(u.surge.mul(0.4)).add(0.14))
                        .mul(veins.mul(0.5).add(0.5))
                        .mul(shimmer))
                    .add(paint));
                if (skyLit) {
                    // Broken trail of gold. The reflected normal opens patches of light,
                    // and a sparse field in angular coordinates resolves individual facets.
                    const side = d.z.mul(u.sunFlat.x).sub(d.x.mul(u.sunFlat.y)).toVar();
                    If(abs(side).lessThan(0.25).and(bn.equal(int(0))), () => {
                        const dip = max(d.y.negate(), 0.0).toVar();
                        const across = side.div(dip.mul(0.32).add(0.025)).toVar();
                        const path = exp(across.mul(across).negate()).mul(smoothstep(0.0, 0.05, dip))
                            .mul(float(1.0).sub(smoothstep(0.17, 0.25, abs(side)))).toVar();
                        const lattice = vec2(side, dip).div(max(u.pixelAngle, 0.0006)).div(vec2(12, 6)).add(4096);
                        const cell = floor(lattice).toVar();
                        const h = fdHash33(vec3(cell, 17.0)).toVar();
                        const v = lattice.sub(cell).sub(h.xy.mul(0.56).add(0.22)).mul(vec2(7.5, 8.5));
                        const flicker = sin(u.time.mul(h.x.mul(2.8).add(1.8)).add(h.z.mul(TAU)));
                        const facet = exp(dot(v, v).negate()).mul(smoothstep(0.25, 1.0, flicker));
                        const crest = smoothstep(-0.025, 0.095, n.z.add(n.x.mul(0.42)));
                        seaLocal.addAssign(u.sun.mul(path.mul(crest).mul(facet.mul(24.0).add(0.33))));
                    });
                }
            });

            // ── a drop: a lens full of ink ──
            const blobLocal = vec3(0).toVar();
            const filmTint = vec3(1).toVar();
            If(blob.greaterThan(0.005), () => {
                const r1 = refract(d, n, 0.752).toVar();
                // The lens is the sphere that kisses the surface here (centre one radius down
                // the normal), so the image stays whole on any lump of the union.
                const chord = radius.mul(2.0).mul(max(dot(n.negate(), r1), 0.0)).toVar();
                const exitN = normalize(r1.mul(chord).add(n.mul(radius))).toVar();
                const leave = (ior) => {
                    const bent = refract(r1, exitN.negate(), ior).toVar();
                    // total internal reflection returns zero: keep the ray it would have bounced as
                    return select(dot(bent, bent).lessThan(0.25), reflect(r1, exitN.negate()), bent);
                };
                const behind = skyColour(leave(1.33), 'lens').toVar();
                if (dispersion) {
                    // a drop splits the light it bends: the red and the blue leave by their own roads
                    behind.assign(vec3(skyColour(leave(1.3), 'lens').x, behind.y, skyColour(leave(1.365), 'lens').z));
                }

                const back = clamp(dot(r1, u.sunDir), 0.0, 1.0).toVar();
                const back3 = back.mul(back).mul(back);
                const fill = float(1.0).sub(exp(chord.mul(-0.5))).toVar();
                // Beer–Lambert: the liquid keeps its own colour and drinks the rest, by depth
                // (deeper in a fever, when the whole sky behind it is alight)
                const drinks = u.heat.y.mul(0.26).add(0.42);
                const through = behind.mul(exp(float(1.0).sub(tint).mul(chord.mul(drinks).negate())));
                const scatter = tint.mul(fill)
                    .mul(u.mid.mul(0.5).add(u.horizon.mul(0.06)).add(u.sun.mul(back3.mul(back3).mul(0.55))));

                // ink turning inside: it shifts against the surface as the lens bends the view
                const big = smoothstep(0.6, 2.2, radius);
                const q = p.xy.add(r1.xy.mul(chord.mul(0.3))).mul(0.085).toVar();
                const flow = vec2(u.time.mul(0.011), u.time.mul(0.017)).toVar();
                const i1 = noiseAt(q.add(flow)).w.toVar();
                const i2 = noiseAt(q.mul(1.7).sub(flow.mul(1.3)).add(i1.mul(0.3))).w.toVar();
                const dens = smoothstep(0.56, 0.9, i1.mul(0.55).add(i2.mul(0.55))).mul(big).mul(fill).mul(ndv);
                const hue = mix(
                    mix(u.inkA, u.inkB, smoothstep(0.3, 0.7, i2)),
                    u.inkC,
                    smoothstep(0.55, 0.9, i1).mul(0.6),
                );
                const ink = hue.mul(dens).mul(back3.mul(0.6).add(0.7).add(u.charge.mul(1.1)).add(u.surge)
                    .add(u.heat.x.mul(0.25))
                    .add(u.heat.y.mul(0.45)));

                // Liquid carrying light of its own is less of a window: a lock's droplet reads
                // as its colour against the dark sea and against the sun alike.
                const lit = clamp(glow.mul(0.42), 0.0, 0.88);
                // The Great Drop holds a seed of light at its heart: seen where the view's road
                // through it passes near its middle, it breathes, and burns as the sea charges.
                const hd = p.add(r1.mul(chord.mul(0.5))).sub(u.hero.xyz);
                const heart = exp(dot(hd, hd).div(u.hero.w.mul(u.hero.w).mul(0.2)).negate()).mul(big)
                    .mul(sin(u.time.mul(0.9)).mul(0.12).add(0.88));
                const seed = mix(u.glow, u.sun, 0.19).mul(heart.mul(u.charge.mul(0.6).add(u.surge.mul(0.5))
                    .add(u.heat.y.mul(0.35))
                    .add(0.16)));
                blobLocal.assign(through.mul(float(1.0).sub(lit)).add(scatter.mul(0.66)).add(ink.mul(0.72)).add(seed)
                    .add(tint.mul(glow).mul(ndv.mul(0.55).add(0.45))));
                // A pearl of light climbs inside each swell of the stem.
                const axis = p.xz.sub(u.stem.xy);
                const heights = vec2(p.y).sub(u.stemBeads.xz);
                const pulse = dot(exp(heights.mul(heights).mul(-1.85)), u.stemBeads.yw);
                blobLocal.addAssign(u.glow.add(0.44).mul(pulse.mul(4.0).mul(exp(dot(axis, axis).negate()))));

                // Reflected skylights stretch with the surface, even where a neck
                // narrows to a thread. Keep the two rims at different temperatures.
                const rd = reflect(d, n).toVar();
                const strip = rd.y.sub(0.52).add(rd.x.mul(0.23)).toVar();
                const window = exp(strip.mul(strip).mul(-540.0)).mul(smoothstep(0.14, 0.82, rd.z))
                    .mul(smoothstep(-0.1, 0.64, rd.x.negate()));
                const glint = clamp(dot(rd, KEY_DIR), 0.0, 1.0).toVar();
                const spark = exp(glint.sub(1.0).mul(415.0));
                const edge = smoothstep(0.48, 0.94, f1);
                const lip = mix(u.glow, u.sun, smoothstep(-0.48, 0.65, n.x));
                blobLocal.addAssign(lip.mul(edge.mul(1.12).add(window.mul(1.8)))
                    .add(vec3(1.0, 0.95, 0.88).mul(spark.mul(5.5))));
                if (warp) {
                    // A caustic folds back on itself inside the lens. The shallow
                    // and deep strata move in opposite directions as the body turns.
                    const field = i2.mul(0.62).add(i1.mul(0.38)).toVar();
                    const fine = noiseAt(q.mul(3.7).add(vec2(field, i1).mul(0.62)).sub(flow.mul(0.8))).w.toVar();
                    const veil = field.add(fine.sub(0.5).mul(0.14)).toVar();
                    const curve = veil.sub(0.53).mul(36.0).toVar();
                    const twin = curve.add(2.8).mul(1.6);
                    const lace = exp(curve.mul(curve).negate()).add(exp(twin.mul(twin).negate()).mul(0.44));
                    const thread = mix(u.inkA, u.glow, smoothstep(0.35, 0.63, fine));
                    blobLocal.addAssign(thread.mul(lace).mul(big.mul(fill).mul(ndv))
                        .mul(heart.mul(0.58).add(0.36).add(u.charge.mul(0.42))));
                }

                // the film: interference colours from its thickness and the angle it is seen at
                const fl = noiseAt(
                    n.xy.mul(0.31).add(p.xy.mul(0.045)).add(vec2(u.time.mul(0.013), u.time.mul(-0.009))),
                ).w;
                const thick = fl.mul(0.56).add(0.2).add(float(1.0).sub(n.y).mul(0.11)).add(u.film.y);
                const cosT = sqrt(float(1.0).sub(float(1.0).sub(ndv.mul(ndv)).mul(0.5653)));
                const opd = thick.mul(2.66).mul(cosT);
                const ir = cos(vec3(1 / 0.65, 1 / 0.532, 1 / 0.45).mul(opd).mul(TAU)).mul(0.5).add(0.5);
                filmTint.assign(mix(vec3(1.0), ir.mul(1.9).add(0.12), u.film.x.mul(0.86)));
                // the film mirrors the whole sky at once, not one direction: a sheen of its
                // colours everywhere, strongest where the surface turns away
                const sheen = u.horizon.mul(0.5).add(u.mid.mul(0.9)).add(u.sun.mul(0.12));
                blobLocal.addAssign(ir.mul(sheen).mul(f1.mul(f1).mul(1.2).add(0.055)).mul(u.film.x));
            });

            const local = mix(seaLocal, blobLocal, blob);
            const fresSea = f5.mul(0.91).add(0.09);
            const fresBlob = f5.mul(0.945).add(u.film.x.mul(0.05).add(0.055));
            const F = mix(fresSea, fresBlob, blob).toVar();
            col.addAssign(thr.mul(local).mul(float(1.0).sub(F)));
            thr.mulAssign(mix(seaFilm, filmTint, blob).mul(F));
            If(bn.equal(int(0)), () => {
                // (mist thickens the air over the sea)
                haze.assign(float(1.0).sub(exp(t.mul(u.air.z.mul(2.4).add(1.0)).mul(-HAZE))));
            });

            // ── on: the mirror direction ──
            o.assign(p.add(n.mul(0.03)));
            const rr = reflect(d, n).toVar();
            // a ray leaving the sea stays above the water
            d.assign(normalize(vec3(rr.x, mix(max(rr.y, 0.02), rr.y, blob), rr.z)));
            If(fdMax3(thr).lessThan(0.004), () => {
                Break();
            });
        });

        If(primaryMiss.greaterThan(0.5), () => {
            col.assign(skyColour(d, 'full'));
        }).Else(() => {
            col.addAssign(thr.mul(skyColour(d, 'mirror')));
            // The air between the camera and what it sees takes the sea line's light: the
            // sky's own colour right at the sea line on that bearing, so the far sea dissolves
            // into a luminous mist that IS the sky where they meet. A darker, hand-mixed air
            // used to leave a step there and the horizon read as a ruled line.
            // (the sky's ground alone: on the sea line the ink has no say, so this costs no fetch)
            const air = skyColour(normalize(vec3(view.x, 0.0, view.z)), 'air');
            col.assign(mix(col, air, haze));
            if (farDrops) {
                // Small reflections broken into strips by the swell, just below the
                // waterline. Only this narrow band needs the far-form table.
                If(view.y.lessThan(0.0).and(view.y.greaterThan(-0.044)), () => {
                    const dip = view.y.negate().toVar();
                    const chop = sin(dip.mul(1020).add(u.time.mul(1.84)).add(view.x.mul(41)))
                        .add(sin(dip.mul(1670).sub(u.time.mul(2.21)))).mul(u.swell).toVar();
                    Loop({
                        start: int(0), end: int(FAR_COUNT), type: 'int', condition: '<', name: 'echo',
                    }, ({ echo }) => {
                        const A = u.sky.element(echo.mul(2));
                        const across = view.z.mul(A.x).sub(view.x.mul(A.z)).div(A.w).toVar();
                        If(abs(across).lessThan(2.4), () => {
                            const x = across.add(chop.mul(0.23));
                            const y = dip.div(A.w);
                            const r = x.mul(x).add(y.mul(y).mul(0.65)).toVar();
                            const pool = exp(r.mul(-2.2)).mul(0.72);
                            const crest = exp(r.sub(0.86).mul(r.sub(0.86)).mul(-8.0))
                                .mul(smoothstep(-0.3, 1.0, chop)).mul(0.34);
                            const fade = float(1.0).sub(smoothstep(0.021, 0.044, dip));
                            col.assign(mix(col, u.mid, pool.mul(fade)));
                            col.addAssign(u.glow.mul(crest.mul(fade)));
                        });
                    });
                });
            }
        });
        return vec4(col, 1.0);
    })();

    return material;
}

/** The liquid is drawn on a shell around the camera; its owner keeps it centred there. */
export function createLiquidMesh(material) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), material);
    mesh.name = 'Fluid Dreams — liquid shell';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    mesh.scale.setScalar(900);
    return mesh;
}
