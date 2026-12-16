/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Moonlit Greenhouse — the plants' shading: the air that moves them, the leaves cut from their
 * strips, and the light through them.
 *
 * The geometry (moonlit-greenhouse-flora-geometry.js) lays every leaf as a strip along its spine
 * and hands each pixel its place on the leaf: how far along the spine, how far out from it, how
 * long the leaflets are there. The fragment cuts the leaf out of the strip:
 *   a pinnate frond (a palm, a fern) is a comb of lanceolate leaflets swept forward along the
 *   rachis, each its own length and tilt, the old fronds missing a few; a tree fern's pinnae are
 *   combs again (bipinnate lace). Where a comb's teeth shrink under a few pixels they fatten into
 *   the solid blade they average to, so a far crown reads as fronds, never as shimmer;
 *   a banana is a paddle torn along its veins, more the older it is, its margin drying brown;
 *   a monstera is a heart with its basal lobes parted round the petiole, slit from the margin
 *   between its lateral veins and holed in a row beside the midrib; an elephant ear is a darker,
 *   sharper heart whose pale veins stand out; an ivy leaf a small heart.
 * Every leaf is lit by mgSurface like the rest of the house, with translucency: the leaves are
 * dark against the night until the moon is behind them, and then the light comes through, most
 * at their thin margins and along the veins, least through a midrib. Each leaflet is tilted its
 * own way, so a crown breaks the moon into many small lights, and the glossy leaves catch the
 * moon (and the lanterns) in a sheen.
 *
 * Cut-outs are opaque with depth written: the fragment discards what the leaf does not cover
 * BEFORE it adds up any light (a comb is half air), and on the MSAA tiers it writes the edge's
 * coverage as alpha (alpha-to-coverage). Derivatives and the noise's read are taken once at the
 * top of the fragment (never inside a branch or after the discard: WGSL wants them in uniform
 * control flow) and the per-kind shapes are branches on the leaf's kind.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, frontFacing, fwidth, length, max, min,
    mix, mod, normalGeometry, normalWorldGeometry, normalize, positionGeometry, positionLocal, positionWorld, pow,
    reflect, select, sin, smoothstep, sqrt, texture, vec2, vec3, vec4,
} from 'three/tsl';
import {
    mgBloomLightTwoSided, mgClearMoon, mgHash21, mgLanternsTwoSided, mgMoonGap, mgSurface,
} from './moonlit-greenhouse-tsl.js';
import { KIND } from './moonlit-greenhouse-flora-geometry.js';

/** The look's numbers for the plants (the playground can read them; the theme ships these). */
export const FLORA_LOOK = {
    // Sway at rest (share of each vertex's sway weight, metres), added per unit of gust.
    sway: 0.05,
    gustSway: 0.3,
    // The twist's swirl: metres per unit of sway weight at full strength.
    turn: 0.42,
    // Light through the leaves: overall, extra at the margins, extra along the veins.
    translucency: 0.3,
    edgeGlow: 5.0,
    // How tightly the light through the leaves gathers toward the moon's side of the view.
    focus: 0.5,
    // The lanterns' light through the leaves near them (warm gold-green), the open blooms' (in
    // the piece's colour: a lock lights the leaves round where its flower opens), and the
    // fireflies' (a chain warms the whole garden).
    lanternThrough: 0.76,
    bloomThrough: 0.18,
    fireflyThrough: 0.014,
    // The moon's sheen on glossy leaves.
    sheen: 0.6,
    // Dew beaded on the leaves (glints where a bead turns the moon or a lantern to the eye), and
    // how much more a hard drop's curtain of dew leaves on them.
    dew: 0.35,
    dewDrop: 1.4,
};

/**
 * The greenhouse air on a plant: a slow sway of the whole plant (aSway.xy) and each leaf's own
 * nod (aSway.zw), two incommensurate waves drifting down the house; a gust pushes everything down
 * the nave beat by beat; the twist's turn swirls it about the vertical axis through
 * (turn.z, turn.w); the leaflets tremble along their normals, more toward their tips. With
 * `clearMoon` the leaves then part round the moon's line of sight.
 * Computed from positionGeometry (the merged meshes are laid in world space).
 */
export function floraSway(U, { flutter = true, clearMoon = false } = {}) {
    return Fn(() => {
        const p = positionGeometry;
        const S = attribute('aSway', 'vec4');
        const t = U.time;
        const { gust } = U;
        const drift = p.z.mul(0.19).add(p.x.mul(0.11));
        const air = (ph, k) => vec3(
            sin(t.mul(0.53 * k).add(ph).add(drift)).mul(0.7).add(sin(t.mul(0.87 * k).add(ph.mul(1.9))).mul(0.3)),
            sin(t.mul(0.71 * k).add(ph.mul(1.3))).mul(0.22),
            sin(t.mul(0.46 * k).add(ph.mul(0.7)).add(drift.mul(0.7))).mul(0.6)
                .add(sin(t.mul(0.97 * k).add(ph.mul(2.3))).mul(0.3)),
        );
        const w = S.x.add(S.z);
        const breeze = U.weather.w.mul(0.67).add(U.garden.x.mul(0.61)).add(0.88);
        const amp = float(FLORA_LOOK.sway).mul(breeze).add(gust.mul(FLORA_LOOK.gustSway))
            .mul(U.garden.w);
        const disp = air(S.y, 1.0).mul(S.x).add(air(S.w, 1.45).mul(S.z)).mul(amp)
            .toVar();
        // A gust leans the garden down the house, beat by beat.
        const beat = sin(t.mul(2.2).add(S.y).add(drift.mul(2.0))).mul(0.35).add(0.65);
        disp.addAssign(vec3(0.35, -0.12, -0.9).mul(gust.mul(beat).mul(w).mul(0.18)));
        // The turn of the air: a swirl round the canal, the leaves lifting a little with it.
        const rel = p.xz.sub(U.turn.zw);
        const r = max(length(rel), 0.5);
        const spin = U.turn.y.mul(select(U.turn.x.lessThan(0.0), float(-1.0), float(1.0))).mul(w).mul(FLORA_LOOK.turn);
        disp.addAssign(vec3(rel.y.negate().div(r).mul(spin), U.turn.y.mul(S.z).mul(0.08), rel.x.div(r).mul(spin)));
        if (flutter) {
            const leaf = attribute('aLeaf', 'vec4');
            const tremble = sin(t.mul(5.3).add(S.w.mul(3.0)).add(leaf.y.mul(4.0)));
            disp.addAssign(normalGeometry.mul(abs(leaf.x).mul(S.z).mul(tremble).mul(float(0.02).add(gust.mul(0.06)))));
        }
        const placed = positionLocal.add(disp);
        // Leaves part round the moon (mgClearMoon); trunks and baskets keep their shape.
        return clearMoon ? mgClearMoon(placed, U) : placed;
    })();
}

