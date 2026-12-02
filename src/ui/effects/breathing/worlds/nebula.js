/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Cosmic Nebula — a grand-design spiral galaxy seen through a window in a star-forming nebula:
 * vast, cool and deep (teal and deep blue, with rose and gold as accents).
 * Inhale: the galaxy's arms unwind and open, its core brightens, its light reaches out over the
 * clouds so their faces light up from the centre outward, and the walls of gas draw back.
 * Hold: the scene clock slows (the host), so the galaxy and the gas hang nearly still.
 * Exhale: the arms wind and gather inward, the light gathers back to the galaxy and the walls
 * close in again.
 *
 * The nebula is painted as banks of dust and gas at several depths, each emission + absorption,
 * composited front to back so a layer is only shaded where it can be seen. Dense dust darkens
 * everything behind it; its faces toward the galaxy burn as ionisation fronts (white-gold skins
 * over amber dust), steam streams off the lit edges, and deep inside, out of the galaxy's light,
 * the sky's own cool glow still lies on the billows. Cliffs rise along a rolling floor line and
 * pillars reach up toward the light (on tall screens walls and pillars also hang from above).
 * Layers sit at different parallax depths, so the breathing camera slides near banks past far ones.
 *
 * The far gas has volume: it is read twice, here and a step nearer the galaxy, and where it thins
 * toward the light its face burns teal while the faces turned away lie in deep blue shade. Rose
 * hydrogen and gold sulphur keep to regions of their own, so they stay accents and never mix with
 * the blue into violet. Behind it lies a deep field: stars of four colours and a steep spread of
 * brightness (nebula-stars.js), a few far galaxies, a young cluster lighting a pool of gas, and
 * dark dust lanes whose edges are lit from behind.
 *
 * The galaxy is real geometry on the hero plane: an inclined disc mesh paints the smooth light of
 * the disc (a warm old disc between the arms, two great arms and fainter spurs between them, dark
 * dust lanes; emission + absorption, so a lane on the near side silhouettes against the bulge),
 * and thousands of sprites add resolved stars, blue clusters along the arms and HII knots. Both
 * share one closed-form spiral, so the painted arms and the stars unwind together with the
 * breath. The pattern turns rigidly, like a density wave: it never winds itself up, however long a
 * session runs.
 *
 * A foreground overlay, drawn after the galaxy, holds the nearest dust (dark, out of focus, in the
 * bottom corners), the nearest field stars, and the few stars near the lens, each of its own kind.
 *
 * Moods change the light, not the place: the Hubble palette, emerald and gold (O-III and
 * H-alpha) around a galaxy turned nearly face-on, hydrogen crimson against blue oxygen around one
 * seen nearly edge-on, and a dark nebula whose lane of cold dust crosses in front of the galaxy.
 * Specks of dust drift between us and the galaxy, some close to the lens. Now and then a distant
 * nova brightens and fades over several seconds with a faint light echo swelling round it, and a
 * meteor crosses high in the frame.
 *
 * Airs (stage/breath-airs.js): every mood passes through four states while the practice runs:
 * the clear window, a rose hour (hydrogen in season), a deep field (the gas sinks back and the
 * stars come out) and a gold veil (sulphur in season). See AIRS.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, atan, attribute, cos, dot, exp, float, length, log, mix, positionGeometry, positionWorld, sin,
    smoothstep, step, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, gnoise, gnoise3, hash21, layer, ridged, shootingStar, smin, turn,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import { NEAR_STARS, nearStar, starField } from './nebula-stars.js';

const TAU = Math.PI * 2;

/** The galaxy. Disc-local units: the visible disc ends near radius 1. */
const ARMS = 2;
/** Log spiral: arms wind tightly inside CORE_R and open beyond it. WIND radians per e-fold. */
const CORE_R = 0.16;
const WIND = 2.5;
/** How much of the winding the in-breath releases: the arms visibly open. */
const UNWIND = 0.75;
/** Rigid pattern speed (rad/s). Negative: the arms trail the rotation. */
const SPIN = -0.012;
/** Dust lanes ride this far (rad) inside each arm's crest, on its concave side. */
const LANE = 0.3;
const STARS = 9000;
/** Half size of the painted disc's quad (disc-local units). */
const DISC_EXTENT = 1.6;
/** Galaxy scale on screen: capped on wide screens, the width of the screen on tall ones. */
const GALAXY_SCALE = 1.16;

/**
 * A mood's palette (linear): the nebula's emission lines and dust, and the galaxy's star
 * populations. The poster's is a Hubble palette: teal O-III near the light, rose H-alpha farther
 * out, gold S-II where the gas is densest, amber dust under white-gold ionisation fronts.
 */
const HUBBLE = {
    void: [0.0014, 0.0034, 0.0105],
    hAlpha: [1.0, 0.24, 0.3],
    oiii: [0.06, 0.62, 0.74],
    deep: [0.035, 0.17, 0.62],
    sii: [1.0, 0.55, 0.17],
    front: [1.0, 0.86, 0.62],
    amber: [0.62, 0.26, 0.08],
    maroon: [0.085, 0.03, 0.04],
    steam: [0.55, 0.74, 0.92],
    dust: [0.006, 0.008, 0.016],
    old: [1.0, 0.76, 0.5],
    young: [0.5, 0.7, 1.0],
    hii: [1.0, 0.4, 0.5],
};
const paletteOf = (colours) => Object.fromEntries(Object.entries(colours).map(([name, c]) => [name, vec3(...c)]));

/** Lung fill → galaxy size (the disc swells on the in-breath). */
const swellOf = (u) => u.breathSoft.mul(0.27).add(0.86);
/** Lung fill → arm winding (radians per e-fold of radius): the arms unwind on the in-breath. */
const windOf = (u) => float(WIND).sub(u.breathSoft.mul(UNWIND));
/** How far an arm has wound at unswelled radius r0. */
const woundAt = (r0, u) => windOf(u).mul(log(r0.div(CORE_R).add(1)));

/** A narrow, cusp-free crest profile from a cosine: c^8 blended with c^4 for soft shoulders. */
const crestProfile = (c) => {
    const s = c.mul(0.5).add(0.5).max(0);
    const s2 = s.mul(s);
    const s4 = s2.mul(s2);
    return s4.mul(0.45).add(s4.mul(s4).mul(0.55));
};

/** Smooth maximum (k in the arguments' units). */
const smax = (a, b, k) => smin(a.negate(), b.negate(), k).negate();

function gauss(random) {
    const a = Math.max(random(), 1e-6);
    return Math.sqrt(-2 * Math.log(a)) * Math.cos(TAU * random());
}

/**
 * Star populations in seeds. aOrbit: (unswelled radius, angle — from the arm crest for arm
 * stars, absolute otherwise —, on-arm flag, height above the disc). aLook: (kind 0 old · 1 young
 * · 2 HII knot, brightness, size, phase).
 */
function starSeeds(count, random) {
    const orbit = new Float32Array(count * 4);
    const look = new Float32Array(count * 4);
    let i = 0;
    const put = (r0, angle, arm, height, kind, bright, size) => {
        if (i >= count) return;
        orbit.set([r0, angle, arm, height], i * 4);
        look.set([kind, bright, size, random()], i * 4);
        i += 1;
    };
    const share = (fraction) => Math.round(count * fraction);
    // The bulge: old, warm, crowded toward the centre and puffed up out of the plane.
    for (let n = share(0.05); n > 0; n--) {
        const r0 = 0.03 + 0.24 * random() ** 1.4;
        const height = gauss(random) * 0.05 * (1 - r0 / 0.3);
        put(r0, random() * TAU, 0, height, 0, 0.1 + 0.4 * random() ** 3, 0.007 + 0.006 * random());
    }
    // The old disc: an exponential spread, faint and even.
    for (let n = share(0.17); n > 0; n--) {
        const r0 = Math.min(1.05, 0.1 - 0.3 * Math.log(1 - 0.96 * random()));
        put(r0, random() * TAU, 0, gauss(random) * 0.012, 0, 0.08 + 0.35 * random() ** 4, 0.008 + 0.006 * random());
    }
    // Pink HII knots: small clumps strung along the crests.
    for (let n = share(0.04); n > 0;) {
        const arm = Math.floor(random() * ARMS) * (TAU / ARMS);
        const rc = 0.22 + 0.74 * random();
        const offset = gauss(random) * 0.04;
        for (let m = 2 + Math.floor(random() * 5); m > 0 && n > 0; m--, n--) {
            put(
                rc + gauss(random) * 0.012,
                arm + offset + gauss(random) * 0.03,
                1,
                gauss(random) * 0.004,
                2,
                0.2 + 0.5 * random() ** 2,
                0.009 + 0.01 * random(),
            );
        }
    }
    // A thin halo of field stars beyond the disc.
    for (let n = share(0.04); n > 0; n--) {
        put(0.5 + 0.75 * random(), random() * TAU, 0, gauss(random) * 0.08, 0, 0.1 + 0.35 * random() ** 3, 0.008);
    }
    // Young blue stars, born in clusters along the arms: everything that is left.
    while (i < count) {
        const arm = Math.floor(random() * ARMS) * (TAU / ARMS);
        const rc = 0.08 + 0.92 * random();
        // Most clusters hug the crest; some stray between the arms as spurs.
        const offset = gauss(random) * (random() < 0.8 ? 0.16 : 0.5);
        for (let m = 4 + Math.floor(random() * 18); m > 0; m--) {
            put(
                Math.max(0.05, rc + gauss(random) * 0.03),
                arm + offset + gauss(random) * 0.06,
                1,
                gauss(random) * 0.01,
                1,
                0.14 + 0.86 * random() ** 6,
                0.007 + 0.014 * random() ** 3,
            );
        }
    }
    return { orbit, look };
}

