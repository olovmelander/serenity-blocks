/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Volcanic Fire — an erupting caldera at night. A fountain of molten rock rises from the middle
 * of a lava lake with every in-breath, towers, and falls back on the release.
 *
 * Painted in depth, far to near: a night sky under an ash ceiling whose billows the eruption
 * lights from below (stars in its gaps); a far, pale range; a volcanic cone in front of it, its
 * gullied flanks catching the eruption's red on one side, lava rivers running down them; the
 * caldera's far wall, lit at its foot by the lake; the plume of fume and ash that rises off the
 * lake behind the fountain, lit orange-red from below and darkening into the night; the lava lake
 * in perspective, its cooling black crust broken into drifting plates with incandescent seams,
 * thin molten patches and a glowing pool where the fountain stands; then the fountain itself.
 *
 * The fountain is rock, not flame: everything in it flies as a thrown thing does, up the middle,
 * hanging at the top, falling back down the outside in ribbons (paintFountain). Clots fly from it
 * in slow arcs and a few sparks leave its crown (real sprites, volcanic-spatter.js), embers drift
 * and cool, and hot air shimmers over the lake.
 *
 * This is the quickest rhythm of the twelve (3 s in, 2 s out, no holds) and one of the brightest
 * worlds, so it is built to soothe: the fountain's body stands steady and only fine beading
 * travels on it, the lake's glow runs out from the vent with the in-breath and draws back with
 * the out-breath, and nothing flickers, crackles or flashes.
 *
 * Moods (MOODS): the night eruption (the poster); a violet dusk with the far cone black against
 * the afterglow; a clear, starlit night with a moon, the galaxy and a quieter vent over a livelier
 * lake; an ash storm under a low red ceiling, wind-driven ash sweeping the lake. Ash falls out of
 * the plume as tumbling flakes. Every mood turns through five airs (AIRS): the ash parts to a cold
 * clear vault, the vent runs gold, it sinks to a broad crimson boil, ash veils it, and it comes
 * round. Rare events, seeded per visit: volcanic lightning as a slow glow inside the plume (never
 * a strike), and a lava bomb that arcs out over the lake and splashes down.
 */