// ── The leaves' shapes ──────────────────────────────────────────────────────────────────────
//
// Each shape reads the pixel's place on its leaf, q (see readLeaf), and writes into the shared
// outputs o: cover (0..1, the cut-out), vein (a vein's line), rib (the midrib / rachis), edge
// (near a margin), cell (a hash of the leaflet or the lobe the pixel is on), dry (a dead margin),
// and the kind's look: albedo, veinTint, gloss, transl, veinGlow.

const step01 = (edge, x) => smoothstep(edge.sub(1e-4), edge.add(1e-4), x);

/** A pinnate frond (palm: Kentia leaflets; ferns: small oblong pinnae). */
function pinnate(q, o, P) {
    const blade = smoothstep(q.stalk, q.stalk.add(0.03), q.s);
    const t = q.c.div(max(q.wEnv, 1e-3));
    const ph = q.along.sub(q.c.mul(P.sweep)).div(P.spacing);
    const dPh = q.dA.add(q.dC.mul(P.sweep)).div(P.spacing);
    const i = floor(ph.add(0.5));
    const f = ph.sub(i);
    const h = mgHash21(vec2(i.add(q.side.mul(331.0)), q.key));
    const h2 = fract(h.mul(17.31));
    const reach = mix(float(P.reach0), float(1.0), h);
    const x = clamp(t.div(reach), 0.0, 1.0);
    // Lanceolate: narrow where it leaves the rachis, widest a third out, an acute tip.
    const prof = sqrt(x).mul(float(1.0).sub(x)).mul(2.6);
    const hw = prof.mul(P.width);
    const solid = smoothstep(0.12, 0.4, dPh);
    // Merged, the leaflets keep their own tips: the blade's edge stays a row of teeth.
    const hwEff = mix(hw, pow(float(1.0).sub(x), 0.6).mul(0.62), solid);
    const aa = dPh.mul(0.75).add(1e-4);
    const lost = step01(h2, q.age.mul(P.loss));
    const leaflet = smoothstep(hwEff.sub(aa), hwEff.add(aa), abs(f)).oneMinus().mul(blade).mul(lost.oneMinus())
        .mul(float(1.0).sub(step01(float(0.999), t.div(reach))));
    const rw = mix(float(P.rachis), float(P.rachis * 0.35), q.s);
    const aaC = q.dC.mul(0.75).add(1e-4);
    const rachis = float(1.0).sub(smoothstep(rw.sub(aaC), rw.add(aaC), q.c));
    const rel = abs(f).div(max(hwEff, 1e-3));
    return {
        leaflet,
        rachis,
        rel,
        h,
        x,
        f,
        dPh,
        solid,
        vein: float(1.0).sub(smoothstep(0.06, 0.2, rel)).mul(float(1.0).sub(solid)).mul(leaflet),
        edge: smoothstep(0.55, 1.0, rel).mul(leaflet),
    };
}

/** A tree fern's pinna cut again into pinnules. */
function pinnules(q, base, P) {
    const across = base.f.mul(P.spacing);
    const ph2 = q.c.sub(abs(across).mul(0.8)).div(P.spacing2);
    const dPh2 = q.dC.add(q.dA.mul(0.8)).div(P.spacing2);
    const i2 = floor(ph2.add(0.5));
    const f2 = ph2.sub(i2);
    const y2 = clamp(base.rel, 0.0, 1.0);
    const w2 = float(1.0).sub(y2.mul(y2)).mul(0.44).add(0.04);
    const aa2 = dPh2.mul(0.75).add(1e-4);
    const cut = float(1.0).sub(smoothstep(w2.sub(aa2), w2.add(aa2), abs(f2)));
    const keep = max(cut, float(1.0).sub(smoothstep(0.12, 0.2, y2))); // the pinna's midrib
    return mix(keep, float(1.0), smoothstep(0.15, 0.45, dPh2));
}