/** The galaxy's resolved stars: additive sprites on the shared spiral. */
function createStars(u, count, random, pal, air) {
    const seeds = starSeeds(count, random);
    const material = new THREE.SpriteNodeMaterial({
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    const orbit = attribute('aOrbit', 'vec4');
    const look = attribute('aLook', 'vec4');
    // Each star wobbles a little along its orbit: life without winding the pattern up.
    const wobble = sin(u.time.mul(look.w.mul(0.07).add(0.03)).add(look.w.mul(TAU))).mul(0.018);
    const wound = woundAt(orbit.x, u).mul(orbit.z);
    material.positionNode = Fn(() => {
        const angle = orbit.y.add(wound).add(u.time.mul(SPIN)).add(wobble).toVar();
        const radius = orbit.x.mul(swellOf(u)).toVar();
        return vec3(cos(angle).mul(radius), orbit.w, sin(angle).mul(radius));
    })();
    // (The HII knots are small soft glows: at their seeded size they read as flakes.)
    material.scaleNode = look.z.mul(u.breathSoft.mul(0.2).add(0.9)).mul(mix(float(1), float(0.72), step(1.5, look.x)));
    material.colorNode = Fn(() => {
        const kind = look.x;
        const knot = step(1.5, kind).toVar();
        const young = step(0.5, kind).sub(knot).toVar();
        const old = float(1).sub(young).sub(knot);
        // A spread of temperatures within each population.
        const warm = look.w.mul(7.3).fract();
        const tint = pal.old.mul(mix(float(0.75), float(1.15), warm)).mul(old)
            .add(mix(pal.young, vec3(0.92, 0.95, 1.0), warm.mul(0.6)).mul(young))
            .add(pal.hii.mul(knot).mul(0.8));
        // Stars that sit in a dust lane are dimmed by it (the painted lanes are drawn beneath).
        const phase = orbit.y.add(woundAt(orbit.x, u).mul(orbit.z.sub(1))).add(wobble);
        const lane = crestProfile(cos(phase.sub(LANE).mul(ARMS)));
        const veiled = float(1).sub(lane.mul(lane).mul(0.7).mul(smoothstep(0.1, 0.25, orbit.x))
            .mul(float(1).sub(knot)));
        const r = length(uv().sub(0.5)).mul(2);
        const sharp = mix(float(11), float(7.5), knot);
        const shape = exp(r.mul(r).mul(sharp).negate()).mul(fadeOut(0.72, 1, r));
        const twinkle = sin(u.time.mul(look.w.mul(0.5).add(0.2)).add(look.w.mul(41))).mul(0.12).add(0.88);
        const glow = u.breathSoft.mul(0.45).add(0.75);
        return tint.mul(air.galaxy).mul(shape).mul(look.y).mul(twinkle)
            .mul(glow)
            .mul(veiled)
            .mul(1.3);
    })();
    material.opacityNode = float(1);
    const sprite = new THREE.Sprite(material);
    sprite.geometry = sprite.geometry.clone();
    sprite.geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(seeds.orbit, 4));
    sprite.geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(seeds.look, 4));
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = 3;
    return sprite;
}

/**
 * The disc's smooth light on a quad in the disc plane: old warm disc, blue arms, pink knots, a
 * faint outer glow, and dust lanes that absorb (premultiplied: rgb is added, alpha darkens).
 */
function createDisc(u, pal, air) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true, side: THREE.DoubleSide,
    });
    material.outputNode = Fn(() => {
        const xz = positionGeometry.xy.toVar();
        const swell = swellOf(u).toVar();
        const r0 = length(xz).div(swell).toVar();
        const spin = u.time.mul(SPIN).toVar();
        // The arms, their dust lanes and the knots are exactly 0 from r0 1.06 out (`span` and the
        // knots' fade end there): the rest of the quad skips their noise and keeps 0 in their slots.
        const youngArms = float(0).toVar();
        const knots = float(0).toVar();
        const lane = float(0).toVar();
        const between = float(0.5).toVar();
        If(r0.lessThan(1.07), () => {
            // Texture rides on the turning, swelling disc.
            const tq = turn(xz.div(swell), spin.negate()).toVar();
            const feather = fbm(tq.mul(2.3).add(7.1), 3).sub(0.5).toVar();
            // Arm phase: cos(ARMS * phase) is periodic in the angle, so atan's seam never shows. The
            // nudge keeps atan away from (0, 0), where GLSL leaves it undefined (one NaN pixel would
            // spread through the bloom).
            const phase = atan(xz.y, xz.x.add(1e-5)).sub(woundAt(r0, u)).sub(spin).add(feather.mul(0.35))
                .toVar();
            const wave = cos(phase.mul(ARMS)).toVar();
            // A broad arm of light with a narrow crest of young stars down its middle.
            const broad = wave.mul(0.5).add(0.5).max(0).toVar();
            const arm = crestProfile(wave).toVar();
            const span = smoothstep(0.05, 0.2, r0).mul(fadeOut(0.72, 1.06, r0)).toVar();
            const clumps = gnoise(tq.mul(9.0).add(2.7)).toVar();
            const strands = smoothstep(0.36, 0.7, fbm(tq.mul(7.0).add(3.3), 3));
            const laneShape = crestProfile(cos(phase.sub(LANE).mul(ARMS)));
            lane.assign(laneShape.mul(laneShape).mul(strands).mul(span));
            // HII knots: small pink spots strung along the crests only.
            knots.assign(smoothstep(0.7, 0.84, gnoise(tq.mul(26.0).add(9.1))).mul(arm.mul(arm))
                .mul(smoothstep(0.2, 0.36, r0))
                .mul(fadeOut(0.8, 1.0, r0)));
            // Fainter arms between the two great ones, broken into spurs and feathers by the same
            // slow field that bends the great arms: a grand design is never only two lines.
            const spurs = crestProfile(cos(phase.mul(ARMS * 2).add(1.9)))
                .mul(smoothstep(-0.12, 0.16, feather))
                .mul(smoothstep(0.26, 0.5, r0));
            youngArms.assign(broad.mul(broad).mul(0.35).add(arm).add(spurs.mul(0.5))
                .mul(span)
                .mul(exp(r0.mul(-1.2)))
                .mul(clumps.mul(0.9).add(0.35))
                .mul(0.5));
            between.assign(broad);
        });
        const glow = u.breathSoft.mul(0.5).add(0.7);
        // The old disc: warm light between the arms too, a little more of it under each arm.
        const oldDisc = exp(r0.mul(-3.6)).mul(0.22)
            .add(exp(r0.mul(-2.1)).mul(between.mul(0.6).add(0.5)).mul(fadeOut(0.8, 1.2, r0)).mul(0.075));
        const light = pal.old.mul(oldDisc)
            .add(pal.young.mul(youngArms))
            .add(pal.hii.mul(knots.mul(0.08)))
            .add(pal.young.mul(fadeOut(0.45, 1.4, r0).mul(0.05)))
            .mul(air.galaxy)
            .mul(glow);
        // Over the bulge, only the near half of the disc stands in front of it.
        const nearSide = smoothstep(-0.06, 0.1, positionWorld.z);
        const overBulge = fadeOut(0.14, 0.32, r0);
        // The disc itself dims the nebula behind it a little: the galaxy stands in front of the gas.
        const veil = smoothstep(0.12, 0.34, r0).mul(fadeOut(0.45, 1.1, r0)).mul(0.45);
        const absorb = lane.mul(0.85).mul(mix(float(1), nearSide, overBulge)).add(veil).min(0.92);
        return vec4(light.mul(float(1).sub(lane.mul(0.8))), absorb);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(DISC_EXTENT * 2, DISC_EXTENT * 2), material);
    // The plane's (x, y) become the disc's (x, z): the same frame the star sprites use.
    mesh.rotation.x = Math.PI / 2;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
}