import {
    Fn, If, dot, exp, float, log, max, mix, smoothstep, sqrt, vec2, vec3, vec4,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, fbm3, gnoise, gnoise3, hash21, hash22, heatColor, layer, ridged, softStep,
    starfield, voronoi,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import { MOTE_MOTION, MOTE_SHAPE } from '../stage/breath-motes.js';
import { createSpatter } from './volcanic-spatter.js';

/** The vent sits on the screen's centre line. */
const VENT_X = 0;
/** Lake crust: plate cells per unit of lake plane (the vent sits at depth 1, where 1 unit = 1 hero unit). */
const PLATES = 8;
/** The plume rises off the lake a little behind the vent, drifting downwind as it climbs. */
const PLUME_X = 0.06;
/** Seconds (of the fountain's own slow clock) a thrown clot takes to reach the top of its flight. */
const FLIGHT = 3;
/**
 * The low column's lumps of melt: how big one is across (hero units, about the same all the way
 * up), how many pass a point per second of the fountain's clock (~1.8 a second), and how much
 * slower than the rock itself its churning skin climbs (it slows as the rock does, never speeds up).
 */
const LUMP_SIZE = 0.024;
const LUMP_PACE = 2.2;
const LUMP_SLIP = 5;
/** Up the middle of the fan the stream breaks into clots: cells across and along their flights. */
const LUMP_S = 10;
const LUMP_B = 4;
/** The falling curtain has torn into separate clots: fewer across, shorter along their flight. */
const DROP_S = 11;
const DROP_B = 5.5;
/** How long the eye holds a moving clot, in launch time: it is drawn out by that much of its path. */
const BLUR = 0.02;
/** Volcanic lightning seen through the ash: a cool violet-white, so it never reads as more fire. */
const BOLT = vec3(0.5, 0.55, 1.0);

/**
 * The airs every mood turns through, as changes to the mood's own night (the first changes
 * nothing): `deck` opens (< 0) or closes the ash ceiling, `night` tints the sky, `glow` the
 * firelight in the air and on the rock, `haze` thickens the fume over the lake, `tall` and
 * `spread` reshape the fountain, `open` parts more of the lake's seams, `flows` feeds the far
 * cone's rivers, `stars` shows more or fewer of them. `exposure`, `bloom` and `saturation` turn
 * the lens. All of them stay red and orange on black: no melt passes through grey.
 */
const AIRS = [
    {
        id: 'eruption',
        deck: 0,
        night: [1, 1, 1],
        glow: [1, 1, 1],
        haze: 1,
        tall: 1,
        spread: 1,
        open: 0,
        flows: 1,
        stars: 1,
        exposure: 1,
        bloom: 1,
        saturation: 1,
    },
    {
        // The ash parts: a cold clear vault over the fire, the fountain taller and narrower in it.
        id: 'clear-vault',
        deck: -0.26,
        night: [1.0, 1.5, 2.6],
        glow: [0.96, 1.0, 1.04],
        haze: 0.65,
        tall: 1.1,
        spread: 0.82,
        open: -0.03,
        flows: 1.2,
        stars: 2.2,
        exposure: 1.0,
        bloom: 0.94,
        saturation: 1.02,
    },
    {
        // The vent runs hot: more gold in the light, the lake's seams opening.
        id: 'gold-fire',
        deck: -0.08,
        night: [1.0, 1.15, 1.5],
        glow: [1.0, 1.22, 1.12],
        haze: 0.9,
        tall: 1.1,
        spread: 1.0,
        open: 0.08,
        flows: 1.0,
        stars: 1.2,
        exposure: 0.97,
        bloom: 1.08,
        saturation: 1.0,
    },
    {
        // It sinks to a broad boil, and everything goes deep red: the rivers on the cone run full.
        id: 'crimson',
        deck: 0.12,
        night: [1.5, 0.85, 0.95],
        glow: [1.1, 0.68, 0.72],
        haze: 1.4,
        tall: 0.8,
        spread: 1.42,
        open: 0.1,
        flows: 1.5,
        stars: 0.5,
        exposure: 1.05,
        bloom: 1.14,
        saturation: 1.06,
    },
    {
        // Ash comes over and fume fills the caldera: the fire seen through a veil.
        id: 'ash-veil',
        deck: 0.32,
        night: [1.1, 0.95, 0.9],
        glow: [0.96, 0.9, 0.84],
        haze: 1.9,
        tall: 0.93,
        spread: 1.08,
        open: -0.04,
        flows: 0.65,
        stars: 0,
        exposure: 1.07,
        bloom: 1.05,
        saturation: 0.92,
    },
];

/** A mood's colours as nodes (linear RGB). */
function paletteOf(mood) {
    const c = mood.colors;
    return {
        NIGHT: vec3(...c.night),
        SKY_GLOW: vec3(...c.skyGlow),
        ASH: vec3(...c.ash),
        FIRELIGHT: vec3(...c.firelight),
        EMBER: vec3(...c.ember),
        BASALT: vec3(...c.basalt),
        HAZE: vec3(...c.haze),
        SEAM_TINT: vec3(...c.seamTint),
    };
}

/**
 * Where things sit, in hero units (plain JS numbers or uniform nodes). Tall screens sink the lake and
 * stretch the fountain and the plume, so the sky never stands empty above a small fire.
 *   horizon: the lake plane's vanishing line (hidden behind the far wall)
 *   base:    the vent, where the fountain meets the lake
 *   camH:    the eye's height above the lake, chosen so the vent sits at depth 1 (parallax k = 1)
 *   shore:   the lake's far shore at the foot of the far wall
 *   reach:   how much taller the fountain and the plume stand on tall screens
 */
function calderaLayout(tall) {
    const t = float(tall);
    const horizon = t.mul(-0.22).add(0.12);
    const base = t.mul(-0.3).sub(0.25);
    return {
        horizon,
        base,
        camH: horizon.sub(base),
        shore: base.add(0.19).add(t.mul(0.05)),
        reach: t.mul(0.45).add(1),
    };
}

/**
 * The fountain's height: a low boil at empty lungs, a tall column at full ones. `scale` < 1 is a
 * quieter vent (the starlit lake's), whose leap is smaller but still follows every breath.
 */
const fountainHeight = (surge, reach, scale = 1) => surge.mul(0.52 * scale).add(0.42 * (0.5 + 0.5 * scale)).mul(reach);

/** The far wall's skyline in its own layer: a bowl that climbs toward the frame, crags on top. */
function wallSkyline(x, u, L) {
    const e = x.div(u.ext.x);
    const crags = ridged(vec2(x.mul(1.6), 4.2), 4).sub(0.45).mul(0.12);
    const notch = gnoise(vec2(x.mul(8.5), 1.3)).sub(0.5).mul(0.03);
    return L.shore.add(0.13).add(e.mul(e).mul(0.16)).add(crags).add(notch);
}

/** The distant volcano's skyline: a broad cone off to one side, a long shoulder on the other. */
function slopeSkyline(x, u, L) {
    const peakX = u.ext.x.mul(-0.55).toVar();
    const dx = x.sub(peakX).toVar();
    const cone = L.shore.add(0.56).sub(sqrt(dx.mul(dx).add(0.006)).mul(0.52))
        .sub(exp(dx.mul(dx).mul(-900)).mul(0.025));
    const shoulderX = u.ext.x.mul(0.62);
    const sx = x.sub(shoulderX).toVar();
    const shoulder = L.shore.add(0.27).sub(sqrt(sx.mul(sx).add(0.03)).mul(0.22));
    const rough = ridged(vec2(x.mul(2.6), 9.1), 3).sub(0.5).mul(0.05);
    return max(cone, shoulder).add(rough);
}

/** A seam of width `width` (cell units) seen through a pixel `footprint` wide: far seams widen and dim. */
const seamGlow = (seam, width, footprint) => {
    const spread = width.mul(width).add(footprint.mul(footprint)).toVar();
    return exp(seam.mul(seam).div(spread).negate()).mul(width.div(sqrt(spread)));
};

/**
 * How thick and lit the fume lies along the far shore (1) or how thin, over a stretch of old dark
 * crust (0): `x` across the lake's layer, `depth` into it. The wall's foot reads it at the shore's
 * depth, where its layer and the lake's meet, so the stretches run on unbroken across the shoreline.
 */
const shoreAir = (x, depth, u) => smoothstep(0.3, 0.7, gnoise(vec2(
    x.mul(2.1).add(u.seed.mul(7.7)).add(u.time.mul(0.006)),
    depth.mul(0.3).add(1.3),
)));

/**
 * A gentle, drifting warp for smoke: fbm sampled through it rolls rather than marbles (the shared
 * warpedFbm pushes hard enough to marble).
 */
function billowRoll(p, drift) {
    const q = p.mul(0.8);
    return vec2(fbm(q.add(vec2(0, drift)), 2), fbm(q.add(vec2(5.2, 1.3)).sub(vec2(drift, 0)), 2)).mul(0.9);
}

/**
 * Lava flows on the far cone, spilling from its summit crater: where on the rim (x from the peak),
 * which way down the face (x per unit of fall below the skyline), how much they wander, seed.
 * They spread from the crater and never cross: each one wanders by a share of how far it has
 * come down, less than the gap to its neighbour.
 */
const RIVERS = [[-0.012, -0.46, 0.2, 1.3], [0.004, -0.1, 0.22, 4.1], [0.014, 0.3, 0.18, 7.7]];
/**
 * Flows that split from a river partway down: which river, where (fall), how far they lean away,
 * seed. A flow ends (crusts over) where its seed says, between 0.3 and 0.55 of the way down.
 */
const FORKS = [[0, 0.07, -0.3, 2.2], [1, 0.12, 0.28, 5.9], [2, 0.09, 0.34, 8.8], [1, 0.21, -0.24, 3.4]];
/** A thin trickle on the far shoulder: x (share of the half width), lean, meander, seed. */
const SHOULDER = [0.6, -0.12, 0.1, 2.9];

/** Night sky, the ash ceiling and the distant slopes, far to near. */
function paintSky(c) {
    const {
        ps, u, L, fire, octaves, detail, C, M, A,
    } = c;
    const {
        NIGHT, SKY_GLOW, ASH, EMBER,
    } = C;
    const tw = M.twilight;
    const sq = layer(ps, u, 0.06).toVar();
    const alt = sq.y.sub(L.shore).toVar();
    // The low sky glows with the eruption's light; above, the night closes in.
    const dx = sq.x.sub(PLUME_X).toVar();
    const plumeGlow = exp(dx.mul(dx).mul(-0.9)).toVar();
    let sky;
    if (tw) {
        // Dusk: the afterglow of a sun just set behind the far range, orange low on the horizon
        // through rose and violet to the first night overhead (or the blue of a clear night's
        // horizon, with no sun). Tall screens see more of the night.
        sky = mix(vec3(...tw.horizon), vec3(...tw.mid), smoothstep(-0.04, 0.5, alt)).toVar();
        sky.assign(mix(sky, NIGHT, smoothstep(0.3, 1.5, alt)));
        // An air's tint takes the upper sky, and leaves the afterglow its own colour.
        sky.mulAssign(mix(vec3(1), A.night, smoothstep(0.05, 0.7, alt).mul(0.7)));
        if (tw.sun) {
            const sunDx = sq.x.sub(u.ext.x.mul(tw.sunX));
            sky.addAssign(vec3(...tw.sun).mul(exp(sunDx.mul(sunDx).mul(-0.7).sub(alt.max(0).mul(4)))));
        }
    } else {
        sky = mix(SKY_GLOW, NIGHT, smoothstep(-0.12, 0.8, alt.sub(plumeGlow.mul(0.34)))).toVar();
    }
    sky.addAssign(EMBER.mul(plumeGlow).mul(exp(alt.max(0).mul(-1.8))).mul(0.035).mul(fire));
    // The ash ceiling: a high, broken deck of cloud. Its ragged edges catch the eruption's light from
    // below, brightest toward the fire; night and a few stars show through the gaps. The visit's seed
    // moves the deck, so no two visits share a sky.
    const vq = layer(ps, u, 0.1).toVar();
    const drift = u.time.mul(0.008);
    const deckAt = vec2(vq.x.mul(0.85).add(drift), vq.y.mul(1.9).sub(drift.mul(0.5)))
        .add(vec2(u.seed.mul(13.7).add(3.3), u.seed.mul(5.1).add(1.1)));
    const deck = fbm(deckAt, octaves).toVar();
    const ceiling = smoothstep(0.44, 0.6, deck.add(smoothstep(0.1, 1.1, alt).mul(0.3)).sub(0.06 - M.deck).add(A.deck))
        .toVar();
    const vx = vq.x.sub(PLUME_X).toVar();
    const underlit = exp(vx.mul(vx).mul(-0.8)).mul(exp(alt.max(0).mul(-1.1))).mul(fire).toVar();
    const edge = ceiling.mul(float(1).sub(ceiling)).mul(4).toVar();
    // The same deck a step toward the fire: where it thins that way, this billow's flank faces the
    // eruption and takes its light; where it thickens, it stands in its neighbour's shadow. Lit
    // flanks against cold dark tops give the ceiling its form (lit evenly, it was a brown murk).
    const toFire = vec2(vx.sign().mul(-0.06), -0.1);
    const nearer = fbm(deckAt.add(toFire.mul(vec2(0.85, 1.9))), 3);
    const facing = deck.sub(nearer).mul(4.5).add(0.42).saturate()
        .toVar();
    const ash = ASH.mul(deck.mul(0.6).add(0.25))
        .add(EMBER.mul(underlit).mul(facing.mul(facing).mul(ceiling).mul(0.3).add(edge.mul(0.08))))
        .toVar();
    if (tw?.cloud) {
        // The low cloud's undersides still hold the sunset (or the moon's light).
        const sunDx = vq.x.sub(u.ext.x.mul(tw.sunX));
        const afterglow = exp(alt.max(0).mul(-1.3)).mul(exp(sunDx.mul(sunDx).mul(-0.25)).mul(0.6).add(0.4));
        ash.addAssign(vec3(...tw.cloud).mul(afterglow).mul(edge.mul(0.7).add(ceiling.mul(0.3))));
    }
    // Stars only where the deck breaks, and only high above the glow. A clear night shows a faint
    // band of the galaxy, crowded with stars.
    if (M.stars > 0) {
        const sp = layer(ps, u, 0).toVar();
        let density = A.stars.mul(M.stars);
        if (M.milky > 0) {
            const across = sp.y.mul(0.94).sub(sp.x.mul(0.34)).sub(L.shore.add(0.72)).toVar();
            const lane = exp(across.mul(across).mul(-7)).toVar();
            const dust = fbm(vec2(sp.x.mul(2.2).add(sp.y.mul(0.8)), across.mul(5)).add(u.seed.mul(9.1)), 3).toVar();
            const glow = lane.mul(smoothstep(0.35, 0.75, dust)).mul(smoothstep(0.2, 0.8, alt));
            sky.addAssign(vec3(0.016, 0.018, 0.03).mul(glow).mul(M.milky));
            density = density.add(lane.mul(dust).mul(M.milky));
        }
        // The stars are exactly 0 under a closed deck and low in the glow (alt <= 0.35): skip them there.
        If(alt.greaterThan(0.35).and(ceiling.lessThan(1)), () => {
            const stars = starfield(sp, u, density).mul(float(1).sub(ceiling)).mul(smoothstep(0.35, 1.0, alt));
            sky.addAssign(stars);
        });
    }
    if (M.moon) {
        // A small, high moon in a soft halo, behind the broken deck.
        const mo = layer(ps, u, 0).sub(vec2(u.ext.x.mul(M.moon[0]), L.shore.add(M.moon[1]))).toVar();
        const md = mo.length().toVar();
        const disc = fadeOut(float(0.042).sub(u.px.mul(1.2)), float(0.042).add(u.px.mul(1.2)), md);
        const maria = gnoise(mo.mul(55).add(3.1)).mul(0.35).add(0.7);
        const halo = exp(md.mul(md).mul(-90)).mul(0.05).add(exp(md.mul(md).mul(-8)).mul(0.012));
        sky.addAssign(vec3(0.85, 0.9, 1.0).mul(disc.mul(maria).mul(0.75).add(halo)));
    }
    sky.assign(mix(sky, ash, ceiling.mul(M.deckOpacity)));

    // Distant volcanic slopes in silhouette, thin lava rivers threading down their flanks.
    const mq = layer(ps, u, 0.16).toVar();
    // The skyline never climbs past shore + 0.477. A pixel well above that fails the flanks' test (the
    // only reader of `below`) either way, so -1 stands in there and only lower pixels pay for the noise.
    const below = float(-1).toVar();
    If(mq.y.lessThan(L.shore.add(0.56).add(u.px.mul(3))), () => {
        const ridge = slopeSkyline(mq.x, u, L).toVar();
        below.assign(ridge.sub(mq.y));
    });
    const peakX = u.ext.x.mul(-0.55).toVar();
    // The far cone smoulders too: a thin plume trails downwind from its summit, lit from the crater.
    const summitY = L.shore.add(0.55).toVar();
    const above = mq.y.sub(summitY).max(0).toVar();
    const trail = mq.x.sub(peakX).sub(above.mul(above).mul(0.9)).sub(above.mul(0.15))
        .div(above.mul(0.3).add(0.025))
        .toVar();
    If(trail.abs().lessThan(3.5).and(mq.y.greaterThan(summitY.sub(0.03))), () => {
        const wisp = fbm(vec2(trail.mul(0.9), above.mul(4).sub(u.time.mul(0.05))), 3);
        const smoulder = smoothstep(0.35, 0.75, wisp.add(exp(trail.mul(trail).mul(-1.2)).mul(0.45)).sub(0.25))
            .mul(smoothstep(0.0, 0.03, above)).mul(fadeOut(0.3, 1.2, above))
            .mul(fadeOut(2.5, 3.4, trail.abs()));
        const smoke = ASH.mul(1.3).add(EMBER.mul(exp(above.mul(-3.5))).mul(0.07).mul(fire));
        sky.assign(mix(sky, smoke, smoulder.mul(0.85)));
    });
    const cdx = mq.x.sub(peakX);
    const cdy = mq.y.sub(summitY);
    // Scattered light from the distant caldera silhouettes its shoulder.
    const furnace = exp(cdx.mul(cdx).mul(-5).sub(cdy.mul(cdy).mul(12)));
    sky.addAssign(EMBER.mul(furnace).mul(u.season.mul(0.048).add(0.037)).mul(fire));
    sky.addAssign(EMBER.mul(exp(cdx.mul(cdx).mul(-260).sub(cdy.mul(cdy).mul(500)))).mul(0.1).mul(fire));
    // Behind the cone, a farther range: low, pale with distance, so the cone stands before something.
    const rq = layer(ps, u, 0.1).toVar();
    If(rq.y.lessThan(L.shore.add(0.36)), () => {
        const crest = L.shore.add(0.17).add(ridged(vec2(rq.x.mul(1.15).add(u.seed.mul(2.7)), 5.3), 3).mul(0.17));
        const paleRock = mix(sky, (tw ? vec3(...tw.mid).mul(0.5) : NIGHT.mul(1.6)), 0.72)
            .add(EMBER.mul(0.006).mul(fire));
        sky.assign(mix(sky, paleRock, softStep(0, crest.sub(rq.y), u)));
    });
    If(below.greaterThan(u.px.mul(-3)), () => {
        const fall = below.max(0).toVar();
        // Aerial perspective: the far flanks melt into the glowing haze that fills the valleys at
        // their feet, and the air just behind their skyline is lit by the eruption.
        const valley = exp(mq.y.sub(L.shore).max(0).mul(-5)).toVar();
        const haze = (tw ? vec3(...tw.horizon).mul(0.22) : SKY_GLOW.mul(1.6)).add(EMBER.mul(0.012).mul(fire));
        // Gullies run down the flanks from the skyline; the side of each that looks toward the
        // eruption takes a dull red light, the other keeps the night's cold.
        const down = vec2(mq.x.mul(7), fall.mul(1.6).add(mq.x.mul(0.8)));
        const gully = gnoise(down).toVar();
        const lee = gnoise(down.add(vec2(0.35, 0))).sub(gully).mul(2.6).add(0.5)
            .saturate();
        const cold = vec3(0.0065, 0.0044, 0.0092).mul(gully.mul(0.8).add(0.6));
        const rock = mix(cold, haze, valley.mul(0.75).add(M.thick).min(0.95))
            .add(EMBER.mul(lee).mul(fadeOut(0.0, 0.5, fall)).mul(0.043).mul(fire))
            .add(EMBER.mul(exp(fall.mul(-30))).mul(0.008))
            .toVar();
        const rivers = float(0).toVar();
        // One flow: a hot thread with a glow either side, fed in slow pulses that run down it
        // (fat and bright where fresh, crusting thin between); it widens as it comes down.
        const lavaFlow = (path, seed, from) => {
            const off = mq.x.sub(path);
            const pulse = gnoise(vec2(fall.mul(5).sub(u.time.mul(0.1)), seed + 3)).mul(1.9).sub(0.55).saturate()
                .toVar();
            const width = u.px.mul(1.1).add(fall.sub(from * 0.6).mul(0.0045).mul(pulse.add(0.4)));
            const w2 = width.mul(width).toVar();
            const thread = exp(off.mul(off).div(w2).negate()).add(exp(off.mul(off).div(w2.mul(40)).negate()).mul(0.3));
            const end = 0.3 + ((seed * 0.618) % 1) * 0.25;
            rivers.addAssign(thread.mul(pulse.mul(0.8).add(0.2)).mul(smoothstep(from + 0.01, from + 0.045, fall))
                .mul(fadeOut(end - 0.12, end + 0.06, fall)));
        };
        // A river's course: away from the crater along its lean, wandering by a share of its fall.
        const course = ([x0, lean, wiggle, seed]) => peakX.add(x0).add(fall.mul(lean))
            .add(gnoise(vec2(fall.mul(14), seed)).sub(0.5).mul(fall.mul(wiggle)));
        // Only the wedge below the crater that the flows spread over pays for them.
        If(mq.x.sub(peakX).abs().lessThan(fall.mul(0.95).add(0.04)), () => {
            const rivs = RIVERS.slice(0, detail >= 0.6 ? 3 : 2);
            const paths = rivs.map((river) => course(river).toVar());
            // The third breaks out of a vent partway down the flank, not at the crater.
            rivs.forEach(([, , , seed], i) => lavaFlow(paths[i], seed, i === 2 ? 0.05 : 0));
            FORKS.filter(([from]) => from < rivs.length).slice(0, detail >= 0.6 ? 4 : 1)
                .forEach(([from, at, lean, seed]) => {
                    // A fork leaves its river where it splits and bends gently away from it.
                    const away = fall.sub(at).max(0);
                    const wander = gnoise(vec2(fall.mul(13), seed)).sub(0.5).mul(away.mul(0.16));
                    lavaFlow(paths[from].add(away.mul(lean)).add(wander), seed, at);
                });
        });
        if (detail >= 0.6) {
            const [x0, lean, wiggle, seed] = SHOULDER;
            const wander = gnoise(vec2(fall.mul(6), seed)).sub(0.5).mul(fall.mul(wiggle));
            lavaFlow(u.ext.x.mul(x0).add(fall.mul(lean)).add(wander), seed, 0);
        }
        const flank = rock.add(heatColor(rivers.mul(0.22).add(0.36).min(0.6)).mul(rivers.min(1.2)).mul(0.7 * M.flows)
            .mul(A.flows)
            .mul(fire.mul(0.25).add(0.8)));
        sky.assign(mix(sky, flank, softStep(0, below, u)));
    });
    return sky;
}

/** The caldera's far wall: a dark, ragged silhouette whose rocky foot glows red with the lake's light. */
function paintWall(c) {
    const {
        wq, L, fire, C, M, A,
    } = c;
    const { FIRELIGHT, BASALT, HAZE } = C;
    const h = wq.y.sub(L.shore).max(0).toVar();
    // Crags and ledges: ridged noise, a little taller than wide, so the cliff reads as broken rock.
    const bend = gnoise(vec2(wq.x.mul(3.1), h.mul(3.1).add(1.9))).sub(0.5);
    const crags = ridged(vec2(wq.x.mul(9).add(bend.mul(1.5)), h.mul(13)), 3).toVar();
    const albedo = crags.mul(1.2).add(0.15).toVar();
    // The lake lights the cliff's foot all along the shore, the fountain most of all near it.
    const wx = wq.x.sub(VENT_X);
    const nearFire = exp(wx.mul(wx).mul(-1.4));
    const fromLake = exp(h.mul(-14)).mul(fire).mul(nearFire.mul(0.7).add(0.16)).toVar();
    const lit = FIRELIGHT.mul(fromLake).mul(albedo.mul(0.55).add(0.3)).mul(0.5);
    const wall = BASALT.mul(albedo).mul(0.55).add(lit).toVar();
    // Fume hangs at the cliff's foot, as thick as it lies over the far lake (paintLake's fog), so
    // the shore between them is no ruled line.
    const farFog = A.haze.mul(0.4).add(0.6).mul(0.6 + 0.35 * M.thick).min(0.97);
    const air = shoreAir(wq.x, L.camH.div(L.horizon.sub(L.shore).max(0.02)), c.u).toVar();
    return mix(wall, HAZE.mul(fire).mul(air.mul(0.6).add(0.5)), exp(h.mul(-30)).mul(farFog).mul(air.mul(0.4).add(0.6)));
}

/**
 * The plume of fume and ash boiling up off the lake behind the fountain. It is lit from below, so
 * it reads as scattered firelight: bright orange-red at its foot and over the fire, deepening to
 * red, then to dark ash as it climbs into the night. Billow undersides catch the light, tops shade.
 */
function paintPlume(c) {
    const {
        u, across, climb, fire, surge, height, plumeOctaves, C, M, bolt, L,
    } = c;
    const { FIRELIGHT, EMBER, ASH } = C;
    const drift = u.time.mul(0.045).add(u.breathInt.mul(0.012)).toVar();
    // Billows grow as they climb: height runs on a log scale through the noise.
    const v = log(climb.add(0.28)).mul(1.7).toVar();
    const coord = vec2(across.mul(1.4), v.sub(drift)).toVar();
    const rolled = coord.add(billowRoll(coord, drift)).toVar();
    const smoke = fbm(rolled, plumeOctaves).toVar();
    // Round puffs with soft creases between them ride on the smoke's own roll.
    const puffs = float(1).sub(ridged(coord.mul(1.8).add(smoke.mul(1.1)), 3));
    const billow = smoke.mul(0.65).add(puffs.mul(0.35)).toVar();
    // A defined column with a billowing silhouette, inside a wider, softer veil of fume.
    const body = exp(across.mul(across).mul(-1.6)).toVar();
    const column = smoothstep(0.42, 0.58, billow.add(body.sub(0.6)));
    const veil = smoothstep(0.3, 0.75, billow.add(exp(across.mul(across).mul(-0.5)).sub(0.75))).mul(0.45);
    const density = max(column, veil).mul(smoothstep(0.0, 0.12, climb)).mul(fadeOut(1.9, 2.5, across.abs()))
        .toVar();
    // Where the density is exactly 0 the plume's (finite) colour is mixed in by 0: skip it there.
    const glowing = vec3(0).toVar();
    If(density.greaterThan(0), () => {
        const lower = fbm(rolled.sub(vec2(0, 0.16)), 3);
        // Light from below: strongest low down and over the fire, gone by the top of the column.
        const light = exp(climb.mul(-1.6)).mul(body.mul(0.6).add(0.4)).mul(fire).mul(surge.mul(0.35).add(0.8))
            .toVar();
        // Undersides that face the fire catch it; the tops of billows fall into their own shadow.
        const facing = smoke.sub(lower).mul(5).add(0.5).saturate();
        const tint = mix(FIRELIGHT, EMBER, smoothstep(0.1, 0.9, climb));
        // The fountain lights the fume over its crown from below, so the lit patch climbs with the
        // in-breath and sinks with the release.
        const overCrown = climb.sub(height.mul(0.85)).toVar();
        const crownLit = exp(across.mul(across).mul(-2.4)).mul(exp(overCrown.max(0).mul(-3)))
            .mul(smoothstep(height.mul(-0.5), 0, overCrown)).mul(fire)
            .mul(0.5);
        const lit = tint.mul(light).add(FIRELIGHT.mul(crownLit)).mul(facing.mul(facing).mul(1.5).add(0.12))
            .mul(billow.add(0.3));
        glowing.assign(ASH.mul(billow.mul(0.8).add(0.3)).add(lit)
            .add(EMBER.mul(exp(climb.mul(-0.6))).mul(0.02).mul(fire)));
        // Volcanic lightning, seen only as light inside the ash: a lobe of the cloud glows up over a
        // second and more, a second lobe beside it answers, and both sink back. Never a strike.
        if (M.lightning.chance > 0) {
            If(bolt.x.greaterThan(0.001), () => {
                const id = bolt.z;
                // Off to one flank of the plume, above the fountain's crown.
                const flank = hash21(vec2(id, 1.3)).sub(0.5).sign()
                    .mul(mix(float(0.4), float(0.8), hash21(vec2(id, 3.9))));
                const at = vec2(flank, mix(float(0.42), float(0.78), hash21(vec2(id, 2.7))).mul(L.reach)).toVar();
                const d1 = vec2(across.sub(at.x).div(0.26), climb.sub(at.y).div(0.13));
                const shift = vec2(hash21(vec2(id, 4.1)).sub(0.5).mul(0.8), hash21(vec2(id, 5.9)).mul(0.2).add(0.05));
                const d2 = d1.sub(vec2(shift.x.div(0.26), shift.y.div(0.13)));
                const second = smoothstep(0.25, 0.5, bolt.y).mul(fadeOut(0.62, 0.95, bolt.y)).mul(bolt.x);
                const lobes = exp(dot(d1, d1).negate()).mul(bolt.x).add(exp(dot(d2, d2).negate()).mul(second).mul(0.7));
                // Light branching through the cloud: brighter veins inside the glow.
                const veins = ridged(vec2(across.mul(3.4), climb.mul(5.5)).add(id.mul(31)), 3).toVar();
                const v2 = veins.mul(veins).toVar();
                glowing.addAssign(BOLT.mul(lobes).mul(v2.mul(v2).mul(2.2).add(0.1)).mul(billow.mul(0.8).add(0.2))
                    .mul(M.lightning.gain * 0.62));
            });
        }
    });
    return vec4(glowing, density.mul(0.94 * M.plume.density));
}

/** The lava lake in perspective: drifting crust plates, open and closed seams, molten patches, the vent's pool. */
function paintLake(c) {
    const {
        ps, u, L, fire, surge, height, fine, C, M, A,
    } = c;
    const {
        BASALT, EMBER, FIRELIGHT, HAZE, SEAM_TINT,
    } = C;
    // Depth by one fixed-point step through the parallax (k = 1 at the vent's depth).
    const v0 = L.horizon.sub(ps.y).max(0.01);
    const lq = layer(ps, u, v0.div(L.camH).min(4)).toVar();
    const depth = L.camH.div(L.horizon.sub(lq.y).max(0.02)).toVar();
    // Lake plane coordinates around the vent: x across, z away from the eye.
    const lx = lq.x.mul(depth).sub(VENT_X).toVar();
    const lz = depth.sub(1).toVar();
    const ventDist2 = lx.mul(lx).add(lz.mul(lz).mul(0.7)).toVar();
    const nearVent = exp(ventDist2.mul(-7)).toVar();

    // Crust plates: irregular cells drifting with the lake's slow current. Two octaves of warp bend
    // their edges, so no two plates share a shape and the net never reads as a tiling.
    const flow = u.time.mul(0.016).add(u.breathInt.mul(0.008)).toVar();
    const P = vec2(lx.mul(0.85), lz.mul(1.15)).mul(PLATES).toVar();
    const broad = vec2(
        fbm(P.mul(0.25).add(vec2(flow.mul(2), 1.7)), 2),
        fbm(P.mul(0.25).add(vec2(4.1, flow.mul(-2))), 2),
    ).sub(0.5);
    const Pw = P.add(broad.mul(2.2)).toVar();
    const ripple = vec2(gnoise(Pw.mul(1.1).add(3.3)), gnoise(Pw.mul(1.1).add(8.8))).sub(0.5);
    const cellP = Pw.add(ripple.mul(0.5)).add(vec2(flow.mul(0.7), flow.mul(-1.1))).toVar();
    if (fine) {
        // Crust tears rather than parts along smooth arcs: a fine warp makes every seam jagged.
        cellP.addAssign(vec2(gnoise(cellP.mul(4.3).add(1.7)), gnoise(cellP.mul(4.3).add(6.1))).sub(0.5).mul(0.1));
    }
    const cells = voronoi(cellP, u.time.mul(0.05)).toVar();
    const seam = cells.y.sub(cells.x).toVar();
    // A pixel's footprint in cell units: far seams widen and dim into a glow instead of shimmering.
    const footprint = u.px.mul(PLATES).mul(depth).mul(depth.div(L.camH).add(1)).mul(0.85)
        .toVar();
    // Most joints are closed, dark lines. A slow field across the lake opens a few into hot rifts,
    // and each seam opens and closes along its own length.
    const opening = gnoise(cellP.mul(0.4).add(vec2(3.1, flow.mul(1.5)))).toVar();
    const along = gnoise(cellP.mul(1.7).add(5.1));
    const open = smoothstep(0.45, 0.8, opening.add(along.sub(0.5).mul(0.5)).add(nearVent.mul(0.3)).add(surge.mul(0.05))
        .add(M.lake.open)
        .add(A.open))
        .toVar();
    // Where the field peaks, a rift has pulled wide open into a molten channel.
    const channel = smoothstep(0.74, 0.92, opening.add(along.sub(0.5).mul(0.3))).toVar();
    // The hot front travels out beneath the cooling plates after the jet falls.
    const coolingFront = ventDist2.sqrt().sub(float(1).sub(surge).mul(1.75));
    const underflow = exp(coolingFront.mul(coolingFront).mul(-4)).mul(u.release);
    const joint = open.mul(0.029).add(0.008).add(nearVent.mul(0.008)).add(underflow.mul(0.018))
        .toVar();
    const width = joint.add(channel.mul(0.035)).toVar();
    const crack = seamGlow(seam, width, footprint).toVar();
    const ropes = fbm(P.mul(vec2(2.2, 3.4)).add(cells.z.mul(19)), 3).toVar();
    // Heat bleeds out of an open seam into the ropy skin of the plates around it.
    const bleed = seamGlow(seam, joint.mul(5), footprint).mul(open).mul(ropes.add(0.4)).toVar();
    // The crust cools away from the vent: far from it a closed joint is only a dull red line.
    const cooling = smoothstep(0.35, 2.6, ventDist2.sqrt()).toVar();
    const seamHeat = open.mul(0.22).add(0.22).add(surge.mul(0.06)).add(nearVent.mul(0.24))
        .add(channel.mul(0.1))
        .sub(cooling.mul(float(1).sub(open)).mul(0.07))
        .toVar();
    // The lake's glow breathes: with each in-breath heat runs out along the seams from the vent,
    // and with the out-breath it draws back to it.
    const fromVent = ventDist2.sqrt().toVar();
    const front = surge.mul(2.6).add(0.45);
    const warmed = fadeOut(front.sub(1.1), front, fromVent).toVar();
    // Seams stay a deeper orange than the fountain: white-yellow belongs to the hero alone.
    const glow = heatColor(seamHeat.add(warmed.mul(0.045))).mul(SEAM_TINT)
        .mul(crack.mul(open.mul(0.88).add(0.12)).add(bleed.mul(0.12)))
        .mul(warmed.mul(0.72).add(0.68))
        .toVar();
    if (fine) {
        // Where the crust is shattered, a finer craquelure splits the plates. Whole crust adds exactly
        // 0 (a finite glow times 0): only shattered crust pays for the second set of cells.
        const shattered = smoothstep(0.52, 0.72, gnoise(cellP.mul(0.23).add(9.1)).add(nearVent.mul(0.5))).toVar();
        If(shattered.greaterThan(0), () => {
            const cells2 = voronoi(cellP.mul(2.4).add(vec2(13.1, 5.7)), u.time.mul(0.07));
            const crack2 = seamGlow(cells2.y.sub(cells2.x), width.mul(0.7), footprint.mul(2.4))
                .mul(hash21(vec2(cells2.z.mul(37), 1.3)).mul(0.8).add(0.2));
            glow.addAssign(heatColor(seamHeat.mul(0.85)).mul(crack2).mul(shattered).mul(0.6));
        });
    }
    // The crust: dark basalt with ropy texture; each plate its own age and tone.
    const tone = hash22(vec2(cells.z.mul(71), 3.3)).toVar();
    const crust = BASALT.mul(ropes.mul(0.9).add(0.45)).mul(tone.x.mul(0.6).add(0.7)).toVar();
    // The ropy skin catches the red light of the rifts beside it.
    const nearRift = exp(seam.mul(seam).mul(-14)).mul(open.mul(0.8).add(0.2));
    crust.addAssign(EMBER.mul(ropes.mul(ropes)).mul(nearRift).mul(u.rest.mul(0.04).add(0.1)));
    // Glassy skin: the fountain's light pools on the plates near it, and the lit fume shines on far ones.
    const gloss = ropes.mul(1.3).sub(0.25).saturate().mul(tone.y.mul(0.6).add(0.4))
        .toVar();
    const lightPool = fire.mul(height.add(0.3)).div(ventDist2.mul(22).add(1));
    crust.addAssign(FIRELIGHT.mul(lightPool).mul(0.025).mul(ropes.add(0.2)));
    crust.addAssign(HAZE.mul(fire).mul(gloss).mul(smoothstep(0.6, 2.0, depth)).mul(0.5));
    if (M.twilight) {
        // At dusk the glassy plates also mirror the afterglow, most on the far lake.
        crust.addAssign(vec3(...M.twilight.horizon).mul(gloss).mul(smoothstep(0.7, 2.4, depth))
            .mul(M.twilight.reflect));
    }
    // Reflection: the fountain mirrored about the vent line, smeared down the lake toward the eye.
    const mirror = L.base.sub(lq.y).max(0).toVar();
    const rx = lq.x.sub(VENT_X).toVar();
    const reflWidth = height.mul(0.05).add(0.025).add(mirror.mul(0.08));
    const reflection = exp(rx.mul(rx).div(reflWidth.mul(reflWidth)).negate())
        .mul(fadeOut(0.0, height.mul(1.1).add(0.1), mirror))
        .mul(smoothstep(-0.02, 0.02, L.base.sub(lq.y)));
    crust.addAssign(vec3(1.0, 0.45, 0.13).mul(reflection).mul(gloss).mul(fire)
        .mul(0.3));
    const lake = crust.add(glow).toVar();
    // Molten patches where the crust has thinned (out in the lake, never under the lens), and the
    // vent's own boil, where crust never forms.
    const thin = fbm(vec2(lx.mul(1.5).add(flow.mul(0.6)), lz.mul(1.9).sub(flow.mul(0.9))), 3).toVar();
    const boil = exp(ventDist2.mul(-38)).toVar();
    const molten = smoothstep(0.64 - M.lake.molten, 0.68 - M.lake.molten, thin.add(boil.mul(0.6)))
        .mul(smoothstep(0.75, 1.0, depth).max(boil)).toVar();
    If(molten.greaterThan(0.001), () => {
        const swirl = fbm3(vec3(lx.mul(7), lz.mul(8), u.time.mul(0.15)), 2);
        // Far melt cools to a dull orange under the fume: a flat yellow smear on the horizon read wrong.
        const lava = heatColor(swirl.mul(0.3).add(0.36).add(boil.mul(0.24)).add(surge.mul(0.05))
            .sub(smoothstep(1.3, 3.0, depth).mul(0.14)));
        // Crust fragments float in the melt, pushed away from the vent.
        const floating = smoothstep(0.03, 0.16, seam).mul(fadeOut(0.5, 1.0, boil));
        lake.assign(mix(lake, lava, molten.mul(float(1).sub(floating.mul(0.75)))));
    });
    const pool = exp(ventDist2.mul(-260)).toVar();
    lake.addAssign(heatColor(pool.mul(0.35).add(0.55)).mul(pool).mul(fire));
    // Aerial perspective: fume over the lake swallows the far shore in lit haze.
    // It lies unevenly: over stretches of old crust it thins and dims, and the far seams there
    // show through it, so the far shore is never one even band of glow.
    const air = shoreAir(lq.x, depth, u).toVar();
    const fog = smoothstep(0.8 - M.thick, 2.3, depth).mul(0.6 + 0.35 * M.thick).mul(A.haze.mul(0.4).add(0.6))
        .mul(air.mul(0.5).add(0.5))
        .min(0.97)
        .toVar();
    lake.assign(mix(lake, HAZE.mul(fire).mul(air.mul(0.7).add(0.42)), fog));
    lake.addAssign(glow.mul(fog).mul(float(1.3).sub(air.mul(0.9))));
    return vec4(lake, softStep(lq.y, L.shore, u));
}

/**
 * Separate clots in a flight's own coordinates. The flights are cut into cells, `ns` per unit of
 * launch direction and `nb` per unit of launch time, and each cell carries one clot of its own
 * size, heat and skin: a clot keeps its cell, and so its look, for its whole flight. It is drawn
 * round on the screen and drawn out along its path by its speed (the blur a moving glow leaves
 * on the eye). Where the cells grow smaller than the clots they carry (the narrow stream at the
 * vent, the top of the flights, where they turn) the clots run together: `sharp` falls to 0 there
 * and the caller shows their mean instead.
 *   s, born  the pixel's launch direction (-1..1 across the fan) and launch time
 *   wide     screen units per unit of launch direction at this point of the flight
 *   vel      screen units the flight moves per unit of launch time (its path's tangent)
 */
function clotField(s, born, wide, vel, ns, nb, salt, u) {
    const col = s.mul(ns).add(97).toVar();
    const colId = col.floor().toVar();
    // Each launch direction throws on its own beat, so no row of clots lines up across the fan.
    const row = born.mul(nb).add(hash21(vec2(colId, salt)).mul(11.3)).toVar();
    const id = vec2(colId, row.floor()).toVar();
    const h = hash22(id.add(salt)).toVar();
    const k = hash22(id.add(salt + 5.3)).toVar();
    const o = vec2(col.fract(), row.fract()).sub(h.mul(0.3).add(0.35)).toVar();
    const cellW = wide.div(ns).toVar();
    const speed = vel.length().max(1e-4).toVar();
    // A clot (at most 0.22 of its cell across, drawn out by up to a quarter more along its path,
    // and by its blur) never reaches its cell's edge, which is 0.35 of a cell from its centre:
    // where the cell is too short for it the clot shrinks, and too small cells merge.
    const fit = speed.mul(0.35 / nb - BLUR).div(cellW.mul(0.3)).toVar();
    const sharp = smoothstep(0.45, 0.9, fit.min(cellW.div(u.px.mul(12)))).toVar();
    const radius = k.x.mul(k.x).mul(0.11).add(0.11).mul(cellW)
        .mul(fit.min(1))
        .max(1e-5)
        .toVar();
    const dx = o.x.mul(cellW).add(o.y.mul(vel.x).div(nb));
    const dy = o.y.mul(vel.y).div(nb);
    const along = dx.mul(vel.x).add(dy.mul(vel.y)).div(speed);
    const across = dx.mul(vel.y).sub(dy.mul(vel.x)).div(speed);
    // Not quite round: each clot is a little squat or tall of its own, blunt ahead and drawn out
    // a little behind, as a soft thing in flight is.
    const squat = h.y.mul(0.4).add(0.8);
    const ax = across.div(radius.mul(squat)).toVar();
    const ay = along.div(radius.div(squat).add(speed.mul(BLUR)));
    const ayT = ay.mul(ay.sign().mul(0.1).add(1.1)).toVar();
    const rr = vec2(ax, ayT).length().toVar();
    // Nor a clean ellipse: each has dents and lobes of its own (its outline's second and third
    // harmonics, turned its own way). They only ever bite inward, so it still keeps off its cell's edge.
    const g = hash22(id.add(salt + 11.9)).sub(0.5).toVar();
    const lobe = g.length().toVar();
    const cs = ax.div(rr.max(1e-3)).toVar();
    const sn = ayT.div(rr.max(1e-3)).toVar();
    const c2 = cs.mul(cs).sub(sn.mul(sn)).mul(g.x).add(cs.mul(sn).mul(2).mul(g.y));
    const c3 = cs.mul(cs.mul(cs).mul(4).sub(3)).mul(g.y)
        .add(sn.mul(float(3).sub(sn.mul(sn).mul(4))).mul(g.x));
    const d = rr.mul(c2.add(lobe).mul(0.36).add(c3.add(lobe).mul(0.22)).add(1)).toVar();
    // A soft skin: molten rock seen through its own glow has no hard rim. It softens inward, so the
    // clot reaches no farther than a crisp one would (a pixel past its edge at most).
    const aa = u.px.div(radius).max(0.08).toVar();
    return {
        shape: fadeOut(float(0.62).sub(aa), float(1).add(aa), d).mul(sharp),
        sharp,
        // Its own heat, hottest in its heart and cooler at its skin.
        heat: k.y.sub(0.5).add(fadeOut(0, 1, d).mul(0.6)),
        // Two more dice for each clot: whether it flies, and when its skin goes dark.
        roll: h.x.mul(7.31).add(k.y.mul(3.7)).fract(),
        skin: h.y.mul(5.17).add(k.x.mul(9.3)).fract(),
    };
}

/**
 * The fountain: molten rock thrown up from the vent, not flame. Everything in it flies as a thrown
 * thing does: up the middle, slowing, hanging at the top, then falling back down the outside in
 * curtains to the lake. A pixel at a given height is crossed by two of those flights, one still
 * rising (near the axis) and one falling (farther out); each is worked out in closed form, so the
 * column's body stands steady and only what it carries (beads of spray on thin jets) travels, at
 * the pace of the flight itself. Nothing licks upward and nothing flickers.
 */
function paintFountain(c) {
    const {
        fq, u, height, flow, fire, throat, crownHalf,
    } = c;
    // The whole jet leans a little, slowly, more toward its crown.
    const lean = gnoise(vec2(flow.mul(0.09), 3.7)).sub(0.5).mul(0.2);
    const x = fq.x.sub(fq.y.mul(lean)).toVar();
    // No two jets reach the same height (the outer ones much lower: the spray is a dome, a fan
    // of throws), and each one's reach changes slowly, so the crown is ragged, never level.
    // (Which jet a pixel belongs to is only roughly known before its flight is solved; the
    // reach varies slowly enough for that.)
    const about = x.div(crownHalf.mul(1.5).add(throat)).toVar();
    const reach = gnoise(vec2(about.mul(1.3).add(7.1), flow.mul(0.05))).mul(0.42).add(0.75)
        .sub(about.mul(about).mul(0.14))
        .max(0.3)
        .toVar();
    const top = height.mul(reach).toVar();
    // 0 at the lake, 1 at the top of the flight that passes through this pixel.
    const yn = fq.y.div(top).toVar();
    const light = vec3(0).toVar();
    const cover = float(0).toVar();
    const reachOut = crownHalf.mul(2).add(throat).mul(1.5);
    If(yn.lessThan(1).and(fq.y.greaterThan(-0.01)).and(x.abs().lessThan(reachOut)), () => {
        // A flight is up at t = 0..1 and down at t = 1..2; it is at this height twice, rising near
        // the axis and falling farther out. Both are solved in closed form, so the spray's body
        // stands steady and only its clots travel, each along its own arc at its own pace.
        const r = sqrt(float(1).sub(yn).max(0)).toVar();
        const ends = smoothstep(0, 0.1, float(1).sub(yn)).mul(smoothstep(-0.01, 0.02, fq.y)).toVar();

        // Rising: the jet leaves the vent white-yellow and dense, opens into a fan as it climbs, and
        // breaks into clots that cool through yellow to orange by the top of their flight.
        const tr = float(1).sub(r).toVar();
        const wr = crownHalf.mul(tr).add(throat).toVar();
        const sr = x.div(wr).toVar();
        const sr2 = sr.mul(sr).toVar();
        const bornR = flow.sub(tr.mul(FLIGHT)).toVar();
        // Low down it is one dense column of molten rock, churning as it climbs: lumps of hotter and
        // cooler melt roll over its face (foreshortened toward its sides, as on a rounded thing) and
        // drift round it as they ride up with the rock. Higher, as the column opens, they tear apart.
        // (Round the column: close to the arc sine of the share across it, and still rising past its
        // sides, where the bulges reach: a value held flat there would draw level stripes.)
        const around = sr.mul(sr2.mul(0.3).add(1)).mul(wr.div(LUMP_SIZE)).toVar();
        const rise = flow.sub(tr.mul(FLIGHT * LUMP_SLIP)).mul(LUMP_PACE).toVar();
        // The lumps come in clusters, which drift round the column as they rise.
        const cluster = gnoise(vec2(rise.mul(0.3), around.mul(0.3).add(9.1))).toVar();
        const lumpR = gnoise3(vec3(around.add(cluster.mul(1.4)), rise, flow.mul(0.12).add(3.7)))
            .mul(0.7).add(cluster.mul(0.3))
            .toVar();
        // Where a lump is only a few pixels across (the throat, a small screen) the lumps merge into
        // the column's glow.
        const seen = smoothstep(2.5, 6, u.px.reciprocal().mul(LUMP_SIZE * 0.5)).toVar();
        const tear = smoothstep(0.1, 0.8, tr).toVar();
        const gapAt = tear.mul(0.2).add(0.3);
        const lumps = smoothstep(gapAt.sub(0.08), gapAt.add(0.08), lumpR).toVar();
        // The column's sides bulge where a lump passes, so its outline is lumpy, never ruled.
        const sb = sr.div(lumpR.sub(0.5).mul(0.55).mul(seen).add(1)).toVar();
        const sb2 = sb.mul(sb);
        // Between the lumps low down is more melt, a shade dimmer; higher up, gaps.
        const between = mix(float(0.72), float(0.35), tear);
        const stream = exp(sb2.mul(sb2).mul(-1.4)).mul(mix(float(0.85), mix(between, float(1), lumps), seen));
        // Which launch directions throw clots higher up: a few thicker jets in the fan.
        const jetsR = gnoise(vec2(sr.mul(6.5), flow.mul(0.04))).toVar();
        const profileR = exp(sr2.mul(sr2).mul(-1.4)).toVar();
        // As it climbs it breaks into clots, which merge again into the crown where they turn.
        const velR = vec2(sr.mul(crownHalf).negate(), top.mul(-2).mul(r)).div(FLIGHT);
        const dropR = clotField(sr, bornR, wr, velR, LUMP_S, LUMP_B, 7.3, u);
        const shareR = profileR.mul(jetsR.mul(0.5).add(0.7)).toVar();
        const fliesR = smoothstep(dropR.roll.sub(0.06), dropR.roll.add(0.06), shareR).toVar();
        // A few clots at the fan's upper edges have skinned over and fly dark.
        const darkShare = smoothstep(0.5, 0.95, tr).mul(sr2).mul(0.45);
        const darkR = smoothstep(dropR.skin.sub(0.15), dropR.skin.add(0.15), darkShare).toVar();
        const breakUp = smoothstep(0.35, 0.85, tr).toVar();
        const clotR = dropR.shape.mul(fliesR).toVar();
        // The stream, the clots it breaks into, and the glowing spray between them, each at its own
        // heat (a clot's own heat is its alone: given to the spray round it, it would show its cell).
        // Slow, unequal braids of hot lava with darker seams between them.
        const braid = jetsR.mul(0.7).add(cluster.mul(0.3));
        const streamR = stream.mul(float(1).sub(breakUp)).mul(braid.mul(0.53).add(0.59)).toVar();
        const lumpsR = clotR.mul(float(1).sub(darkR)).mul(breakUp).toVar();
        const hazeR = shareR.mul(float(0.7).sub(dropR.sharp.mul(0.3))).mul(breakUp).toVar();
        const densR = streamR.add(lumpsR).add(hazeR).mul(ends).toVar();
        const tx = x.div(throat.mul(1.4));
        const core = exp(tx.mul(tx).negate()).mul(fadeOut(0.0, 0.4, yn)).mul(0.1);
        const heatR = float(0.74).add(braid.mul(0.17)).sub(tr.mul(0.49)).sub(sr2.mul(0.1))
            .add(core)
            .toVar();
        // Each lump is hottest in its heart; the melt between them has cooled a shade.
        const lumpHeat = lumpR.sub(0.5).mul(0.4).sub(float(1).sub(lumps).mul(0.08)).mul(seen);
        const glowR = heatColor(heatR.add(lumpHeat)).mul(streamR)
            .add(heatColor(heatR.add(dropR.heat.mul(0.16))).mul(lumpsR))
            .add(heatColor(heatR).mul(hazeR))
            .mul(ends);

        // Falling: cooled to orange and deep red, sparser as it spreads, coming down outside the
        // rising jet in a broad curtain.
        const fallen = r.toVar();
        const wf = crownHalf.mul(r.add(1)).add(throat).toVar();
        const sf = x.div(wf).toVar();
        const sf2 = sf.mul(sf).toVar();
        const bornF = flow.sub(r.add(1).mul(FLIGHT)).toVar();
        const jetsF = gnoise(vec2(sf.mul(4.4).add(4.7), flow.mul(0.04))).toVar();
        const velF = vec2(sf.mul(crownHalf).negate(), top.mul(2).mul(r)).div(FLIGHT);
        const dropF = clotField(sf, bornF, wf, velF, DROP_S, DROP_B, 31.7, u);
        const sharpF = dropF.sharp;
        // Most launch directions carry a clot at a time near the jet, few out at the curtain's
        // edge, and fewer as they fall and spread: it has no outline, only its last clots.
        const profileF = exp(sf2.mul(-0.9)).toVar();
        const shareF = profileF.mul(jetsF.mul(0.5).add(0.6)).mul(float(1).sub(fallen.mul(0.45))).toVar();
        const clotF = dropF.shape.mul(smoothstep(dropF.roll.sub(0.06), dropF.roll.add(0.06), shareF)).toVar();
        // A falling clot darkens gradually as its skin cools: more of them the farther they fall.
        const darkF = smoothstep(dropF.skin.sub(0.15), dropF.skin.add(0.15), fallen.mul(0.35).add(0.06)).toVar();
        // Between the clots, a veil of finer spray streaming down with them.
        // It is thickest close outside the jet and thins as it spreads and falls.
        const veilF = smoothstep(0.2, 0.85, gnoise(vec2(sf.mul(9).add(4.1), bornF.mul(2.2)))).mul(0.65).add(0.35)
            .mul(exp(sf2.mul(-1.6)))
            .mul(float(1).sub(fallen.mul(0.6)));
        const lumpsF = clotF.mul(float(1).sub(darkF)).toVar();
        const hazeF = veilF.mul(0.48).add(shareF.mul(float(1).sub(sharpF)).mul(0.3)).toVar();
        const densF = lumpsF.add(hazeF).mul(ends).toVar();
        const heatF = float(0.6).sub(fallen.mul(0.32)).sub(sf2.mul(0.06)).toVar();
        const glowF = heatColor(heatF.add(dropF.heat.mul(0.18))).mul(lumpsF).add(heatColor(heatF).mul(hazeF)).mul(ends);

        // Clots that have crusted over: dark rock, seen against the glow behind them.
        const crustR = clotR.mul(darkR).mul(breakUp);
        const crustF = clotF.mul(darkF);
        const crust = max(crustR, crustF).mul(ends).toVar();

        // Where the flights turn, the rock hangs a moment and the crown glows as a mass.
        const hang = exp(r.mul(r).mul(-8)).mul(profileR).mul(ends).mul(0.45);
        const glow = glowR.add(glowF.mul(1.1)).add(heatColor(float(0.6)).mul(hang));
        // Skinned-over rock is not black: dull red where its crust is thin, lit a little by the fire.
        light.assign(glow.mul(float(1).sub(crust.mul(0.94))).add(heatColor(float(0.3)).mul(crust).mul(0.3)));
        const spray = float(1).sub(float(1).sub(densR.mul(0.95)).mul(float(1).sub(densF.mul(0.75))));
        cover.assign(max(spray, crust));
    });
    // The boil: a dome of molten lava heaving slowly up where the jet leaves the lake.
    const domeW = height.mul(0.1).add(0.07);
    const domeH = height.mul(0.04).add(0.035);
    const heave = gnoise(vec2(fq.x.mul(22), fq.y.mul(12).sub(flow.mul(0.45)))).sub(0.5);
    const dome = exp(fq.x.mul(fq.x).div(domeW.mul(domeW)).add(fq.y.mul(fq.y).div(domeH.mul(domeH))).negate())
        .mul(heave.mul(0.4).add(0.88))
        .mul(smoothstep(-0.06, -0.035, fq.y))
        .toVar();
    // Its heat, not only its cover, falls off outward: a white-yellow heart, an orange rim.
    light.assign(max(light, heatColor(dome.mul(0.95))));
    cover.assign(max(cover, smoothstep(0.06, 0.3, dome)));
    return vec4(light.mul(fire.mul(0.3).add(0.8)), cover.mul(0.92));
}

/**
 * A lava bomb: now and then the fountain hurls one big clot high and wide. It arcs out over the
 * lake trailing light, lands with a ring running out over the crust and a pool of glow that cools
 * away over a second and more. Small and moving: a glint, never a flash.
 */
function paintBomb(c, ev) {
    const {
        fq, u, height, C,
    } = c;
    const id = ev.z;
    const side = hash21(vec2(id, 1.7)).sub(0.5).sign();
    const reach = mix(float(0.32), float(0.72), hash21(vec2(id, 2.3))).mul(u.ext.x.min(1.5)).mul(side).toVar();
    const landY = mix(float(-0.03), float(-0.12), hash21(vec2(id, 3.1))).toVar();
    const startY = height.mul(0.55).toVar();
    const arc = height.mul(mix(float(0.45), float(0.8), hash21(vec2(id, 4.7)))).add(0.12).toVar();
    // The flight takes the first 60 % of the event, the splash the rest.
    const q = ev.y.div(0.6).toVar();
    const flying = fadeOut(0.97, 1.0, q).mul(smoothstep(0, 0.08, q));
    const head = vec2(reach.mul(q), mix(startY, landY, q).add(arc.mul(4).mul(q).mul(float(1).sub(q)))).toVar();
    const vel = vec2(reach, landY.sub(startY).add(arc.mul(4).mul(float(1).sub(q.mul(2))))).toVar();
    const dir = vel.div(vel.length().max(1e-4)).toVar();
    const rel = fq.sub(head).toVar();
    const behind = dot(rel, dir).negate().toVar();
    const off = rel.add(dir.mul(behind)).length();
    const w = u.px.mul(1.6).add(0.0035).toVar();
    const trail = exp(off.mul(off).div(w.mul(w)).negate()).mul(smoothstep(0, 0.004, behind))
        .mul(fadeOut(0, 0.11, behind));
    const r2 = dot(rel, rel).toVar();
    const core = exp(r2.div(w.mul(w).mul(2.5)).negate());
    const halo = exp(r2.div(0.0022).negate()).mul(0.07);
    const flight = heatColor(float(0.95).sub(q.mul(0.3))).mul(core.mul(1.5).add(trail.mul(0.6)).add(halo)).mul(flying);
    // The splash, flattened by the lake's perspective.
    const sp = ev.y.sub(0.6).div(0.4).saturate().toVar();
    const o = vec2(fq.x.sub(reach), fq.y.sub(landY).div(0.3));
    const rr = o.length().toVar();
    const cool = float(1).sub(sp).toVar();
    const ringD = rr.sub(sqrt(sp).mul(0.085).add(0.008)).div(0.0075);
    const ring = exp(ringD.mul(ringD).negate()).mul(cool.mul(cool));
    const pool = exp(rr.mul(rr).div(0.0011).negate()).mul(cool.mul(cool).mul(cool));
    const wide = exp(rr.mul(rr).div(0.012).negate()).mul(cool.mul(cool)).mul(0.1);
    const splash = heatColor(float(0.78).sub(sp.mul(0.4))).mul(ring.mul(0.8).add(pool.mul(1.1)))
        .add(C.FIRELIGHT.mul(wide))
        .mul(smoothstep(0, 0.2, sp))
        .mul(smoothstep(0.59, 0.61, ev.y));
    return flight.add(splash).mul(ev.x.mul(40).min(1)).mul(u.life);
}

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * Colours are linear RGB. `twilight` paints a dusk sky instead of the night; `deck` thickens (> 0)
 * or clears (< 0) the ash ceiling; `stars`/`milky` how much night shows; `fountain` and `fire` scale
 * the vent; `plume` its width and density; `lake` how much melt and how many open seams;
 * `lightning`/`bomb` the rare events (period s, chance per period); `ash` the falling ash (count).
 */
const NIGHT_COLORS = {
    night: [0.0032, 0.0034, 0.0085],
    skyGlow: [0.03, 0.0075, 0.004],
    ash: [0.0095, 0.0098, 0.0145],
    firelight: [1.0, 0.3, 0.07],
    ember: [0.85, 0.14, 0.03],
    basalt: [0.014, 0.0105, 0.0098],
    haze: [0.075, 0.017, 0.0075],
    seamTint: [0.92, 0.7, 0.6],
};
export const MOODS = Object.freeze([
    {
        id: 'night-eruption',
        name: 'Night Eruption',
        colors: NIGHT_COLORS,
        flows: 1,
        twilight: null,
        deck: 0,
        deckOpacity: 0.9,
        thick: 0,
        moon: null,
        mist: [1, 1],
        ashLit: [0.2, 0.075, 0.035],
        stars: 0.7,
        milky: 0,
        fountain: 1,
        fire: 1,
        plume: { width: 1, density: 1 },
        lake: { molten: 0, open: 0 },
        lightning: { period: 23, chance: 0.55, gain: 0.5 },
        bomb: { period: 16, chance: 0.65 },
        embers: 150,
        ash: 60,
    },
    {
        id: 'violet-dusk',
        name: 'Violet Dusk',
        colors: {
            ...NIGHT_COLORS,
            night: [0.0045, 0.0035, 0.014],
            ash: [0.03, 0.02, 0.034],
            basalt: [0.015, 0.0115, 0.013],
            haze: [0.07, 0.022, 0.026],
        },
        flows: 0.85,
        sunset: true,
        twilight: {
            horizon: [0.5, 0.15, 0.045],
            mid: [0.1, 0.03, 0.085],
            sun: [0.55, 0.17, 0.03],
            sunX: -0.5,
            cloud: [0.42, 0.12, 0.09],
            reflect: 0.22,
        },
        deck: -0.05,
        deckOpacity: 0.85,
        thick: 0,
        moon: null,
        mist: [1, 1],
        ashLit: [0.24, 0.1, 0.07],
        stars: 0.4,
        milky: 0,
        fountain: 0.95,
        fire: 0.95,
        plume: { width: 0.9, density: 0.85 },
        lake: { molten: 0, open: 0 },
        lightning: { period: 26, chance: 0.4, gain: 0.45 },
        bomb: { period: 17, chance: 0.6 },
        embers: 120,
        ash: 36,
    },
    {
        id: 'starlit-lake',
        name: 'Starlit Lake',
        colors: {
            ...NIGHT_COLORS,
            night: [0.0026, 0.0042, 0.013],
            skyGlow: [0.02, 0.0075, 0.0075],
            ash: [0.011, 0.011, 0.015],
            basalt: [0.012, 0.0102, 0.0108],
            haze: [0.045, 0.013, 0.009],
        },
        // A clear night's horizon is blue, not black; a small moon rims the deck's broken edges.
        twilight: {
            horizon: [0.016, 0.022, 0.055],
            mid: [0.006, 0.009, 0.03],
            sun: null,
            sunX: 0,
            cloud: [0.02, 0.026, 0.05],
            reflect: 0.12,
        },
        flows: 1.15,
        deck: -0.17,
        deckOpacity: 0.7,
        thick: 0,
        moon: [0.55, 0.68],
        mist: [0.8, 1],
        ashLit: [0.2, 0.075, 0.035],
        stars: 1.25,
        milky: 1,
        fountain: 0.64,
        fire: 0.93,
        plume: { width: 0.62, density: 0.42 },
        lake: { molten: 0, open: 0.1 },
        lightning: { period: 30, chance: 0, gain: 0 },
        bomb: { period: 19, chance: 0.6 },
        embers: 110,
        ash: 0,
    },
    {
        id: 'ash-storm',
        name: 'Ash Storm',
        colors: {
            ...NIGHT_COLORS,
            night: [0.006, 0.0035, 0.0035],
            skyGlow: [0.055, 0.012, 0.005],
            ash: [0.026, 0.019, 0.017],
            basalt: [0.02, 0.0165, 0.0155],
            haze: [0.1, 0.022, 0.009],
        },
        twilight: null,
        flows: 0.8,
        deck: 0.3,
        deckOpacity: 0.97,
        thick: 0.35,
        moon: null,
        // Wind-driven ash sweeping low across the lake.
        mist: [2.4, 1.9],
        ashLit: [0.34, 0.12, 0.05],
        stars: 0,
        milky: 0,
        fountain: 1.05,
        fire: 1.05,
        plume: { width: 1.5, density: 1 },
        lake: { molten: 0, open: -0.04 },
        lightning: { period: 13, chance: 0.8, gain: 0.65 },
        bomb: { period: 14, chance: 0.7 },
        embers: 190,
        ash: 260,
    },
]);

export function createVolcanicWorld({
    u, quality, random, mood = MOODS[0],
}) {
    const { octaves, detail } = quality;
    const fine = detail >= 0.6;
    const plumeOctaves = Math.max(3, octaves - 1);
    const M = mood;
    const palette = paletteOf(M);
    const airs = createAirs(AIRS, { seconds: 64 });
    const A = airs.u;

    // Shared by the backdrop and the sprites. The breath drives two things: `surge` (the leap,
    // lung fill with a little follow-through) and `clock` (flow that quickens on the in-breath).
    const surgeOf = () => u.breath.mul(0.55).add(u.breathSoft.mul(0.45));
    const layoutOf = () => calderaLayout(u.ext.y.sub(1).max(0));

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        // Root-pin everything the regions share before the first If (see the TSL skill's gotchas).
        const lay = layoutOf();
        const L = {
            horizon: lay.horizon.toVar(),
            base: lay.base.toVar(),
            camH: lay.camH.toVar(),
            shore: lay.shore.toVar(),
            reach: lay.reach.toVar(),
        };
        const surge = surgeOf().toVar();
        const fire = u.breathSoft.mul(0.34).add(0.72).add(u.radiance.mul(0.23)).mul(M.fire)
            .toVar();
        const height = fountainHeight(surge, L.reach, M.fountain).mul(A.tall).toVar();
        // The fountain's own clock: unhurried, a little quicker while the lungs fill.
        const flow = u.time.mul(0.6).add(u.breathInt.mul(0.45)).toVar();
        const spread = A.spread.toVar();
        // The fountain's vent, and how far its fan of throws opens by the top of their flights.
        const throat = height.mul(0.018).add(0.024).toVar();
        const crownHalf = height.mul(0.29).add(0.032).mul(spread).mul(u.crest.mul(0.09).add(1))
            .toVar();
        // The mood's colours in this air's light.
        const C = {
            ...palette,
            NIGHT: palette.NIGHT.mul(A.night).toVar(),
            SKY_GLOW: palette.SKY_GLOW.mul(A.glow).toVar(),
            EMBER: palette.EMBER.mul(A.glow).toVar(),
            FIRELIGHT: palette.FIRELIGHT.mul(A.glow).toVar(),
            HAZE: palette.HAZE.mul(A.glow).mul(A.haze.mul(0.6).add(0.4)).toVar(),
        };
        const margin = u.px.mul(4).toVar();

        // Hot air over the lake and above the fountain bends the light from what lies behind it.
        const fq = layer(p, u, 1).sub(vec2(VENT_X, L.base)).toVar();
        const s = fq.y.div(height).toVar();
        const overLake = exp(p.y.sub(L.shore).mul(p.y.sub(L.shore)).mul(-30));
        const overFire = exp(fq.x.mul(fq.x).mul(-14)).mul(smoothstep(-0.1, 0.2, fq.y)).mul(fadeOut(0.2, 1.4, s));
        const shimmerAmp = overLake.mul(0.0024).add(overFire.mul(0.0035)).mul(fire).toVar();
        const shimmer = vec2(
            gnoise(vec2(p.x.mul(13), p.y.mul(7).sub(u.time.mul(0.55)))),
            gnoise(vec2(p.x.mul(11).add(7.7), p.y.mul(6).sub(u.time.mul(0.45)))),
        ).sub(0.5).mul(shimmerAmp).toVar();
        const ps = p.add(shimmer).toVar();

        // The far wall's layer decides the regions: sky above its skyline, lake below its foot.
        const kWall = L.horizon.sub(L.shore).div(L.camH).toVar();
        const wq = layer(ps, u, kWall).toVar();
        // Crags and notch keep the skyline within -0.076..+0.088 of its bowl. Farther from the bowl, a
        // stand-in a whole unit above or below it makes the same sky and wall decisions (the wall's
        // edge fade is exactly 1 there): only pixels near the skyline pay for its noise.
        const bowlAt = wq.x.div(u.ext.x);
        const bowl = L.shore.add(0.13).add(bowlAt.mul(bowlAt).mul(0.16)).toVar();
        const skyline = bowl.add(1).toVar();
        If(wq.y.greaterThan(bowl.sub(0.086).sub(margin)), () => {
            skyline.assign(bowl.sub(1));
            If(wq.y.lessThan(bowl.add(0.098).add(margin)), () => {
                skyline.assign(wallSkyline(wq.x, u, L));
            });
        });
        const pq = layer(ps, u, 0.62).toVar();
        const climb = pq.y.sub(L.base.add(0.05)).max(0).toVar();
        const plumeWidth = climb.mul(0.58).add(0.24).mul(L.reach.mul(0.5).add(0.5)).mul(M.plume.width)
            .mul(u.rise.mul(0.09).add(1))
            .toVar();
        const across = pq.x.sub(climb.mul(climb).mul(u.season.mul(0.21).add(0.015)).add(PLUME_X)).div(plumeWidth).toVar();
        // Volcanic lightning in the plume: a rare, slow glow (see paintPlume).
        const bolting = M.lightning;
        const boltSalt = u.seed.mul(29.3).add(1.9);
        const boltEv = eventWindow(u.time, float(bolting.period), float(8), float(bolting.chance), boltSalt);
        const bolt = vec3(boltEv.x.mul(u.life).mul(M.lightning.chance > 0 ? 1 : 0), boltEv.y, boltEv.z).toVar();
        const c = {
            p,
            ps,
            u,
            L,
            fire,
            surge,
            height,
            flow,
            throat,
            crownHalf,
            fq,
            s,
            wq,
            across,
            climb,
            octaves,
            detail,
            fine,
            plumeOctaves,
            C,
            M,
            A,
            bolt,
        };
        const col = vec3(0).toVar();
        If(wq.y.greaterThan(skyline.sub(margin)), () => {
            col.assign(paintSky(c));
        });
        If(wq.y.lessThan(skyline.add(margin)).and(wq.y.greaterThan(L.shore.sub(margin))), () => {
            col.assign(mix(col, paintWall(c), fadeOut(skyline.sub(u.px.mul(1.2)), skyline.add(u.px.mul(1.2)), wq.y)));
        });
        // The plume's density is exactly 0 from |across| 2.5 out (its fadeOut) and at or below its
        // foot (climb 0), where mixing it in changes nothing.
        If(across.abs().lessThan(2.5).and(pq.y.greaterThan(L.base.add(0.05))), () => {
            const plume = paintPlume(c).toVar();
            col.assign(mix(col, plume.rgb, plume.a));
        });
        If(wq.y.lessThan(L.shore.add(margin)), () => {
            const lake = paintLake(c).toVar();
            col.assign(mix(col, lake.rgb, lake.a));
        });

        // Fume drifting low over the far lake and the foot of the wall, lit from below.
        const fromShore = ps.y.sub(L.shore).toVar();
        If(fromShore.abs().lessThan(0.2 * M.mist[1]), () => {
            const [mistGain, mistSpan] = M.mist;
            const mistX = pq.x.mul(1.6).add(u.time.mul(0.03 * mistSpan));
            // The bank swells and dips along the shore, so it never lies along one level line...
            const swell = gnoise(vec2(pq.x.mul(1.3).add(u.seed.mul(7.1)), u.time.mul(0.01))).sub(0.45)
                .mul(0.06 * mistSpan);
            const lifted = fromShore.sub(swell).toVar();
            const mistAt = vec3(mistX, ps.y.mul(5 / mistSpan), u.time.mul(0.05));
            const mist = fbm3(mistAt, 2);
            const band = exp(lifted.mul(lifted).mul(-160 / (mistSpan * mistSpan)));
            // ...and it drifts in banks with clearer air between them.
            const banks = smoothstep(0.3, 0.75, mist).mul(1.1).add(0.08);
            // It thins where the fume over the far lake does (paintLake), so no even red band lies along the shore.
            const air = shoreAir(wq.x, L.camH.div(L.horizon.sub(L.shore).max(0.02)), u);
            const lit = air.mul(0.75).add(0.35).mul(fire).mul(0.6 * mistGain);
            col.addAssign(C.HAZE.mul(band).mul(banks).mul(lit));
        });

        // The fan's widest reach (paintFountain's reachOut) plus its lean, and the boil at its foot:
        // no clot is ever clipped by the test.
        const fanOut = crownHalf.mul(2).add(throat).mul(1.5).add(height.mul(0.12))
            .max(height.mul(0.1).add(0.1));
        If(fq.x.abs().lessThan(fanOut).and(fq.y.greaterThan(-0.06)).and(s.lessThan(1.45)), () => {
            const flame = paintFountain(c).toVar();
            col.assign(col.mul(float(1).sub(flame.a)).add(flame.rgb));
        });

        // Now and then a lava bomb arcs out over the lake and splashes down.
        const bombSalt = u.seed.mul(41.7).add(5.3);
        const bombEv = eventWindow(u.time, float(M.bomb.period), float(4), float(M.bomb.chance), bombSalt)
            .toVar();
        If(bombEv.x.mul(u.life).greaterThan(0.0005), () => {
            col.addAssign(paintBomb(c, bombEv));
        });

        // Painted glow (the lightest tier has no bloom): a halo around the column and the vent.
        const glowX = fq.x.mul(fq.x).toVar();
        const mid = fq.y.sub(height.mul(0.35));
        const halo = exp(glowX.mul(-6).sub(mid.mul(mid).div(height.mul(height).mul(0.6).add(0.02))));
        col.addAssign(C.FIRELIGHT.mul(halo).mul(0.1).mul(fire));
        col.addAssign(vec3(1.0, 0.55, 0.2).mul(exp(glowX.mul(-60).sub(fq.y.mul(fq.y).mul(400)))).mul(0.3).mul(fire));
        return col;
    })();

    // The sprites read the same fountain the backdrop paints.
    const lay = layoutOf();
    const spatterScene = {
        vent: [float(VENT_X), lay.base],
        height: fountainHeight(surgeOf(), lay.reach, M.fountain).mul(A.tall),
        clock: u.time.mul(0.34).add(u.breathInt.mul(0.3)),
        share: u.breathSoft.mul(0.6).add(0.4),
    };
    const objects = [
        createSpatter(u, spatterScene, {
            kind: 'clots', count: 64, size: 0.01, gain: 1.2, scale: quality.motes, random,
        }),
        createSpatter(u, spatterScene, {
            kind: 'sparks', count: 44, size: 0.005, gain: 0.6, scale: quality.motes, random,
        }),
    ];

    const motes = [
        {
            // Embers drifting up out of the caldera everywhere, cooling as they climb.
            motion: MOTE_MOTION.ember,
            count: M.embers,
            size: 0.016,
            speed: 0.3,
            spread: 1,
            depth: 2.2,
            bokeh: 0.09,
            colorA: [1.0, 0.5, 0.12],
            colorB: [0.55, 0.06, 0.015],
            gain: 1.1,
        },
    ];
    if (M.ash > 0) {
        motes.push({
            // Ash falling out of the plume: dark flakes that tumble as they come down, the nearer
            // ones lit dull orange by the fire; dark specks crossing the fountain's light.
            motion: MOTE_MOTION.fall,
            shape: MOTE_SHAPE.leaf,
            blend: 'alpha',
            count: M.ash,
            size: M.ash > 100 ? 0.015 : 0.011,
            speed: 0.42,
            spread: 1.05,
            depth: 2.4,
            bokeh: 0.12,
            spin: 1.4,
            tumble: 0.8,
            flutter: 0.5,
            colorA: [0.035, 0.03, 0.03],
            colorB: M.ashLit,
            gain: M.ash > 100 ? 1 : 0.85,
        });
    }

    const bloom = {
        strength: 0.36, radius: 0.62, threshold: 0.8, breath: 0.45,
    };
    const grade = M.sunset
        ? {
            shadows: [0.98, 0.92, 1.06],
            highlights: [1.05, 0.97, 0.94],
            saturation: 1.08,
            contrast: 1.06,
            vignette: 0.45,
        }
        : {
            shadows: [0.98, 0.93, 1.02],
            highlights: [1.05, 0.98, 0.9],
            saturation: 1.1,
            contrast: 1.08,
            vignette: 0.5,
        };
    // The lens as the airs turn it: filled in place every frame (nothing is made in update).
    const lens = { exposure: 1, bloom: bloom.strength, saturation: grade.saturation };
    return {
        backdrop,
        objects,
        motes,
        bloom,
        grade,
        camera: { dolly: 0.04, drift: [0.03, 0.012], period: 50 },
        exposure: 1.0,
        update(frame) {
            airs.update(frame.air, frame.seed);
            const { now } = airs;
            lens.exposure = now.exposure;
            lens.bloom = bloom.strength * now.bloom;
            lens.saturation = grade.saturation * now.saturation;
            frame.tune?.(lens);
        },
    };
}
