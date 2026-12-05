/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Cosmic Nebula's stars.
 *
 * A deep field is full of different suns, so nothing here gives every star one look. The field
 * stars come in four colours (blue-white, white, gold and a few rose giants) with a steep spread
 * of brightness: a handful of bright stars, some hundreds the eye can count, and a dust. Only the
 * brightest of them grow diffraction spikes, as long as the star is bright. The few stars near the
 * lens are each of a kind of their own: a blue-white one with eight spikes, a gold one with four,
 * an icy one inside a faint halo ring, a rose giant that is all soft glow, and a close pair.
 *
 * One telescope took the picture, so every spike in the frame shares one angle.
 */
import {
    Fn, If, clamp, dot, exp, float, floor, fract, mix, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import {
    hash21, hash22, layer, turn,
} from '../stage/breath-tsl.js';

/** The telescope's spike angle (radians). */
export const SPIKE_ANGLE = 0.26;
const SPIKE_COS = Math.cos(SPIKE_ANGLE);
const SPIKE_SIN = Math.sin(SPIKE_ANGLE);

/**
 * One depth of field stars: a grid of cells, at most one star a cell, most cells empty. A star is
 * sized in pixels (a point at any tier), keeps clear of its cell's walls so its glow is never cut,
 * and takes its colour, brightness and twinkle from the cell's own numbers.
 */
const fieldLayer = /* @__PURE__ */ Fn(([p, cells, seed, amount, px, t]) => {
    const q = p.mul(cells).toVar();
    const cell = floor(q).toVar();
    const pick = hash21(cell.add(seed)).toVar();
    const star = vec3(0).toVar();
    // Most cells hold no star, and the cells are tens of pixels wide: whole groups of pixels skip.
    If(pick.lessThanEqual(amount), () => {
        const pos = hash22(cell.add(seed.mul(1.7))).mul(0.56).add(0.22);
        const kind = hash22(cell.add(seed.mul(2.3)).add(5.3)).toVar();
        // Brightness dealt steeply: most stars are faint, a few are bright.
        const h = hash21(cell.add(seed).add(9.1)).toVar();
        const h2 = h.mul(h).toVar();
        const mag = h2.mul(h2).mul(h2).toVar();
        const cellPx = px.mul(cells).toVar();
        const px2 = cellPx.mul(cellPx).toVar();
        const d = fract(q).sub(pos).toVar();
        const r2 = dot(d, d).toVar();
        const core = exp(r2.negate().div(px2.mul(mag.mul(3.2).add(0.7))));
        const halo = mag.mul(0.06).mul(exp(r2.sqrt().mul(-8))).div(r2.div(px2).mul(0.02).add(1));
        // Diffraction spikes, for the brightest only: a pixel wide, as long as the star is bright.
        const flare = float(0).toVar();
        If(mag.greaterThan(0.3), () => {
            const e = vec2(
                d.x.mul(SPIKE_COS).sub(d.y.mul(SPIKE_SIN)),
                d.x.mul(SPIKE_SIN).add(d.y.mul(SPIKE_COS)),
            ).toVar();
            const reach = mag.mul(0.2).toVar();
            const spike = (along, across) => {
                const fall = along.abs().div(reach).toVar();
                return exp(across.mul(across).div(px2.mul(1.3)).negate())
                    .mul(float(0.02).div(fall.add(0.02)))
                    .mul(exp(fall.mul(fall).negate()));
            };
            flare.assign(spike(e.x, e.y).add(spike(e.y, e.x)).mul(mag.sub(0.3)).mul(1.8));
        });
        // Four kinds of sun: blue-white, white, gold, and a few rose giants.
        const cool = mix(vec3(0.5, 0.72, 1.0), vec3(0.92, 0.96, 1.0), smoothstep(0.3, 0.52, kind.x));
        const warm = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.46, 0.38), smoothstep(0.88, 0.95, kind.x));
        const tint = mix(cool, warm, smoothstep(0.66, 0.74, kind.x));
        // A slow twinkle, each star at its own pace: never a strobe.
        const twinkle = sin(t.mul(kind.y.mul(0.5).add(0.25)).add(pick.mul(60))).mul(0.16).add(0.84);
        star.assign(tint.mul(core.mul(mag.mul(2.3).add(0.22)).add(halo.mul(1.5)).add(flare)).mul(twinkle));
    });
    return star;
}).setLayout({
    name: 'neb_fieldLayer',
    type: 'vec3',
    inputs: [
        { name: 'p', type: 'vec2' }, { name: 'cells', type: 'float' }, { name: 'seed', type: 'float' },
        { name: 'amount', type: 'float' }, { name: 'px', type: 'float' }, { name: 't', type: 'float' },
    ],
});

/**
 * A field of stars at one distance: `depths` layers of cells (1 to 3: sparse and bright first,
 * then finer and fainter). Small screens hold fewer pixels per unit of sky, so the field thins
 * there and never reads as snow.
 */
export function starField(p, u, { density = 1, depths = 3, seed = 0 } = {}) {
    const room = clamp(float(1).div(u.px.mul(450)), 0.3, 1.1).mul(density).toVar();
    let stars = fieldLayer(p, float(6), float(1 + seed), room.mul(0.36), u.px, u.time);
    if (depths > 1) {
        stars = stars.add(fieldLayer(p.add(3.7), float(14), float(2 + seed), room.mul(0.4), u.px, u.time).mul(0.55));
    }
    if (depths > 2) {
        stars = stars.add(fieldLayer(p.add(8.1), float(33), float(3 + seed), room.mul(0.36), u.px, u.time).mul(0.3));
    }
    return stars;
}