/**
 * How deep a point stands inside the nebula's walls: > 0 below the floor line, above the ceiling
 * or beyond the sides (lines: x = sides, y = ceiling, z = floor; slopes per wall).
 */
const wallRamp = (q, lines, slopes) => {
    const floor = q.y.negate().sub(lines.z).mul(slopes.z);
    const ceiling = q.y.sub(lines.y).mul(slopes.y);
    const sides = q.x.abs().sub(lines.x).mul(slopes.x);
    return smax(smax(floor, ceiling, 0.3), sides, 0.3);
};

/**
 * The galaxy's light on the nebula: a broad falloff from the hero. `spread` is how tightly the
 * light is gathered (the falloff's rate): the in-breath lets it reach out over the clouds, the
 * out-breath gathers it back to the galaxy.
 */
const keyLight = (q, spread) => float(1).div(dot(q, q).mul(spread).add(1));
/**
 * Lung fill → the light's gathering: far gas is lit on a full breath, only the near gas on an empty
 * one. Eased out (quick at first, slow at the top): the lit area grows with the square of the
 * reach, and an even rise of the whole frame's light is what keeps the breath from flashing.
 */
const spreadOf = (u) => mix(float(1.3), float(0.74), u.breathSoft.mul(float(1.7).sub(u.breathSoft.mul(0.7))));

/**
 * A star with a pixel-stable core and a soft halo; returns the glow, its halo alone (all of the glow
 * where the core is exactly 0) and the light it sheds on gas.
 */
function embedded(q, at, u, { core = 2.2, halo = 300, reach = 30 } = {}) {
    const d = q.sub(at);
    const d2 = dot(d, d).toVar();
    const haloGlow = float(1).div(d2.mul(halo).add(1)).mul(0.2);
    const glow = exp(d2.div(u.px.mul(u.px).mul(core)).negate()).mul(5).add(haloGlow);
    return { glow, halo: haloGlow, light: float(1).div(d2.mul(reach).add(1)) };
}

/** A young cluster: a few blue-white stars around `at`, as offsets in hero units and brightnesses. */
const CLUSTER = [
    [0, 0, 1.0], [0.035, 0.018, 0.55], [-0.028, 0.03, 0.45], [0.012, -0.04, 0.6], [-0.05, -0.012, 0.35],
    [0.06, -0.03, 0.3], [-0.016, 0.065, 0.28],
];
function cluster(q, at, u) {
    const sum = vec3(0).toVar();
    const addStars = (cores) => CLUSTER.forEach(([x, y, b]) => {
        const star = embedded(q, at.add(vec2(x, y)), u, { core: 1.4 + b * 1.6, halo: 1400 / b });
        sum.addAssign(vec3(0.72, 0.84, 1.0).mul((cores ? star.glow : star.halo).mul(b)));
    });
    // A core (width up to 3 px²) is exactly 0 beyond 18.5 px from its star (its exp is below e^-114),
    // and every star sits within 0.068 of `at`: farther out than both, only the halos are left.
    const rel = q.sub(at).toVar();
    const coreReach = u.px.mul(18.5).add(0.068).toVar();
    If(dot(rel, rel).lessThan(coreReach.mul(coreReach)), () => {
        addStars(true);
    }).Else(() => {
        addStars(false);
    });
    return sum;
}

/**
 * A pillar of dust from `base` up to `tip` as a signed width (> 0 inside): a tapering column
 * with a rounded head. It continues below its base, off the bottom of the screen.
 */
function pillar(q, base, tip, w0, w1, bend = 0.04) {
    const axis = tip.sub(base).toVar();
    const len = length(axis).toVar();
    const dir = axis.div(len).toVar();
    const rel = q.sub(base).toVar();
    const along = dot(rel, dir).div(len).toVar();
    const t = along.clamp(0, 1).toVar();
    // A gentle bow along the column.
    const across = rel.x.mul(dir.y).sub(rel.y.mul(dir.x)).sub(sin(t.mul(Math.PI)).mul(bend));
    const beyond = along.sub(1).max(0).mul(len);
    // A concave taper to a slender neck, then a head a little fuller than the neck.
    const rest = float(1).sub(t);
    const crown = t.sub(0.9).div(0.09);
    const width = float(w1).add(rest.mul(rest).mul(w0 - w1)).add(exp(crown.mul(crown).negate()).mul(w1 * 0.45));
    return width.sub(length(vec2(across, beyond)));
}

/** A thin bright band where `depth` crosses `level` (gaussian: no cusp, bounded everywhere). */
const ridgeAt = (depth, level, width) => {
    const x = depth.sub(level).div(width);
    return exp(x.mul(x).negate());
};

/**
 * A bank of gas and dust at one depth, lit by the galaxy and by embedded stars. `density`
 * passes `edge` at the dust's surface. `low` is the same field without its finest octaves and
 * `toward` that coarse field a step nearer the light: faces that see the light are where density
 * rises along its path. Lighting the coarse field keeps whole faces lit coherently (the fine
 * octaves would stripe the dust along the light), while the edge keeps every octave. Rendered as
 * gas, not rock: a translucent fringe; a burning skin on the lit faces, frayed into fibres, with a
 * faint bright line at the very surface; amber light soaking into maroon dust; ionised haze
 * glowing just outside; steam streaming off the lit edges along rays from the light. `fronts`
 * tints the burning skin (the airs turn it); `skyLight` is the sky's own cool glow on the dust
 * the galaxy's light does not reach.
 * Returns emission and absorption.
 */
function cloudBank({
    density, low, toward, light, glow, streaks, detail, hazeTint, pal, fronts,
    edge = 0.62, rim = 1.6, opacity = 0.96, steam = 0.5, haze = 0.22, line = 0.6, gain = 12,
    body: bodyGain = 0.3, soft = 1, shade = float(0.5), skyLight = 0.045,
}) {
    const exposed = low.sub(toward).mul(gain).saturate().toVar();
    const facing = exposed.mul(exposed).toVar();
    const lit = light.mul(glow).toVar();
    const depth = density.sub(edge).toVar();
    const inside = depth.max(0).toVar();
    const outside = depth.negate().max(0).toVar();
    // `soft` widens the fringe: dust near the lens is out of focus.
    const alpha = smoothstep(float(edge).sub(0.035 * soft), float(edge).add(0.13 * soft), density).mul(opacity).toVar();
    // Fine relief: the octaves the lighting field leaves out, so the detail follows the edges' own shapes.
    const relief = density.sub(low).mul(5).add(0.6).saturate()
        .toVar();
    // The skin: light penetrates a little way, broken into bright and dark fibres.
    // `shade`: small lumps lit on the side that faces the light (0.5 = flat).
    const lumps = shade.mul(0.7).add(0.65).toVar();
    const fibres = streaks.mul(0.25).add(detail.mul(0.45)).add(relief.mul(0.6)).add(0.05)
        .mul(lumps);
    // The surface line gives the edge its sculpted definition; broken up, it never reads as a crack.
    const skin = exp(inside.mul(-9)).mul(alpha).mul(fibres)
        .add(ridgeAt(depth, 0.004, 0.016).mul(detail.mul(0.6).add(0.4)).mul(line))
        .mul(facing);
    const body = mix(pal.amber, pal.maroon, smoothstep(0.0, 0.3, inside)).mul(exp(inside.mul(-2.5)))
        .mul(detail.mul(0.6).add(relief.mul(0.9)).add(0.1))
        .mul(exposed.mul(0.5).add(0.5))
        .mul(lumps);
    const glowAbove = exp(outside.mul(-8)).mul(float(1).sub(alpha));
    const vapour = exp(outside.mul(-14)).mul(float(1).sub(alpha)).mul(streaks).mul(exposed.mul(0.8).add(0.2));
    // Deep inside, out of the galaxy's light, the sky's own cool glow still lies on the billows:
    // the dark of a wall is deep blue cloud, never a flat black mass.
    const ambient = pal.deep.mul(relief.mul(0.7).add(detail.mul(0.5)).add(0.15)).mul(lumps)
        .mul(float(1).sub(exp(inside.mul(-5))))
        .mul(exp(inside.mul(-1.5)).mul(0.85).add(0.15))
        .mul(skyLight);
    const emission = mix(pal.sii, pal.front, exp(inside.mul(-30))).mul(fronts).mul(skin.mul(lit).mul(rim))
        .add(body.mul(lit).mul(alpha).mul(bodyGain))
        .add(pal.dust.add(ambient).mul(alpha))
        .add(hazeTint.mul(glowAbove.mul(lit).mul(haze)))
        .add(pal.steam.mul(vapour.mul(lit).mul(steam)));
    return { emission, absorption: alpha };
}

