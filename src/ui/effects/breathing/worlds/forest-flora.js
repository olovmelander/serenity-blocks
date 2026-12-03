/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Ancient Forest's living things as shader functions: the leaves of a bough, a fern, a bird.
 *
 * Each is one cell of a repeating pattern, so a whole canopy or a bank of ferns costs a pixel one
 * leaf or one frond, however many there are: a bough's leaves are a jittered grid (one leaf to a
 * cell, never crossing its edge), and a fern is one frond repeated round its crown by angle.
 * All three are pure (they take everything as parameters), so they carry a layout.
 */
import {
    Fn, atan, exp, float, floor, fract, sin, smoothstep, sqrt, vec2, vec3, vec4,
} from 'three/tsl';
import { fadeOut, hash21, hash22 } from '../stage/breath-tsl.js';

/** x³ of a noise that may dip a hair below zero: pow() of a negative base is NaN. */
export const cube = (x) => {
    const c = x.max(0).toVar();
    return c.mul(c).mul(c);
};

/**
 * The leaves of one layer of a bough. `g` is the bough's own coordinates times the leaves per unit;
 * `density` 0..1 says how much foliage there is here: a cell's leaf sprouts when it passes the
 * cell's own threshold and grows to full size a little beyond it, so the edge of a clump thins out
 * into single small leaves instead of ending at a line. `soft` is the edge width in cells.
 * Returns (cover, the leaf's own random tone 0..1, how near its midrib 0..1).
 */
export const leafGrid = /* @__PURE__ */ Fn(([g, seed, density, soft]) => {
    const cell = floor(g).toVar();
    const f = fract(g).sub(0.5).toVar();
    const h = hash22(cell.add(vec2(seed, seed.mul(1.7)))).toVar();
    const pick = hash21(cell.add(vec2(seed.mul(3.1).add(9.3), 2.7))).toVar();
    const grow = density.sub(pick.mul(0.8)).mul(3.5).saturate().toVar();
    // Leaves point every way, more of them down than up. (The length is kept off 0: no NaN.)
    const dir = vec2(h.x.sub(0.5).mul(2), h.y.sub(0.66).mul(2)).toVar();
    const dn = dir.div(dir.length().max(0.04)).toVar();
    const d = f.sub(h.yx.sub(0.5).mul(0.4)).toVar();
    const along = d.x.mul(dn.x).add(d.y.mul(dn.y)).toVar();
    const across = d.x.mul(dn.y).sub(d.y.mul(dn.x)).toVar();
    const halfLength = grow.mul(0.15).add(0.13).toVar();
    const t = along.div(halfLength).toVar();
    // A pointed blade, a little broader toward its stalk. Past either tip the width is negative
    // (never clamped to 0: a clamped tip leaves a hairline along the leaf's axis).
    const width = float(1).sub(t.mul(t)).mul(t.mul(-0.22).add(1)).mul(halfLength)
        .mul(0.62);
    const blade = smoothstep(soft.negate(), soft, width.sub(across.abs())).mul(smoothstep(0, 0.15, grow));
    const rib = across.div(halfLength.mul(0.07));
    return vec3(blade, pick, exp(rib.mul(rib).negate()));
}).setLayout({
    name: 'fo_leafGrid',
    type: 'vec3',
    inputs: [
        { name: 'g', type: 'vec2' }, { name: 'seed', type: 'float' }, { name: 'density', type: 'float' },
        { name: 'soft', type: 'float' },
    ],
});

/** Radians between two fronds of a fern's crown. */
const FROND_SPACING = 0.21;

/**
 * A fern seen from the side: a shuttlecock of fronds that leave the crown upward and arch over,
 * the outer ones down to the ground. `local` has the crown at the origin, y up, and the longest
 * frond about 1 long; `lean` tips the whole plant (wind); `soft` is the edge width.
 * One frond is worked out per pixel: the one whose launch angle the pixel lies nearest to once
 * the arch is undone. Each frond is a tapering blade cut into slanted leaflets on a midrib.
 * Returns (cover, light through the leaflets 0..1, the frond's own tone 0..1, how far along it).
 */
export const fernRosette = /* @__PURE__ */ Fn(([local, id, lean, soft]) => {
    const r = local.length().toVar();
    // 0 is straight up, positive to the right. (The hair on x keeps atan away from (0, 0).)
    const bearing = atan(local.x.add(1e-5), local.y).toVar();
    const arch = r.mul(r).mul(0.55).add(1).toVar();
    const launch = bearing.sub(lean.mul(r)).div(arch).toVar();
    const uneven = launch.add(sin(launch.mul(7).add(id.mul(5.3))).mul(0.08)).toVar();
    const n = floor(uneven.div(FROND_SPACING).add(0.5)).toVar();
    const pick = hash22(vec2(n.add(40), id.mul(1.7).add(3.1))).toVar();
    // The fronds that lie almost flat are the oldest and the shortest; none grow downward.
    const flat = n.mul(FROND_SPACING).abs().toVar();
    const length = pick.x.mul(0.5).add(0.5).mul(fadeOut(0.9, 1.75, flat).mul(0.45).add(0.55)).toVar();
    const side = uneven.sub(n.mul(FROND_SPACING)).mul(r).mul(arch).toVar();
    const t = r.div(length).toVar();
    // Widest a third of the way out, a point at the tip. Past the tip it is negative, not 0.
    const blade = sqrt(t.max(0)).mul(float(1).sub(t)).mul(2.6).mul(length)
        .mul(0.072);
    // Leaflets slant toward the tip, each a small pointed lobe.
    const leaflet = sqrt(sin(r.sub(side.abs().mul(0.9)).mul(46)).abs()).toVar();
    const inside = blade.mul(leaflet.mul(0.8).add(0.2)).sub(side.abs());
    const cover = smoothstep(soft.negate(), soft, inside).mul(fadeOut(1.5, 1.8, flat));
    const rib = side.div(0.005);
    const through = leaflet.mul(float(1).sub(exp(rib.mul(rib).negate()).mul(0.7)));
    return vec4(cover, through, pick.y, t.saturate());
}).setLayout({
    name: 'fo_fernRosette',
    type: 'vec4',
    inputs: [
        { name: 'local', type: 'vec2' }, { name: 'id', type: 'float' }, { name: 'lean', type: 'float' },
        { name: 'soft', type: 'float' },
    ],
});

/**
 * A bird crossing the light, seen side-on from far below: two wings that beat (`beat` -1..1, up
 * to down) about a short body. `local` is in its own frame (x along the span), `soft` the edge.
 */
export function birdSilhouette(local, span, beat, soft) {
    const across = local.x.abs().div(span).toVar();
    const spine = beat.mul(span.mul(0.42)).mul(across).sub(across.mul(across).mul(span.mul(0.12)));
    const thick = float(1).sub(across).max(0).sqrt()
        .mul(span.mul(0.08))
        .add(span.mul(0.012));
    const wing = fadeOut(thick.sub(soft), thick.add(soft), local.y.sub(spine).abs()).mul(fadeOut(0.9, 1.0, across));
    const bx = local.x.div(span.mul(0.2));
    const by = local.y.add(span.mul(0.02)).div(span.mul(0.065));
    const body = fadeOut(0.75, 1.1, bx.mul(bx).add(by.mul(by)));
    return wing.max(body);
}
