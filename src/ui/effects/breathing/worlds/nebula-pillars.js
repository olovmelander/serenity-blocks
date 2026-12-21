/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Cosmic Nebula's dust: towering columns and the broken ridge they rise from.
 *
 * Two banks at two depths, both drawn in front of the galaxy (it is seen through a window in the
 * nebula, so an arm that swells past the dust passes behind it):
 *
 *   the columns  (near) two great columns leaning in toward the galaxy, the left one with a finger
 *                off its shoulder, shorter ones of their own widths and leans, each widening at its
 *                root into foothills that fall away below the frame, and a few small dark globules
 *                adrift in the gas, each with a tail turned away from the light;
 *   the ridge    (far) a lower skyline of spurs and valleys behind them, its dust a little bluer
 *                (more of the sky's glow lies on it), the gas showing through its notches.
 *
 * The light has eroded the columns: their heads and flanks break up into lumps and knots, and fingers
 * of denser dust reach out of the lit faces toward the galaxy.
 * The dust is dense and dark inside, threaded with striations drawn out up the columns, and lit
 * only where the galaxy's light (or a young star's) reaches it: a thin ionisation front burns along
 * the edges that face the light, gold where the light is strong and rose where it is weaker, with
 * a little rust soaking in under it and ionised gas glowing just outside. Wisps of gas evaporate
 * off the heads toward the light. The shapes never move with the breath (only the breathing
 * camera slides the near bank past the far one); the breath is in the light, which reaches farther
 * and burns a little brighter on the in-breath.
 */