/** Paint a layer only where `needed` holds; elsewhere it is empty (no light, no dust). */
function paintWhere(needed, paint) {
    const emission = vec3(0).toVar();
    const absorption = float(0).toVar();
    If(needed, () => {
        const painted = paint();
        emission.assign(painted.emission);
        absorption.assign(painted.absorption);
    });
    return { emission, absorption };
}

/**
 * Small far galaxies behind everything: place (fractions of the half screen), size, flattening,
 * tilt and warmth. A deep field is full of them, and they make the near galaxy one of many.
 */
const FAR_GALAXIES = [
    [-0.57, 0.52, 0.05, 0.3, 0.5, 0.25],
    [0.5, 0.78, 0.03, 0.5, -0.9, 0.75],
    [0.93, 0.03, 0.026, 0.26, 1.9, 0.5],
    [-0.9, -0.14, 0.022, 0.6, 0.3, 0.9],
];
function farGalaxies(q, u) {
    const sum = vec3(0).toVar();
    FAR_GALAXIES.forEach(([fx, fy, size, flat, angle, warm]) => {
        const at = vec2(u.ext.x.mul(fx), u.ext.y.mul(fy).sub(u.focus));
        const d = turn(q.sub(at), angle).toVar();
        const e2 = d.x.mul(d.x).add(d.y.mul(d.y).div(flat * flat)).div(size * size).toVar();
        // Sixteen widths out its light is below e^-19: nothing. Only its own patch of sky pays for it.
        If(e2.lessThan(16), () => {
            const light = exp(e2.mul(-1.2)).mul(0.07).add(exp(e2.mul(-14)).mul(0.3));
            sum.addAssign(mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.86, 0.66), warm).mul(light));
        });
    });
    return sum;
}

/**
 * The far sky: a deep field of stars and far galaxies, and in front of it the gas, as great
 * billows with volume. The gas is read twice, here and a step nearer the galaxy: where it thins
 * toward the light its face looks at the galaxy and burns, where it thickens the face is turned
 * away and lies in its own shade. Lit faces glow teal, shaded ones deep blue; rose hydrogen and
 * gold sulphur keep to regions of their own, on the lit faces only, so they stay accents and
 * never mix with the blue into violet. Filaments thread the billows, a bright skin runs along the
 * edges that face the light, thick gas dims the stars behind it, a young cluster lights a pool of
 * gas, and dark dust lanes cross it all with their edges lit from behind.
 */
function farSky(p, u, {
    glow, spread, top, octaves, pal, air, accents,
}) {
    const t = u.time;
    // (The light's reach already carries most of the breath out here: the gas's own glow swings less.)
    const gasGlow = u.breathSoft.mul(float(1.6).sub(u.breathSoft.mul(0.6))).mul(0.3).add(0.72).toVar();
    const qS = layer(p, u, 0.02).toVar();
    const deep = starField(qS, u, { density: 1.0 }).mul(0.9).add(farGalaxies(qS, u)).toVar();
    const qA = layer(p, u, 0.12).toVar();
    // Each visit moves the gas a little (none at the poster's seed, 0.5); the light stays put.
    const qV = qA.add(u.seed.sub(0.5).mul(vec2(3.7, 2.3))).toVar();
    const warpA = vec2(gnoise(qV.mul(0.6).add(vec2(t.mul(0.01), 0))), gnoise(qV.mul(0.6).add(vec2(5.2, 1.3))))
        .sub(0.5).toVar();
    const at = qV.mul(1.05).add(warpA.mul(1.6)).toVar();
    const toLight = qA.div(length(qA).max(0.1)).negate().toVar();
    const coarse = fbm(at, 3).toVar();
    const nearer = fbm(at.add(toLight.mul(0.13)), 3);
    const facing = coarse.sub(nearer).mul(6).add(0.5).saturate()
        .toVar();
    const wispA = ridged(qV.mul(2.3).add(warpA.mul(2.4)).add(20.0), Math.max(3, octaves - 1)).toVar();
    const density = coarse.add(wispA.mul(0.16)).sub(0.04).toVar();
    const hueA = gnoise(qV.mul(0.45).add(40.0)).toVar();
    const lightA = keyLight(qA.mul(1.15), spread).toVar();
    const body = smoothstep(0.36, 0.72, density).toVar();
    // Shade: a quarter of the light on the faces turned away, all of it and more on those that look.
    const lit = facing.mul(facing).mul(1.25).add(0.22).toVar();
    const clusterAt = vec2(u.ext.x.mul(-0.8), top.mul(0.72)).toVar();
    const toCluster = qA.sub(clusterAt).toVar();
    const pool = float(1).div(dot(toCluster, toCluster).mul(14).add(1)).toVar();
    // The galaxy is seen through a window in the gas: round it the gas thins to a veil.
    const away = length(qA).toVar();
    const windowed = smoothstep(0.2, 1.05, away).mul(0.78).add(0.22);
    const reach = lightA.mul(0.8).add(0.16).mul(windowed).add(pool.mul(1.2))
        .toVar();
    // Teal where the light falls, deep blue in the shade and far from the galaxy.
    const cool = mix(pal.deep.mul(air.deep), pal.oiii.mul(air.teal), smoothstep(0.1, 0.62, lightA.mul(lit))).toVar();
    // Rose and gold each keep to their own regions (the two ends of one slow field), on lit faces.
    // (An accent in season spreads: its region grows as well as burning brighter.)
    const rose = air.rose.mul(accents.rose).toVar();
    const roseAt = rose.sub(1).mul(-0.07).add(0.58).toVar();
    // (All of a rose region is rose, its shade a dark wine: blue shade under rose light is violet.)
    const rosy = smoothstep(roseAt, roseAt.add(0.14), hueA).mul(rose.min(1.4)).saturate();
    const gold = air.gold.mul(accents.gold).toVar();
    const goldAt = gold.sub(1).mul(0.06).add(0.3).toVar();
    const golden = fadeOut(goldAt, goldAt.add(0.12), hueA).mul(smoothstep(0.5, 0.8, density)).mul(facing)
        .mul(gold.min(1.5))
        .saturate();
    const tint = mix(mix(cool, pal.hAlpha, rosy), pal.sii, golden.mul(0.8));
    const threads = wispA.mul(1.15).add(0.3);
    const gas = tint.mul(body.mul(body)).mul(threads).mul(lit).mul(reach)
        .mul(0.34);
    // A bright skin where a billow's edge faces the light.
    const skin = body.mul(float(1).sub(body)).mul(4).mul(facing.mul(facing)).mul(reach)
        .mul(0.12);
    const col = pal.void.mul(air.space)
        .add(deep.mul(float(1).sub(body.mul(0.6))).mul(air.stars))
        .add(gas.add(mix(pal.oiii, vec3(0.86, 0.94, 1.0), 0.55).mul(skin)).mul(gasGlow).mul(air.gas))
        .toVar();
    // Close to the stars the gas glows nearly white-teal.
    const nearCluster = pool.mul(pool).mul(body.mul(0.5).add(0.1)).mul(0.25);
    col.addAssign(mix(pal.oiii, vec3(0.8, 0.9, 1.0), 0.5).mul(nearCluster).mul(glow));
    col.addAssign(cluster(qA, clusterAt, u).mul(glow));
    // Nearer stars, in front of the gas.
    col.addAssign(starField(layer(p, u, 0.3).add(vec2(13.7, 5.1)), u, { density: 0.42, depths: 2, seed: 4 })
        .mul(0.6).mul(air.stars));
    // Dark lanes: sinuous filaments along one contour of a warped field; forward scattering lights
    // their edges in the colour of the glow behind them.
    const qL = layer(p, u, 0.26).add(u.seed.sub(0.5).mul(vec2(2.9, 1.7))).toVar();
    // Where their mask is 0 the lanes leave the sky exactly as it is (col × 1 + col × 0): only the
    // rest builds them.
    const laneMask = smoothstep(0.42, 0.62, gnoise(qL.mul(0.8).add(70.0))).toVar();
    If(laneMask.greaterThan(0), () => {
        // A finer fibrous field frays their edges and thins their cores, so they read as smoke and
        // filaments rather than smooth tubes.
        // (Read from a field squeezed along one axis: an even field's contours close into loops
        // and read as scribbles; squeezed, they run on as long strands.)
        const qLs = turn(qL, 0.5).mul(vec2(0.62, 2.5)).toVar();
        const laneN = fbm(qLs.add(warpA.mul(0.9)).add(60.0), 4).toVar();
        const shred = gnoise(qLs.mul(vec2(4.2, 1.4)).add(warpA.mul(3.0)).add(90.0)).toVar();
        const laneD = laneN.add(shred.sub(0.5).mul(0.035)).sub(0.58).abs().toVar();
        const laneCore = fadeOut(0.018, 0.05, laneD).mul(laneMask).mul(smoothstep(0.2, 0.6, shred).mul(0.5).add(0.5));
        const laneRim = ridgeAt(laneD, 0.055, 0.016).mul(laneMask).mul(shred.mul(0.9).add(0.15));
        col.assign(col.mul(float(1).sub(laneCore.mul(0.8))).add(col.mul(laneRim).mul(0.5)));
    });
    return col;
}

