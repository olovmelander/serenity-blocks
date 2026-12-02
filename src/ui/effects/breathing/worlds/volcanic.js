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
    backdropPoint, eventWindow, fadeOut, fbm, fbm3, gnoise, hash21, hash22, heatColor, layer, ridged, softStep,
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
const FLIGHT = 1.5;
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
 * A gentle, drifting warp for smoke: fbm sampled through it rolls rather than marbles (the shared
 * warpedFbm pushes hard enough to marble).
 */
function billowRoll(p, drift) {
    const q = p.mul(0.8);
    return vec2(fbm(q.add(vec2(0, drift)), 2), fbm(q.add(vec2(5.2, 1.3)).sub(vec2(drift, 0)), 2)).mul(0.9);
}

/** Lava rivers on the distant slopes: vent offset from the summit, downhill lean, meander, seed. */
const RIVERS = [[-0.015, 0.16, 0.34, 1.3], [0.03, -0.2, 0.3, 4.1], [0.005, -0.02, 0.4, 7.7], [0.6, -0.12, 0.26, 2.9]];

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
        const cold = vec3(0.0035, 0.0034, 0.0052).mul(gully.mul(0.8).add(0.6));
        const rock = mix(cold, haze, valley.mul(0.75).add(M.thick).min(0.95))
            .add(EMBER.mul(lee).mul(fadeOut(0.0, 0.5, fall)).mul(0.016).mul(fire))
            .add(EMBER.mul(exp(fall.mul(-30))).mul(0.008))
            .toVar();
        const rivers = float(0).toVar();
        RIVERS.slice(0, detail >= 0.6 ? 4 : 2).forEach(([x0, lean, wiggle, seed], i) => {
            // Each river leaves a vent near a summit and wanders downhill, widening a little.
            const start = i < 3 ? peakX.add(x0) : u.ext.x.mul(x0);
            const meander = gnoise(vec2(fall.mul(2.2), seed)).sub(0.5).mul(wiggle);
            const path = start.add(fall.mul(lean)).add(meander.mul(fall.mul(6).min(1)));
            const off = mq.x.sub(path);
            // Flows crust over in places: a slow pulse runs down each, fat and bright where it is fresh.
            const pulse = gnoise(vec2(fall.mul(5).sub(u.time.mul(0.1)), seed + 3)).mul(1.9).sub(0.55).saturate()
                .toVar();
            const width = u.px.mul(1.1).add(fall.mul(0.0045).mul(pulse.add(0.4)));
            const w2 = width.mul(width).toVar();
            // A hot thread, and the glow it throws on the rock to either side.
            const thread = exp(off.mul(off).div(w2).negate()).add(exp(off.mul(off).div(w2.mul(40)).negate()).mul(0.3));
            rivers.addAssign(thread.mul(pulse.mul(0.8).add(0.2)).mul(smoothstep(0.01, 0.05, fall))
                .mul(fadeOut(0.22, 0.56, fall)));
        });
        const flank = rock.add(heatColor(rivers.mul(0.22).add(0.36).min(0.6)).mul(rivers.min(1.2)).mul(0.5 * M.flows)
            .mul(A.flows)
            .mul(fire.mul(0.25).add(0.8)));
        sky.assign(mix(sky, flank, softStep(0, below, u)));
    });
    return sky;
}