/** A banana or bird-of-paradise paddle: midrib, parallel veins, torn along them. */
function paddle(q, o) {
    const blade = step01(q.stalk, q.s);
    const t = clamp(q.c.div(max(q.wGeom, 1e-3)), 0.0, 1.0);
    const b = clamp(q.s.sub(q.stalk).div(max(float(1.0).sub(q.stalk), 1e-3)), 0.0, 1.0);
    const aaC = q.dC.mul(0.75).add(1e-4);
    const rw = mix(float(0.028), float(0.009), b);
    const core = float(1.0).sub(smoothstep(rw.sub(aaC), rw.add(aaC), q.c));
    // The lateral veins run out from the midrib, a little forward; the tears follow them.
    const every = 0.065;
    const psi = q.along.add(q.c.mul(0.28));
    const dPsi = q.dA.add(q.dC.mul(0.28));
    const slot = psi.div(every);
    const k = floor(slot);
    const h = mgHash21(vec2(k.add(q.side.mul(517.0)), q.key));
    const h2 = fract(h.mul(23.17));
    const h3 = fract(h.mul(71.3));
    const isStrelitzia = q.kind.greaterThan(KIND.strelitzia - 0.5);
    const chance = mix(float(0.2), float(0.75), q.age).mul(select(isStrelitzia, float(0.25), float(1.0)));
    const torn = float(1.0).sub(step01(chance, h));
    const depth = mix(float(0.35), float(1.0), h2);
    const into = smoothstep(float(1.0).sub(depth), float(1.0).sub(depth).add(0.05), t);
    const centre = h3.sub(0.5).mul(0.5).add(0.5);
    const dist = abs(fract(slot).sub(centre)).mul(every);
    const gap = mix(float(0.0025), float(0.016), smoothstep(float(1.0).sub(depth), float(1.0), t));
    const cut = torn.mul(into).mul(float(1.0).sub(smoothstep(gap.sub(dPsi.mul(0.5)), gap.add(dPsi.mul(0.5)), dist)));
    o.cover.assign(max(blade.mul(float(1.0).sub(cut)), core));
    const striation = abs(fract(psi.div(0.011)).sub(0.5)).mul(2.0);
    const resolved = smoothstep(0.25, 0.7, dPsi.div(0.011)).oneMinus();
    o.vein.assign(smoothstep(0.55, 0.95, striation).mul(resolved).mul(0.6));
    o.rib.assign(core);
    const tearEdge = torn.mul(into).mul(float(1.0).sub(smoothstep(gap, gap.add(0.012), dist)));
    o.edge.assign(max(smoothstep(0.86, 1.0, t), tearEdge));
    o.cell.assign(h);
    o.tilt.assign(0.3);
    const margin = smoothstep(0.7, 1.0, t.add(q.mottle.sub(0.5).mul(0.35)));
    o.dry.assign(margin.mul(q.age.mul(q.age)).add(tearEdge.mul(q.age).mul(0.5)));
}

/**
 * A heart: basal lobes parted round the petiole (the sinus), widest a third up, an acute tip.
 * `holes` slits a monstera from the margin between its lateral veins and holes it by the midrib.
 */
function heart(q, o, P) {
    const y = q.s.sub(q.stalk).div(max(float(1.0).sub(q.stalk), 1e-3));
    const x = q.c.div(max(q.wEnv, 1e-3));
    const aaX = q.dC.div(max(q.wEnv, 1e-3)).mul(0.75).add(1e-4);
    const tt = clamp(y.add(P.lobe).div(P.lobe.add(1.0)), 1e-4, 1.0);
    const w = sin(pow(tt, 0.62).mul(Math.PI));
    const inside = float(1.0).sub(smoothstep(w.sub(aaX), w.add(aaX), x));
    const notchEdge = max(P.notch.sub(y), 0.0).mul(P.notchSlope);
    const notched = smoothstep(notchEdge.sub(aaX), notchEdge.add(aaX), x).mul(step01(P.lobe.negate(), y));
    const aaC = q.dC.mul(0.75).add(1e-4);
    const pw = P.petiole;
    const petiole = smoothstep(pw.sub(aaC), pw.add(aaC), q.c).oneMinus().mul(step01(float(0.04), y).oneMinus());
    // Lateral veins sweep toward the tip as they run out to the margin.
    const phi = y.sub(x.mul(0.3)).sub(x.mul(x).mul(0.12)).mul(P.veins);
    const vk = floor(phi);
    const vf = fract(phi);
    const dPhi = q.dA.div(max(q.L, 1e-3)).add(aaX).mul(P.veins);
    const vLine = float(1.0).sub(smoothstep(0.0, dPhi.add(0.05), abs(vf.sub(0.5)).mul(2.0).oneMinus()));
    const h = mgHash21(vec2(vk.add(q.side.mul(193.0)), q.key));
    let cut = float(0.0);
    if (P.holes) {
        // Slits from the margin inward, between two veins; a mature leaf has more and deeper.
        const h2 = fract(h.mul(19.7));
        const slitBand = step01(float(0.08), y).mul(step01(float(0.9), y).oneMinus());
        const slit = step01(P.fenestrate, h).oneMinus().mul(slitBand);
        const from = w.mul(float(1.0).sub(mix(float(0.3), float(0.72), h2)));
        const sw = smoothstep(from, from.add(0.12), x).mul(0.13);
        const slitCut = slit.mul(float(1.0).sub(smoothstep(sw.sub(dPhi), sw.add(dPhi), abs(vf.sub(0.5)))));
        // Holes in a row beside the midrib.
        const h3 = fract(h.mul(53.1));
        const holeBand = step01(float(0.12), y).mul(step01(float(0.82), y).oneMinus());
        const hole = step01(P.fenestrate.mul(0.8), h3).oneMinus().mul(holeBand);
        const d = length(vec2(x.sub(w.mul(0.32)).div(0.085), vf.sub(0.5).div(0.2)));
        const holeAa = dPhi.mul(4.0);
        const holeCut = hole.mul(smoothstep(holeAa.oneMinus(), holeAa.add(1.0), d).oneMinus());
        cut = max(slitCut, holeCut);
        const slitEdge = slit.mul(smoothstep(sw, sw.add(0.06), abs(vf.sub(0.5))).oneMinus());
        o.edge.assign(max(slitEdge, hole.mul(smoothstep(1.6, 1.0, d))));
    }
    const leafCover = inside.mul(notched).mul(float(1.0).sub(cut));
    o.cover.assign(max(leafCover, petiole));
    const rw = float(0.006).add(float(0.012).mul(float(1.0).sub(clamp(y, 0.0, 1.0)))).mul(P.ribScale);
    o.rib.assign(float(1.0).sub(smoothstep(rw.sub(aaC), rw.add(aaC), q.c)).mul(step01(float(-0.02), y)).max(petiole));
    o.vein.assign(vLine.mul(leafCover));
    o.edge.assign(max(o.edge, smoothstep(0.82, 1.0, x.div(max(w, 1e-3))).mul(leafCover)));
    o.cell.assign(h);
    o.tilt.assign(0.12);
}