/** The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's. */
export const MOODS = Object.freeze([
    {
        // A grand-design spiral through a window in a Hubble-palette nebula: teal near the light,
        // rose farther out, golden cliffs and pillars.
        id: 'galaxy-window',
        name: 'Galaxy Window',
        palette: HUBBLE,
        // The disc's tilt out of edge-on (pi/2 would be face-on), its roll on screen, the bulge's
        // flattening and the galaxy's size against the default.
        tilt: 0.5,
        roll: -0.26,
        bulge: 0.62,
        scale: 1,
        motes: [[1.0, 0.7, 0.5], [0.55, 0.75, 1.0]],
        nova: [[0.85, 0.92, 1.0], [1.0, 0.3, 0.5]],
        bloom: {
            strength: 0.55, radius: 0.72, threshold: 0.6, breath: 0.4,
        },
        grade: {
            shadows: [0.92, 0.95, 1.12],
            highlights: [1.06, 1.0, 0.94],
            saturation: 1.1,
            contrast: 1.05,
            vignette: 0.4,
            chroma: 0.45,
        },
        exposure: 1.0,
    },
    {
        // Doubly ionised oxygen and hydrogen as emerald and gold: green gas glowing around the
        // light, gold veils farther out, cream fronts on olive dust; the galaxy turned nearly face-on.
        id: 'emerald-veil',
        name: 'Emerald Veil',
        palette: {
            void: [0.001, 0.0035, 0.005],
            hAlpha: [1.0, 0.6, 0.1],
            oiii: [0.05, 0.7, 0.4],
            deep: [0.02, 0.26, 0.24],
            sii: [1.0, 0.4, 0.08],
            front: [1.0, 0.93, 0.7],
            amber: [0.56, 0.33, 0.06],
            maroon: [0.055, 0.04, 0.018],
            steam: [0.6, 0.95, 0.76],
            dust: [0.006, 0.009, 0.006],
            old: [1.0, 0.8, 0.55],
            young: [0.6, 0.8, 1.0],
            hii: [1.0, 0.5, 0.52],
        },
        tilt: 0.95,
        roll: 0.4,
        bulge: 0.86,
        scale: 0.86,
        motes: [[1.0, 0.82, 0.45], [0.5, 1.0, 0.75]],
        nova: [[0.9, 1.0, 0.92], [1.0, 0.45, 0.3]],
        bloom: {
            strength: 0.55, radius: 0.72, threshold: 0.6, breath: 0.5,
        },
        grade: {
            shadows: [0.92, 1.0, 1.03],
            highlights: [1.05, 1.02, 0.92],
            saturation: 1.08,
            contrast: 1.05,
            vignette: 0.42,
        },
        exposure: 1.0,
    },
    {
        // Hydrogen crimson against cold blue oxygen: rose fronts on wine-dark dust, and the
        // galaxy seen nearly edge-on, a thin blade of light.
        id: 'crimson-deep',
        name: 'Crimson Deep',
        palette: {
            void: [0.004, 0.002, 0.009],
            hAlpha: [0.95, 0.05, 0.13],
            oiii: [0.05, 0.4, 0.95],
            deep: [0.02, 0.13, 0.5],
            sii: [1.0, 0.3, 0.34],
            front: [1.0, 0.82, 0.8],
            amber: [0.52, 0.1, 0.08],
            maroon: [0.09, 0.012, 0.025],
            steam: [0.5, 0.62, 1.0],
            dust: [0.01, 0.005, 0.012],
            old: [1.0, 0.74, 0.55],
            young: [0.55, 0.68, 1.0],
            hii: [1.0, 0.36, 0.5],
        },
        // Hydrogen's own mood: its crimson takes more of the gas.
        rose: 1.7,
        tilt: 0.28,
        roll: -0.48,
        bulge: 0.5,
        scale: 1.04,
        motes: [[1.0, 0.45, 0.5], [0.5, 0.65, 1.0]],
        nova: [[0.85, 0.9, 1.0], [1.0, 0.2, 0.35]],
        bloom: {
            strength: 0.55, radius: 0.72, threshold: 0.6, breath: 0.5,
        },
        grade: {
            shadows: [0.94, 0.95, 1.1],
            highlights: [1.06, 0.98, 0.96],
            saturation: 1.08,
            contrast: 1.06,
            vignette: 0.42,
        },
        exposure: 1.0,
    },
    {
        // A dark nebula: the galaxy glows through a lane of rich, cold dust that crosses in front
        // of it, its edges lit from behind; the far gas is faint and smoky, the cliffs sepia.
        id: 'dark-rift',
        name: 'Dark Rift',
        palette: {
            void: [0.002, 0.002, 0.004],
            hAlpha: [0.62, 0.2, 0.2],
            oiii: [0.22, 0.38, 0.58],
            deep: [0.06, 0.1, 0.22],
            sii: [0.9, 0.55, 0.3],
            front: [1.0, 0.86, 0.66],
            amber: [0.48, 0.28, 0.13],
            maroon: [0.06, 0.035, 0.025],
            steam: [0.62, 0.68, 0.78],
            dust: [0.006, 0.005, 0.005],
            old: [1.0, 0.78, 0.55],
            young: [0.6, 0.74, 1.0],
            hii: [1.0, 0.45, 0.55],
        },
        tilt: 0.62,
        roll: 0.14,
        bulge: 0.7,
        scale: 1,
        rift: { angle: -0.38, offset: -0.02 },
        motes: [[1.0, 0.8, 0.6], [0.7, 0.8, 1.0]],
        nova: [[0.9, 0.93, 1.0], [1.0, 0.35, 0.4]],
        bloom: {
            strength: 0.6, radius: 0.75, threshold: 0.55, breath: 0.5,
        },
        grade: {
            shadows: [0.96, 0.95, 1.06], highlights: [1.06, 1.0, 0.92], saturation: 1.0, contrast: 1.08, vignette: 0.45,
        },
        exposure: 1.05,
    },
]);

/**
 * The airs every mood passes through while the practice runs (stage/breath-airs.js): which of the
 * nebula's lights is in season. Every field is a factor on the mood's own constants, so one list
 * serves all four moods; a mood may override a field of an air under `airs: { <air id>: { ... } }`.
 *
 *   teal, deep    the gas's own glow: its lit faces and its shaded ones (colours)
 *   rose, gold    its two accents: how far each spreads and how strongly it burns
 *   gas           how brightly the far gas glows          stars    the deep field behind it
 *   space         the colour of the void between          fronts   the cliffs' burning skins (a colour)
 *   galaxy        the galaxy's own light (a colour)
 *   exposure, bloom, saturation, shadows, highlights   the lens, as factors on the mood's own
 */