import {
    If, dot, exp, float, length, mix, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import {
    fbm, gnoise, gnoise3, layer, smin,
} from '../stage/breath-tsl.js';

/** Smooth maximum (k in the arguments' units). */
export const smax = (a, b, k) => smin(a.negate(), b.negate(), k).negate();

/**
 * The galaxy's light on the nebula: a broad falloff from the hero. `spread` is how tightly the
 * light is gathered (the falloff's rate): the in-breath lets it reach out over the clouds, the
 * out-breath gathers it back to the galaxy.
 */
export const keyLight = (q, spread) => float(1).div(dot(q, q).mul(spread).add(1));

/**
 * A star with a pixel-stable core and a soft halo; returns the glow, its halo alone (all of the glow
 * where the core is exactly 0) and the light it sheds on gas.
 */
export function embedded(q, at, u, { core = 2.2, halo = 300, reach = 30 } = {}) {
    const d = q.sub(at);
    const d2 = dot(d, d).toVar();
    const haloGlow = float(1).div(d2.mul(halo).add(1)).mul(0.2);
    const glow = exp(d2.div(u.px.mul(u.px).mul(core)).negate()).mul(5).add(haloGlow);
    return { glow, halo: haloGlow, light: float(1).div(d2.mul(reach).add(1)) };
}

/** Paint a layer only where `needed` holds; elsewhere it is empty (no light, no dust). */
export function paintWhere(needed, paint) {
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
 * A column of dust from `base` up to `tip` as a signed width (> 0 inside, layer units): a concave
 * taper to a slender neck, a head a little fuller than the neck, a gentle bow. It runs on below its
 * base (off the bottom of the frame) unless `capped`, when its foot is rounded too (a finger off a
 * column's shoulder, a globule's tail).
 */
export function column(q, base, tip, w0, w1, bow = 0, capped = false) {
    const axis = tip.sub(base).toVar();
    const len = length(axis).toVar();
    const dir = axis.div(len).toVar();
    const rel = q.sub(base).toVar();
    const along = dot(rel, dir).div(len).toVar();
    const t = along.clamp(0, 1).toVar();
    const across = rel.x.mul(dir.y).sub(rel.y.mul(dir.x)).sub(sin(t.mul(Math.PI)).mul(bow));
    const beyond = along.sub(1).max(0).mul(len);
    const past = capped ? beyond.add(along.min(0).mul(len)) : beyond;
    const rest = float(1).sub(t);
    const crown = t.sub(0.9).div(0.09);
    const width = float(w1).add(rest.mul(rest).mul(w0 - w1)).add(exp(crown.mul(crown).negate()).mul(w1 * 0.45));
    return width.sub(length(vec2(across, past)));
}

/**
 * The near columns. Feet stand below the frame. Each: the foot's x and the tip's x as fractions of
 * the half width (a tall screen keeps them apart), the tip's height on a wide screen and on a tall
 * one, the width at the foot and at the neck (layer units), a bow, the radius of a rounded head
 * fuller than the neck (0: none), and the height of its root on a wide screen and a tall one: where
 * it rises out of the ridge (below it the column widens into foothills and sinks into the ridge's
 * dark dust; a tall screen shows the short ones whole, in front of the ridge). The first two are
 * the great ones.
 */
export const COLUMNS = Object.freeze([
    // The great column on the left: the tallest, leaning in toward the galaxy, a broad head.
    [-0.88, -0.72, 0.02, -0.8, 0.34, 0.07, 0.05, 0.11, -0.64, -1.14],
    // The second great one, at the right edge: shorter, leaning in.
    [0.96, 0.8, -0.3, -1.04, 0.24, 0.08, -0.04, 0.085, -0.66, -1.16],
    // Shorter ones, each of its own width and lean.
    [-0.38, -0.46, -0.66, -1.3, 0.16, 0.05, -0.03, 0, -0.84, -9],
    [0.3, 0.4, -0.76, -1.72, 0.1, 0.03, 0.02, 0, -0.9, -9],
    [-0.03, -0.07, -0.88, -1.94, 0.22, 0.075, 0, 0, -1.0, -9],
    [0.63, 0.58, -0.62, -1.48, 0.17, 0.055, 0.03, 0, -0.82, -9],
]);

/** Fingers off a column (rounded at both ends): base and tip as (x fraction, y wide, y tall). */
export const FINGERS = Object.freeze([
    // Off the left great column's shoulder, reaching for the galaxy.
    { base: [-0.79, -0.56, -1.3], tip: [-0.62, -0.36, -1.08], width: [0.07, 0.03] },
    // A small finger on the right great column's head.
    { base: [0.8, -0.36, -1.1], tip: [0.75, -0.19, -0.93], width: [0.04, 0.022] },
]);

/**
 * Dark globules adrift in the gas: the head (x fraction, y wide, y tall), its radius and the tail's
 * length. The tail points away from the galaxy, as the light that erodes a globule leaves it.
 */
export const GLOBULES = Object.freeze([
    [-0.5, -0.4, -1.16, 0.024, 0.085],
    [-0.88, 0.4, -0.5, 0.018, 0.065],
    [0.9, 0.18, -0.66, 0.02, 0.07],
    [0.2, -0.8, -1.86, 0.013, 0.045],
    [0.47, -0.52, -1.2, 0.015, 0.05],
]);

/** The far ridge's spurs (height > 0) and notches (< 0): x fraction, height, half width. */
const SPURS = [
    [-0.62, 0.07, 0.16], [-0.22, 0.1, 0.12], [0.2, 0.06, 0.1], [0.5, 0.09, 0.14],
    [0.05, -0.14, 0.1], [-0.45, -0.1, 0.07], [0.74, -0.12, 0.09],
];

/** A thin bright band where `depth` crosses `level` (gaussian: no cusp, bounded everywhere). */
const ridgeAt = (depth, level, width) => {
    const x = depth.sub(level).div(width);
    return exp(x.mul(x).negate());
};

/**
 * Light one bank of dust. `d` is the depth into the dust's rough surface (> 0 inside, layer units)
 * at full detail, `dLow` the same with only its coarse roughness and `dToward` that a step `reach`
 * nearer the light: their difference says which edges look at the light. (The coarse field keeps
 * whole faces lit together, and a step of a few hundredths blurs the crease a distance field has
 * down a shape's middle.) `relief` is the dust's own lumps and `shade` those lumps lit on their light
 * side. `wisps` is gas evaporating toward the light (a mask, faded out here away from the surface).
 * The dust is dark: the light lies only in a shallow band behind the burning edge (`depth` is how
 * fast it dies). Its optical depth grows inward (`thick` per unit), more where it is lumped, so thin
 * dust near an edge lets the gas behind show through in patches and the core is black; `fibres`
 * fray the edge outward into threads. Returns emission and absorption, for front-to-back compositing.
 */
export function lightDust({
    d, dLow, dToward, reach, light, glow, rimGlow, grain, relief, shade, fibres = null, wisps = float(0),
    pal, fronts, hazeTint, wispTint = hazeTint, veil = null, soft = 1, rim = 1, face: faceGain = 0.5, haze = 0.3,
    sky = 0.05, body: bodyGain = 0.3, depth = 18, thick = 40,
}) {
    const inside = d.max(0).toVar();
    const outside = d.negate().max(0).toVar();
    const facing = dLow.sub(dToward).div(reach).mul(1.3).saturate()
        .toVar();
    const lumps = relief.mul(relief).mul(1.8).add(0.12).toVar();
    // The edge is crisp where the front burns and softer on the sides turned away; inside it the
    // dust thickens with depth, faster where it is lumped.
    const edge = smoothstep(float(-0.003 * soft), mix(float(0.016), float(0.007), facing).mul(soft), d);
    const tau = inside.mul(lumps.add(0.3)).mul(thick).add(0.9);
    const solid = edge.mul(float(1).sub(exp(tau.negate())));
    const alpha = (fibres ? solid.max(exp(outside.mul(-55)).mul(fibres).mul(0.45)) : solid).toVar();
    const lit = light.mul(glow).toVar();
    // Gold where the light is strong, rose where it is weaker, white-gold at the hottest.
    const heat = smoothstep(0.12, 0.75, light).toVar();
    const tint = mix(mix(pal.hAlpha, pal.sii, heat), pal.front, heat.mul(heat).mul(0.6)).mul(fronts);
    // The ionisation front: a thin bright line along the edges that look at the light, broken by the
    // grain into lengths, with a little of its light soaking in behind it.
    const skin = ridgeAt(d, 0.004 * soft, 0.006 * soft).mul(facing.mul(facing))
        .mul(smoothstep(0.25, 0.75, grain).mul(1.2).add(0.1))
        .add(exp(inside.mul(-30)).mul(alpha).mul(facing).mul(0.25));
    // Behind the front a shallow band of lit dust, its lumps catching the light on their light side.
    const face = facing.mul(exp(inside.mul(-depth))).mul(shade.mul(1.2).add(0.15)).mul(alpha);
    // Deep inside: dark dust, its lumps lit faintly by the sky's own glow and the light through it.
    const body = pal.maroon.mul(lit.mul(bodyGain)).add(pal.deep.mul(sky)).mul(lumps)
        .add(pal.amber.mul(lit.mul(shade).mul(0.095)))
        .mul(alpha);
    // Ionised gas just outside the lit faces, and the wisps evaporating off the heads.
    const clearAir = exp(outside.mul(-6)).mul(float(1).sub(alpha)).toVar();
    const halo = exp(outside.mul(-28)).mul(float(1).sub(alpha)).mul(facing.mul(0.85).add(0.15));
    const emission = tint.mul(skin.mul(light).mul(rimGlow).mul(rim))
        .add(pal.amber.mul(face.mul(lit).mul(faceGain * 1.24)))
        .add(pal.dust.mul(alpha))
        .add(body)
        .add(hazeTint.mul(halo.mul(haze).mul(lit)))
        .add(wispTint.mul(wisps.mul(clearAir).mul(lit)));
    // (A far bank stands behind more of the glowing gas: a veil of it lies over its dust.)
    return { emission: veil ? emission.add(veil.mul(alpha)) : emission, absorption: alpha };
}

/**
 * Both banks, composited near over far, with the young stars that burn beside them. `glow` is the
 * breath's light on the dust, `rimGlow` its gentler swing on the burning fronts, `spread` how far
 * the galaxy's light reaches. Returns emission and absorption.
 */
export function dustBanks(p, u, {
    glow, rimGlow, spread, bottom, top, tall, octaves, fine, pal, fronts,
}) {
    const t = u.time;
    const at = (x, yWide, yTall) => vec2(u.ext.x.mul(x), mix(float(yWide), float(yTall), tall)).toVar();

    // ── the columns ──────────────────────────────────────────────────────────
    const foot = bottom.sub(0.3).toVar();
    // The ridge's floor line (its skyline rolls about it; the columns' roots stand near it).
    const lowF = mix(float(-0.76), float(-1.12), tall).toVar();
    const columns = COLUMNS.map(([fx, tx, yWide, yTall, w0, w1, bow, head, rootWide, rootTall]) => {
        const base = vec2(u.ext.x.mul(fx), foot).toVar();
        const tip = at(tx, yWide, yTall);
        // A head sits a little below the tip, on the column's axis.
        const crown = head > 0 ? tip.sub(tip.sub(base).normalize().mul(head * 0.45)).toVar() : null;
        // Where the column rises out of the ridge: the root's height, the axis's x there and the
        // column's width there.
        const rootY = mix(float(rootWide), float(rootTall), tall).toVar();
        const atRoot = rootY.sub(foot).div(tip.y.sub(foot)).clamp(0, 1).toVar();
        const rest = float(1).sub(atRoot);
        const rootX = mix(base.x, tip.x, atRoot).toVar();
        const rootW = rest.mul(rest).mul(w0 - w1).add(w1).toVar();
        // How far its foothills fall from the root: at least half a unit, and always below the frame.
        const drop = rootY.sub(rootY.sub(0.5).min(bottom.sub(0.02))).toVar();
        return {
            base,
            tip,
            width: [w0, w1],
            bow,
            head,
            crown,
            rootX,
            rootW,
            rootY,
            drop,
            // (A slender column's head is eroded more gently, so no piece of it is cut off.)
            erosion: head > 0 ? 1 : w1 * 5,
        };
    });
    const fingers = FINGERS.map(({ base, tip, width }) => ({ base: at(...base), tip: at(...tip), width }));
    const globules = GLOBULES.map(([x, yWide, yTall, r, tail]) => {
        const head = at(x, yWide, yTall);
        const end = head.add(head.div(length(head).max(0.1)).mul(tail)).toVar();
        return { head, end, r };
    });
    // On tall screens two more hang from the top, reaching down toward the galaxy.
    const hangA = at(0.42, 0.78, 0.78);
    const hangB = at(-0.2, 1.02, 1.02);
    const seedRoll = u.seed.mul(5.0).toVar();
    const nearShape = (q) => {
        let shape = null;
        columns.forEach(({
            base, tip, width, bow, head, crown, rootX, rootW, rootY, drop,
        }) => {
            let c = column(q, base, tip, width[0], width[1], bow);
            if (crown) c = smax(c, float(head).sub(length(q.sub(crown))), 0.05);
            // Its base widens below the root into foothills of dust that fall away below the frame
            // (a height above the point, divided by the slope's stretch to stay a distance; and never
            // nearer than the root's own height: high above a steep slope the division alone reads
            // as near the surface, and the edge's roughness raised flakes of dust there).
            // (They never level off inside the frame: on a tall screen that drew a line across it.)
            const fall = rootW.mul(0.6).add(0.04);
            const close = exp(q.x.sub(rootX).abs().sub(rootW).max(0)
                .div(fall)
                .negate());
            const slope = close.mul(drop).div(fall);
            const foothill = rootY.sub(drop).add(close.mul(drop)).sub(q.y)
                .div(slope.mul(slope).add(1).sqrt())
                .min(rootY.sub(q.y));
            c = smax(c, foothill, 0.05);
            shape = shape ? smax(shape, c, 0.05) : c;
        });
        fingers.forEach(({ base, tip, width }) => {
            shape = smax(shape, column(q, base, tip, width[0], width[1], 0, true), 0.03);
        });
        // Bulges and kinks along each column, so none is a tube.
        shape = shape.add(gnoise(vec2(q.y.mul(2.6), q.x.mul(1.4).add(4.0))).sub(0.5).mul(0.05));
        // A wide screen has no room above the galaxy: only tall screens build the hanging pair
        // (with `tall` at 0 its term is exactly -1).
        const hangs = float(-1).toVar();
        If(tall.greaterThan(0), () => {
            const hanging = smax(
                column(q, vec2(hangA.x.mul(1.25), top.add(0.4)), hangA, 0.26, 0.06, -0.05),
                column(q, vec2(hangB.x.mul(1.4), top.add(0.4)), hangB, 0.2, 0.05),
                0.06,
            );
            hangs.assign(hanging.mul(tall).sub(float(1).sub(tall)));
        });
        shape = smax(shape, hangs, 0.06);
        globules.forEach(({ head, end, r }) => {
            shape = shape.max(column(q, end, head, r * 0.3, r, 0, true));
        });
        return shape;
    };

    const qN = layer(p, u, 0.75).toVar();
    const sN = nearShape(qN).toVar();
    // Young stars just off the great heads light their edges.
    const starL = embedded(qN, columns[0].tip.add(vec2(0.08, 0.07)), u, { reach: 60 });
    const starR = embedded(qN, columns[1].tip.add(vec2(-0.06, 0.05)), u, { reach: 90, core: 1.6 });
    const near = paintWhere(sN.greaterThan(-0.22), () => {
        const outN = qN.div(length(qN).max(0.001)).toVar();
        const warpN = vec2(gnoise(qN.mul(1.6).add(vec2(8.1, t.mul(0.008)))), gnoise(qN.mul(1.6).add(vec2(2.6, 6.4))))
            .sub(0.5).toVar();
        const roughAt = (q, detail) => fbm(q.mul(vec2(5.5, 3.6)).add(warpN.mul(0.9)).add(vec2(19.0, 3.0)), detail)
            .sub(0.5).mul(0.2);
        const toLight = outN.negate().toVar();
        const towardN = qN.add(toLight.mul(0.045)).toVar();
        // The dust's own lumps, drawn out up the columns into striations, and lit on their light side.
        const reliefAt = (q, detail) => fbm(vec2(q.x.mul(9.0), q.y.mul(4.0)).add(warpN.mul(1.2)).add(31.0), detail);
        const relief = reliefAt(qN, fine ? 3 : 2).toVar();
        const shade = fine
            ? relief.sub(reliefAt(qN.add(toLight.mul(0.012)), 3)).mul(9).add(0.5)
                .saturate()
            : float(0.5);
        const grain = fine ? gnoise(qN.mul(30.0).add(warpN.mul(2.0))) : float(0.5);
        // Billows along the edge (rounded bulges, sharp creases between them) and threads of dust
        // fraying off it.
        // (Their size wanders with the slow warp, so they never line up as scallops.)
        const billow = fine
            ? gnoise(qN.mul(17.0).add(warpN.mul(2.0)).add(5.5)).sub(0.5).abs().mul(2)
                .sub(0.5)
                .mul(warpN.x.add(0.5).mul(0.034).add(0.01))
            : float(0);
        const fibreAt = vec2(qN.x.mul(34.0), qN.y.mul(11.0)).add(warpN.mul(3.0));
        const fibres = fine ? smoothstep(0.52, 0.8, gnoise(fibreAt)) : null;
        // Erosion: the light eats the dust unevenly, so the edges break up, most of all round the
        // great heads. Fingers reach out toward the light (a field drawn out along its rays, so each
        // lump of dust that resists it stands as a finger pointing at the galaxy), with bites between
        // them; on the flanks the edge breaks into knots (rounded lumps; their creases are kept
        // shallow, as deep ones cut thin slivers off a column's edge).
        let crowns = float(0);
        [...columns, ...fingers].forEach(({ tip, erosion = 0.7 }) => {
            const e = qN.sub(tip);
            crowns = crowns.add(exp(dot(e, e).mul(-30)).mul(erosion));
        });
        crowns = crowns.min(1).toVar();
        // Below its root a column sinks into the ridge's dark dust: its light dies away there.
        let rooted = float(1);
        columns.forEach(({ rootX, rootW, rootY }) => {
            const beside = qN.x.sub(rootX).div(rootW.mul(2.5).add(0.03));
            const sunk = smoothstep(rootY.add(0.05), rootY.sub(0.14), qN.y)
                .mul(exp(beside.mul(beside).negate()));
            rooted = rooted.mul(float(1).sub(sunk.mul(0.55)));
        });
        const dLow = sN.add(roughAt(qN, 2)).toVar();
        const dToward = nearShape(towardN).add(roughAt(towardN, 2)).toVar();
        const litSide = dLow.sub(dToward).div(0.045).mul(1.3).saturate()
            .toVar();
        const lenN = length(qN).toVar();
        const rays = gnoise(outN.mul(30.0).add(vec2(lenN.mul(14.0), lenN.mul(10.0))).add(warpN.mul(0.8)));
        const reachOut = smoothstep(0.5, 0.82, rays).mul(0.042).sub(smoothstep(0.5, 0.25, rays).mul(0.018))
            .mul(crowns.mul(litSide));
        const knots = fine
            ? gnoise(qN.mul(19.0).add(warpN.mul(4.0)).add(11.0)).sub(0.5).abs().mul(2)
                .sub(0.12)
                .mul(crowns.mul(0.025).add(0.016))
                // (and the heads themselves are lumped, so none is a smooth dome)
                .add(gnoise(qN.mul(8.5).add(warpN.mul(1.5)).add(23.0)).sub(0.47).mul(crowns.mul(0.07)))
            : float(0);
        // (Only near the dust's body, so no knot or finger floats free of its column.)
        const eroded = reachOut.add(knots).mul(smoothstep(-0.035, -0.008, dLow));
        // Wisps evaporating off the heads toward the light: soft streaks along rays from the galaxy.
        const stream = gnoise3(vec3(outN.mul(30.0), length(qN).mul(6.0).sub(u.breathInt.mul(0.06))));
        let heads = float(0);
        [...columns.slice(0, 2), ...fingers].forEach(({ tip }) => {
            const d = qN.sub(tip).add(outN.mul(0.07));
            heads = heads.add(exp(dot(d, d).mul(-70)));
        });
        // The feet of the columns lie deep in the nebula, in their own shade.
        const footShade = smoothstep(bottom.sub(0.1), bottom.add(0.9), qN.y).mul(0.7).add(0.3).mul(rooted);
        return lightDust({
            d: sN.add(roughAt(qN, octaves)).add(billow).add(eroded),
            dLow,
            dToward,
            reach: 0.045,
            light: keyLight(qN, spread).mul(0.9).mul(footShade)
                .add(starL.light.mul(0.85))
                .add(starR.light.mul(0.6)),
            glow,
            rimGlow,
            grain,
            relief,
            shade,
            fibres,
            wisps: heads.mul(smoothstep(0.38, 0.8, stream).mul(0.8).add(0.12)).mul(0.36),
            pal,
            fronts,
            // Ionised oxygen glows teal-white just outside a front; the wisps are its own gold.
            hazeTint: mix(pal.oiii, pal.front, 0.35),
            wispTint: mix(pal.front, pal.sii, 0.3).mul(fronts),
            rim: 2.4,
            face: 0.42,
            haze: 0.2,
            sky: 0.014,
            body: 0.2,
            depth: 22,
            thick: 75,
        });
    });

    // ── the ridge ────────────────────────────────────────────────────────────
    const qF = layer(p, u, 0.42).toVar();
    const ceilF = mix(top.add(0.45), float(1.2), tall).toVar();
    const sideF = mix(u.ext.x.mul(1.3), float(1.02), tall).toVar();
    // (A narrow screen sees less of the skyline: it rolls faster there.)
    const rollRate = mix(float(0.8), float(1.7), tall).toVar();
    const rampF = (q) => {
        // A skyline: a slow roll moved by the visit's seed, a finer one, spurs and notches.
        let skyline = lowF
            .add(gnoise(vec2(q.x.mul(rollRate).add(seedRoll).add(1.4), 3.3)).sub(0.5).mul(0.36))
            .add(gnoise(vec2(q.x.mul(2.3).add(8.2), 6.1)).sub(0.5).mul(0.12));
        SPURS.forEach(([x, h, w]) => {
            const across = q.x.sub(u.ext.x.mul(x)).div(w);
            skyline = skyline.add(exp(across.mul(across).negate()).mul(h));
        });
        const floor = skyline.sub(q.y);
        // On tall screens walls hang from the top and close in from the sides.
        const ceiling = q.y.sub(ceilF).mul(0.7);
        const sides = q.x.abs().sub(sideF).mul(0.8);
        return smax(smax(floor, ceiling, 0.3), sides, 0.3);
    };
    const sF = rampF(qF).toVar();
    const starB = embedded(qF, vec2(u.ext.x.mul(-0.55), lowF.sub(0.04)), u, { reach: 70 });
    const starB2 = embedded(qF, vec2(u.ext.x.mul(0.34), lowF.sub(0.1)), u, { reach: 70 });
    const far = paintWhere(sF.greaterThan(-0.3), () => {
        const outF = qF.div(length(qF).max(0.001)).toVar();
        const warpF = vec2(gnoise(qF.mul(0.9).add(vec2(0, t.mul(0.012)))), gnoise(qF.mul(0.9).add(vec2(4.3, 1.9))))
            .sub(0.5).toVar();
        const roughAt = (q, detail) => fbm(q.mul(vec2(3.6, 2.8)).add(warpF.mul(0.9)).add(vec2(5.0, 11.0)), detail)
            .sub(0.5).mul(0.3);
        const billow = fine
            ? gnoise(qF.mul(11.0).add(warpF.mul(2.0)).add(2.5)).sub(0.5).abs().mul(2)
                .sub(0.5)
                .mul(0.03)
            : float(0);
        const toLight = outF.negate().toVar();
        const towardF = qF.add(toLight.mul(0.05)).toVar();
        // Billows rather than striations: the ridge is a bank, not a column.
        const reliefAt = (q, detail) => fbm(q.mul(7.0).add(warpF.mul(2.0)).add(13.0), detail);
        const relief = reliefAt(qF, 2).toVar();
        const shade = fine
            ? relief.sub(reliefAt(qF.add(toLight.mul(0.015)), 2)).mul(8).add(0.5)
                .saturate()
            : float(0.5);
        const dLow = sF.add(roughAt(qF, 2)).toVar();
        return lightDust({
            d: sF.add(roughAt(qF, octaves)).add(billow),
            dLow,
            dToward: rampF(towardF).add(roughAt(towardF, 2)),
            reach: 0.05,
            // (Farther, and deeper in the gas: it takes less of the light than the columns.)
            light: keyLight(qF, spread).mul(0.6).add(starB.light.mul(0.3)).add(starB2.light.mul(0.3)),
            glow,
            rimGlow,
            grain: relief,
            relief,
            shade,
            pal,
            fronts,
            hazeTint: mix(pal.oiii, pal.deep, smoothstep(0.6, 1.4, length(qF))),
            veil: mix(pal.deep, pal.oiii, 0.3).mul(0.012),
            soft: 1.2,
            rim: 1.0,
            face: 0.4,
            haze: 0.2,
            sky: 0.03,
            body: 0.2,
            depth: 22,
            thick: 55,
        });
    });

    const nearClear = float(1).sub(near.absorption).toVar();
    // (The ridge's young stars burn at its face: its own dust does not hide them, the columns do.)
    const stars = vec3(0.8, 0.9, 1.0).mul(starL.glow.add(starR.glow.mul(0.6))).add(
        vec3(0.78, 0.88, 1.0).mul(starB.glow.add(starB2.glow)).mul(nearClear),
    ).mul(glow);
    return {
        emission: near.emission.add(far.emission.mul(nearClear)).add(stars),
        absorption: float(1).sub(nearClear.mul(float(1).sub(far.absorption))),
    };
}