/**
 * Read the pixel's place on its leaf. Everything here is computed before any branch (the
 * derivatives and the noise's implicit mip need uniform control flow) and pinned with toVar.
 */
function readLeaf(noise) {
    const leaf = attribute('aLeaf', 'vec4');
    const info = attribute('aInfo', 'vec4');
    const u = clamp(leaf.x, -1.0, 1.0).toVar();
    const along = max(leaf.y, 0.0).toVar();
    const wGeom = leaf.z.toVar();
    const wEnv = leaf.w.toVar();
    const L = max(info.x, 1e-3).toVar();
    const id = floor(info.y.add(0.5)).toVar();
    const age = clamp(info.z, 0.0, 1.0).toVar();
    const kind = floor(info.w.add(0.05)).toVar();
    const stalk = clamp(info.w.sub(kind).div(0.9), 0.0, 1.0).toVar();
    const plant = floor(id.div(64.0).add(0.01)).toVar();
    const leafK = id.sub(plant.mul(64.0)).toVar();
    const c = abs(u).mul(wGeom).toVar();
    const q = {
        u,
        side: select(u.lessThan(0.0), float(-1.0), float(1.0)).toVar(),
        along,
        wGeom,
        wEnv,
        L,
        s: clamp(along.div(L), 0.0, 1.0).toVar(),
        c,
        id,
        plant,
        leafK,
        key: mod(plant, 211.0).mul(13.0).add(leafK).toVar(),
        age,
        kind,
        stalk,
        dA: fwidth(along).toVar(),
        dC: fwidth(c).toVar(),
    };
    q.mottle = texture(noise, vec2(along.mul(0.55).add(plant.mul(0.137)), c.mul(0.9).add(leafK.mul(0.071)))).x.toVar();
    // Dew: the noise's bead field laid over the leaf, a few centimetres a bead; it only reads
    // where a bead is bigger than a couple of pixels.
    const beadUv = vec2(along.mul(4.5).add(leafK.mul(0.37)), c.mul(4.5).add(plant.mul(0.113)));
    const beads = texture(noise, beadUv);
    const beadSize = smoothstep(0.08, 0.2, q.dA.mul(4.5)).oneMinus();
    q.bead = beads.y.mul(smoothstep(0.58, 0.72, beads.w)).mul(beadSize).toVar();
    return q;
}

/** The kinds' looks (linear albedo, the vein's tint, gloss, translucency, how veins pass light). */
const LOOKS = {
    palm: {
        albedo: [0.042, 0.068, 0.036], veinTint: [0.085, 0.11, 0.05], gloss: 0.35, transl: 0.8, veinGlow: 0.35,
    },
    treeFern: {
        albedo: [0.048, 0.09, 0.024], veinTint: [0.065, 0.105, 0.035], gloss: 0.12, transl: 1.0, veinGlow: 0.2,
    },
    fern: {
        albedo: [0.042, 0.082, 0.03], veinTint: [0.07, 0.1, 0.045], gloss: 0.15, transl: 0.9, veinGlow: 0.2,
    },
    banana: {
        albedo: [0.05, 0.095, 0.03], veinTint: [0.12, 0.14, 0.07], gloss: 0.5, transl: 0.85, veinGlow: 0.3,
    },
    strelitzia: {
        albedo: [0.035, 0.07, 0.05], veinTint: [0.1, 0.12, 0.09], gloss: 0.55, transl: 0.6, veinGlow: 0.2,
    },
    monstera: {
        albedo: [0.021, 0.056, 0.034], veinTint: [0.05, 0.09, 0.05], gloss: 0.7, transl: 0.7, veinGlow: 0.35,
    },
    philodendron: {
        albedo: [0.028, 0.055, 0.03], veinTint: [0.055, 0.085, 0.045], gloss: 0.8, transl: 0.6, veinGlow: 0.3,
    },
    alocasia: {
        albedo: [0.014, 0.028, 0.022], veinTint: [0.22, 0.28, 0.24], gloss: 0.75, transl: 0.28, veinGlow: 2.6,
    },
    ivy: {
        albedo: [0.03, 0.06, 0.028], veinTint: [0.07, 0.1, 0.05], gloss: 0.5, transl: 0.8, veinGlow: 0.5,
    },
    strand: {
        albedo: [0.05, 0.045, 0.03], veinTint: [0.05, 0.045, 0.03], gloss: 0.1, transl: 0.3, veinGlow: 0,
    },
    crosier: {
        albedo: [0.07, 0.048, 0.024], veinTint: [0.07, 0.048, 0.024], gloss: 0.05, transl: 0.3, veinGlow: 0,
    },
};

function assignLook(o, look) {
    o.albedo.assign(vec3(...look.albedo));
    o.veinTint.assign(vec3(...look.veinTint));
    o.gloss.assign(look.gloss);
    o.transl.assign(look.transl);
    o.veinGlow.assign(look.veinGlow);
}

