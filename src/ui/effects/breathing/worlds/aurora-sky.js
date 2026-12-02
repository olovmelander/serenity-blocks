/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Aurora Dreams' stars: an arctic night's, behind the curtains.
 *
 * Snow falls past the lens in this world, so the stars must not look like it: most are faint dust,
 * a few stand out and wear a soft glow, and they gather into drifts and leave quiet gaps. Their
 * twinkle is slow and slight (cold air, a high sky) and stills while the breath is held.
 */
import {
    Fn, If, clamp, dot, exp, float, floor, fract, mix, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import {
    fadeOut, gnoise, hash21, hash22,
} from '../stage/breath-tsl.js';

/**
 * One depth of stars. Each cell of the lattice may hold one; `amount` is the share that do (a
 * node: the sky's drifts and gaps). Magnitudes follow a steep law, so most are faint; `floorLight`
 * is the faintest star's light and `peak` what the brightest adds. Bright stars wear a soft glow
 * that ends well inside their own cell.
 */
const starLayer = /* @__PURE__ */ Fn(([p, cells, seed, amount, px, t, floorLight, peak, steady]) => {
    const q = p.mul(cells).toVar();
    const cell = floor(q).toVar();
    const pick = hash21(cell.add(seed)).toVar();
    const star = vec3(0).toVar();
    // Most cells hold no star: skip them (cells are tens of pixels wide, so pixels branch together).
    If(pick.lessThanEqual(amount), () => {
        const pos = hash22(cell.add(seed.mul(1.7))).mul(0.6).add(0.2);
        const roll = hash21(cell.add(seed).add(9.1)).toVar();
        const roll2 = roll.mul(roll).toVar();
        const mag = roll2.mul(roll2).mul(roll2).toVar();
        // One device pixel in cell units keeps the core crisp at every render scale.
        const cellPx2 = px.mul(cells).mul(px.mul(cells)).toVar();
        const off = fract(q).sub(pos).toVar();
        const d2 = dot(off, off).toVar();
        const core = exp(d2.negate().div(cellPx2.mul(mag.mul(3.4).add(0.75))));
        const glow = mag.mul(mag).mul(0.16).div(d2.div(cellPx2.mul(16)).add(1)).mul(fadeOut(0.004, 0.04, d2));
        const rate = roll.mul(1.3).add(0.3);
        const twinkle = sin(t.mul(rate).add(pick.mul(600))).mul(float(0.17).mul(float(1).sub(steady))).add(0.86);
        const warm = hash21(cell.add(seed).add(3.3)).toVar();
        const tint = mix(vec3(0.72, 0.84, 1), vec3(1, 0.86, 0.68), warm.mul(warm).mul(warm));
        star.assign(tint.mul(core.mul(mag.mul(peak).add(floorLight)).add(glow.mul(peak))).mul(twinkle));
    });
    return star;
}).setLayout({
    name: 'aur_starLayer',
    type: 'vec3',
    inputs: [
        { name: 'p', type: 'vec2' }, { name: 'cells', type: 'float' }, { name: 'seed', type: 'float' },
        { name: 'amount', type: 'float' }, { name: 'px', type: 'float' }, { name: 't', type: 'float' },
        { name: 'floorLight', type: 'float' }, { name: 'peak', type: 'float' }, { name: 'steady', type: 'float' },
    ],
});

/**
 * The night's stars at sky point p: a few bright ones, a middle rank, and faint dust, gathered
 * into drifts by one slow noise read. `density` thins or crowds them (a node or a number);
 * `steady` (0..1) stills their twinkle, as a held breath does.
 */
export function auroraStars(p, u, density, steady) {
    // Small screens hold fewer pixels per unit of sky: thin the field so it never reads as snow.
    const room = clamp(float(1).div(u.px.mul(450)), 0.3, 1.1).mul(density).toVar();
    const drift = smoothstep(0.22, 0.78, gnoise(p.mul(1.15).add(vec2(5.3, 11.9)))).mul(1.35).add(0.25).toVar();
    const still = float(steady).toVar();
    const layer = (at, cells, seed, amount, floorLight, peak) => starLayer(
        at,
        float(cells),
        float(seed),
        amount,
        u.px,
        u.time,
        float(floorLight),
        float(peak),
        still,
    );
    return layer(p, 5.5, 1, room.mul(0.26), 0.12, 2.2)
        .add(layer(p.add(3.7), 13, 2, room.mul(drift).mul(0.24), 0.07, 0.95))
        .add(layer(p.add(8.1), 31, 3, room.mul(drift).mul(0.26), 0.035, 0.4));
}
