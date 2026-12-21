/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Zen Garden — a moonlit karesansui, seen from the temple veranda on an autumn night.
 *
 * The breath's guide is a ring of light on the raked sand round the main stone. Inhale: it travels
 * out across the furrows as a wide soft glow with a fine thread at its heart, trailing light on the
 * sand it has crossed, and the sand it encloses lies brighter, so the lit garden grows. Full: it
 * rests wide, and light wells round it from the far side of the stone to the near side; when the
 * two arms meet, the hold is over. Exhale: it comes home, its trail now outside it. Empty: it rests
 * against the main stone's moss and wells round again. Its two resting places stay faintly marked,
 * so the way still to go shows. The whole garden breathes with it: the key light and the lantern's
 * flame swell on the in-breath and sink on the out-breath, the ring glows up into the low mist, and
 * on a narrow screen the ring is drawn in sideways so all of it stays in the frame.
 *
 * The garden is a small ray-traced scene on the backdrop quad rather than a flat painting: a virtual
 * camera seated on the veranda (its eye height and lens shift chosen so the main stone always lands
 * on the hero point) sends one ray per pixel to the sand, the stones, the low back wall and the
 * borrowed scenery beyond it. Perspective, foreshortening and the breathing camera's parallax all
 * come from that one ray, so every layer agrees with every other.
 *
 * The sand is raked: rings hug each stone's moss island, and the rake's last ring is a groove that
 * the long straight furrows run into. The furrow relief has an analytic normal (the derivative of
 * the rake's phase), so the low moon — behind the garden and to the right — silvers one side of every
 * crest and leaves the grooves in soft blue shade. The stones are sphere-traced: ellipsoids split by
 * fracture planes and weathered by noise, with ledges, cracks, lichen, moss and a damp top; they
 * cast soft moon shadows and darken the sand at their feet. Thin mist lies over the furrows and
 * thickens with distance.
 *
 * The back of the garden, far to near: a starry sky and two borrowed ridges; a grove of rounded
 * crowns and cedars standing in mist; two old cloud-pruned pines whose pads are silvered from
 * behind (the one toward the light lays its crown's shadow across the far sand); clipped shrubs; and
 * the wall, bays of plaster between cedar posts on a stone footing under a cap of round tiles.
 *
 * Warm against the silver-blue: a stone lantern stands out in the garden on a moss island of its
 * own. It is drawn as a turned and six-sided solid (plinth, post, platform, fire box, curling eaves,
 * jewel), its paper windows lit from within; it throws a pool of warm light that rakes the furrows
 * round it, and a long shadow. A Japanese maple reaches over the top-right corner, close to the lens
 * and out of focus, its seven-lobed leaves glowing with the moon behind them; a few fall gently past
 * the lens, and some lie on the sand. Thin cloud shade wanders over the garden, the mist drifts along
 * the breeze, sand grains twinkle.
 *
 * Moods (zen-moods.js): the autumn moon (the poster), a snowy dawn (snow on the stones, the moss,
 * the wall, the pines and the lantern, a bare branch, flakes falling, a low pink sun), a spring dusk
 * (cherry blossom on the branch and in the grove, petals falling and lying, the afterglow), and a
 * morning rain (grey light, wet sand and stones, thick mist, fine rain, green leaves). Every mood
 * turns through five airs while the practice runs: clear; bright (the light higher and round to the
 * other side, crisp shadows, more stars); veiled (thin cloud over the light, the lantern carrying
 * more); mist (the ground mist deep and glowing); low (the light sunk to gold, long shadows). The
 * light's own direction turns with them, so the shadows of the stones, the lantern and the pine
 * swing and lengthen over minutes. Now and then: a meteor over the ridges at night, a bird crossing
 * a bright sky, a single leaf or petal spiralling down past the lens, a bank of mist drifting across
 * the garden; each keeps to the visit's own timetable (u.seed) and rests under reduced motion.
 *
 * The layout (where everything stands, and the table the shader's loops read) is in zen-layout.js.
 */
import { Vector3 } from 'three/webgpu';
import {
    Break, Fn, If, Loop, clamp, dot, exp, float, length, max, min, mix, normalize, select, sin, smoothstep, sqrt, step,
    uniform, vec2, vec3, vec4,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, gnoise, gnoise3, hash21, hash22, layer, shootingStar, starfield, turn,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import {
    BORDER_Z, BOUNDS, CAP_H, GRAIN, GROOVE, GROUPS, GROVE_Z, HEDGE_Z, HERO_Y, HERO_Z, LAMP_POOL, LANTERN,
    LANTERN_ISLE, MAPLE, MAPLE_K, PINES, PINE_SHADE_FROM, PINE_Z, RAKE, RAKE_K, RELIEF, RING_FIT, RING_FULL,
    RING_GLOW, RING_POOL, RING_REST, RING_THREAD, RING_TRAIL, RING_ZONE, ROCKS, SPIRE, TAU, WALL_H, WALL_Z,
    createTables, unit,
} from './zen-layout.js';
import { AIRS, MOODS } from './zen-moods.js';

export { MOODS };

/** Light thrown back at the stones by the moonlit sand in front of them. */
const BOUNCE = vec3(...unit([0.15, -0.05, -1]));

/** A Japanese maple's leaf has this many lobes. */
const MOMIJI = 7;
/** Its outline's radius by heading from the tip: `lobe` is 1 on a lobe's axis and 0 in the cut between two. */
const momiji = (lobe, angle) => lobe.max(1e-4).pow(0.85).mul(0.78).add(0.2)
    .mul(angle.cos().mul(0.3).add(0.7));

/** A world vector in a rock's own frame: undo its yaw (about y), then its lean (about z). */
function intoRock(v, rock) {
    const x1 = v.x.mul(rock.cy).sub(v.z.mul(rock.sy));
    const z1 = v.x.mul(rock.sy).add(v.z.mul(rock.cy));
    return vec3(x1.mul(rock.cl).add(v.y.mul(rock.sl)), v.y.mul(rock.cl).sub(x1.mul(rock.sl)), z1);
}

/** A point's centre on the ground: groups close in toward the middle on narrow screens. */
const placed = (c, home, spread) => vec3(float(c[0]).add(spread.sub(1).mul(home)), c[1], c[2]);

/**
 * Distance (m) from a ground point to an elliptical island's edge, and its unit gradient, as
 * vec3(d, grad). The first-order ellipse distance: exact for a circle, gently elliptical rings
 * farther out. A real shader function (the rake, the ring, the mist and the stones all ask it);
 * the island comes in as shape = (centre x, z, radii) and its turn as (cos, sin).
 */
const islandFn = /* @__PURE__ */ Fn(([x, z, shape, turnCS, spread]) => {
    const dx = x.sub(spread.mul(shape.x)).toVar();
    const dz = z.sub(shape.y).toVar();
    const qx = dx.mul(turnCS.x).sub(dz.mul(turnCS.y)).toVar();
    const qz = dx.mul(turnCS.y).add(dz.mul(turnCS.x)).toVar();
    const k = vec2(qx.div(shape.z), qz.div(shape.w)).length().toVar();
    const gx = qx.div(shape.z.mul(shape.z)).toVar();
    const gz = qz.div(shape.w.mul(shape.w)).toVar();
    const glen = vec2(gx, gz).length().max(1e-4).toVar();
    const ux = gx.div(glen).toVar();
    const uz = gz.div(glen).toVar();
    const grad = vec2(ux.mul(turnCS.x).add(uz.mul(turnCS.y)), uz.mul(turnCS.x).sub(ux.mul(turnCS.y)));
    return vec3(k.sub(1).mul(k).div(glen), grad);
}).setLayout({
    name: 'zen_island',
    type: 'vec3',
    inputs: [
        { name: 'x', type: 'float' }, { name: 'z', type: 'float' }, { name: 'shape', type: 'vec4' },
        { name: 'turnCS', type: 'vec2' }, { name: 'spread', type: 'float' },
    ],
});

/** One island's { d, grad } at a ground point. */
function islandField(x, z, island, spread) {
    const shape = vec4(island.c[0], island.c[1], island.r[0], island.r[1]);
    const field = islandFn(x, z, shape, vec2(Math.cos(island.yaw), Math.sin(island.yaw)), spread).toVar();
    return { d: field.x, grad: field.yz };
}

/** Polynomial smooth union of two distance fields; its gradient is exactly the blend of theirs. */
function smoothUnion(a, b, k) {
    const h = b.d.sub(a.d).div(k).mul(0.5).add(0.5)
        .saturate()
        .toVar();
    return {
        d: mix(b.d, a.d, h).sub(h.mul(float(1).sub(h)).mul(k)).toVar(),
        grad: mix(b.grad, a.grad, h).toVar(),
    };
}

/** The rake's furrow profile: broad rounded crests at phase 0, narrower grooves at phase pi. */
const profile = (phase) => phase.cos().sub(phase.mul(2).cos().mul(0.22));
const profileSlope = (phase) => phase.mul(2).sin().mul(0.44).sub(phase.sin());

/**
 * x^n for a small integer n, by repeated squaring of shader variables (pow() of a value that may
 * touch zero is undefined, and a chain of n products of one expression would repeat it n times).
 */
const power = (x, n) => {
    let base = x.toVar();
    let result = null;
    for (let k = n; k > 0; k >>= 1) {
        if (k & 1) result = result ? result.mul(base) : base;
        if (k > 1) base = base.mul(base).toVar();
    }
    return result;
};

/** The weathering noise moves a stone's surface by at most this much (m). */
const WEATHER = 0.15;
/**
 * A stone group's signed distance (m): each stone an ellipsoid cut by its fracture planes, the union
 * weathered by noise. One real shader function per group (setLayout): the march, the normal, the
 * occlusion and the shadow all call it, and a ray only ever asks the group whose bound it crosses,
 * so a step costs two stones, not six. Far from every surface the weathering is not read at all: the
 * distance returned there is a safe lower bound (the noise never reaches WEATHER * 0.62). Pure: the
 * screen's spread comes in as a parameter.
 */
const stoneFields = GROUPS.map((group, g) => Fn(([at, spread]) => {
    let field = null;
    ROCKS.filter((rock) => rock.group === g).forEach((rock) => {
        const q = intoRock(at.sub(placed(rock.c, rock.home, spread)), rock).toVar();
        const k0 = q.div(vec3(...rock.r)).length();
        const k1 = q.div(vec3(...rock.r.map((r) => r * r))).length().max(1e-5);
        let d = k0.mul(k0.sub(1)).div(k1);
        rock.cuts.forEach(([n, h]) => {
            d = max(d, dot(q, vec3(...n)).sub(h));
        });
        field = field ? min(field, d) : d;
    });
    const raw = field.toVar();
    const d = raw.sub(WEATHER * 0.65).toVar();
    If(raw.lessThan(0.24), () => {
        d.assign(raw.sub(gnoise3(at.mul(2.3)).sub(0.5).mul(WEATHER)));
    });
    return d;
}).setLayout({
    name: `zen_stoneField${g}`,
    type: 'float',
    inputs: [{ name: 'at', type: 'vec3' }, { name: 'spread', type: 'float' }],
}));
/** The groups from the nearest to the farthest: a nearer stone hides a farther one. */
const NEAR_FIRST = GROUPS.map((group, g) => g).sort((a, b) => GROUPS[a].island.c[1] - GROUPS[b].island.c[1]);

/**
 * Finer weathering that only bends the light: pits, grit and the stone's strata. (The strata are a
 * continuous wave: a wrapped ramp would put a seam in the normal.)
 */
const grit = /* @__PURE__ */ Fn(([at]) => gnoise3(at.mul(5.2).add(3.1)).sub(0.5).mul(0.06)
    .add(gnoise3(at.mul(13.7).add(7.7)).sub(0.5).mul(0.022))
    .add(at.y.mul(21).add(at.x.mul(3.7)).add(gnoise3(at.mul(2.2)).mul(5)).sin()
        .mul(0.004))).setLayout({ name: 'zen_grit', type: 'float', inputs: [{ name: 'at', type: 'vec3' }] });

/** intoRock with the rock's turn read from shader data: (cos yaw, sin yaw, cos lean, sin lean). */
function intoRockBy(v, turnCS) {
    const x1 = v.x.mul(turnCS.x).sub(v.z.mul(turnCS.y)).toVar();
    const z1 = v.x.mul(turnCS.y).add(v.z.mul(turnCS.x));
    return vec3(x1.mul(turnCS.z).add(v.y.mul(turnCS.w)), v.y.mul(turnCS.z).sub(x1.mul(turnCS.w)), z1);
}

/**
 * The breath ring's own distance from the main stone's moss (m). On a wide screen it is the island's
 * distance itself, so the ring runs along the raked rings. On a narrower screen the light is drawn in
 * sideways by `squeeze` (how many metres of the island's distance one metre of ring covers at its
 * flanks), so the whole ring stays in the frame at full lungs and takes its travel in depth instead.
 */
const ringDistance = (isle, squeeze) => isle.d.mul(sqrt(isle.grad.x.mul(isle.grad.x)
    .mul(squeeze.mul(squeeze).sub(1)).add(1)));

/**
 * Low mist and night air between the eye and a point `t` along the ray, `height` above the sand:
 * the mist lies low, rolls along the breeze, scatters the key light (more toward it), and carries the
 * breath ring's light and the lantern's warmth. A real shader function (the sand, the wall, the
 * lantern and the stones all call it), so everything comes in packed and it reads no uniform itself:
 * eyeR = (eye, |dir|), dirD = (dir, -dir.y), scene = (toMoon, drift, time, ring distance),
 * lampF = (lamp, flame), ringP = (screen spread, ring squeeze), key and fill the light of this air,
 * hazeC the far air's colour, mistP = (the mist's depth in metres, its density, the far haze's density).
 */
const veilCache = new Map();
function makeVeil(look) {
    if (veilCache.has(look.id)) return veilCache.get(look.id);
    const RING_LIGHT = vec3(...look.ring);
    const WARM = vec3(...look.warm);
    const veilFn = Fn(([colour, t, height, ringGlow, eyeR, dirD, scene, lampF, ringP, key, fill, hazeC, mistP]) => {
        const dt = mistP.x.sub(height).max(0).div(dirD.w)
            .min(t)
            .toVar();
        const forward = exp(scene.x.sub(1).mul(2.4)).toVar();
        // Above the mist the ray crosses none of it: dt is 0, the mist's weight 1 - exp(0) is exactly 0
        // and the colour passes through.
        const c = colour.toVar();
        If(dt.greaterThan(0), () => {
            const mid = eyeR.xyz.add(dirD.xyz.mul(t.sub(dt.mul(0.5)))).toVar();
            // Wisps drawn out along the breeze (x), drifting and slowly changing their shape.
            const dens = fbm(vec2(mid.x.mul(0.22).add(scene.y), mid.z.mul(0.5).add(scene.z.mul(0.013))), 3);
            const thick = smoothstep(0.38, 0.66, dens).mul(0.9).add(0.1);
            const mist = float(1).sub(exp(dt.mul(eyeR.w).mul(thick).mul(mistP.y).negate()));
            // The mist carries light: the breath ring glowing up into it, the lantern's warmth near it.
            const gap = ringDistance(islandField(mid.x, mid.z, GROUPS[0].island, ringP.x), ringP.y).sub(scene.w)
                .toVar();
            const toLamp = lampF.xyz.sub(mid).toVar();
            const mistColor = key.mul(forward.mul(0.15).add(0.075)).add(fill.mul(0.3))
                .add(RING_LIGHT.mul(exp(gap.mul(gap).mul(-5))).mul(ringGlow.mul(0.2)))
                .add(WARM.mul(lampF.w).mul(float(0.16).div(dot(toLamp, toLamp).mul(0.7).add(1))));
            c.assign(mix(colour, mistColor, mist));
        });
        const air = float(1).sub(exp(t.mul(eyeR.w).mul(mistP.z).negate()));
        return mix(c, hazeC.add(key.mul(forward).mul(0.025)), air);
    }).setLayout({
        name: `zen_veil_${look.id.replace(/-/g, '_')}`,
        type: 'vec3',
        inputs: [
            { name: 'colour', type: 'vec3' }, { name: 't', type: 'float' }, { name: 'height', type: 'float' },
            { name: 'ringGlow', type: 'float' }, { name: 'eyeR', type: 'vec4' }, { name: 'dirD', type: 'vec4' },
            { name: 'scene', type: 'vec4' }, { name: 'lampF', type: 'vec4' }, { name: 'ringP', type: 'vec2' },
            { name: 'key', type: 'vec3' }, { name: 'fill', type: 'vec3' }, { name: 'hazeC', type: 'vec3' },
            { name: 'mistP', type: 'vec3' },
        ],
    });
    veilCache.set(look.id, veilFn);
    return veilFn;
}

export function createZenWorld({ u, quality, mood }) {
    const { octaves } = quality;
    const look = MOODS.find((entry) => entry.id === mood?.id) ?? MOODS[0];
    // The airs turn the mood's light and weather while the practice runs (see AIRS).
    const airs = createAirs(AIRS, { seconds: 64 });
    const air = airs.u;
    const MOON_DIR = unit(look.lightDir);
    /** The key light's direction: the mood's own, turned by the air (written in update). */
    const MOON = uniform(new Vector3(...MOON_DIR));
    /**
     * The breath as this garden follows it (written in update): `paced` carries the ring, with the
     * stage's own little lag; `swell` is the garden's light (the key light, the lantern's flame),
     * which follows a little behind the ring. Both start where the breath is, so a garden shown in
     * the middle of a breath stands right at once instead of sweeping there.
     */
    const paced = uniform(0);
    const swell = uniform(0);
    /** Light thrown back off the pale ground: a little warmer than the light itself. */
    const SANDLIGHT = vec3(...look.sandlight);
    const SAND = vec3(...look.sand);
    const MOSS = vec3(...look.moss);
    const ROCK = vec3(...look.rock);
    const LICHEN = vec3(...look.lichen);
    const PLASTER = vec3(...look.plaster);
    const TILE = vec3(...look.tile);
    const HEDGE = vec3(...look.hedge);
    const RIDGE = vec3(...look.ridge);
    const RING_LIGHT = vec3(...look.ring);
    const WARM = vec3(...look.warm);
    const MAPLE_LEAF = vec3(...look.leaf);
    /** Snow's own colour: it takes the key light and the sky's fill like the sand does. */
    const SNOW = vec3(0.88, 0.9, 0.95);
    const { snow } = look;
    /** The ring's light is added to the sand's own: on pale, bright sand it needs more to show as well. */
    const ringGain = look.ringGain ?? 1;
    const veilFn = makeVeil(look);
    const marchSteps = Math.round(12 + 14 * quality.detail);
    const shadowSteps = quality.detail >= 0.6 ? 5 : 3;
    const tables = createTables(MOON_DIR);
    const { row } = tables;
    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        const breath = paced;
        // This air's light: the key (the moon, or a low sun), the sky's fill, the sky and the far air.
        const MOONLIGHT = vec3(...look.light).mul(air.tint).toVar();
        const MOON_POWER = float(look.power).mul(air.power)
            .mul(u.season.mul(0.17).add(0.9).add(u.radiance.mul(0.17))).toVar();
        const SKYLIGHT = vec3(...look.skylight).mul(air.fill).toVar();
        const SKY_ZENITH = vec3(...look.zenith).mul(air.sky).toVar();
        const SKY_HORIZON = vec3(...look.horizon).mul(air.sky).toVar();
        const HAZE = vec3(...look.haze).mul(air.sky).toVar();

        // The camera, seated on the veranda. Tall screens look down more steeply, so the garden
        // recedes up the frame; the eye height follows so the main stone's foot stays put.
        const tall = u.ext.y.sub(1).div(1.16).saturate().toVar();
        const spread = clamp(u.ext.x.div(1.78), 0.45, 1).toVar();
        const shift = mix(float(0.6), float(1.55), tall).toVar();
        const focal = mix(float(2.5), float(3.0), tall).toVar();
        const eyeH = shift.sub(HERO_Y).mul(HERO_Z).div(focal).toVar();
        // The breathing camera: the pan slides the eye, the dolly carries it toward the hero point.
        const pace = float(HERO_Z).div(focal).toVar();
        const rest = vec3(u.pan.x.mul(pace), eyeH.add(u.pan.y.mul(pace)), 0);
        const aim = vec3(0, pace.mul(-HERO_Y), HERO_Z);
        const eye = mix(rest, aim, float(1).sub(float(1).div(u.zoom))).toVar();
        const dir = vec3(p.x.div(focal), p.y.sub(shift).div(focal), 1).toVar();
        const view = normalize(dir).toVar();
        const reach = length(dir).toVar();
        const half = normalize(MOON.sub(view)).toVar();
        const toMoon = dot(view, MOON).toVar();
        // One pixel, in metres per metre of depth.
        const pxm = u.px.div(focal).toVar();
        const down = dir.y.negate().max(1e-4).toVar();
        const tg = eye.y.div(down).min(400).toVar();
        const gx = eye.x.add(dir.x.mul(tg)).toVar();
        const gz = eye.z.add(tg).toVar();
        const drift = u.time.mul(0.04).add(u.seed.mul(37)).toVar();
        const ringAt = mix(float(RING_REST), float(RING_FULL), breath).toVar();
        // How far the ring's light is drawn in sideways so that all of it stays in the frame at full
        // lungs: the frame's edge is a line across the sand (so many metres across per metre of
        // depth), and the widest ring that stays inside it is the ellipse that touches that line.
        const ringSqueeze = float(RING_FULL).div(u.ext.x.mul(0.95).div(focal).mul(RING_FIT)
            .sub(GROUPS[0].island.r[0])
            .max(0.3)).max(1).toVar();
        // Where the breath is: going out (the in-breath), coming home (the out-breath) or resting. The
        // pace of a breath is a half sine through its phase, so `moving` is 0 at both ends of it.
        const moving = u.phaseT.mul(Math.PI).sin().max(0).toVar();
        const inPhase = step(u.phase, 0.5).toVar();
        const outPhase = step(1.5, u.phase).mul(step(u.phase, 2.5)).toVar();
        const goingOut = inPhase.mul(moving).toVar();
        const comingHome = outPhase.mul(moving).toVar();
        // How much of a hold has passed (1 outside a hold, where nothing reads it).
        const held = mix(u.phaseT, float(1), inPhase.add(outPhase).saturate()).toVar();
        // The lantern's flame: it swells with the in-breath and wavers slowly, never flickers fast.
        // What stands off to the sides (the lantern, the pines) closes in with the stones, but less.
        const closeIn = spread.max(0.6).toVar();
        const lampX = closeIn.mul(LANTERN.x).toVar();
        const lamp = vec3(lampX, LANTERN.flame * LANTERN.scale, LANTERN.z).toVar();
        const flame = u.time.mul(1.7).sin().mul(0.04).add(u.time.mul(2.9).add(1.3).sin().mul(0.025))
            .add(1)
            .mul(air.lamp.mul(look.lamp))
            .mul(swell.mul(0.2).add(0.92).add(u.release.mul(0.21)).add(u.rest.mul(0.32)))
            .toVar();
        /** Warm light reaching a surface at `at` with normal `n` (inverse square, from the fire box). */
        const lampOn = (at, n) => {
            const to = lamp.sub(at).toVar();
            const d2 = dot(to, to).toVar();
            return WARM.mul(flame).mul(dot(n, to.div(sqrt(d2))).max(0)).div(d2.max(0.35));
        };

        /** Thin cloud drifting under the moon: its soft shade wanders slowly over the garden (~a minute across). */
        const cloudShade = (x, z) => float(1).sub(smoothstep(0.42, 0.7, fbm(vec2(
            x.mul(0.11).add(u.time.mul(0.018)),
            z.mul(0.16).sub(u.time.mul(0.006)),
        ), 3)).mul(air.cloud.mul(0.24).min(0.6)));

        // The view, packed once for the mist (a shader function every surface calls).
        const eyeR = vec4(eye, reach).toVar();
        const dirD = vec4(dir, down).toVar();
        const scene = vec4(toMoon, drift, u.time, ringAt).toVar();
        const lampF = vec4(lamp, flame).toVar();
        const ringP = vec2(spread, ringSqueeze).toVar();
        const mistP = vec3(
            air.deep.mul(look.mist[0]),
            air.mist.mul(0.5 * look.mist[1]),
            air.haze.mul(0.02 * look.mist[2]),
        ).toVar();
        const view4 = [eyeR, dirD, scene, lampF, ringP, MOONLIGHT, SKYLIGHT, HAZE, mistP];
        const veil = (colour, t, height, ringGlow = 1) => veilFn(colour, t, height, float(ringGlow), ...view4);

        /** The raked garden floor: sand, moss islands, shadows, the breath ring. */
        const garden = () => {
            // A pixel's footprint on the sand (m): across, and much longer in depth.
            const fx = pxm.mul(tg).toVar();
            const fz = fx.mul(tg).div(eyeH).toVar();
            const ground = vec2(gx, gz).toVar();
            const isles = [
                ...GROUPS.map((group) => islandField(gx, gz, group.island, spread)),
                islandField(gx, gz, LANTERN_ISLE, closeIn),
            ];
            const extras = [...GROUPS.map((group) => group.island.extra), LANTERN_ISLE.extra];
            const rings = isles.map((isle, index) => ({
                d: isle.d.sub(extras[index] * RAKE), grad: isle.grad,
            })).reduce((a, b) => smoothUnion(a, b, 0.7));

            // Long rakes, gently meandering as a hand draws them, and the rings round the islands.
            const a1 = gx.mul(0.42).add(gz.mul(0.23)).add(1.3).toVar();
            const a2 = gx.mul(1.15).sub(gz.mul(0.37)).add(4.1).toVar();
            const straight = gz.add(a1.sin().mul(0.16)).add(a2.sin().mul(0.05)).toVar();
            const across = vec2(
                a1.cos().mul(0.16 * 0.42).add(a2.cos().mul(0.05 * 1.15)),
                a1.cos().mul(0.16 * 0.23).sub(a2.cos().mul(0.05 * 0.37)).add(1),
            ).toVar();
            const phaseR = rings.d.mul(RAKE_K).toVar();
            const phaseS = straight.mul(RAKE_K).toVar();
            const heightR = profile(phaseR).toVar();
            const heightS = profile(phaseS).toVar();
            // The straight furrows dip into the rake's last ring groove instead of crossing it.
            const k = rings.d.sub(RING_ZONE).div(RAKE * 0.8).saturate().toVar();
            const w = k.mul(k).mul(float(3).sub(k.mul(2))).toVar();
            const wd = k.mul(float(1).sub(k)).mul(6 / (RAKE * 0.8)).toVar();
            const inner = rings.d.lessThan(RING_ZONE).toVar();
            const slopeR = rings.grad.mul(profileSlope(phaseR).mul(RAKE_K)).toVar();
            const slopeS = across.mul(profileSlope(phaseS).mul(RAKE_K).mul(w))
                .add(rings.grad.mul(heightS.sub(GROOVE).mul(wd))).toVar();
            const height = select(inner, heightR, mix(float(GROOVE), heightS, w)).toVar();
            const slope = select(inner, slopeR, slopeS).toVar();
            // Where a furrow is narrower than a few pixels its relief fades (no moiré far away).
            const along = select(inner, rings.grad, across).toVar();
            const rate = vec2(along.x.mul(fx), along.y.mul(fz)).length().div(RAKE);
            const relief = fadeOut(0.14, 0.34, rate).toVar();
            // A hand-raked bed: the furrows run a little deeper here, a little softer there.
            const rough = gnoise(ground.mul(1.3)).mul(0.5).add(0.75);
            const tilt = slope.mul(RELIEF * look.relief).mul(relief).mul(rough).toVar();
            const normal = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())).toVar();
            const crest = height.sub(GROOVE).div(2).toVar();
            const cavity = mix(float(0.75), crest.mul(0.6).add(0.4), relief).toVar();

            // Moon shadows: each stone (closest approach of the moonbeam to its ellipsoid), and the
            // wall's band of shade along the back. Stones also darken the sand round their feet.
            const shade = float(1).toVar();
            const contact = float(1).toVar();
            const at = vec3(gx, 0, gz).toVar();
            Loop(tables.rocks.count, ({ i }) => {
                const where = row(tables.rocks, i, 0).toVar();
                const size = row(tables.rocks, i, 2).toVar();
                const moonward = row(tables.rocks, i, 3).toVar();
                const centre = vec3(where.x.add(spread.sub(1).mul(where.w)), where.y, where.z);
                const o = intoRockBy(at.sub(centre), row(tables.rocks, i, 1).toVar()).div(size.xyz).toVar();
                const ol = dot(o, moonward.xyz).toVar();
                const beam = ol.negate().div(moonward.w).toVar();
                const miss = sqrt(dot(o, o).sub(ol.mul(ol).div(moonward.w)).max(0));
                // (The beam is clamped at 0: on the far side of a stone, where smoothstep(0, 0.2, beam) zeroes
                // the shadow anyway, it would turn the softness negative and reverse fadeOut's edges.)
                const soft = beam.max(0).mul(0.07).add(0.05).div(size.w)
                    .min(0.7)
                    .toVar();
                const blocked = fadeOut(float(0.97).sub(soft), float(0.97).add(soft), miss)
                    .mul(smoothstep(0, 0.2, beam));
                shade.mulAssign(float(1).sub(blocked.mul(air.shade).mul(0.92)));
                const foot = smoothstep(0.95, float(0.35).div(size.w).add(1), o.length());
                contact.mulAssign(mix(float(0.35), float(1), foot));
            });
            // The lantern's shadow: a slim post under a broad roof, laid along the light's ray.
            const lampRel = vec2(gx.sub(lampX), gz.sub(LANTERN.z)).toVar();
            const cast = vec2(MOON.x, MOON.z).div(MOON.y).mul(-LANTERN.tall * LANTERN.scale).toVar();
            const up = dot(lampRel, cast).div(dot(cast, cast)).saturate().toVar();
            const girth = smoothstep(0.5, 0.56, up).mul(fadeOut(0.8, 0.92, up)).mul(0.2)
                .add(exp(up.sub(0.79).div(0.045).pow2().negate()).mul(0.25))
                .add(0.12);
            const blur = up.mul(0.1).add(0.03);
            const lampShade = fadeOut(girth.sub(blur), girth.add(blur), lampRel.sub(cast.mul(up)).length());
            shade.mulAssign(float(1).sub(lampShade.mul(air.shade).mul(0.85)));
            const lampward = lampRel.length().toVar();
            contact.mulAssign(smoothstep(0.2, 0.62, lampward).mul(0.5).add(0.5));
            // The pine that stands toward the light lays its crown's shadow across the far sand: each
            // ground point looks back along the light's ray to the pine's plane, and asks its pads.
            If(gz.greaterThan(PINE_SHADE_FROM), () => {
                const back = float(PINE_Z).sub(gz).div(MOON.z).toVar();
                const sx = gx.add(MOON.x.mul(back)).sub(closeIn.mul(PINES[0].x)).toVar();
                const sy = MOON.y.mul(back).toVar();
                const crown = float(0).toVar();
                If(sy.lessThan(PINES[0].top + 0.6).and(sx.abs().lessThan(PINES[0].reach + 0.6)), () => {
                    Loop(tables.pines[0].pads.count, ({ i }) => {
                        const pad = row(tables.pines[0].pads, i).toVar();
                        const e = vec2(sx.sub(pad.x).div(pad.z), sy.sub(pad.y).div(pad.w)).length();
                        crown.assign(max(crown, fadeOut(0.5, 1.45, e)));
                    });
                });
                shade.mulAssign(float(1).sub(crown.mul(air.shade).mul(0.72)));
            });
            shade.mulAssign(cloudShade(gx, gz));
            const toWall = float(WALL_Z).sub(gz).div(MOON.z).toVar();
            const pen = toWall.mul(0.035).add(0.03);
            const overWall = toWall.mul(MOON.y).sub(WALL_H + CAP_H);
            shade.mulAssign(float(1).sub(fadeOut(pen.negate(), pen, overWall).mul(air.shade).mul(0.9)));

            // The sand: pale granite, a little darker where it lies damp.
            const tone = fbm(ground.mul(0.55), Math.max(3, octaves - 2)).mul(0.26).add(0.87);
            const speck = gnoise(ground.mul(52)).sub(0.5).mul(fadeOut(0.006, 0.02, fz)).mul(0.6);
            const albedo = SAND.mul(tone).mul(speck.add(1)).toVar();
            if (look.litter) {
                // What the branch has let fall lies here and there on the sand: a leaf (or a few petals)
                // to a patch, each where it landed and turned as it landed. Still things: they take the
                // moon, the lantern and the passing ring as the sand does. Most patches hold nothing, and
                // far off a leaf is finer than a pixel, so most of the sand skips all of this.
                const { litter } = look;
                const patch = ground.div(litter.patch).toVar();
                const patchId = patch.floor().toVar();
                const lot = hash22(patchId.add(7.7)).toVar();
                const leafSize = lot.y.mul(litter.size[1]).add(litter.size[0]).toVar();
                const seen = fadeOut(0.45, 1.1, fz.div(leafSize)).toVar();
                If(lot.x.lessThan(litter.share).and(seen.greaterThan(0)), () => {
                    const where = hash22(patchId.add(53.1)).toVar();
                    const local = turn(patch.fract().sub(where.mul(0.6).add(0.2)).mul(litter.patch), lot.x.mul(97))
                        .div(leafSize).toVar();
                    const r = (litter.petal ? vec2(local.x.div(0.62), local.y) : local).length().toVar();
                    If(r.lessThan(1.15), () => {
                        const soft = max(fx, fz).div(leafSize).mul(1.1).add(0.05)
                            .toVar();
                        let outline = float(1);
                        if (!litter.petal) {
                            const heading = local.x.atan(local.y.add(1e-5)).toVar();
                            outline = momiji(float(1).sub(heading.mul(MOMIJI / 2).sin().abs()), heading);
                        }
                        const lying = fadeOut(outline.sub(soft), outline.add(soft), r).mul(seen);
                        albedo.assign(mix(albedo, mix(vec3(...litter.a), vec3(...litter.b), where.y), lying.mul(0.92)));
                    });
                });
            }
            const ndl = dot(normal, MOON).toVar();
            // A crisp terminator: sand lit at a low angle shows hard-edged light and shade.
            const lit = smoothstep(-0.02, 0.22, ndl).mul(ndl.max(0)).mul(shade).toVar();
            const sand = albedo.mul(MOONLIGHT.mul(lit.mul(MOON_POWER)).add(SKYLIGHT.mul(cavity).mul(normal.y))).toVar();
            sand.addAssign(MOONLIGHT.mul(power(dot(normal, half).max(0), 12)).mul(shade).mul(0.04));
            if (look.wet) {
                // Rain-darkened sand: water stands in the grooves and mirrors the grey sky.
                const pool = fadeOut(0.12, 0.3, crest).mul(relief).toVar();
                sand.assign(mix(sand, SKY_HORIZON.mul(1.5).add(sand.mul(0.2)), pool.mul(0.5 * look.wet)));
                sand.addAssign(MOONLIGHT.mul(power(dot(normal, half).max(0), 6)).mul(0.08 * look.wet));
            }
            // The lantern's pool of warm light: it rakes the furrows from its own side, so their crests
            // glow and their far flanks stay cool. Its platform shades the sand right at its foot.
            const warmth = lampOn(at, normal).mul(smoothstep(0.3, 1.1, lampward).mul(0.85).add(0.15))
                .mul(LAMP_POOL).toVar();
            sand.addAssign(albedo.mul(warmth));

            // The breath ring, the guide the breath follows: light on the sand at one distance from the
            // main stone's moss. A wide soft glow carries most of it and a fine thread marks its heart,
            // so it reads from the corner of the eye, and no patch of sand changes fast as it travels
            // (a thin bright line sweeping the furrows made every part of the picture jump in turn).
            // While it moves, light lingers on the sand it has just crossed: the trail swells a little
            // way behind the thread and fades over a metre, so a glance tells which way the breath is
            // going. The sand it encloses lies a little brighter, so the lit garden grows with the
            // in-breath. Its two resting places stay faintly marked, so the way still to go shows.
            // While the breath is held the ring rests: light wells round it from the far side of the
            // stone to the near side, the thread brightening where it has come, and when the two arms
            // meet, the hold is over.
            const main = isles[0];
            const stretch = sqrt(main.grad.x.mul(main.grad.x).mul(ringSqueeze.mul(ringSqueeze).sub(1)).add(1)).toVar();
            const ringD = main.d.mul(stretch).toVar();
            const perPx = vec2(main.grad.x.mul(fx), main.grad.y.mul(fz)).length().mul(stretch).toVar();
            const off = ringD.sub(ringAt).toVar();
            const ring = float(0).toVar();
            const ringLight = fadeOut(-0.5, 0.5, off).mul(RING_POOL).toVar();
            // Farther than this from the ring it adds nothing but that pool (its marks lie within reach).
            If(off.abs().lessThan(2.6), () => {
                const mainIsle = vec2(spread.mul(GROUPS[0].island.c[0]), GROUPS[0].island.c[1]);
                // (Sampled on the direction round the stone, so nothing along the ring has a seam.)
                const round = ground.sub(mainIsle).add(vec2(1e-4, 0)).normalize().toVar();
                const threadW = max(float(RING_THREAD), perPx.mul(3.2)).toVar();
                const glowW = max(float(RING_GLOW), perPx.mul(8)).toVar();
                // The thread shimmers as it rests: a slow, drifting unevenness, changing over seconds.
                const shimmer = gnoise(round.mul(2.4).add(vec2(u.time.mul(0.11), u.time.mul(-0.07)))).mul(0.3)
                    .add(0.85);
                // The hold: round.y is 1 on the far side of the stone and -1 on the near side.
                const nearSide = float(1).sub(round.y).mul(0.5);
                const welled = fadeOut(held.mul(1.3).sub(0.3), held.mul(1.3), nearSide);
                const welling = welled.mul(u.hold).toVar();
                const resting = u.hold.sub(welling).toVar();
                ring.assign(exp(off.mul(off).div(threadW.mul(threadW)).negate()).mul(shimmer)
                    .mul(resting.mul(-0.2).add(welling.mul(0.3)).add(1)));
                const glow = exp(off.mul(off).div(glowW.mul(glowW)).negate())
                    .mul(resting.mul(-0.25).add(welling.mul(0.4)).add(1));
                // The trail lies on the side the ring has come from: inside it on the way out, outside
                // on the way home. (1.75 brings its swell to 1.)
                const behind = off.mul(outPhase.mul(2).sub(1)).max(0).toVar();
                const trail = float(1).sub(exp(behind.div(-0.3))).mul(exp(behind.div(RING_TRAIL).negate()))
                    .mul(fadeOut(1.8, 2.5, behind))
                    .mul(goingOut.add(comingHome).mul(1.75));
                const markW = max(float(0.07), perPx.mul(3)).toVar();
                const farMark = ringD.sub(RING_FULL).div(markW).toVar();
                const nearMark = ringD.sub(RING_REST).div(markW).toVar();
                const marks = exp(farMark.mul(farMark).negate()).mul(float(1).sub(breath))
                    .add(exp(nearMark.mul(nearMark).negate()).mul(breath));
                ringLight.addAssign(ring.mul(crest.mul(0.4).add(0.8)).mul(0.42)
                    .add(glow.mul(0.17))
                    .add(trail.mul(crest.mul(0.4).add(0.8)).mul(0.24))
                    .add(marks.mul(crest.mul(0.8).add(0.6)).mul(0.08)));
            });
            ringLight.mulAssign(ringGain);
            // Cool light travels out over the rake, then picks up the lantern on
            // the return. The wide pool stays visible at the far turn of the ring.
            const returnLight = mix(RING_LIGHT, WARM, u.release.mul(0.26));
            sand.addAssign(returnLight.mul(albedo).mul(ringLight)
                .mul(u.rise.mul(0.12).add(u.crest.mul(0.25)).add(u.radiance.mul(0.5)).add(1)));
            // (From here on the ring's light is read by the grains and the moss: in its mood's own strength.)

            // Grain mirrors: a few sand grains catch the moon. Each sits in its own cell, is a pixel
            // or two wide on screen, and turns slowly; inside the breath ring they blaze.
            const cell = ground.div(GRAIN).toVar();
            const id = cell.floor().toVar();
            const r1 = hash22(id).toVar();
            const r2 = hash22(id.add(31.7)).toVar();
            const offset = cell.fract().sub(r1.mul(0.6).add(0.2)).mul(GRAIN).toVar();
            const inPx = vec2(offset.x.div(fx), offset.y.div(fz));
            const spot = exp(dot(inPx, inPx).mul(-0.7)).toVar();
            const facet = normalize(normal.add(vec3(r2.x.sub(0.5), 0, r2.y.sub(0.5)).mul(0.9))).toVar();
            const align = power(dot(facet, half).max(0), 24);
            const twinkle = r1.x.mul(0.6).add(0.25).mul(u.time).add(r2.x.mul(TAU))
                .sin()
                .mul(0.5)
                .add(0.5)
                .toVar();
            const visible = fadeOut(0.35, 0.75, fz.div(GRAIN)).toVar();
            const glint = spot.mul(align).mul(twinkle).mul(smoothstep(0.55, 0.65, r2.y)).mul(visible)
                .mul(shade.mul(0.7).add(0.3));
            sand.addAssign(MOONLIGHT.mul(glint).mul(ring.mul(2.5).add(ringLight.mul(2)).add(0.5)));
            const lampHalf = normalize(lamp.sub(at).normalize().sub(view));
            const lampGlint = power(dot(facet, lampHalf).max(0), 24);
            sand.addAssign(warmth.mul(spot).mul(lampGlint).mul(smoothstep(0.55, 0.65, r2.y)).mul(visible)
                .mul(6));

            // Moss islands with soft, fuzzy edges; a moss border at the near edge of the garden.
            const nearest = min(min(isles[0].d, isles[1].d), min(isles[2].d, isles[3].d)).toVar();
            const edge = max(fx, fz).add(0.015).toVar();
            // gnoise stays within 0.5 ± 0.72, so the fuzz never reaches 0.159 and the wave 0.202: farther
            // than that from every island and from the near border the moss is exactly 0, and the floor
            // is the sand (mixing in the finite moss colour by 0 changes nothing).
            const floor = sand.toVar();
            If(nearest.lessThan(edge.add(0.17)).or(gz.lessThan(edge.add(BORDER_Z + 0.22))), () => {
                const fuzz = gnoise(ground.mul(4.7)).sub(0.5).mul(0.16)
                    .add(gnoise(ground.mul(13.3)).sub(0.5).mul(0.06))
                    .toVar();
                const wave = gnoise(vec2(gx.mul(1.1), 2.7)).sub(0.5).mul(0.22)
                    .add(gnoise(vec2(gx.mul(3.7), 5.1)).sub(0.5).mul(0.06));
                const border = float(BORDER_Z).add(wave).sub(gz).toVar();
                const moss = fadeOut(edge.negate(), edge, nearest.add(fuzz))
                    .max(smoothstep(edge.negate(), edge, border)).toVar();
                // Between the fuzzy edges and that bound the moss is 0 too: colour it only where it shows.
                If(moss.greaterThan(0), () => {
                    const clump = gnoise(ground.mul(8.5)).toVar();
                    const fine = gnoise(ground.mul(29)).sub(0.5).mul(fadeOut(0.004, 0.012, fz));
                    const mossAlbedo = MOSS.mul(clump.mul(1.37).add(0.47)).mul(fine.mul(1.4).add(1)).toVar();
                    if (snow > 0) {
                        // Snow lies on the moss too, the tallest clumps showing through.
                        mossAlbedo.assign(mix(mossAlbedo, SAND.mul(0.95), fadeOut(0.8, 0.97, clump).mul(snow)));
                    }
                    // Each island is a low cushion: its rim rolls down to the sand, catching the moon on the
                    // side that faces it. Its clumps catch the light too.
                    // (The near border is a bank too: it rolls down toward the garden.)
                    const bank = border.greaterThan(nearest.add(fuzz).negate()).toVar();
                    const isleOut = select(
                        isles[0].d.lessThan(min(isles[1].d, min(isles[2].d, isles[3].d))),
                        isles[0].grad,
                        select(
                            isles[1].d.lessThan(min(isles[2].d, isles[3].d)),
                            isles[1].grad,
                            select(isles[2].d.lessThan(isles[3].d), isles[2].grad, isles[3].grad),
                        ),
                    ).toVar();
                    const outward = select(bank, vec2(0, 1), isleOut).toVar();
                    const roll = smoothstep(-0.3, 0.0, select(bank, border.negate(), nearest.add(fuzz))).mul(0.9);
                    const cushion = normalize(vec3(outward.x.mul(roll), 1, outward.y.mul(roll)));
                    const clumpLit = dot(cushion, MOON).max(0).mul(clump.mul(0.7).add(0.65));
                    const mossColor = mossAlbedo.mul(MOONLIGHT.mul(shade.mul(clumpLit).mul(MOON_POWER)).add(SKYLIGHT))
                        .toVar();
                    // Dew on the moss: a softer, sparser sparkle.
                    mossColor.addAssign(MOONLIGHT.mul(spot).mul(smoothstep(0.9, 0.94, r2.y)).mul(twinkle).mul(shade)
                        .mul(0.25)
                        .mul(visible));
                    mossColor.addAssign(RING_LIGHT.mul(ringLight).mul(mossAlbedo).mul(1.92));
                    const tufts = smoothstep(0.53, 0.87, clump.add(fine.mul(0.5)));
                    mossColor.addAssign(vec3(0.034, 0.058, 0.009).mul(tufts).mul(roll.add(0.28)));
                    mossColor.addAssign(mossAlbedo.mul(warmth).mul(1.4));
                    floor.assign(mix(sand, mossColor, moss));
                });
            });

            // A gutter of dark pebbles along the foot of the wall.
            const gutter = smoothstep(WALL_Z - 0.42, WALL_Z - 0.3, gz);
            floor.mulAssign(contact);
            floor.assign(mix(floor, vec3(0.01, 0.012, 0.016).add(SKYLIGHT.mul(0.1)), gutter));
            return veil(floor, tg, float(0));
        };

        /** Beyond the garden: the wall, the shrubs over it, the borrowed ridges and the sky. */
        const beyond = () => {
            // The sky: deep blue overhead, paler toward the horizon and the moon (up and right, out of frame).
            const up = view.y.toVar();
            const sky = mix(SKY_HORIZON, SKY_ZENITH, smoothstep(-0.02, 0.32, up)).toVar();
            const moonGlow = exp(toMoon.sub(1).mul(4)).mul(0.12).add(exp(toMoon.sub(1).mul(1.3)).mul(0.03));
            sky.addAssign(MOONLIGHT.mul(moonGlow).mul(look.lightGlow));
            // A few long, thin clouds, silvered toward the moon. They and the stars fade in above the
            // horizon (smoothstep(0, 0.08, up) and smoothstep(0.02, 0.14, up)): below it both are exactly 0.
            const cloud = float(0).toVar();
            If(up.greaterThan(0), () => {
                const lift = up.max(0).add(0.08).toVar();
                const cloudQ = vec2(view.x.div(lift).mul(0.9).add(drift.mul(0.3)), float(1).div(lift).mul(1.6));
                const cover = float(0.56).sub(air.cloud.mul(0.04)).toVar();
                const billows = fbm(cloudQ.mul(vec2(0.5, 1.8)), Math.max(3, octaves - 1));
                cloud.assign(smoothstep(cover, cover.add(0.28), billows)
                    .mul(smoothstep(0.0, 0.08, up)));
                const silvered = SKY_HORIZON.mul(0.8)
                    .add(MOONLIGHT.mul(exp(toMoon.sub(1).mul(2)).mul(0.08).add(0.012)));
                sky.assign(mix(sky, silvered, cloud.mul(0.7)));
                if (look.stars > 0) {
                    sky.addAssign(starfield(p, u, look.stars).mul(smoothstep(0.02, 0.14, up)).mul(float(1).sub(cloud))
                        .mul(air.stars.mul(0.85)));
                }
            });
            if (look.meteor) {
                // Now and then a meteor crosses the strip of night above the ridges (measured from the
                // top of the screen, so it finds the sky on every shape of screen).
                const fromTop = p.sub(vec2(0, u.ext.y.sub(u.focus)));
                sky.addAssign(shootingStar(fromTop, u, {
                    period: 23,
                    duration: 1.4,
                    chance: 0.6,
                    salt: 3.3,
                    area: [-1.3, -0.1, 1.3, -0.02],
                    travel: 0.4,
                    length: 0.22,
                    color: [0.8, 0.88, 1.0],
                }).mul(float(1).sub(cloud.mul(0.8))));
            }
            const c = sky.toVar();

            // Borrowed scenery: two far ridges in the night haze, the nearer darker, valley mist between.
            [[0.075, 0.05, 1.1, 2.3, 0.72], [0.035, 0.07, 2.4, 7.1, 0.42]].forEach(([base, amp, freq, seed, fog]) => {
                const crestLine = float(base)
                    .add(fbm(vec2(dir.x.mul(freq).add(seed), seed), Math.max(3, octaves - 1)).sub(0.5).mul(amp * 2));
                const over = dir.y.sub(crestLine).toVar();
                const mask = fadeOut(pxm.negate(), pxm, over);
                const rim = exp(over.min(0).mul(140)).mul(0.6).add(0.4);
                const hill = mix(RIDGE.mul(rim), sky, fog).add(MOONLIGHT.mul(exp(over.min(0).mul(60))).mul(0.01));
                c.assign(mix(c, hill, mask));
                c.addAssign(MOONLIGHT.mul(exp(over.mul(over).mul(-1600)).mul(0.012)).mul(1 - fog));
            });

            // The grove well beyond the wall: rounded crowns and a few cedars, standing in the night
            // mist that pools at their feet, so they read paler than the hedge and darker than the
            // ridges. Their tops catch a little of the key light from behind.
            const tv = float(GROVE_Z).sub(eye.z).toVar();
            const vy = eye.y.add(dir.y.mul(tv)).toVar();
            const vx = eye.x.add(dir.x.mul(tv)).toVar();
            const fv = pxm.mul(tv).mul(1.2).toVar();
            // (No crown stands 4.4 high and no cedar 6: above that the grove's weight is exactly 0.)
            If(vy.lessThan(6.6), () => {
                const top = float(0).toVar();
                Loop(tables.crowns.count, ({ i }) => {
                    const set = row(tables.crowns, i).toVar();
                    const cid = vx.div(set.x).floor().add(set.w).toVar();
                    const r = hash22(vec2(cid, set.y)).toVar();
                    const across = vx.sub(cid.add(r.x.mul(0.6).add(0.2)).mul(set.x))
                        .div(r.y.mul(0.9).add(set.x.mul(0.4))).toVar();
                    top.assign(max(top, r.x.mul(1.2).add(set.z).mul(sqrt(float(1).sub(across.mul(across)).max(0)))));
                });
                // A cedar in some of the slots: a tall cone whose boughs step in tiers.
                const slot = vx.div(SPIRE).floor().toVar();
                const rs = hash22(vec2(slot, 3.7)).toVar();
                const fromAxis = vx.sub(slot.add(rs.x.mul(0.5).add(0.25)).mul(SPIRE)).abs().toVar();
                const cedarTall = rs.y.mul(2.2).add(3.8).toVar();
                const tiers = vy.mul(2.4).add(rs.x.mul(7)).fract().mul(0.16)
                    .add(0.84);
                const cedar = cedarTall.sub(fromAxis.div(rs.x.mul(0.07).add(0.13)).div(tiers))
                    .mul(step(0.5, rs.y));
                top.assign(max(top, cedar));
                const vq = vec2(vx, vy).toVar();
                const frayed = gnoise(vq.mul(1.7)).sub(0.5).mul(0.55).add(gnoise(vq.mul(5.5)).sub(0.5).mul(0.2));
                const inside = top.add(frayed).sub(vy).toVar();
                const clumps = gnoise(vq.mul(2.1)).mul(0.6).add(gnoise(vq.mul(6.5)).mul(0.4)).toVar();
                const rimLit = exp(inside.max(0).mul(-3.2));
                const leafage = mix(HEDGE, vec3(...look.grove), smoothstep(0.42, 0.62, gnoise(vq.mul(0.37).add(9.1))))
                    .mul(clumps.mul(0.9).add(0.45))
                    .add(MOONLIGHT.mul(rimLit.mul(0.07).mul(clumps)));
                const misted = fadeOut(0.5, 3.8, vy).mul(0.5).add(0.36);
                const grove = mix(leafage, HAZE.mul(1.2).add(MOONLIGHT.mul(0.01)), misted);
                c.assign(mix(c, grove, smoothstep(fv.negate(), fv, inside)));
            });

            // Two old pines just beyond the hedge, cloud-pruned: trunks and limbs dark against the
            // mist, each pad of needles domed above and flat below, silvered along its top.
            const tp = float(PINE_Z).sub(eye.z).toVar();
            const py = eye.y.add(dir.y.mul(tp)).toVar();
            const pineX = eye.x.add(dir.x.mul(tp)).toVar();
            const fp = pxm.mul(tp).mul(1.2).toVar();
            PINES.forEach((pine, index) => {
                const rx = pineX.sub(closeIn.mul(pine.x)).toVar();
                If(rx.abs().lessThan(pine.reach).and(py.lessThan(pine.top)), () => {
                    const at = vec2(rx, py).toVar();
                    const wood = float(0).toVar();
                    const woodLit = float(0).toVar();
                    Loop(tables.pines[index].limbs.count, ({ i }) => {
                        const seg = row(tables.pines[index].limbs, i, 0).toVar();
                        const wide = row(tables.pines[index].limbs, i, 1).toVar();
                        const ba = seg.zw.sub(seg.xy).toVar();
                        const pa = at.sub(seg.xy).toVar();
                        const h = dot(pa, ba).div(wide.z).saturate().toVar();
                        const off = pa.sub(ba.mul(h)).toVar();
                        const width = mix(wide.x, wide.y, h).toVar();
                        const m = fadeOut(width.sub(fp), width.add(fp), off.length()).toVar();
                        woodLit.assign(max(woodLit, m.mul(smoothstep(0.0, 1.0, off.x.mul(MOON.x.sign()).div(width)))));
                        wood.assign(max(wood, m));
                    });
                    // Needles fray every pad's outline; its top and the side toward the light are silvered.
                    const needles = gnoise(at.mul(6.5)).sub(0.5).mul(0.3).add(gnoise(at.mul(19)).sub(0.5).mul(0.14))
                        .toVar();
                    const pad = float(0).toVar();
                    const padLit = float(0).toVar();
                    const padTop = float(0).toVar();
                    Loop(tables.pines[index].pads.count, ({ i }) => {
                        const q = row(tables.pines[index].pads, i).toVar();
                        const ex = rx.sub(q.x).div(q.z).toVar();
                        const ey = py.sub(q.y).div(q.w).toVar();
                        // (The top billows: two or three humps to a pad, each pad its own.)
                        const billow = gnoise(vec2(ex.mul(1.7).add(q.x.mul(3.1)), q.y.mul(5.3))).mul(0.6).add(0.62);
                        const r = vec2(ex, select(ey.lessThan(0), ey.mul(2.6), ey.div(billow))).length().add(needles)
                            .toVar();
                        const soft = fp.div(q.w).add(0.03).toVar();
                        const m = fadeOut(float(1).sub(soft), float(1).add(soft), r).toVar();
                        If(m.greaterThan(pad), () => {
                            pad.assign(m);
                            const towardLight = ey.add(ex.mul(MOON.x.sign()).mul(0.4));
                            padLit.assign(smoothstep(0.3, 1.0, r).mul(smoothstep(-0.2, 0.55, towardLight)));
                            padTop.assign(smoothstep(0.1, 0.6, ey));
                        });
                    });
                    const clumps = gnoise(at.mul(8)).mul(0.6).add(gnoise(at.mul(23)).mul(0.4)).toVar();
                    let needleC = HEDGE.mul(clumps.mul(0.9).add(0.25))
                        .add(MOONLIGHT.mul(padLit.mul(MOON_POWER).mul(0.2)).mul(clumps.mul(0.6).add(0.5)));
                    if (snow > 0) {
                        needleC = mix(
                            needleC,
                            SNOW.mul(SKYLIGHT.mul(1.5).add(MOONLIGHT.mul(padLit.mul(0.3).add(0.05)))),
                            padTop.mul(smoothstep(0.25, 0.6, clumps)).mul(snow),
                        );
                    }
                    const bark = vec3(0.013, 0.011, 0.01).mul(gnoise(vec2(rx.mul(30), py.mul(4))).mul(0.6).add(0.7))
                        .add(MOONLIGHT.mul(woodLit.mul(MOON_POWER).mul(0.045)));
                    const tree = mix(bark, needleC, pad);
                    c.assign(mix(c, mix(tree, HAZE, 0.2), max(wood, pad)));
                });
            });

            // Clipped shrubs beyond the wall (o-karikomi): a row of rounded domes, each its own
            // width and height. Their tops face the moon behind them, so a silver rim runs along them.
            const th = float(HEDGE_Z).sub(eye.z).toVar();
            const hy = eye.y.add(dir.y.mul(th)).toVar();
            const hx = eye.x.add(dir.x.mul(th)).toVar();
            const fh = pxm.mul(th).mul(1.2).toVar();
            // No dome stands 1.8 high and the fray adds under 0.101: above that the hedge's weight
            // smoothstep(-fh, fh, inside) is exactly 0, so draw it only below.
            If(hy.lessThan(fh.mul(2).add(1.95)), () => {
                const top = float(0).toVar();
                const side = float(0).toVar();
                // Two interleaved sets of domes of different widths, so no rhythm repeats.
                Loop(tables.domes.count, ({ i }) => {
                    const set = row(tables.domes, i).toVar();
                    const cid = hx.div(set.x).floor().add(set.w).toVar();
                    const r = hash22(vec2(cid, set.y)).toVar();
                    const across = hx.sub(cid.add(r.x.mul(0.6).add(0.2)).mul(set.x))
                        .div(r.y.mul(0.5).add(set.x.mul(0.42))).toVar();
                    const dome = r.x.mul(0.5).add(set.z).mul(sqrt(float(1).sub(across.mul(across)).max(0))).toVar();
                    side.assign(select(dome.greaterThan(top), across, side));
                    top.assign(max(top, dome));
                });
                // Leafy, not smooth: the outline frays into clumps and sprigs.
                const leafy = gnoise(vec2(hx.mul(3.4), hy.mul(3.4))).sub(0.5).mul(0.1)
                    .add(gnoise(vec2(hx.mul(11), hy.mul(11))).sub(0.5).mul(0.04));
                const inside = top.add(leafy).sub(hy).toVar();
                const clumps = gnoise(vec2(hx, hy).mul(4.5)).mul(0.6).add(gnoise(vec2(hx, hy).mul(14)).mul(0.4))
                    .toVar();
                const rimLit = exp(inside.max(0).mul(-14)).mul(side.mul(0.35).add(0.65)).toVar();
                let hedge = HEDGE.mul(clumps.mul(0.9).add(0.3))
                    .add(MOONLIGHT.mul(rimLit.mul(0.1).add(smoothstep(0.55, 0.8, clumps).mul(0.012))).mul(clumps));
                if (snow > 0) {
                    // Snow caps every dome, broken where sprigs poke through.
                    const capped = fadeOut(0.03, 0.16, inside).mul(smoothstep(0.3, 0.55, clumps)).mul(snow);
                    hedge = mix(
                        hedge,
                        SNOW.mul(SKYLIGHT.mul(1.5).add(MOONLIGHT.mul(rimLit.mul(0.25).add(0.05)))),
                        capped,
                    );
                }
                c.assign(mix(c, mix(hedge, HAZE, 0.18), smoothstep(fh.negate(), fh, inside)));
            });

            // The wall: bays of oil-stained plaster between weathered posts, on a footing of stones,
            // under a cap of round tiles. The key light stands behind it, so its face is lit only by
            // the moonlit sand below, and its ridge is edged with light.
            const tw = float(WALL_Z).sub(eye.z).toVar();
            const wy = eye.y.add(dir.y.mul(tw)).toVar();
            const wx = eye.x.add(dir.x.mul(tw)).toVar();
            const fw = pxm.mul(tw).mul(1.2).toVar();
            const capTop = float(WALL_H + CAP_H);
            // Over the cap's soft top edge the wall's weight is exactly 0: draw it only below.
            If(wy.lessThan(capTop.add(fw.mul(2))), () => {
                // Round tiles run up the cap: each catches a little light on the flank turned toward
                // it, the valleys between them stay dark, and each ends in a pale disc at the eave.
                const tileAt = wx.div(0.26).fract().sub(0.5).toVar();
                const ribPhase = tileAt.mul(Math.PI).toVar();
                const ribLit = dot(normalize(vec3(ribPhase.sin(), ribPhase.cos().mul(0.9), -0.45)), MOON).max(0);
                const aged = gnoise(vec2(wx.mul(1.7), wy.mul(4))).toVar();
                const tileLight = MOONLIGHT.mul(ribLit.mul(0.22).add(0.14).mul(MOON_POWER)).add(SKYLIGHT).toVar();
                const cap = TILE.mul(aged.mul(0.8).add(0.6)).mul(tileLight).mul(ribPhase.cos().mul(0.6).add(0.4))
                    .toVar();
                const tileEnd = vec2(tileAt.mul(0.26), wy.sub(WALL_H + 0.05)).length();
                cap.addAssign(TILE.mul(tileLight).mul(fadeOut(0.03, 0.05, tileEnd)).mul(1.4));
                // The ridge of the cap is edged with light from behind.
                cap.addAssign(MOONLIGHT.mul(exp(capTop.sub(wy).max(0).mul(-90))).mul(0.09));
                cap.mulAssign(smoothstep(WALL_H, WALL_H + 0.1, wy).mul(0.65).add(0.35));
                if (snow > 0) {
                    // A bank of snow along the cap, its edge catching the low sun.
                    const heap = gnoise(vec2(wx.mul(6), 1.7)).mul(0.03);
                    const bank = smoothstep(WALL_H + CAP_H - 0.1, WALL_H + CAP_H - 0.06, wy.add(heap));
                    cap.assign(mix(
                        cap,
                        SNOW.mul(SKYLIGHT.mul(1.6).add(MOONLIGHT.mul(MOON_POWER.mul(0.12)))),
                        bank.mul(snow),
                    ));
                }
                const stain = fbm(vec2(wx.mul(0.6), wy.mul(1.5)), Math.max(3, octaves - 1)).toVar();
                const streaks = gnoise(vec2(wx.mul(9), wy.mul(0.8))).mul(0.25).add(0.85);
                // A post every 1.82 m and a beam under the eave, of dark weathered cedar; the plaster
                // of each bay is a shade of its own.
                const bay = wx.div(1.82).add(0.5).toVar();
                const fromPost = bay.fract().sub(0.5).abs().mul(1.82)
                    .toVar();
                const timber = max(fadeOut(0.045, 0.06, fromPost), smoothstep(WALL_H - 0.085, WALL_H - 0.07, wy));
                const bayTone = hash21(vec2(bay.floor(), 4.2)).mul(0.22).add(0.89);
                const plaster = PLASTER.mul(stain.mul(0.75).add(0.45)).mul(streaks).mul(bayTone)
                    // (The plaster darkens a little into each post, as the damp does.)
                    .mul(smoothstep(0.05, 0.22, fromPost).mul(0.22).add(0.78));
                const cedar = vec3(0.07, 0.05, 0.04).mul(gnoise(vec2(wx.mul(45), wy.mul(3))).mul(0.5).add(0.7));
                // The footing: a course of fitted stones, each its own grey.
                const stoneAt = vec2(wx.div(0.42).add(wy.mul(0.3)), 1.3).toVar();
                const footing = fadeOut(0.13, 0.16, wy.add(gnoise(vec2(wx.mul(4.3), 2.2)).mul(0.04)));
                const joint = smoothstep(0.03, 0.09, stoneAt.x.fract().sub(0.5).abs().mul(-1)
                    .add(0.5));
                const course = vec3(0.16, 0.155, 0.15).mul(hash21(stoneAt.floor()).mul(0.5).add(0.6))
                    .mul(joint.mul(0.6).add(0.4));
                const surface = mix(mix(plaster, cedar, timber), course, footing).toVar();
                const bounce = SANDLIGHT.mul(MOON_POWER.mul(0.22)).mul(fadeOut(0, WALL_H, wy).mul(0.5).add(0.5));
                const under = smoothstep(WALL_H - 0.25, WALL_H, wy);
                const face = surface.mul(bounce.add(SKYLIGHT.mul(0.6))).mul(float(1).sub(under.mul(0.65))).toVar();
                face.mulAssign(smoothstep(0.0, 0.07, wy).mul(0.7).add(0.3));
                // The lantern's glow reaches the wall behind it.
                const pool = lampOn(vec3(wx, wy, WALL_Z), vec3(0, 0, -1)).mul(LAMP_POOL * 0.7).toVar();
                face.addAssign(surface.mul(pool));
                cap.addAssign(TILE.mul(pool).mul(1.5));
                const wall = mix(face, cap, smoothstep(WALL_H - 0.005, WALL_H + 0.005, wy));
                c.assign(mix(c, veil(wall, tw, wy), fadeOut(capTop.sub(fw), capTop.add(fw), wy)));
            });
            return c;
        };

        const col = vec3(0).toVar();
        If(gz.lessThan(WALL_Z), () => {
            col.assign(garden());
        }).Else(() => {
            col.assign(beyond());
        });

        // The stone lantern: a card at its own depth, read as a solid. Each of its stacked stones gives
        // the half-width at this height and how fast that width changes; from the two comes a surface
        // normal (a turned stone curves away to its edges, a six-sided one shows a flat front and two
        // flanks), so the key light rims its flank and its roof, and the sky and the sand fill the rest.
        const lt = float(LANTERN.z).sub(eye.z).toVar();
        const lx = eye.x.add(dir.x.mul(lt)).sub(lampX).div(LANTERN.scale).toVar();
        const ly = eye.y.add(dir.y.mul(lt)).div(LANTERN.scale).toVar();
        If(gz.greaterThan(LANTERN.z).and(lx.abs().lessThan(0.52)).and(ly.lessThan(1.75)), () => {
            const ax = lx.abs().toVar();
            // The eaves' ends curl up: the parts that carry them are read a little lower out there.
            const curl = smoothstep(0.22, 0.43, ax).pow2().toVar();
            const shape = float(1e3).toVar();
            const halfW = float(1).toVar();
            const lean = float(0).toVar();
            const sided = float(0).toVar();
            Loop(tables.parts.count, ({ i }) => {
                const part = row(tables.parts, i, 0).toVar();
                const kind = row(tables.parts, i, 1).toVar();
                const y = ly.sub(curl.mul(kind.z)).toVar();
                const rise = part.y.sub(part.x).toVar();
                const upPart = y.sub(part.x).div(rise).saturate().toVar();
                const toTop = float(1).sub(upPart).toVar();
                const bulge = sqrt(upPart.mul(toTop).mul(4).max(1e-4)).toVar();
                const straight = mix(part.z, part.w, upPart);
                const swept = part.w.add(toTop.mul(toTop).mul(part.z.sub(part.w)));
                const hw = select(
                    kind.y.greaterThan(1.5),
                    part.z.mul(bulge),
                    select(kind.y.greaterThan(0.5), swept, straight),
                ).toVar();
                const d = max(ax.sub(hw), max(part.x.sub(y), y.sub(part.y))).toVar();
                If(d.lessThan(shape), () => {
                    shape.assign(d);
                    halfW.assign(hw);
                    sided.assign(kind.x);
                    // How fast the half-width changes with height, for each profile.
                    lean.assign(select(
                        kind.y.greaterThan(1.5),
                        part.z.mul(float(2).sub(upPart.mul(4))).div(bulge.max(0.25)),
                        select(kind.y.greaterThan(0.5), toTop.mul(part.z.sub(part.w)).mul(-2), part.w.sub(part.z)),
                    ).div(rise));
                });
            });
            const lp = pxm.mul(lt).div(LANTERN.scale).toVar();
            const cover = fadeOut(lp.negate(), lp, shape).toVar();
            If(cover.greaterThan(0), () => {
                const across = lx.div(halfW.max(1e-3)).clamp(-1, 1).toVar();
                // Six sides seen face on: the front face spans half the width, the flanks turn 60 degrees.
                const flank = smoothstep(0.46, 0.54, across.abs()).mul(across.sign()).mul(0.866);
                const sinF = mix(across, flank, sided).toVar();
                const cosF = sqrt(float(1).sub(sinF.mul(sinF)).max(0)).toVar();
                const flat = float(1).div(sqrt(lean.mul(lean).add(1))).toVar();
                const n = vec3(sinF.mul(flat), lean.negate().mul(flat), cosF.negate().mul(flat)).toVar();
                const lq = vec2(lx, ly).toVar();
                // Weathered granite: grain, blotches, moss on the roof and at the foot, worn pale arrises.
                const grain = gnoise(lq.mul(38)).mul(0.44).add(0.78);
                const blotch = gnoise(lq.mul(6.5).add(3.3)).mul(0.5).add(0.72);
                const ragged = gnoise(lq.mul(13)).toVar();
                const mossy = smoothstep(0.4, 0.85, n.y.add(ragged.sub(0.5).mul(0.9))).mul(0.8)
                    .add(fadeOut(0.03, 0.17, ly.add(ragged.mul(0.1))).mul(0.55))
                    .saturate();
                const arris = sided.mul(exp(across.abs().sub(0.5).div(0.07).pow2()
                    .negate()));
                const body = mix(
                    vec3(0.3, 0.29, 0.27).mul(grain).mul(blotch).mul(arris.mul(0.35).add(1)),
                    MOSS.mul(1.5).mul(ragged.mul(0.6).add(0.7)),
                    mossy,
                ).toVar();
                if (snow > 0) {
                    // Snow on every face that looks up: the roof, the platform's ledge, the plinth.
                    body.assign(mix(body, SNOW, smoothstep(0.25, 0.6, n.y.add(ragged.sub(0.5).mul(0.3))).mul(snow)));
                }
                // (The key light stands behind the garden: it wraps a little way round the flank turned
                // toward it, so a turned stone shows a lit edge and a six-sided one a lit face.)
                const wrap = smoothstep(0.3, 1.0, sinF.mul(MOON.x.sign())).pow2().mul(0.45);
                const light = MOONLIGHT.mul(dot(n, MOON).max(0).mul(1.25).add(wrap)
                    .mul(MOON_POWER))
                    .add(SKYLIGHT.mul(n.y.mul(0.4).add(0.9)))
                    .add(SANDLIGHT.mul(MOON_POWER.mul(0.16)).mul(float(0.7).sub(n.y.mul(0.3))));
                // Its own fire: the light spills on the fire box round its windows, runs along the
                // platform's rim and glows under the eaves.
                const fromFire = ly.sub(LANTERN.flame).toVar();
                const spill = exp(fromFire.abs().mul(-7)).mul(exp(ax.mul(-5))).mul(0.5)
                    .add(exp(ly.sub(0.995).abs().mul(-70)).mul(smoothstep(0.1, 0.19, ax)).mul(0.8))
                    .add(smoothstep(1.2, 1.25, ly).mul(fadeOut(1.25, 1.275, ly)).mul(1.1));
                const lantern = body.mul(light.add(WARM.mul(flame).mul(spill))).toVar();
                // The fire box's windows: paper lit from within. The front one carries a slim lattice;
                // the two on the flanks are seen aslant.
                const tallPane = smoothstep(1.035, 1.05, ly).mul(fadeOut(1.2, 1.213, ly.add(lx.mul(lx).mul(3))));
                const front = fadeOut(0.052, 0.06, ax);
                const aslant = fadeOut(0.021, 0.028, ax.sub(0.131).abs());
                const lattice = min(smoothstep(0.003, 0.008, ax), smoothstep(0.003, 0.008, fromFire.sub(0.004).abs()));
                const paper = WARM.mul(flame).mul(float(2.3).sub(fromFire.abs().mul(7)))
                    .mul(gnoise(lq.mul(70)).mul(0.14).add(0.93)).toVar();
                lantern.assign(mix(lantern, paper.mul(lattice.mul(0.86).add(0.14)), front.mul(tallPane)));
                lantern.assign(mix(lantern, paper.mul(0.55), aslant.mul(tallPane)));
                col.assign(mix(col, veil(lantern, lt, ly.mul(LANTERN.scale)), cover));
            });
        });
        // The warm air round the lamp (painted, so it glows on tiers without bloom too).
        const lampFrom = lamp.sub(eye).toVar();
        const lampOff = lampFrom.sub(dir.mul(dot(lampFrom, dir).div(reach.mul(reach)))).toVar();
        const lampAir = dot(lampOff, lampOff).toVar();
        col.addAssign(WARM.mul(flame).mul(exp(lampAir.mul(-14)).mul(0.11).add(exp(lampAir.mul(-1.2)).mul(0.025))));

        // The stones, sphere-traced: each is an ellipsoid cut by fracture planes, weathered by noise.
        /** Lichen is crusty, never a flat coat: break each patch up into rosettes. */
        const speckle = (at) => smoothstep(0.35, 0.6, gnoise3(at.mul(29).add(4.4))).mul(0.7).add(0.3);
        // Only rays that pass near a group of stones march, and only through that group's own field:
        // the nearest group first, a farther one only when the ray came through the nearer untouched.
        const a = dot(dir, dir).toVar();
        const best = float(1e4).toVar();
        const bestT = float(0).toVar();
        const hit = float(0).toVar();
        const group = float(0).toVar();
        NEAR_FIRST.forEach((g) => {
            const bound = BOUNDS[g];
            If(hit.lessThan(0.5), () => {
                const centre = vec3(
                    float(bound.centre[0]).add(spread.sub(1).mul(bound.home)),
                    bound.centre[1],
                    bound.centre[2],
                );
                const oc = eye.sub(centre).toVar();
                const b = dot(oc, dir).toVar();
                const disc = b.mul(b).sub(a.mul(dot(oc, oc).sub(bound.radius * bound.radius))).toVar();
                If(disc.greaterThan(0), () => {
                    const s = sqrt(disc).toVar();
                    const t = b.negate().sub(s).div(a).max(0.1)
                        .toVar();
                    const tEnd = min(b.negate().add(s).div(a), tg.add(0.1)).toVar();
                    Loop(marchSteps, () => {
                        If(t.greaterThan(tEnd), () => {
                            Break();
                        });
                        const d = stoneFields[g](eye.add(dir.mul(t)), spread).toVar();
                        const ratio = d.div(pxm.mul(t)).toVar();
                        If(ratio.lessThan(best), () => {
                            best.assign(ratio);
                            bestT.assign(t);
                            group.assign(g);
                        });
                        If(ratio.lessThan(0.25), () => {
                            hit.assign(1);
                            Break();
                        });
                        t.addAssign(d.mul(0.85).max(0.002));
                    });
                });
            });
        });
        /** The field of the group the ray met (one call runs; whole regions of pixels take the same one). */
        const rockField = (where) => {
            const d = float(0).toVar();
            If(group.lessThan(0.5), () => {
                d.assign(stoneFields[0](where, spread));
            }).ElseIf(group.lessThan(1.5), () => {
                d.assign(stoneFields[1](where, spread));
            }).Else(() => {
                d.assign(stoneFields[2](where, spread));
            });
            return d;
        };
        If(best.lessThan(1), () => {
            const at = eye.add(dir.mul(bestT)).toVar();
            const pixel = pxm.mul(bestT).toVar();
            // A soft outer fringe from the closest approach; the stone's foot meets the sand softly.
            const cover = select(hit.greaterThan(0.5), float(1), float(1).sub(best).mul(0.5).saturate())
                .mul(at.y.div(pixel).add(0.5).saturate())
                .toVar();
            If(cover.greaterThan(0.002), () => {
                const e = 0.0035;
                const probe = (o) => {
                    const where = at.add(o).toVar();
                    return rockField(where).sub(grit(where)).toVar();
                };
                const k1 = vec3(1, -1, -1);
                const k2 = vec3(-1, -1, 1);
                const k3 = vec3(-1, 1, -1);
                const k4 = vec3(1, 1, 1);
                const p1 = probe(k1.mul(e));
                const p2 = probe(k2.mul(e));
                const p3 = probe(k3.mul(e));
                const p4 = probe(k4.mul(e));
                const normal = normalize(k1.mul(p1).add(k2.mul(p2)).add(k3.mul(p3)).add(k4.mul(p4))
                    .add(vec3(0, 1e-6, 0))).toVar();
                // Creases between the stones' faces stay dark: how open the surface is a hand away.
                const open = rockField(at.add(normal.mul(0.07)).toVar()).div(0.07).saturate().mul(0.55)
                    .add(0.45)
                    .toVar();
                // The stone's own shadow (a ledge shading the face below it), a short soft march.
                const sun = float(1).toVar();
                const st = float(0.04).toVar();
                Loop(shadowSteps, () => {
                    const h = rockField(at.add(MOON.mul(st)).toVar()).toVar();
                    sun.assign(min(sun, h.mul(10).div(st).saturate()));
                    // Once the shade is total no later step can lift it (min with a value >= 0): stop.
                    If(sun.lessThanEqual(0), () => {
                        Break();
                    });
                    st.addAssign(h.max(0.03));
                });
                const tint = gnoise3(at.mul(0.45)).toVar();
                const crack = fadeOut(0.0, 0.03, gnoise3(at.mul(3.1).add(1.7)).sub(0.5).abs())
                    .mul(fadeOut(0.5, 0.8, open)).toVar();
                // Lichen: a few broad pale patches, and small round spots scattered over the faces.
                const lichen = max(
                    smoothstep(0.63, 0.7, gnoise3(at.mul(4.3).add(8.1))).mul(speckle(at))
                        .mul(smoothstep(-0.1, 0.5, normal.y)),
                    smoothstep(0.72, 0.78, gnoise3(at.mul(17).add(2.9))).mul(0.8),
                ).mul(normal.y.mul(0.5).add(0.5));
                const mossy = smoothstep(0.55, 0.9, normal.y.add(tint.sub(0.5).mul(0.8)))
                    .add(fadeOut(0.05, 0.28, at.y.add(tint.sub(0.5).mul(0.3)))).saturate()
                    .toVar();
                const stoneTone = mix(vec3(0.9, 0.95, 1.03), vec3(1.05, 1.0, 0.94), tint);
                // Granite grain and the pits the weather has opened (the bump's own low points stay dark).
                const speck = gnoise3(at.mul(43)).sub(0.5).mul(fadeOut(0.003, 0.012, pixel)).mul(0.6)
                    .add(1);
                const pits = grit(at).div(0.07).add(0.5).saturate()
                    .mul(0.6)
                    .add(0.55)
                    .toVar();
                // Weathering: blotches of darker stone, and rain stains running down the faces.
                const blotch = gnoise3(at.mul(3.3).add(5.5)).mul(0.9).add(0.55);
                const stain = smoothstep(0.45, 0.75, gnoise3(vec3(at.x.mul(9), at.y.mul(0.9), at.z.mul(9)))).mul(0.45);
                const albedo = mix(
                    mix(ROCK.mul(stoneTone).mul(blotch).mul(speck).mul(float(1).sub(stain)), LICHEN, lichen.mul(0.65)),
                    MOSS.mul(speckle(at.mul(0.45)).mul(0.9).add(0.35)),
                    mossy.mul(0.85),
                )
                    .mul(float(1).sub(crack.mul(0.7))).toVar();
                if (snow > 0) {
                    // Snow on every face that looks up, thinning off the steeper ones.
                    const lying = smoothstep(0.58, 0.84, normal.y.add(tint.sub(0.5).mul(0.4)));
                    albedo.assign(mix(albedo, SNOW, lying.mul(snow)));
                }
                const ndl = dot(normal, MOON).toVar();
                // Turned from the moon (ndl.max(0) is 0) or in full shade (sun 0) the direct light is exactly
                // 0: read the cloud shade only where it lights the stone.
                const direct = float(0).toVar();
                If(ndl.greaterThan(0).and(sun.greaterThan(0)), () => {
                    direct.assign(smoothstep(-0.05, 0.3, ndl).mul(ndl.max(0)).mul(sun).mul(cloudShade(at.x, at.z)));
                });
                const fill = dot(normal, BOUNCE).mul(0.5).add(0.5).toVar();
                const ambient = SKYLIGHT.mul(normal.y.mul(0.4).add(0.6))
                    .add(SANDLIGHT.mul(MOON_POWER.mul(0.5)).mul(fill.mul(fill))
                        .mul(fadeOut(0.0, 1.4, at.y).mul(0.4).add(0.6)));
                const foot = smoothstep(0.0, 0.25, at.y).mul(0.4).add(0.6);
                const light = MOONLIGHT.mul(direct.mul(MOON_POWER)).add(ambient.mul(open));
                const stone = albedo.mul(light).mul(foot).mul(pits)
                    .toVar();
                // A damp sheen on the tops, a cool rim where the surface turns from the eye toward the moon.
                const wet = look.wet
                    ? smoothstep(-0.2, 0.9, normal.y).mul(float(1).sub(mossy.mul(0.4))).mul(1.6)
                    : smoothstep(0.3, 0.9, normal.y).mul(float(1).sub(mossy.mul(0.6)));
                stone.addAssign(MOONLIGHT.mul(power(dot(normal, half).max(0), 32)).mul(wet.mul(0.7).add(0.04)).mul(sun)
                    .mul(MOON_POWER));
                const facing = float(1).sub(dot(normal, view.negate()).saturate());
                stone.addAssign(MOONLIGHT.mul(power(facing, 4)).mul(ndl.max(0)).mul(sun).mul(0.32));
                stone.addAssign(lampOn(at, normal).mul(albedo).mul(0.84).mul(open));
                // The breath ring lights the foot of a stone as it passes.
                const near = ringDistance(islandField(at.x, at.z, GROUPS[0].island, spread), ringSqueeze)
                    .sub(ringAt).toVar();
                // (Its light comes up off the sand: faces turned down and out take most of it.)
                const fromSand = normal.y.negate().add(0.35).saturate().mul(0.7)
                    .add(0.3);
                stone.addAssign(RING_LIGHT.mul(albedo).mul(exp(near.mul(near).mul(-9)))
                    .mul(exp(at.y.mul(-4)))
                    .mul(fromSand)
                    .mul(0.42));
                col.assign(mix(col, veil(stone, bestT, at.y, 0.2), cover));
            });
        });

        if (look.bird) {
            // Now and then a bird crosses the upper frame, wings beating slowly: a dark silhouette
            // against the bright sky and the snow or the afterglow.
            const flight = eventWindow(u.time, float(29), float(12), float(0.75), u.seed.mul(17.3).add(8.8)).toVar();
            const birdShow = flight.x.mul(u.life).toVar();
            If(birdShow.greaterThan(0.001), () => {
                const heading = select(hash21(vec2(flight.z, 2.2)).greaterThan(0.5), float(1), float(-1)).toVar();
                const top = u.ext.y.sub(u.focus);
                const bx = mix(u.ext.x.negate().sub(0.2), u.ext.x.add(0.2), flight.y).mul(heading);
                const by = top.sub(mix(float(0.1), float(0.26), hash21(vec2(flight.z, 5.1))))
                    .add(sin(flight.y.mul(3.8).add(flight.z.mul(9))).mul(0.03));
                const bq = layer(p, u, 1.5).sub(vec2(bx, by)).div(0.072).toVar();
                const flap = sin(u.time.mul(5.5).add(flight.z.mul(20))).toVar();
                const ax = bq.x.abs().toVar();
                // Each wing an arched blade from the body to its tip, raised or lowered by the beat.
                const wingY = ax.mul(0.9).sub(ax.mul(ax).mul(0.4)).mul(flap.mul(0.6)).add(ax.mul(0.12));
                const thick = float(1).sub(ax).max(0).pow(0.7)
                    .mul(0.12)
                    .add(0.02);
                const wing = fadeOut(thick.sub(0.05), thick.add(0.05), bq.y.sub(wingY).abs())
                    .mul(fadeOut(0.95, 1.02, ax));
                const body = fadeOut(0.85, 1.15, vec2(bq.x.div(0.24), bq.y.add(0.03).div(0.09)).length());
                const bird = max(wing, body).mul(birdShow).mul(0.88);
                col.assign(mix(col, vec3(0.012, 0.011, 0.016).add(HAZE.mul(0.2)), bird));
            });
        }

        // A Japanese maple reaches in over the top-right corner, near the lens and out of focus. Its
        // leaves are backlit by the moon behind them: they glow a deep translucent crimson.
        const corner = vec2(u.ext.x, u.ext.y.sub(u.focus));
        // The branch sways about the corner, and dips a little with each in-breath.
        const sway = u.time.mul(0.42).sin().mul(0.012).add(breath.mul(0.01));
        const mq = turn(layer(p, u, MAPLE_K).sub(corner), sway).toVar();
        If(mq.x.greaterThan(MAPLE.left).and(mq.y.greaterThan(MAPLE.low)), () => {
            const blur = float(0.011);
            const bark = float(0).toVar();
            const upper = float(0).toVar();
            Loop(tables.segments.count, ({ i }) => {
                const seg = row(tables.segments, i, 0).toVar();
                const wide = row(tables.segments, i, 1).toVar();
                const ba = seg.zw.sub(seg.xy).toVar();
                const pa = mq.sub(seg.xy).toVar();
                const h = dot(pa, ba).div(wide.z).saturate().toVar();
                const off = pa.sub(ba.mul(h)).toVar();
                const width = mix(wide.x, wide.y, h).toVar();
                const m = fadeOut(width.sub(blur), width.add(blur), off.length()).toVar();
                upper.assign(max(upper, m.mul(smoothstep(0.0, 1.0, off.y.div(width)))));
                bark.assign(max(bark, m));
            });
            let twig = vec3(0.004, 0.003, 0.003).add(MOONLIGHT.mul(upper).mul(0.025));
            if (snow > 0) {
                // Snow lies along the top of the bough and every twig.
                twig = mix(twig, SNOW.mul(SKYLIGHT.mul(1.4).add(MOONLIGHT.mul(MOON_POWER.mul(0.2)))), upper.mul(snow));
            }
            if (look.leaves === 'none') {
                col.assign(mix(col, twig, bark.mul(0.97)));
            } else {
                const blossom = look.leaves === 'blossom';
                const leaf = float(0).toVar();
                const vein = float(0).toVar();
                const depth = float(0).toVar();
                const hue = float(0).toVar();
                const outTo = float(0).toVar();
                Loop(tables.leaves.count, ({ i }) => {
                    const place = row(tables.leaves, i, 0).toVar();
                    const leafLook = row(tables.leaves, i, 1).toVar();
                    const flutter = u.time.mul(leafLook.y).add(leafLook.z).sin().mul(0.08);
                    // Blossoms are smaller than the maple's leaves.
                    const size = blossom ? place.w.mul(0.62) : place.w;
                    const local = turn(mq.sub(place.xy), place.z.add(flutter)).div(size).toVar();
                    const r = local.length().toVar();
                    const soft = blur.div(size).toVar();
                    // Every outline lies within 1 of the leaf's centre (a blossom's within 0.95): farther out
                    // its mask is exactly 0, and depth, leaf and vein stay as they are.
                    If(r.lessThan(soft.add(1.05)), () => {
                        // Five lobes (|sin| keeps the atan seam at the stem; nudged off the origin: atan(0, 0)
                        // is undefined in GLSL).
                        const angle = local.x.atan(local.y.add(1e-5)).toVar();
                        const lobe = float(1).sub(angle.mul(blossom ? 2.5 : MOMIJI / 2).sin().abs()).toVar();
                        // Maple: a small palm and seven slender lobes cut deep between, each tapering to a
                        // point, the middle one longest and the pair at the stem short. Blossom: five round
                        // petals, each notched at its tip.
                        const outline = blossom
                            ? lobe.max(1e-4).pow(0.3).mul(0.7).add(0.25)
                                .sub(exp(lobe.sub(1).mul(60)).mul(0.08))
                            : momiji(lobe, angle);
                        const m = fadeOut(outline.sub(soft), outline.add(soft), r).toVar();
                        // Later leaves lie over earlier ones.
                        depth.assign(mix(depth, leafLook.x, m));
                        hue.assign(mix(hue, leafLook.w, m));
                        outTo.assign(mix(outTo, r, m));
                        leaf.assign(max(leaf, m));
                        // Maple: the veins; blossom: the deeper pink at the heart of the flower.
                        const mark = blossom ? fadeOut(0.12, 0.4, r) : exp(lobe.sub(1).mul(r).mul(r).mul(40)).mul(0.2);
                        vein.assign(mix(vein, mark, m));
                    });
                });
                const backlit = toMoon.max(0).toVar();
                const glowLeaf = blossom
                    ? mix(MAPLE_LEAF, vec3(0.9, 0.3, 0.42), vein.mul(0.7)).mul(backlit.mul(0.16).add(0.05))
                        .mul(depth.mul(0.5).add(0.5))
                    // (Each leaf its own red; lit through, a leaf glows most toward its thin tips, least
                    // along its veins and where its neighbours shade it.)
                    : mix(MAPLE_LEAF, vec3(...(look.leafB ?? look.leaf)), hue)
                        .mul(backlit.mul(0.22).add(u.season.mul(0.07)).add(0.075)).mul(depth).mul(outTo.mul(0.7).add(0.62))
                        .mul(float(1).sub(vein));
                const redEdge = glowLeaf.mul(outTo.mul(outTo).mul(u.crest.mul(0.6).add(0.54)).add(1));
                const maple = mix(twig, redEdge, leaf.mul(float(1).sub(bark)));
                col.assign(mix(col, maple, max(leaf, bark).mul(0.97)));
            }
        });

        if (look.mistBank) {
            // Now and then a bank of mist drifts slowly across the garden and on, over half a minute.
            const bank = eventWindow(u.time, float(41), float(26), float(0.8), u.seed.mul(11.1).add(6.6)).toVar();
            const bankShow = bank.x.mul(u.life).toVar();
            If(bankShow.greaterThan(0.001), () => {
                const heading = select(hash21(vec2(bank.z, 7.7)).greaterThan(0.5), float(1), float(-1));
                const centre = mix(float(-2.4), float(2.4), bank.y).mul(heading).mul(u.ext.x.min(1.4));
                const bq = layer(p, u, 1.2).toVar();
                const lowY = mix(float(-0.25), float(0.15), hash21(vec2(bank.z, 1.9)));
                const wq = vec2(bq.x.mul(0.9).sub(bank.y.mul(heading).mul(2.2)), bq.y.mul(2.6));
                const wisp = fbm(wq.add(bank.z.mul(31)), 3);
                const across = bq.x.sub(centre).div(u.ext.x.mul(0.8)).toVar();
                const rise = bq.y.sub(lowY).div(0.5).toVar();
                const veilAmount = smoothstep(0.25, 0.65, wisp).mul(exp(across.mul(across).negate()))
                    .mul(exp(rise.mul(rise).negate())).mul(bankShow)
                    .mul(0.75);
                // Lit through by the key light: a pale veil that softens whatever lies behind it.
                col.assign(mix(col, HAZE.mul(1.5).add(MOONLIGHT.mul(MOON_POWER.mul(0.1).add(0.04))), veilAmount));
            });
        }

        if (look.rain) {
            // Fine rain, in two depths: thin streaks, slightly slanted, faint against the grey (it
            // thins out while a session holds still and is gone under reduced motion).
            const rain = float(0).toVar();
            [[70, 9.0, 0.55, 0.6], [34, 6.5, 0.4, 1.0]].forEach(([scale, speed, amount, gain]) => {
                const rq = layer(p, u, gain > 0.8 ? 2.5 : 1.3).toVar();
                const g = vec2(rq.x.add(rq.y.mul(0.1)).mul(scale), rq.y.mul(scale / 9).add(u.time.mul(speed))).toVar();
                const cell = g.floor().toVar();
                const f = g.fract().toVar();
                const h = hash22(cell.add(scale)).toVar();
                const dx = f.x.sub(h.x.mul(0.6).add(0.2)).toVar();
                const w = u.px.mul(scale).mul(0.9).max(0.02);
                const streak = exp(dx.mul(dx).div(w.mul(w)).negate())
                    .mul(smoothstep(h.y.mul(0.5), h.y.mul(0.5).add(0.12), f.y))
                    .mul(fadeOut(h.y.mul(0.5).add(0.3), h.y.mul(0.5).add(0.45), f.y))
                    .mul(step(hash21(cell.add(7.3)), amount));
                rain.addAssign(streak.mul(gain));
            });
            col.addAssign(vec3(0.62, 0.66, 0.72).mul(rain).mul(0.075).mul(u.life));
        }

        if (look.faller) {
            // Now and then a single leaf (or petal) comes down close to the lens, spiralling, turning
            // over as it falls: out of focus, slow, never a flash.
            const fall = eventWindow(u.time, float(31), float(13), float(0.7), u.seed.mul(23.9).add(1.4)).toVar();
            const fallShow = fall.x.mul(u.life).toVar();
            If(fallShow.greaterThan(0.001), () => {
                const petal = look.faller === 'petal';
                const top = u.ext.y.sub(u.focus);
                const fx = mix(float(-0.75), float(0.75), hash21(vec2(fall.z, 3.3))).mul(u.ext.x)
                    .add(sin(fall.y.mul(TAU * 1.3).add(fall.z.mul(40))).mul(0.22));
                const fy = mix(top.add(0.15), top.sub(u.ext.y.mul(2)).sub(0.15), fall.y);
                const spin = fall.y.mul(TAU * 2.2).add(fall.z.mul(TAU));
                const flip = sin(fall.y.mul(TAU * 1.7).add(fall.z.mul(13))).abs().mul(0.75).add(0.25);
                const fsize = petal ? 0.04 : 0.075;
                const fl = turn(layer(p, u, 3).sub(vec2(fx, fy)), spin).div(fsize).toVar();
                const fq = vec2(fl.x.div(flip), fl.y).toVar();
                const fr = fq.length().toVar();
                const fa = fq.x.atan(fq.y.add(1e-5)).toVar();
                let outline;
                if (petal) {
                    // One petal: broad, rounded toward its notched tip.
                    const t = fq.y.add(1).mul(0.5).saturate();
                    const halfW = sin(t.pow(0.62).mul(Math.PI)).max(0).pow(0.75).mul(0.62);
                    outline = { d: fq.x.abs().sub(halfW).max(fq.y.abs().sub(1)) };
                } else {
                    const lobe = float(1).sub(fa.mul(MOMIJI / 2).sin().abs()).toVar();
                    outline = { d: fr.sub(momiji(lobe, fa)) };
                }
                const blurred = fadeOut(-0.06, 0.06, outline.d).mul(fallShow).toVar();
                const tone = petal
                    ? MAPLE_LEAF.mul(toMoon.max(0).mul(0.14).add(0.06))
                    : MAPLE_LEAF.mul(toMoon.max(0).mul(0.1).add(0.03));
                col.assign(mix(col, tone.mul(flip.mul(0.4).add(0.6)), blurred.mul(0.92)));
            });
        }

        // The whole garden brightens as the lungs fill and dims as they empty.
        return col.mul(swell.mul(0.15).add(0.9));
    })();

    // The key light's own heading and height, which the airs turn and lift.
    const heading = Math.atan2(MOON_DIR[0], MOON_DIR[2]);
    const height = Math.asin(MOON_DIR[1]);
    const lens = { exposure: look.exposure, bloom: look.bloom.strength };
    let turned = Number.NaN;
    let lifted = Number.NaN;
    let lit = false;
    let heard = 0;
    /** Stand the airs where the practice's clock is. Allocates nothing. */
    function update(frame) {
        airs.update(frame.air, frame.seed);
        const { lift } = airs.now;
        const swing = airs.now.turn;
        if (swing !== turned || lift !== lifted) {
            turned = swing;
            lifted = lift;
            // The light never sinks to the horizon: the lowest it goes still clears the wall.
            const rise = Math.max(0.1, height + lift);
            const x = Math.sin(heading + swing) * Math.cos(rise);
            const y = Math.sin(rise);
            const z = Math.cos(heading + swing) * Math.cos(rise);
            MOON.value.set(x, y, z);
            tables.setLight(x, y, z);
        }
        // A pinned frame and the first one stand where the breath is, and so does the frame after a
        // break in the breath (the page slept, the practice moved on): no breath moves a quarter of the
        // lungs between two frames, and a guide that swept to catch up would say what the breath is not.
        const following = lit && frame.delta > 0 && Math.abs(frame.breath - heard) < 0.25;
        heard = frame.breath;
        paced.value += (frame.breath - paced.value) * (following ? 1 - Math.exp(-frame.delta * 3.2) : 1);
        swell.value += (frame.breath - swell.value) * (following ? 1 - Math.exp(-frame.delta * 2.2) : 1);
        lit = true;
        lens.exposure = look.exposure * airs.now.exposure;
        lens.bloom = look.bloom.strength * airs.now.bloom;
        frame.tune?.(lens);
    }

    return {
        backdrop,
        motes: look.motes,
        bloom: look.bloom,
        grade: look.grade,
        camera: { dolly: 0.04, drift: [0.03, 0.012], period: 70 },
        exposure: look.exposure,
        update,
    };
}