/** The shapes a material can hold, each with the kinds it serves. */
const SHAPES = {
    palm: {
        kinds: [KIND.palm],
        run(q, o) {
            const r = pinnate(q, o, {
                spacing: 0.072, sweep: 0.95, width: 0.36, reach0: 0.78, rachis: 0.016, loss: 0.22,
            });
            o.cover.assign(max(r.leaflet, r.rachis));
            o.vein.assign(r.vein);
            o.rib.assign(r.rachis);
            o.edge.assign(r.edge);
            o.cell.assign(r.h);
            // The oldest fronds yellow and brown from their leaflets' tips.
            const tips = smoothstep(0.55, 1.0, r.x.add(q.mottle.sub(0.5).mul(0.5)));
            o.dry.assign(tips.mul(q.age.mul(q.age)).mul(r.leaflet));
            assignLook(o, LOOKS.palm);
        },
    },
    treeFern: {
        kinds: [KIND.treeFern],
        run(q, o) {
            const P = {
                spacing: 0.085, sweep: 0.45, width: 0.42, reach0: 0.85, rachis: 0.012, loss: 0.08, spacing2: 0.02,
            };
            const r = pinnate(q, o, P);
            const lace = pinnules(q, r, P);
            o.cover.assign(max(r.leaflet.mul(lace), r.rachis));
            o.vein.assign(float(1.0).sub(smoothstep(0.08, 0.18, r.rel)).mul(r.leaflet).mul(float(1.0).sub(r.solid)));
            o.rib.assign(r.rachis);
            o.edge.assign(r.edge.mul(0.6));
            o.cell.assign(r.h);
            o.dry.assign(q.age.mul(q.age).mul(0.25).mul(smoothstep(0.6, 1.0, r.x)));
            assignLook(o, LOOKS.treeFern);
        },
    },
    fern: {
        kinds: [KIND.groundFern, KIND.swordFern],
        run(q, o) {
            const r = pinnate(q, o, {
                spacing: 0.024, sweep: 0.35, width: 0.4, reach0: 0.8, rachis: 0.004, loss: 0.1,
            });
            o.cover.assign(max(r.leaflet, r.rachis));
            o.vein.assign(r.vein.mul(0.5));
            o.rib.assign(r.rachis);
            o.edge.assign(r.edge);
            o.cell.assign(r.h);
            o.dry.assign(q.age.mul(q.age).mul(0.3).mul(smoothstep(0.7, 1.0, r.x)));
            assignLook(o, LOOKS.fern);
        },
    },
    paddle: {
        kinds: [KIND.banana, KIND.strelitzia],
        run(q, o) {
            paddle(q, o);
            If(q.kind.lessThan(KIND.strelitzia - 0.5), () => assignLook(o, LOOKS.banana))
                .Else(() => assignLook(o, LOOKS.strelitzia));
        },
    },
    heart: {
        kinds: [KIND.monstera, KIND.philodendron, KIND.alocasia, KIND.ivy],
        run(q, o) {
            const isMonstera = q.kind.lessThan(KIND.monstera + 0.5);
            const isAlocasia = q.kind.greaterThan(KIND.alocasia - 0.5).and(q.kind.lessThan(KIND.alocasia + 0.5));
            const isIvy = q.kind.greaterThan(KIND.ivy - 0.5);
            // A mature monstera (the larger, older leaves) is the most cut.
            const maturity = clamp(q.wEnv.sub(0.12).div(0.16), 0.0, 1.0);
            heart(q, o, {
                lobe: select(isAlocasia, float(0.26), select(isIvy, float(0.12), float(0.14))),
                notch: select(isAlocasia, float(0.06), float(0.03)),
                notchSlope: select(isAlocasia, float(2.6), float(1.4)),
                petiole: select(isIvy, float(0.0025), float(0.011)),
                veins: select(isAlocasia, float(6.0), select(isIvy, float(4.0), float(7.0))),
                ribScale: select(isIvy, float(0.35), select(isAlocasia, float(1.3), float(1.0))),
                holes: true,
                fenestrate: select(isMonstera, maturity.mul(0.75).add(0.1), float(0.0)),
            });
            If(isMonstera, () => assignLook(o, LOOKS.monstera))
                .ElseIf(q.kind.lessThan(KIND.philodendron + 0.5), () => assignLook(o, LOOKS.philodendron))
                .ElseIf(isAlocasia, () => assignLook(o, LOOKS.alocasia))
                .Else(() => assignLook(o, LOOKS.ivy));
        },
    },
    solid: {
        kinds: [KIND.strand, KIND.crosier],
        run(q, o) {
            o.cover.assign(1.0);
            o.vein.assign(0.0);
            o.rib.assign(1.0);
            o.edge.assign(0.0);
            o.cell.assign(0.5);
            o.dry.assign(0.0);
            If(q.kind.lessThan(KIND.strand + 0.5), () => assignLook(o, LOOKS.strand))
                .Else(() => assignLook(o, LOOKS.crosier));
        },
    },
};

/**
 * A leaf material for the shapes named (each a key of SHAPES). `canopy` false leaves out the
 * palm crowns' shadow (the crowns themselves). `coverage` turns on alpha-to-coverage (MSAA tiers).
 */