/** The caldera's far wall: a dark, ragged silhouette whose rocky foot glows red with the lake's light. */
function paintWall(c) {
    const {
        wq, L, fire, C,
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
    // Fume hangs at the cliff's foot.
    return mix(wall, HAZE.mul(fire).mul(1.1), exp(h.mul(-30)).mul(0.55));
}

/**
 * The plume of fume and ash boiling up off the lake behind the fountain. It is lit from below, so
 * it reads as scattered firelight: bright orange-red at its foot and over the fire, deepening to
 * red, then to dark ash as it climbs into the night. Billow undersides catch the light, tops shade.
 */
function paintPlume(c) {
    const {
        u, across, climb, fire, surge, plumeOctaves, C, M, bolt, L,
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
        const lit = tint.mul(light).mul(facing.mul(facing).mul(1.5).add(0.12)).mul(billow.add(0.3));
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
                    .mul(M.lightning.gain));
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
    const joint = open.mul(0.024).add(0.007).add(nearVent.mul(0.008)).toVar();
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
    crust.addAssign(EMBER.mul(ropes.mul(ropes)).mul(nearRift).mul(0.06));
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
    const fog = smoothstep(0.8 - M.thick, 2.3, depth).mul(0.6 + 0.35 * M.thick).mul(A.haze.mul(0.4).add(0.6)).min(0.97);
    lake.assign(mix(lake, HAZE.mul(fire), fog));
    return vec4(lake, softStep(lq.y, L.shore, u));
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
        fq, height, flow, fire, spread,
    } = c;
    // The whole jet leans a little, slowly, more toward its crown.
    const lean = gnoise(vec2(flow.mul(0.09), 3.7)).sub(0.5).mul(0.2);
    const x = fq.x.sub(fq.y.mul(lean)).toVar();
    const throat = height.mul(0.012).add(0.022).toVar();
    const crownHalf = height.mul(0.12).add(0.026).mul(spread).toVar();
    // No two jets reach the same height (the outer ones least), and each one's reach changes
    // slowly: the crown is a ragged dome, never a level line. (Which jet a pixel belongs to is
    // only roughly known before its flight is solved; the reach varies slowly enough for that.)
    const about = x.div(crownHalf.mul(1.5).add(throat)).toVar();
    const reach = gnoise(vec2(about.mul(1.1).add(7.1), flow.mul(0.07))).mul(0.3).add(0.8)
        .sub(about.mul(about).mul(0.07))
        .max(0.35)
        .toVar();
    // 0 at the lake, 1 at the top of the flight that passes through this pixel.
    const yn = fq.y.div(height.mul(reach)).toVar();
    const heat = float(0).toVar();
    const reachOut = crownHalf.mul(2).add(throat).mul(2.6);
    If(yn.lessThan(1).and(fq.y.greaterThan(-0.01)).and(x.abs().lessThan(reachOut)), () => {
        // A flight is up at t = 0..1 and down at t = 1..2; it is at this height twice.
        const r = sqrt(float(1).sub(yn).max(0)).toVar();
        const flight = (t, falling) => {
            // Rock thrown a little off the vertical is this far out by now.
            const wide = crownHalf.mul(t).add(throat).toVar();
            const s = x.div(wide).toVar();
            // When what is here now left the vent: its texture rides the flight, never the screen.
            const born = flow.sub(t.mul(FLIGHT)).toVar();
            const s2 = s.mul(s).toVar();
            // Full of spray right out to its edge, which is soft.
            const profile = exp(s2.mul(s2).mul(falling ? -0.3 : -3.2)).toVar();
            // Where the jet is thick and where it is thin stands still for a long while (it is tied
            // to the direction the rock was thrown in, and only drifts): no patch of it blinks.
            const streams = gnoise(vec2(s.mul(falling ? 5 : 8).add(falling ? 4.7 : 0), flow.mul(0.05))).toVar();
            if (!falling) {
                // Rising, the jet is dense and at its hottest: finely beaded streams of spray, whitest
                // down its middle and a cooler orange toward its edge (a round column, not a beam).
                const beads = gnoise(vec2(s.mul(23).add(3.1), born.mul(3.8)));
                return profile.mul(float(0.9).sub(t.mul(0.16))).mul(float(1).sub(s2.mul(0.34)))
                    .mul(streams.mul(0.44).add(beads.mul(0.3)).add(0.44));
            }
            // Falling, it has cooled and torn apart: a glowing haze of fine spray, and in it clots
            // of rock, each a small long drop, falling at the pace of the flight. Low down the
            // haze has thinned and the clots are fewer.
            const fallen = t.sub(1).saturate().toVar();
            const drops = gnoise(vec2(s.mul(6.2).add(1.3), born.mul(1.5))).toVar();
            const clots = smoothstep(fallen.mul(0.14).add(0.44), fallen.mul(0.14).add(0.66), drops)
                .mul(streams.mul(0.9).add(0.35));
            const cool = float(0.84).sub(fallen.mul(0.42));
            return profile.mul(cool).mul(clots.mul(0.48).add(float(0.52).sub(fallen.mul(0.3))));
        };
        const rising = flight(float(1).sub(r), false).toVar();
        const falling = flight(r.add(1), true).toVar();
        // At the top of its flight the rock hangs a moment: the crown is a glowing mass.
        const hang = exp(r.mul(r).mul(-9)).mul(0.2);
        heat.assign(rising.max(falling).add(rising.min(falling).mul(0.4)).add(falling.mul(hang).mul(2))
            .mul(smoothstep(0, 0.12, float(1).sub(yn)))
            .mul(smoothstep(-0.01, 0.02, fq.y)));
    });
    // The throat is white-hot.
    const tx = x.div(throat.mul(1.6));
    const core = exp(tx.mul(tx).negate()).mul(fadeOut(0.0, 0.45, yn.max(0))).mul(0.2);
    // The boil: a dome of molten lava heaving slowly up where the jet leaves the lake.
    const domeW = height.mul(0.1).add(0.07);
    const domeH = height.mul(0.04).add(0.035);
    const heave = gnoise(vec2(fq.x.mul(22), fq.y.mul(12).sub(flow.mul(0.45)))).sub(0.5);
    const dome = exp(fq.x.mul(fq.x).div(domeW.mul(domeW)).add(fq.y.mul(fq.y).div(domeH.mul(domeH))).negate())
        .mul(heave.mul(0.4).add(0.88));
    heat.assign(max(heat, dome.mul(0.95)));
    const flame = heatColor(heat.add(core)).mul(fire.mul(0.3).add(0.8));
    return vec4(flame, smoothstep(0.06, 0.3, heat).mul(0.88));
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
        const fire = u.breathSoft.mul(0.4).add(0.68).mul(M.fire).toVar();
        const height = fountainHeight(surge, L.reach, M.fountain).mul(A.tall).toVar();
        // The fountain's own clock: unhurried, a little quicker while the lungs fill.
        const flow = u.time.mul(0.6).add(u.breathInt.mul(0.45)).toVar();
        const spread = A.spread.toVar();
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
            .toVar();
        const across = pq.x.sub(climb.mul(climb).mul(0.11).add(PLUME_X)).div(plumeWidth).toVar();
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
            spread,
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
            const [, mistSpan] = M.mist;
            const mistX = pq.x.mul(1.6).add(u.time.mul(0.03 * mistSpan));
            const mistAt = vec3(mistX, ps.y.mul(5 / mistSpan), u.time.mul(0.05));
            const mist = fbm3(mistAt, 2);
            const band = exp(fromShore.mul(fromShore).mul(-160 / (M.mist[1] * M.mist[1])));
            col.addAssign(C.HAZE.mul(band).mul(mist.mul(1.2).add(0.1)).mul(fire).mul(0.6 * M.mist[0]));
        });

        // Wide enough for the crown's outermost tongues and its sway: no tongue is ever clipped by the test.
        If(fq.x.abs().lessThan(height.mul(0.9).add(0.16)).and(fq.y.greaterThan(-0.06)).and(s.lessThan(1.45)), () => {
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