export const AIRS = Object.freeze([
    {
        // The mood as its poster shows it.
        id: 'window',
        name: 'Clear Window',
        teal: [1, 1, 1],
        deep: [1, 1, 1],
        rose: 1,
        gold: 1,
        gas: 1,
        stars: 1,
        space: [1, 1, 1],
        fronts: [1, 1, 1],
        galaxy: [1, 1, 1],
        exposure: 1,
        bloom: 1,
        saturation: 1,
        shadows: [1, 1, 1],
        highlights: [1, 1, 1],
    },
    {
        // Hydrogen in season: the rose spreads over the lit faces, the fronts turn rose gold.
        id: 'rose',
        name: 'Rose Hour',
        teal: [0.84, 0.88, 0.94],
        deep: [1.0, 0.95, 0.95],
        rose: 2.8,
        gold: 0.8,
        gas: 1.0,
        stars: 0.95,
        space: [1.1, 0.95, 1.0],
        fronts: [1.06, 0.84, 0.86],
        galaxy: [1.05, 0.97, 0.95],
        exposure: 1,
        bloom: 1.04,
        saturation: 1.02,
        shadows: [1.02, 0.98, 1.0],
        highlights: [1.03, 0.98, 0.98],
    },
    {
        // The gas sinks back and the deep field comes out: more stars, far galaxies, a silver-blue
        // galaxy in a colder, darker sky.
        id: 'deep',
        name: 'Deep Field',
        teal: [0.8, 0.9, 1.1],
        deep: [0.8, 0.9, 1.15],
        rose: 0.6,
        gold: 0.6,
        gas: 0.52,
        stars: 1.75,
        space: [0.8, 0.9, 1.25],
        fronts: [0.86, 0.9, 1.04],
        galaxy: [0.92, 0.98, 1.1],
        exposure: 1,
        bloom: 1.1,
        saturation: 0.97,
        shadows: [0.95, 0.98, 1.06],
        highlights: [0.98, 1.0, 1.03],
    },
    {
        // Sulphur in season: gold spreads through the thick gas, the fronts burn brighter and the
        // galaxy's light warms.
        id: 'gold',
        name: 'Gold Veil',
        teal: [1.0, 1.02, 0.9],
        deep: [0.95, 1.0, 0.95],
        rose: 0.8,
        gold: 2.4,
        gas: 1.08,
        stars: 0.85,
        space: [1.0, 1.0, 0.95],
        fronts: [1.12, 1.02, 0.86],
        galaxy: [1.06, 1.0, 0.9],
        exposure: 0.98,
        bloom: 1.05,
        saturation: 1.0,
        shadows: [1.0, 1.0, 0.98],
        highlights: [1.04, 1.0, 0.94],
    },
]);

/** A mood's own airs: the shared list with the mood's overrides laid over each air. */
const airsFor = (mood) => AIRS.map((entry) => ({ ...entry, ...(mood.airs?.[entry.id] || {}) }));