export function createLeafMaterial({
    U, noise, name, shapes, canopy = true, coverage = false,
}) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    material.name = name;
    material.positionNode = floraSway(U, { clearMoon: true });
    // The cut-out is discarded in the colour function itself, before any light is added up (see
    // below), so the alpha test of three's path is not used; on the MSAA tiers the alpha written
    // is the edge's coverage.
    material.alphaToCoverage = coverage;
    const list = shapes.map((key) => SHAPES[key]);
    const { night } = U;

    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const q = readLeaf(noise);
        const foot = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z))).toVar();
        const nGeo = normalize(normalWorldGeometry).toVar();
        const facing = frontFacing.toVar();
        const o = {
            cover: float(0.0).toVar(),
            vein: float(0.0).toVar(),
            rib: float(0.0).toVar(),
            edge: float(0.0).toVar(),
            cell: float(0.5).toVar(),
            dry: float(0.0).toVar(),
            albedo: vec3(0.04, 0.07, 0.03).toVar(),
            veinTint: vec3(0.07, 0.1, 0.05).toVar(),
            gloss: float(0.3).toVar(),
            transl: float(0.8).toVar(),
            veinGlow: float(0.3).toVar(),
            tilt: float(0.7).toVar(),
        };
        // Cut the leaf: one branch per shape this material holds.
        if (list.length === 1) {
            list[0].run(q, o);
        } else {
            const test = (shape) => {
                const lo = Math.min(...shape.kinds) - 0.5;
                const hi = Math.max(...shape.kinds) + 0.5;
                return q.kind.greaterThan(lo).and(q.kind.lessThan(hi));
            };
            let chain = If(test(list[0]), () => list[0].run(q, o));
            for (let i = 1; i < list.length - 1; i += 1) chain = chain.ElseIf(test(list[i]), () => list[i].run(q, o));
            chain.Else(() => list[list.length - 1].run(q, o));
        }
        // What the leaf does not cover is thrown away here, before the costly light: a comb is
        // half air. (Nothing after this takes a derivative or a texture's implicit mip.) On the
        // MSAA tiers the edge's coverage is a one-pixel ramp past the cut, so only true edges are
        // partial: a far comb that merged into its blade is solid, never a stipple.
        // The leaves keep a small hole round the moon (mgMoonGap; mgClearMoon bent them round it).
        o.cover.mulAssign(mgMoonGap(p, U));
        const dCover = fwidth(o.cover).toVar();
        o.cover.lessThan(0.5).discard();
        // ── The leaf's colour: its kind, the plant's own tone, each leaflet a little different,
        // the old yellowing, the veins and midrib paler, a mottle through it all.
        const tone = mgHash21(vec2(q.plant.mul(0.731), 3.7));
        const hueShift = vec3(tone.sub(0.5).mul(0.25).add(1.0), 1.0, float(0.5).sub(tone).mul(0.3).add(1.0));
        const yellowed = vec3(0.1, 0.085, 0.035);
        const dead = vec3(0.075, 0.05, 0.026);
        let albedo = o.albedo.mul(hueShift).mul(o.cell.mul(0.4).add(0.8));
        albedo = mix(albedo, yellowed, q.age.mul(q.age).mul(0.35));
        albedo = mix(albedo, o.veinTint, clamp(o.vein.mul(0.6).add(o.rib.mul(0.75)), 0.0, 1.0));
        albedo = mix(albedo, dead, clamp(o.dry, 0.0, 1.0));
        albedo = albedo.mul(q.mottle.mul(0.4).add(0.8));
        // The underside is paler and duller.
        albedo = select(facing, albedo, albedo.mul(vec3(1.15, 1.2, 1.1)));
        // ── The normal: the strip's, turned toward the eye's side, each leaflet tilted its own way.
        const nFace = select(facing, nGeo, nGeo.negate());
        const jitter = vec3(o.cell, fract(o.cell.mul(7.31)), fract(o.cell.mul(13.7))).sub(0.5).mul(o.tilt);
        const n = normalize(nFace.add(jitter)).toVar();
        const v = normalize(p.sub(cameraPosition)).toVar();
        // ── The moon's sheen on a glossy leaf (and the lanterns', through the same albedo).
        const r = clamp(dot(reflect(v, n), U.moon), 0.0, 1.0);
        const r2 = r.mul(r);
        const r4 = r2.mul(r2);
        const r16 = r4.mul(r4).mul(r4.mul(r4));
        const gloss = o.gloss.mul(select(facing, float(1.0), float(0.35)));
        albedo = albedo.add(vec3(0.45, 0.5, 0.55).mul(r16.mul(gloss).mul(FLORA_LOOK.sheen)));
        // Dew glints: a bead turns the moon (or a lantern) to the eye over a wide angle. A hard
        // drop shakes a curtain of dew from the glass and the leaves glisten for a while after.
        const dewAge = U.time.sub(U.dew.x);
        const fresh = select(dewAge.greaterThan(0.0), U.dew.y.mul(exp(max(dewAge, 0.0).mul(-0.28))), float(0.0));
        const wet = float(FLORA_LOOK.dew).add(fresh.mul(FLORA_LOOK.dewDrop)).add(U.garden.x.mul(0.86));
        // Only a bead's crown catches the light: a pinpoint each, not a spot.
        const drop = smoothstep(0.86, 0.97, q.bead).mul(wet).mul(select(facing, float(1.0), float(0.4)));
        albedo = albedo.add(vec3(0.6, 0.65, 0.7).mul(drop.mul(r4.mul(0.7).add(0.06))));
        // ── Light through the leaf: most at the margins and along the veins, least through a rib.
        const grazing = float(1.0).sub(abs(dot(n, v)));
        const g3 = grazing.mul(grazing).mul(grazing);
        const toward = clamp(dot(v, U.moon), 0.0, 1.0);
        const focus = toward.mul(toward).mul(FLORA_LOOK.focus).add(1.0 - FLORA_LOOK.focus);
        const transl = o.transl.mul(FLORA_LOOK.translucency)
            .mul(o.edge.mul(FLORA_LOOK.edgeGlow).add(1.0))
            .mul(float(1.0).sub(o.rib.mul(0.45)))
            .mul(o.vein.mul(o.veinGlow).add(1.0))
            .mul(g3.mul(0.8).add(1.0))
            .mul(q.mottle.mul(0.5).add(0.75))
            .mul(float(1.0).sub(o.dry.mul(0.6)))
            .toVar();
        // The lanterns and the blooms on both faces, one walk of each table.
        const lamps = mgLanternsTwoSided(p, n, U);
        const blooms = mgBloomLightTwoSided(p, n, U);
        const lit = mgSurface(p, n, albedo, U, {
            translucency: transl.mul(focus), soft: foot, canopy, view: v, lamps: lamps.front, blooms: blooms.front,
        });
        // The lanterns' light through the leaf, from behind it: filtered gold-green by the leaf,
        // so the leaves round a lantern glow warm. (mgSurface's lantern term is the light the
        // leaf's face reflects.)
        const filter = mix(vec3(0.23, 0.51, 0.20), vec3(0.48, 0.32, 0.12), clamp(o.dry.add(q.age.mul(0.25)), 0.0, 1.0));
        const lampThrough = lamps.back.mul(filter).mul(transl).mul(FLORA_LOOK.lanternThrough);
        // The open blooms' light through the leaves round them keeps most of its hue.
        const bloomThrough = blooms.back.mul(vec3(0.7, 0.85, 0.6))
            .mul(transl).mul(FLORA_LOOK.bloomThrough);
        const flyThrough = night.firefly.mul(U.fireflyGlow).mul(transl).mul(FLORA_LOOK.fireflyThrough);
        // A little of the night's leaf-light caught along the margins even out of the moon.
        // Skylight in the folds separates the overlapping fans even in the unlit bed.
        // The broad paddles keep their blue wax bloom and the thinner ferns pick up celadon.
        const wax = mix(vec3(0.034, 0.15, 0.087), vec3(0.026, 0.15, 0.16), o.gloss);
        const fold = clamp(n.y.mul(0.39).add(0.52), 0, 1).mul(q.mottle.mul(0.45).add(0.68));
        const fill = wax.mul(fold).mul(o.transl).mul(0.50).mul(U.moonLight);
        const teal = mix(vec3(0.02, 0.31, 0.18), vec3(0.015, 0.15, 0.30), tone);
        const vein = o.vein.mul(0.14).add(o.rib.mul(0.46)).add(o.edge.mul(0.45));
        // A slow wave passes through the wax and fern edges, with the same tint
        // as the plankton. Its phase progresses from the far door to the player.
        const crest = smoothstep(0.29, 0.97, sin(p.z.mul(0.55).sub(U.time.mul(0.32)).add(p.y.mul(0.72))));
        const veinTint = mix(teal, night.glow.mul(0.51), U.garden.z.mul(crest).mul(0.75));
        const mineral = veinTint.mul(vein).mul(fold).mul(o.transl).mul(U.moonLight);
        const rain = night.moonlight.mul(drop).mul(r4.mul(0.75).add(0.06)).mul(U.moonLight);
        const rim = night.leafLit.mul(o.edge.mul(g3).mul(0.012)).add(fill);
        const alpha = coverage ? smoothstep(0.5, max(dCover, 0.02).add(0.5), o.cover) : float(1.0);
        return vec4(lit.add(lampThrough).add(bloomThrough).add(flyThrough).add(rim)
            .add(mineral)
            .add(rain), alpha);
    })();
    return material;
}