/**
 * The stars near the lens: place (fractions of the half screen), parallax depth, size, colour and
 * kind. `cross8` four long spikes and four short ones between them; `cross` four spikes; `ring`
 * a small star inside a faint halo ring; `soft` a giant that is all glow; `pair` two close stars
 * (the second in `tint2`).
 */
export const NEAR_STARS = [
    {
        at: [-0.8, 0.6], k: 1.25, size: 1.0, tint: [0.8, 0.9, 1.0], kind: 'cross8',
    },
    {
        at: [0.7, 0.5], k: 1.4, size: 0.7, tint: [1.0, 0.84, 0.58], kind: 'cross',
    },
    {
        at: [0.86, -0.36], k: 1.6, size: 0.8, tint: [0.72, 0.9, 1.0], kind: 'ring',
    },
    {
        at: [-0.5, -0.62], k: 1.3, size: 0.6, tint: [1.0, 0.58, 0.46], kind: 'soft',
    },
    {
        at: [0.2, 0.84], k: 1.15, size: 0.45, tint: [0.86, 0.92, 1.0], tint2: [1.0, 0.8, 0.5], kind: 'pair',
    },
];

/** How long a kind's spikes are, as a share of the star's size. */
const SPIKE_LENGTH = {
    cross8: 0.18, cross: 0.18, ring: 0.07, pair: 0.09,
};

/** One star near the lens. Its spikes lengthen a little with the in-breath. Returns its light. */
export function nearStar(p, u, {
    at: [fx, fy], k, size, tint, tint2, kind,
}) {
    const q = layer(p, u, k);
    const at = vec2(u.ext.x.mul(fx), u.ext.y.mul(fy).sub(u.focus));
    const d = turn(q.sub(at), SPIKE_ANGLE).toVar();
    const r2 = dot(d, d).toVar();
    const px2 = u.px.mul(u.px).toVar();
    const colour = vec3(...tint);
    if (kind === 'soft') {
        // A cool giant: no spikes, a small core inside a wide warm glow.
        const core = exp(r2.div(px2.mul(4.5 * size)).negate()).mul(3);
        const glow = float(1).div(r2.mul(260 / size).add(1)).mul(0.26)
            .add(exp(r2.mul(-900 / (size * size))).mul(0.3));
        return colour.mul(core.add(glow)).mul(size);
    }
    const reach = u.breathSoft.mul(0.5).add(0.75).mul(size * SPIKE_LENGTH[kind]).toVar();
    // Along a spike the light falls off smoothly; across it, a pixel or so wide, wider near the star.
    const spike = (along, across, span) => {
        const fall = along.abs().div(span).toVar();
        const width = u.px.mul(float(0.9).add(exp(fall.mul(-6)).mul(2.2 * size)));
        return exp(across.mul(across).div(width.mul(width)).negate())
            .mul(float(0.03).div(fall.add(0.03)))
            .mul(exp(fall.mul(fall).negate()));
    };
    // A spike is never wider than px (0.9 + 2.2 size): 10.5 times that off its axis its light is
    // exactly 0, so most of the screen skips it.
    const near = u.px.mul(10.5 * (0.9 + 2.2 * size)).toVar();
    const spikes = float(0).toVar();
    If(d.y.abs().lessThan(near), () => {
        spikes.addAssign(spike(d.x, d.y, reach));
    });
    If(d.x.abs().lessThan(near), () => {
        spikes.addAssign(spike(d.y, d.x, reach));
    });
    if (kind === 'cross8') {
        // Four short spikes between the long ones.
        const e = vec2(d.x.add(d.y), d.y.sub(d.x)).mul(Math.SQRT1_2).toVar();
        const short = reach.mul(0.42).toVar();
        If(e.y.abs().lessThan(near), () => {
            spikes.addAssign(spike(e.x, e.y, short).mul(0.5));
        });
        If(e.x.abs().lessThan(near), () => {
            spikes.addAssign(spike(e.y, e.x, short).mul(0.5));
        });
    }
    const core = float(0).toVar();
    If(d.x.abs().max(d.y.abs()).lessThan(near), () => {
        core.assign(exp(r2.div(px2.mul(3.0 * size)).negate()).mul(6));
    });
    const halo = float(1).div(r2.mul(900 / size).add(1)).mul(0.18);
    let light = colour.mul(core.add(halo).add(spikes.mul(1.6)));
    if (kind === 'ring') {
        // A faint halo ring round it, wide and soft: thin ice between the star and the lens.
        const ringAt = r2.sqrt().sub(size * 0.055).div(size * 0.012);
        light = light.add(colour.mul(exp(ringAt.mul(ringAt).negate()).mul(0.04))
            .add(colour.mul(float(1).div(r2.mul(420 / size).add(1)).mul(0.1))));
    }
    if (kind === 'pair') {
        // Its companion, close beside it: smaller, another colour.
        const gap = d.sub(vec2(size * 0.034, size * 0.015)).toVar();
        const g2 = dot(gap, gap).toVar();
        const companion = exp(g2.div(px2.mul(2.0 * size)).negate()).mul(4.5)
            .add(float(1).div(g2.mul(1600 / size).add(1)).mul(0.12));
        light = light.add(vec3(...tint2).mul(companion));
    }
    return light.mul(size);
}
