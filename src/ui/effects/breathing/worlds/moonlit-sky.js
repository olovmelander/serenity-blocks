/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Moonlit Waters' sky parts: the moon's face and the night's stars.
 *
 * The moon is the near side as the eye knows it: the dark plains where they really lie, each with
 * its own depth of grey and a coast that wanders into bays, old highlands pocked with craters and
 * brightest in the south, and Tycho's rays reaching half way round the disc.
 *
 * The stars are a night's, not a pattern's: most are faint dust, a few stand out and wear a soft
 * glow, and they gather into drifts and leave quiet gaps, so no part of the sky is like the next.
 */
import {
    Fn, If, clamp, dot, exp, float, floor, fract, mix, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import {
    fadeOut, fbm, gnoise, hash21, hash22, voronoi,
} from '../stage/breath-tsl.js';

const MOON_HIGHLAND = vec3(1.0, 0.955, 0.87);
const MOON_MARE = vec3(0.64, 0.63, 0.62);

/**
 * The near side's dark plains as the eye sees them from the north: [x, y, rx, ry, depth] on the
 * unit disc (x east, y north). Each is an ellipse; the map is their union, so neighbours meet
 * only where they really do and the bright ground between them stays. `depth` is how dark that
 * plain's basalt is (1 the darkest).
 */
const MARIA = [
    [-0.23, 0.53, 0.31, 0.25, 0.78], // Imbrium
    [0.27, 0.46, 0.17, 0.165, 0.84], // Serenitatis
    [0.5, 0.14, 0.2, 0.19, 1.0], // Tranquillitatis
    [0.83, 0.29, 0.075, 0.125, 0.95], // Crisium
    [0.77, -0.13, 0.12, 0.2, 0.84], // Fecunditatis
    [0.55, -0.27, 0.085, 0.09, 0.8], // Nectaris
    [-0.68, 0.33, 0.2, 0.36, 0.92], // Procellarum, north
    [-0.62, 0.0, 0.24, 0.2, 0.9], // Procellarum, south
    [-0.45, 0.13, 0.16, 0.14, 0.8], // Insularum
    [-0.39, -0.17, 0.12, 0.1, 0.78], // Cognitum
    [-0.25, -0.34, 0.2, 0.15, 0.74], // Nubium
    [-0.57, -0.41, 0.09, 0.1, 0.95], // Humorum
    [0.0, 0.855, 0.42, 0.036, 0.7], // Frigoris
    [-0.5, 0.79, 0.12, 0.07, 0.76], // Sinus Roris
    [0.38, 0.62, 0.07, 0.05, 0.7], // Lacus Somniorum
    [0.06, 0.23, 0.09, 0.05, 0.42], // Vaporum
    [-0.15, 0.2, 0.07, 0.06, 0.42], // Sinus Aestuum
    [-0.1, 0.785, 0.034, 0.022, 1.0], // Plato
    [-0.93, -0.09, 0.028, 0.05, 1.0], // Grimaldi
];
/** Bright young craters and their ray systems: [x, y, reach of the rays, brightness, seed]. */
const RAY_CRATERS = [
    [-0.144, -0.686, 1.25, 1.0, 1], // Tycho
    [-0.338, 0.167, 0.45, 0.7, 2], // Copernicus
    [-0.61, 0.14, 0.28, 0.5, 3], // Kepler
    [-0.675, 0.4, 0.12, 0.9, 4], // Aristarchus
    [0.7, 0.277, 0.25, 0.5, 5], // Proclus
];

/** The moon's face at disc point q (|q| <= 1): maria, crater-pocked highlands, ray craters, a faint limb. */
export function moonFace(q) {
    const nz = float(1).sub(dot(q, q)).max(0).sqrt()
        .toVar();
    // The coasts wander: the map is read at a point pulled about by slow noise, so no plain is
    // an ellipse, and its edge is frayed by a finer one, so it is a shore and not a blot's rim.
    const broad = fbm(q.mul(3.1).add(vec2(7.1, 2.3)), 4).sub(0.5).toVar();
    const pull = fbm(q.mul(2.6).add(vec2(1.9, 9.4)), 3).sub(0.5);
    const fine = fbm(q.mul(11).add(vec2(2.9, 6.1)), 3).sub(0.5).toVar();
    const at = q.add(vec2(broad, pull).mul(0.2)).toVar();
    const weight = float(1e-5).toVar();
    const depth = float(0).toVar();
    MARIA.forEach(([x, y, rx, ry, dark]) => {
        const d = at.sub(vec2(x, y)).div(vec2(rx, ry));
        const lobe = exp(dot(d, d).negate());
        // Neighbouring plains run into each other (a soft union: the cube root of the sum of
        // cubes), and the one a point lies deepest in decides its grey.
        const share = lobe.mul(lobe).mul(lobe).toVar();
        weight.addAssign(share);
        depth.addAssign(share.mul(dark));
    });
    const plains = weight.pow(1 / 3).toVar();
    const coast = plains.add(fine.mul(0.11)).toVar();
    const mare = smoothstep(0.17, 0.43, coast).toVar();
    const grain = fbm(q.mul(9).add(vec2(1.3, 8.2)), 3).toVar();
    // Old highlands: mottled ground, brightest in the south (at full moon craters cast no
    // shadows; they show only as paler and darker patches).
    const south = fadeOut(-0.9, 0.5, q.y.add(broad.mul(0.5))).mul(0.1);
    const mottle = fbm(q.mul(21).add(vec2(5.5, 1.1)), 2).sub(0.5).mul(0.14);
    const highland = MOON_HIGHLAND.mul(grain.mul(0.24).add(0.82).add(south).add(mottle));
    // Each plain has its own grey, darkest at its heart; some bluish (titanium-rich), some
    // browner, and all of them streaked and patched by older flows.
    const own = depth.div(weight).toVar();
    const heart = smoothstep(0.45, 1.0, coast);
    const flows = fine.mul(0.3).add(mottle.mul(0.8)).add(broad.mul(0.16));
    const basalt = float(1.3).sub(own.mul(0.24)).sub(heart.mul(0.1)).sub(grain.mul(0.14))
        .add(flows);
    const tone = mix(vec3(0.94, 0.97, 1.04), vec3(1.05, 1.0, 0.94), fbm(q.mul(2.3).add(vec2(4.4, 0.6)), 2));
    const albedo = mix(highland, MOON_MARE.mul(tone).mul(basalt), mare).toVar();
    const bright = float(0).toVar();
    RAY_CRATERS.forEach(([x, y, reach, gain, seed]) => {
        const off = q.sub(vec2(x, y)).toVar();
        const d = off.length().max(1e-3).toVar();
        // Rays are a function of direction only (a point on a circle fed to the noise: no seam).
        const dir = off.div(d);
        const streaks = smoothstep(0.5, 0.9, gnoise(dir.mul(2.4).add(seed * 7.3)))
            .add(smoothstep(0.55, 0.9, gnoise(dir.mul(5).add(seed * 3.1))).mul(0.4));
        // The rays start beyond the crater's own bright collar and fade with distance.
        const fall = fadeOut(0, reach, d).mul(smoothstep(0.04, 0.16, d));
        bright.addAssign(streaks.mul(fall).mul(fall).mul(0.36)
            .add(exp(d.mul(d).mul(-1400)).mul(0.9))
            .add(exp(d.mul(d).mul(-260)).mul(0.3))
            .mul(gain));
    });
    // Small fresh craters: bright specks scattered over the highlands.
    const cell = voronoi(q.mul(12).add(3.7), float(0));
    const fresh = smoothstep(0.86, 0.98, hash21(vec2(cell.z.mul(37), 1.3))).mul(exp(cell.x.mul(cell.x).mul(-25)));
    bright.addAssign(fresh.mul(float(1).sub(mare.mul(0.6))).mul(0.16));
    // The full moon is nearly flat-lit: only a whisper of limb darkening.
    const limb = mix(float(0.72), float(1), nz.sqrt());
    return albedo.add(MOON_HIGHLAND.mul(bright).mul(0.5)).mul(limb);
}

/**
 * One depth of stars. Each cell of the lattice may hold one; `amount` is the share that do (a
 * node: the sky's drifts and gaps). Magnitudes follow a steep law, so most are faint; `floorLight`
 * is the faintest star's light and `peak` what the brightest adds. Bright stars wear a soft glow
 * that ends well inside their own cell. The twinkle is slow and slight and stills with `steady`.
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
        const tint = mix(vec3(0.7, 0.82, 1), vec3(1, 0.83, 0.64), warm.mul(warm).mul(warm));
        star.assign(tint.mul(core.mul(mag.mul(peak).add(floorLight)).add(glow.mul(peak))).mul(twinkle));
    });
    return star;
}).setLayout({
    name: 'moonlit_starLayer',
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
export function nightStars(p, u, density, steady) {
    // Small screens hold fewer pixels per unit of sky: thin the field so it never reads as snow.
    const room = clamp(float(1).div(u.px.mul(450)), 0.3, 1.1).mul(density).toVar();
    const drift = smoothstep(0.22, 0.78, gnoise(p.mul(1.15).add(vec2(13.7, 4.2)))).mul(1.35).add(0.25).toVar();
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
    return layer(p, 5.5, 1, room.mul(0.3), 0.12, 2.3)
        .add(layer(p.add(3.7), 13, 2, room.mul(drift).mul(0.3), 0.07, 1.0))
        .add(layer(p.add(8.1), 33, 3, room.mul(drift).mul(0.34), 0.035, 0.42));
}

const puffCache = new Map();
/**
 * Billowed noise in ~0..1: rounded heads parted by sharp creases, as a heap of cloud is (each
 * octave is the fold |2n - 1| of gradient noise, so its zero lines become the creases). One real
 * shader function per octave count.
 */
export function puffs(p, octaves = 5) {
    if (!puffCache.has(octaves)) {
        let total = 0;
        for (let i = 0, a = 0.5; i < octaves; i++, a *= 0.52) total += a;
        puffCache.set(octaves, Fn(([pIn]) => {
            const q = vec2(pIn).toVar();
            const sum = float(0).toVar();
            let amplitude = 0.5;
            for (let i = 0; i < octaves; i++) {
                sum.addAssign(gnoise(q).mul(2).sub(1).abs()
                    .mul(amplitude));
                // Rotate and scale between octaves so the lattice never lines up.
                q.assign(vec2(q.x.mul(1.62).sub(q.y.mul(1.18)), q.x.mul(1.18).add(q.y.mul(1.62))).add(vec2(4.7, 2.3)));
                amplitude *= 0.52;
            }
            return sum.div(total).mul(2.2);
        }).setLayout({ name: `moonlit_puffs${octaves}`, type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] }));
    }
    return puffCache.get(octaves)(p);
}