/**
 * The trunks and stems: a Kentia's ringed grey trunk (leaf scars every hand's breadth, a shelf
 * the moon catches on each, greener near the crown); a tree fern's dark fibrous column, rusty
 * with hairs at the crown; a banana's green pseudostem streaked brown. Opaque, lit by mgSurface.
 */
export function createTrunkMaterial({
    U, noise, name, canopy = true,
}) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = name;
    material.positionNode = floraSway(U, { flutter: false });
    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const leaf = attribute('aLeaf', 'vec4');
        const info = attribute('aInfo', 'vec4');
        const around = leaf.x;
        const along = leaf.y;
        const sigma = clamp(leaf.w, 0.0, 1.0);
        const id = floor(info.y.add(0.5));
        const kind = floor(info.w.add(0.05));
        const plant = mod(floor(id.div(64.0).add(0.01)), 97.0);
        const foot = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
        const n0 = normalize(normalWorldGeometry);
        // Pinned: the bump and the albedo both read them (once each a pixel, not once a branch).
        const grain = texture(noise, vec2(around.mul(2.0).add(plant.mul(0.137)), along.mul(0.3))).toVar();
        const fibre = texture(noise, vec2(around.mul(5.0).add(plant.mul(0.31)), along.mul(0.09))).w.toVar();
        // Palm: the leaf scars' rings, each a little shelf.
        // Rings level round the trunk, each a little off its neighbours' spacing.
        const ringPh = along.div(0.105).add(grain.w.mul(0.3));
        const dRing = fwidth(ringPh);
        const rf = fract(ringPh);
        const resolved = float(1.0).sub(smoothstep(0.3, 0.8, dRing));
        const groove = float(1.0).sub(smoothstep(0.0, dRing.add(0.1), min(rf, float(1.0).sub(rf)))).mul(resolved);
        const shelf = rf.sub(0.5).mul(resolved);
        const isPalm = kind.lessThan(KIND.palmTrunk + 0.5);
        const isFern = kind.greaterThan(KIND.fernTrunk - 0.5).and(kind.lessThan(KIND.fernTrunk + 0.5));
        const palmAlbedo = mix(vec3(0.085, 0.079, 0.066), vec3(0.05, 0.068, 0.04), smoothstep(0.86, 1.0, sigma))
            .mul(grain.z.mul(0.5).add(0.75)).mul(float(1.0).sub(groove.mul(0.55)))
            .mul(mix(float(0.55), float(1.0), smoothstep(0.0, 0.05, sigma)));
        // A tree fern's column is a mat of black roots and old stipe bases, streaked with rust
        // brown, and furred with rusty hairs where the crown starts.
        const streak = smoothstep(0.32, 0.72, fibre);
        const fernAlbedo = mix(vec3(0.016, 0.014, 0.012), vec3(0.05, 0.034, 0.02), streak)
            .mul(grain.x.mul(0.5).add(0.75))
            .add(vec3(0.05, 0.03, 0.014).mul(smoothstep(0.82, 0.98, sigma)));
        // A banana's pseudostem is its leaves' sheaths wrapped round each other: pale seams spiral up it.
        const seam = smoothstep(0.82, 0.97, fract(around.mul(3.0).add(sigma.mul(0.7)).add(grain.z.mul(0.3))));
        const stemAlbedo = mix(vec3(0.06, 0.09, 0.04), vec3(0.075, 0.058, 0.035), smoothstep(0.55, 0.8, fibre))
            .mul(grain.x.mul(0.4).add(0.8)).add(vec3(0.05, 0.06, 0.03).mul(seam));
        const albedo = select(isPalm, palmAlbedo, select(isFern, fernAlbedo, stemAlbedo));
        // The rings tilt the surface up or down; the fern's fibres roughen it.
        // The rings tilt the surface up or down; the fern's fibres turn it round the trunk.
        const round = normalize(vec3(n0.z.negate(), 0.0, n0.x).add(vec3(1e-4, 0.0, 0.0)));
        const ringBump = vec3(0.0, select(isPalm, shelf.mul(0.55), float(0.0)), 0.0);
        const fibreBump = round.mul(select(isFern, fibre.sub(0.5).mul(1.1), float(0.0)));
        const n = normalize(n0.add(ringBump).add(fibreBump));
        const lit = mgSurface(p, n, albedo, U, { soft: foot, canopy, ao: mix(float(0.6), float(1.0), sigma) });
        return vec4(lit, 1.0);
    })();
    return material;
}