export function createNebulaWorld({
    u, quality, random, mood = MOODS[0],
}) {
    const { octaves } = quality;
    const pal = paletteOf(mood.palette);
    const airs = createAirs(airsFor(mood), { seconds: 64 });
    const air = airs.u;
    // How much of the far gas a mood gives to its two accents (the airs turn them from there).
    const accents = { rose: mood.rose ?? 1, gold: mood.gold ?? 1 };
    const galaxyFit = GALAXY_SCALE * mood.scale;
    // Phones (Low) and the lightest tier skip the finest touches: the crinkled cliff edge and the
    // lit lumps inside the dust. Everything else is the same artwork.
    const fine = quality.detail > 0.6;
    const galaxyScale = uniform(galaxyFit);

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        const t = u.time;
        const glow = u.breathSoft.mul(0.55).add(0.65).toVar();
        // The galaxy's light reaches out over the clouds as the lungs fill and gathers back as they empty.
        const spread = spreadOf(u).toVar();
        // The walls draw back as the lungs fill.
        const open = u.breathSoft.mul(0.14).add(0.92).toVar();
        const bottom = u.ext.y.negate().sub(u.focus).toVar();
        const top = u.ext.y.sub(u.focus).toVar();
        // Tall screens hang walls from the top and the sides and sink the cliffs; wide ones keep
        // the sky open above the galaxy.
        const tall = smoothstep(1.2, 2.0, u.ext.y).toVar();

        // Composited front to back: each layer is only painted where it can be seen, and the far
        // sky only where the dust in front lets light through.
        const col = vec3(0).toVar();
        const clear = float(1).toVar();
        const behind = (layerColor) => {
            col.addAssign(layerColor.emission.mul(clear));
            clear.mulAssign(float(1).sub(layerColor.absorption));
        };

        // Pillars rising toward the light, nearest of the painted layers (on tall screens out of a
        // bank of cloud; a wide screen has no room for it).
        const qC = layer(p, u, 0.75).toVar();
        // (A wide screen's cliffs stand higher in the frame: its pillars rise higher too, clear of them.)
        const tipL = vec2(u.ext.x.mul(-0.62), mix(float(-0.42), float(-0.72), tall).mul(open)).toVar();
        const tipR = vec2(u.ext.x.mul(0.7), mix(float(-0.54), float(-0.86), tall).mul(open)).toVar();
        const tipM = vec2(u.ext.x.mul(-0.36), mix(float(-0.62), float(-1.0), tall).mul(open)).toVar();
        // On tall screens two more hang from the top wall, reaching down toward the galaxy.
        const tipH = vec2(u.ext.x.mul(0.42), float(0.78).mul(open)).toVar();
        const tipH2 = vec2(u.ext.x.mul(-0.2), float(1.02).mul(open)).toVar();
        // Bulges and kinks along each column, so no pillar is a tube.
        const lumpsC = gnoise(vec2(qC.y.mul(3.2), qC.x.mul(1.5).add(4.0))).sub(0.5).mul(0.11).toVar();
        const shapeC = (q) => {
            const rising = smax(smax(
                pillar(q, vec2(tipL.x.mul(1.34), bottom.sub(0.4)), tipL, 0.23, 0.05, 0.075),
                pillar(q, vec2(tipR.x.mul(1.2), bottom.sub(0.4)), tipR, 0.27, 0.06),
                0.06,
            ), pillar(q, vec2(tipM.x.mul(1.1), bottom.sub(0.4)), tipM, 0.14, 0.036), 0.06);
            // A wide screen has no room above the galaxy: there the hanging pair is gone entirely. With
            // `tall` at 0 its term is exactly -1 (the pair times 0, minus 1), so only tall screens build it.
            const hangs = float(-1).toVar();
            If(tall.greaterThan(0), () => {
                const hanging = smax(
                    pillar(q, vec2(tipH.x.mul(1.25), top.add(0.4)), tipH, 0.26, 0.06, -0.05),
                    pillar(q, vec2(tipH2.x.mul(1.4), top.add(0.4)), tipH2, 0.2, 0.05),
                    0.06,
                );
                hangs.assign(hanging.mul(tall).sub(float(1).sub(tall)));
            });
            const columns = smax(rising, hangs, 0.06);
            // The bank they rise from rolls (the lump noise again) and stays below the frame: its lit
            // rim along the bottom edge closed the columns into a box on tall screens.
            const floor = bottom.sub(0.1).add(lumpsC.mul(2.5)).sub(q.y).mul(1.5);
            return smax(columns.add(lumpsC), floor, 0.1);
        };
        const nearC = shapeC(qC).toVar();
        // (A young star stands just off the tall pillar's head, and lights its edge.)
        const starC = embedded(qC, tipL.add(vec2(0.06, 0.05)), u, { reach: 60 });
        const starC2 = embedded(qC, tipR.add(vec2(-0.02, -0.05)), u, { reach: 90, core: 1.6 });
        col.addAssign(vec3(0.8, 0.9, 1.0).mul(starC.glow.add(starC2.glow.mul(0.6))).mul(glow));
        behind(paintWhere(nearC.greaterThan(-0.2), () => {
            const outC = qC.div(length(qC).max(0.001)).toVar();
            const warpC = vec2(gnoise(qC.mul(2.0).add(vec2(8.1, t.mul(0.01)))), gnoise(qC.mul(2.0).add(vec2(2.6, 6.4))))
                .sub(0.5).toVar();
            const densityC = (q, shape, detail) => {
                const crinkle = fbm(q.mul(vec2(6.0, 3.6)).add(warpC.mul(0.8)).add(vec2(19.0, 3.0)), detail);
                return shape.mul(4.5).add(crinkle.sub(0.5).mul(1.1)).add(0.62);
            };
            const toward = qC.sub(outC.mul(0.04)).toVar();
            const stream = gnoise3(vec3(outC.mul(14.0), length(qC).mul(3.0).sub(u.breathInt.mul(0.06))));
            const bumpAtC = (q) => gnoise(q.mul(14.0).add(warpC.mul(2.0)).add(7.7));
            const bumpC = bumpAtC(qC).toVar();
            return cloudBank({
                density: densityC(qC, nearC, octaves + 1),
                low: densityC(qC, nearC, 2),
                toward: densityC(toward, shapeC(toward), 2),
                light: keyLight(qC, spread).mul(0.85).add(starC.light.mul(0.85)).add(starC2.light.mul(0.6)),
                glow,
                streaks: smoothstep(0.3, 0.8, stream),
                detail: smoothstep(0.3, 0.8, bumpC).mul(0.8),
                shade: fine ? bumpC.sub(bumpAtC(qC.sub(outC.mul(0.01)))).mul(4).add(0.5).saturate() : float(0.5),
                hazeTint: pal.hAlpha,
                pal,
                fronts: air.fronts,
                rim: 2.0,
                line: 0.2,
                steam: 0.35,
                haze: 0.12,
                body: 0.4,
            });
        }));

        // The main walls: cliffs along the floor (and on tall screens walls from the top and the
        // sides). The ramps are capped, so the deep dust breaks into holes and banks behind banks.
        const qB = layer(p, u, 0.42).toVar();
        const linesB = vec3(
            mix(u.ext.x.mul(1.3), 1.02, tall),
            mix(top.add(0.45), 1.2, tall),
            mix(float(0.6), float(1.12), tall),
        ).mul(open).toVar();
        // The floor line rolls (a promontory here, a notch there, moved by the visit's seed), so
        // the cliffs are a skyline and never one even row of the same billow.
        const rollB = (q) => gnoise(vec2(q.x.mul(0.62).add(u.seed.mul(5.0)).add(1.4), 3.3)).sub(0.5).mul(0.5)
            .add(gnoise(vec2(q.x.mul(1.7).add(8.2), 6.1)).sub(0.5).mul(0.16));
        const rampB = (q) => wallRamp(vec2(q.x, q.y.sub(rollB(q))), linesB, vec3(0.8, 0.7, 1.0)).min(0.5);
        const wallB = rampB(qB).toVar();
        const starB = embedded(qB, vec2(u.ext.x.mul(-0.55), linesB.z.negate().sub(0.06)), u, { reach: 70 });
        const starB2 = embedded(qB, vec2(u.ext.x.mul(0.5), linesB.z.negate().sub(0.16)), u, { reach: 70 });
        col.addAssign(vec3(0.78, 0.88, 1.0).mul(starB.glow.add(starB2.glow)).mul(glow).mul(clear));
        // Far above its walls the bank is clear gas whose glow has faded out: skip it there.
        behind(paintWhere(wallB.greaterThan(-0.75), () => {
            const outB = qB.div(length(qB).max(0.001)).toVar();
            const warpB = vec2(gnoise(qB.mul(0.9).add(vec2(0, t.mul(0.012)))), gnoise(qB.mul(0.9).add(vec2(4.3, 1.9))))
                .sub(0.5).toVar();
            const densityB = (q, ramp, detail) => fbm(q.mul(vec2(1.7, 1.25)).add(warpB.mul(0.9)), detail).add(ramp);
            // A fine warp crinkles the full-detail edge only; the coarse field that is lit stays smooth.
            const crinkle = fine
                ? vec2(gnoise(qB.mul(7.0).add(11.0)), gnoise(qB.mul(7.0).add(23.0))).sub(0.5).mul(0.06)
                : vec2(0);
            const toward = qB.sub(outB.mul(0.05)).toVar();
            // Steam streams along rays from the light (3D noise on the ray's direction: no seam).
            const stream = gnoise3(vec3(outB.mul(9.0), length(qB).mul(2.2).sub(u.breathInt.mul(0.05))));
            // Fine lumps, sampled again a step toward the light: lit tops, shadowed undersides.
            const bumpAt = (q) => gnoise(q.mul(12.0).add(warpB.mul(3.0))).mul(0.62)
                .add(gnoise(q.mul(27.0).add(3.1)).mul(0.38));
            const detail = bumpAt(qB).toVar();
            const shade = fine ? detail.sub(bumpAt(qB.sub(outB.mul(0.012)))).mul(4).add(0.5).saturate() : float(0.5);
            return cloudBank({
                density: densityB(qB.add(crinkle), wallB, octaves + 1),
                low: densityB(qB, wallB, 3),
                toward: densityB(toward, rampB(toward), 3),
                light: keyLight(qB, spread).add(starB.light.mul(0.24)).add(starB2.light.mul(0.24)),
                soft: 0.7,
                shade,
                glow,
                streaks: smoothstep(0.35, 0.8, stream),
                detail: smoothstep(0.22, 0.78, detail),
                // Ionised gas glows teal near the light and rose farther out.
                hazeTint: mix(pal.oiii, pal.deep, smoothstep(0.5, 1.3, length(qB))),
                pal,
                fronts: air.fronts,
            });
        }));

        // Everything farther: the deep stars, the glowing gas and the dark lanes across it, faded in
        // smoothly where the dust in front starts to let light through.
        const seen = smoothstep(0.03, 0.08, clear).toVar();
        const far = vec3(0).toVar();
        If(seen.greaterThan(0), () => {
            far.assign(farSky(p, u, {
                glow, spread, top, octaves, pal, air, accents,
            }));
        });
        col.addAssign(far.mul(clear).mul(seen));

        // A distant nova, now and then: a faint star brightens over a few seconds, holds, and fades
        // slowly from blue-white to hydrogen red while a faint shell of light swells round it.
        // Small, behind the dust (hidden where a wall stands in front), never a flash.
        const nova = eventWindow(u.time, float(46), float(16), float(0.8), u.seed.mul(41.3).add(1.9)).toVar();
        If(nova.x.mul(u.life).greaterThan(0.002), () => {
            const pick = nova.z;
            const qN = layer(p, u, 0.3).toVar();
            const side = step(0.5, hash21(vec2(pick, 2.2))).mul(2).sub(1);
            // Beside the galaxy, in the window every screen keeps clear of walls.
            const at = vec2(
                side.mul(mix(float(0.3), float(0.85), hash21(vec2(pick, 4.4)))).mul(u.ext.x),
                mix(float(0.28), float(0.66), hash21(vec2(pick, 6.6))),
            );
            const d = turn(qN.sub(at), 0.26).toVar();
            const d2 = dot(d, d).toVar();
            const pxx = u.px.mul(u.px).toVar();
            const core = exp(d2.div(pxx.mul(3.2)).negate()).mul(5);
            const halo = float(1).div(d2.mul(1200).add(1)).mul(0.45);
            const spikeAt = (along, across) => exp(across.mul(across).div(pxx.mul(1.2)).negate())
                .mul(float(0.004).div(along.abs().add(0.004))).mul(fadeOut(0.0, 0.07, along.abs()));
            const spikes = spikeAt(d.x, d.y).add(spikeAt(d.y, d.x)).mul(2.2);
            // The light echo: a faint ring of lit gas swelling outward in the fading colour.
            const shellAt = d2.sqrt().sub(nova.y.mul(0.09).add(0.015)).div(nova.y.mul(0.02).add(0.008));
            const shell = exp(shellAt.mul(shellAt).negate()).mul(smoothstep(0.05, 0.3, nova.y)).mul(0.16);
            const late = vec3(...mood.nova[1]);
            const tint = mix(vec3(...mood.nova[0]), late, smoothstep(0.3, 0.9, nova.y));
            col.addAssign(tint.mul(core.add(halo).add(spikes)).add(late.mul(shell)).mul(nova.x.mul(u.life)).mul(clear));
        });

        // The galaxy's bulge and core, behind the disc (its near-side lanes cross in front).
        const g = turn(layer(p, u, 1).div(galaxyScale), -mood.roll).toVar();
        const b2 = dot(vec2(g.x, g.y.div(mood.bulge)), vec2(g.x, g.y.div(mood.bulge))).toVar();
        // (Held full, the heart of the galaxy glows a little steadier.)
        const coreGlow = u.breathSoft.mul(0.6).add(0.7).add(u.hold.mul(u.breathSoft).mul(0.06));
        col.addAssign(pal.old.mul(air.galaxy).mul(exp(b2.mul(-140)).mul(0.36).add(exp(b2.mul(-22)).mul(0.1))
            .add(float(1).div(b2.mul(60).add(1)).mul(0.045)))
            .mul(coreGlow));
        col.addAssign(vec3(1.0, 0.93, 0.82).mul(exp(b2.mul(-2600)).mul(3.2)).mul(coreGlow));
        return col;
    })();

    // The nearest dust and the brightest stars, drawn over the galaxy.
    const foreground = Fn(() => {
        const p = backdropPoint(u).toVar();
        const t = u.time;
        const glow = u.breathSoft.mul(0.55).add(0.65).toVar();
        const spread = spreadOf(u).toVar();
        const open = u.breathSoft.mul(0.14).add(0.92).toVar();
        const bottom = u.ext.y.negate().sub(u.focus).toVar();
        const qD = layer(p, u, 1.5).toVar();
        // Dense only where it is both low and to the side: the two bottom corners.
        const corner = (q) => smin(
            q.x.abs().sub(u.ext.x.mul(0.72).mul(open)).mul(2.0),
            bottom.add(0.5).sub(q.y).mul(2.2),
            0.2,
        ).min(0.5);
        const cornerD = corner(qD).toVar();
        const near = paintWhere(cornerD.greaterThan(-0.55), () => {
            const outD = qD.div(length(qD).max(0.001)).toVar();
            const warpD = vec2(gnoise(qD.mul(1.1).add(vec2(3.3, t.mul(0.01)))), gnoise(qD.mul(1.1).add(vec2(9.6, 0.4))))
                .sub(0.5).toVar();
            const densityD = (q, ramp, detail) => fbm(q.mul(vec2(2.4, 1.8)).add(warpD).add(vec2(41.0, 17.0)), detail)
                .add(ramp);
            const toward = qD.sub(outD.mul(0.05)).toVar();
            return cloudBank({
                density: densityD(qD, cornerD, Math.max(3, octaves - 1)),
                low: densityD(qD, cornerD, 2),
                toward: densityD(toward, corner(toward), 2),
                light: keyLight(qD, spread).mul(0.55),
                glow,
                streaks: float(0.5),
                detail: float(0.3),
                hazeTint: pal.hAlpha,
                pal,
                fronts: air.fronts,
                skyLight: 0.02,
                rim: 0.45,
                line: 0.5,
                opacity: 0.98,
                steam: 0.1,
                haze: 0.05,
                body: 0.05,
                soft: 2.2,
            });
        });
        // The nearest stars, in front of the galaxy: under the breathing camera they slide fastest.
        const stars = starField(layer(p, u, 1.8).add(vec2(31.3, 17.9)), u, { density: 0.12, depths: 1, seed: 8 })
            .mul(0.9).toVar();
        NEAR_STARS.forEach((star) => stars.addAssign(nearStar(p, u, star)));
        // Now and then a meteor: a thin glint crossing high in the frame.
        stars.addAssign(shootingStar(p, u, {
            period: 37, duration: 1.4, chance: 0.5, salt: 3.7, area: [-1.3, 0.25, 1.3, 0.8], travel: 0.6, gain: 0.8,
        }));
        if (!mood.rift) return vec4(near.emission.add(stars.mul(glow)), near.absorption);
        // A lane of cold dust crossing in front of the galaxy: dense filaments that swallow its
        // light, a translucent fringe, and edges lit from behind by the galaxy and the gas.
        const qR = turn(layer(p, u, 1.25), mood.rift.angle).toVar();
        const bend = fbm(vec2(qR.x.mul(0.8), 4.2).add(u.seed.mul(6.0)), 3).sub(0.5).mul(0.6);
        const off = qR.y.sub(mood.rift.offset).sub(bend).abs().toVar();
        const width = gnoise(vec2(qR.x.mul(1.6).add(u.seed.mul(3.0)), 8.8)).mul(0.14).add(0.08).toVar();
        const lane = paintWhere(off.lessThan(width.mul(1.3)), () => {
            const fibres = fbm(qR.mul(vec2(1.8, 6.5)).add(vec2(13.0, 2.0)).add(vec2(t.mul(0.004), 0)), 4).toVar();
            const grain = gnoise(qR.mul(vec2(5.0, 17.0)).add(vec2(3.3, 7.1)));
            const body = fadeOut(width.mul(0.1), width.mul(1.2), off).toVar();
            const density = smoothstep(0.55, 0.95, fibres.add(body.mul(0.3)).add(grain.mul(0.2)))
                .mul(smoothstep(0.0, 0.6, body))
                .toVar();
            const lit = keyLight(layer(p, u, 1), spread).mul(glow);
            // Thin dust lets the light behind it through as a silver edge; dense dust swallows it.
            const rim = density.mul(float(1).sub(density)).mul(4).mul(fibres.mul(0.8).add(0.3));
            return {
                emission: pal.front.mul(rim.mul(lit).mul(0.13)).add(pal.amber.mul(density.mul(lit).mul(0.01))),
                absorption: density.mul(0.9),
            };
        });
        // Composited behind the nearest dust: the corner banks stand in front of the lane.
        const clearNear = float(1).sub(near.absorption);
        return vec4(
            near.emission.add(lane.emission.mul(clearNear)).add(stars.mul(glow)),
            float(1).sub(clearNear.mul(float(1).sub(lane.absorption))),
        );
    })();

    const overlayMaterial = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
    });
    overlayMaterial.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    overlayMaterial.outputNode = foreground;
    const overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMaterial);
    overlay.frustumCulled = false;
    overlay.renderOrder = 10;

    // Disc-local frame: tilt the disc out of edge-on, then roll it on screen (order ZXY), so the
    // oval's long axis is the roll.
    const galaxy = new THREE.Group();
    galaxy.rotation.order = 'ZXY';
    galaxy.rotation.set(mood.tilt, 0, mood.roll);
    galaxy.add(createDisc(u, pal, air));
    galaxy.add(createStars(u, Math.max(1500, Math.round(STARS * quality.motes)), random, pal, air));

    // The lens as the airs turn it: filled in place every frame.
    const look = {
        exposure: mood.exposure,
        bloom: mood.bloom.strength,
        saturation: mood.grade.saturation,
        shadows: [...mood.grade.shadows],
        highlights: [...mood.grade.highlights],
    };
    return {
        backdrop,
        objects: [galaxy, overlay],
        // Dust drifting through the nebula between us and the galaxy, some of it close to the lens.
        motes: {
            motion: 'drift',
            count: 90,
            size: 0.014,
            speed: 0.5,
            band: [-2.3, 1.9],
            depth: 1.6,
            bokeh: 0.28,
            colorA: mood.motes[0],
            colorB: mood.motes[1],
            gain: 0.8,
        },
        bloom: { ...mood.bloom },
        grade: { ...mood.grade },
        camera: { dolly: 0.05, drift: [0.045, 0.022], period: 72 },
        exposure: mood.exposure,
        update(frame) {
            // The airs turn by the practice's own clock, and the lens turns with them.
            airs.update(frame.air, frame.seed);
            const { now } = airs;
            look.exposure = mood.exposure * now.exposure;
            look.bloom = mood.bloom.strength * now.bloom;
            look.saturation = mood.grade.saturation * now.saturation;
            for (let i = 0; i < 3; i++) {
                look.shadows[i] = mood.grade.shadows[i] * now.shadows[i];
                look.highlights[i] = mood.grade.highlights[i] * now.highlights[i];
            }
            frame.tune?.(look);
            // Wide screens cap the galaxy; tall ones fit its long axis to the screen's width.
            const scale = Math.min(galaxyFit, (frame.ext?.x ?? 1.78) * mood.scale);
            galaxy.scale.setScalar(scale);
            galaxyScale.value = scale;
        },
    };
}