/**
 * The hanging baskets' iron and moss: the wire bowl (meridians and hoops, alpha-tested), the
 * chains (links face-on and edge-on in turn), and the moss lining behind the wire.
 */
export function createBasketMaterial({
    U, noise, name, coverage = false,
}) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    material.name = name;
    material.positionNode = floraSway(U, { flutter: false });
    material.alphaToCoverage = coverage;
    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const leaf = attribute('aLeaf', 'vec4');
        const info = attribute('aInfo', 'vec4');
        const kind = floor(info.w.add(0.05)).toVar();
        const foot = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z))).toVar();
        const nGeo = normalize(normalWorldGeometry);
        const n = select(frontFacing, nGeo, nGeo.negate()).toVar();
        // Wire: 14 meridians and 6 hoops.
        const mer = leaf.x.mul(14.0);
        const hoop = leaf.y.mul(6.0);
        const dm = fwidth(mer).toVar();
        const dh = fwidth(hoop).toVar();
        const line = (x, half, d) => {
            const off = abs(fract(x.add(0.5)).sub(0.5));
            return smoothstep(float(half).sub(d), float(half).add(d), off).oneMinus();
        };
        const lineM = line(mer, 0.06, dm);
        const lineH = line(hoop, 0.08, dh);
        const rimBand = float(1.0).sub(step01(float(0.06), leaf.y));
        const wire = max(max(lineM, lineH), rimBand);
        // Chain: links along, each an oval ring; far away a plain line.
        const ph = leaf.y.div(0.032);
        const dph = fwidth(ph).toVar();
        const across = abs(leaf.x).toVar();
        const lf = fract(ph).sub(0.5).mul(2.0);
        const ring = abs(length(vec2(lf, across.mul(1.2))).sub(0.72));
        const link = float(1.0).sub(smoothstep(float(0.28).sub(dph), float(0.28).add(dph), ring));
        const chain = mix(link, float(1.0).sub(smoothstep(0.55, 0.75, across)), smoothstep(0.3, 0.7, dph));
        const moss = texture(noise, vec2(leaf.x.mul(3.0), leaf.y.mul(1.5))).x.toVar();
        const isWire = kind.lessThan(KIND.wire + 0.5);
        const isChain = kind.greaterThan(KIND.chain - 0.5).and(kind.lessThan(KIND.chain + 0.5));
        const cover = select(isWire, wire, select(isChain, chain, float(1.0))).toVar();
        const dCover = fwidth(cover).toVar();
        cover.lessThan(0.5).discard();
        const iron = vec3(0.03, 0.03, 0.033);
        const mossAlbedo = vec3(0.03, 0.05, 0.022).mul(moss.mul(0.8).add(0.6));
        const albedo = select(isWire.or(isChain), iron, mossAlbedo);
        const lit = mgSurface(p, n, albedo, U, { soft: foot, translucency: 0 });
        // Iron catches a cold line of the moon where it turns toward it.
        const v = normalize(p.sub(cameraPosition));
        const glint = clamp(dot(reflect(v, n), U.moon), 0.0, 1.0);
        const g2 = glint.mul(glint);
        const isIron = select(isWire.or(isChain), float(1.0), float(0.0));
        const shine = U.night.moonlight.mul(g2.mul(g2).mul(0.02)).mul(isIron);
        return vec4(lit.add(shine), coverage ? smoothstep(0.5, max(dCover, 0.02).add(0.5), cover) : float(1.0));
    })();
    return material;
}
