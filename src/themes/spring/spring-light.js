/**
 * Spring — the light every part shares (TSL).
 *
 *  - skyColour(u, dir): the sky as a function of a direction (zenith, the horizon band, the sun's
 *    aureole, the disc) — the dome along the view ray, a ditch along its mirror ray;
 *  - aerial(u, P, colour): the air between the eye and a world point: a haze whose density falls
 *    with height (integrated exactly along the ray), lit warm toward the sun, plus the mist that
 *    lies low over the river at dawn;
 *  - airClarity(u, P): transmittance only, for light that must fade with the air.
 *
 * Inline builders (they read uniforms); the laid-out helpers are pure.
 */
import {
    Fn,
    abs,
    clamp,
    dot,
    exp,
    float,
    fract,
    length,
    max,
    mix,
    normalize,
    select,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { SKYLINE_GATE } from './spring-hours.js';

/** Scale heights (metres) of the haze and the ground mist. */
export const HAZE_HEIGHT = 900;
export const MIST_HEIGHT = 5.5;
/** The cloud deck's height (metres). */
export const CLOUD_BASE = 1500;
/** How far the horizon band turns cool round from a low sun (0..1 at the point opposite it). */
export const TWILIGHT_TURN = 0.7;

/**
 * Optical depth of an exponential layer, density a·e^(−y/H), along a ray from height y0 with
 * vertical direction dy over length d (the exact integral; the level-ray limit where dy → 0).
 */
export const layerDepth = /* @__PURE__ */ Fn(([a, scale, y0, dy, d]) => {
    const b = float(1.0).div(scale);
    const start = a.mul(exp(y0.mul(b).negate()));
    const k = dy.mul(b).mul(d);
    const level = d.mul(float(1.0).sub(k.mul(0.5)));
    const ramp = select(abs(k).lessThan(1e-4), level, float(1.0).sub(exp(k.negate())).div(dy.mul(b)));
    return start.mul(ramp);
}).setLayout({
    name: 'sp_layerDepth',
    type: 'float',
    inputs: [
        { name: 'a', type: 'float' }, { name: 'scale', type: 'float' }, { name: 'y0', type: 'float' },
        { name: 'dy', type: 'float' }, { name: 'd', type: 'float' },
    ],
});

// Low ragged cloud shadow crossing the valley under the high cloud deck. In world
// metres so a patch of sun travels from water onto the bank and up through the trees.
export function sunBreak(u, tex, P) {
    const p = P.xz.add(P.y.mul(vec2(0.6, -0.32))).add(u.wind.mul(0.23));
    const cloud = texture(tex.noisePlain || tex.noise, p.div(vec2(230.0, 360.0))).rg;
    const mask = cloud.x.mul(0.68).add(cloud.y.mul(0.32)).add(u.cloudCover.mul(0.19));
    return smoothstep(0.4, 0.78, mask).mul(-0.61).add(1.05).mul(u.shower.mul(-0.26).add(1.0));
}

/** Mie-like forward glow toward the sun: a broad aureole plus a tight one. */
export const sunGlow = (mu) => {
    const m = clamp(mu, 0.0, 1.0);
    const m2 = m.mul(m);
    const m4 = m2.mul(m2);
    const m16 = m4.mul(m4).mul(m4).mul(m4);
    return m4.mul(0.32).add(m16.mul(0.55));
};

/**
 * The sky along a direction (linear, before exposure). `withSun` adds the disc (the dome draws it;
 * a mirror does too). Below the horizon the horizon band continues (what a ditch's mirror meets).
 */
export function skyColour(u, dir, { withSun = true } = {}) {
    const d = normalize(dir);
    const up = max(d.y, -0.08);
    const mu = dot(d, u.sunDir);
    const e = max(up, 0.0);
    // A northern spring sky: clear blue overhead, paler and softer toward the horizon, a thin
    // bright band right at the line, warmer toward the sun.
    const mid = u.zenith.mul(2.1).add(u.fill.mul(0.34));
    const high = mix(mid, u.zenith, smoothstep(0.05, 0.85, e));
    // A wide pale band: the air over the valley whitens the lowest fifteen degrees.
    const band = exp(e.mul(float(5.2).sub(clamp(mu, 0.0, 1.0).mul(2.4))).negate());
    // Under a low sun the horizon's fire stands where the sun is; round from it the band cools
    // to rose and the blue of the earth's shadow under it (the hour's own colours, turned).
    const away = smoothstep(0.75, -0.35, mu).mul(u.sky2.w);
    const cool = u.horizon.mul(vec3(0.5, 0.44, 0.92)).add(u.fill.mul(0.9));
    const base = mix(high, mix(u.horizon, cool, away.mul(TWILIGHT_TURN)), band).toVar();
    base.addAssign(u.haze.mul(exp(abs(up).mul(40.0).negate())).mul(0.26));
    const glow = sunGlow(mu).mul(u.glow).mul(smoothstep(-0.12, 0.02, up)).mul(exp(e.mul(-3.0)).mul(0.5).add(0.5));
    // The sky's glow and the twilight wedge follow the sky's daylight, not the valley's sun.
    base.addAssign(glow.mul(mix(float(1.0), float(0.45), u.day.oneMinus())));
    // The twilight wedge: the sun below the horizon still lights the band above where it set.
    const twilight = smoothstep(-0.25, 0.9, mu).mul(exp(max(up, 0.0).mul(-9.0))).mul(u.day.oneMinus());
    base.addAssign(u.glow.mul(twilight).mul(0.35));
    if (withSun) {
        const r = max(float(1.0).sub(mu), 0.0).sqrt().mul(1.41421);
        const cos = float(0.0048);
        const disc = float(1.0).sub(smoothstep(cos.mul(0.82), cos, r));
        // The disc itself is hidden by whatever land stands in front of it; it is gone when it is
        // under the far horizon.
        base.addAssign(u.sun.mul(disc).mul(9.0).mul(smoothstep(-1.2, 0.6, u.sunEl)));
    }
    return base;
}

/**
 * The air between the eye and a world point P over a surface colour. Returns the composited
 * colour: the haze (warmed toward the sun) and, low over the fields, the mist.
 */
export function aerial(u, P, colour) {
    const {
        hazeLight, mistLight, tHaze, tMist,
    } = airBetween(u, P);
    const throughMist = mix(mistLight, colour, tMist);
    return mix(hazeLight, throughMist, tHaze);
}

/** The haze's and the mist's light between the eye and P, and how much each lets through. */
function airBetween(u, P) {
    const V = P.sub(u.eye);
    const d = max(length(V), 1e-3);
    const rd = V.div(d);
    const hazeA = u.hazeDensity.mul(1.0 / 2600);
    const tauHaze = layerDepth(hazeA, float(HAZE_HEIGHT), u.eye.y, rd.y, d);
    const mistA = u.mistDensity.mul(1.0 / 420);
    const tauMist = layerDepth(mistA, float(MIST_HEIGHT), u.eye.y, rd.y, d);
    const mu = dot(rd, u.sunDir);
    const sunward = sunGlow(mu);
    return {
        hazeLight: u.haze.add(u.glow.mul(sunward).mul(0.55)),
        mistLight: u.mist.add(u.glow.mul(sunward).mul(0.45)),
        tHaze: exp(tauHaze.negate()),
        tMist: exp(tauMist.negate()),
    };
}

/**
 * aerial() in two halves, for geometry small enough that the air is the same all over it (a blade
 * of grass, a petal): the air at P as (the light it adds, the share of a colour it lets through),
 * worked out at the vertices. `colour.mul(air.w).add(air.xyz)` is then aerial(u, P, colour).
 */
export function aerialAt(u, P) {
    const {
        hazeLight, mistLight, tHaze, tMist,
    } = airBetween(u, P);
    return vec4(mix(hazeLight, mistLight.mul(tMist.oneMinus()), tHaze), tMist.mul(tHaze));
}

/**
 * How much of the sun reaches a world point (0..1): the valley's share (the sun's height over the
 * skyline at its bearing, spring-hours.js sunClear) lifted for high ground, which sees over the
 * skyline the valley sits under (a point h metres over the eye gains about atan(h / 7 km)), so
 * the fells keep the light after the valley loses it. The same gate as the CPU's.
 */
export function sunShare(u, P) {
    const lift = P.y.sub(u.eye.y).max(0.0).mul(57.3 / 7000.0);
    return smoothstep(SKYLINE_GATE[0], SKYLINE_GATE[1], u.sunEl.sub(u.skyline).add(lift))
        .mul(smoothstep(-1.2, 0.4, u.sunEl));
}

/**
 * The spray bow: sunlight turned back by the fall's droplets. The primary bow stands 40.3° (violet)
 * to 42.4° (red) from the point opposite the sun, the secondary 50.4° (red) to 53.5° (violet),
 * colours reversed and fainter; inside the primary the spray is a little brighter. Degrees in,
 * relative radiance out (times the sun's light).
 */
export const BOW = Object.freeze({
    primary: Object.freeze([40.3, 42.4]), secondary: Object.freeze([50.4, 53.5]), second: 0.42, inside: 0.06,
});

const bowHue = (hue) => clamp(abs(fract(vec3(hue).add(vec3(0.0, 2 / 3, 1 / 3))).mul(6.0).sub(3.0)).sub(1.0), 0.0, 1.0);

/** The bow's colour at `theta` degrees from the antisolar point (TSL). */
export const sprayBow = /* @__PURE__ */ Fn(([theta]) => {
    const [p0, p1] = BOW.primary;
    const h1 = theta.sub(p0).div(p1 - p0);
    const band1 = smoothstep(-0.15, 0.1, h1).mul(float(1.0).sub(smoothstep(0.9, 1.2, h1)))
        .mul(h1.clamp(0.0, 1.0).mul(0.45).add(0.55));
    const primary = mix(bowHue(float(0.7).mul(float(1.0).sub(h1.clamp(0.0, 1.0)))), vec3(1.0), 0.18).mul(band1);
    const [s0, s1] = BOW.secondary;
    const h2 = theta.sub(s0).div(s1 - s0);
    const band2 = smoothstep(-0.15, 0.1, h2).mul(float(1.0).sub(smoothstep(0.9, 1.2, h2)));
    const secondary = mix(bowHue(float(0.7).mul(h2.clamp(0.0, 1.0))), vec3(1.0), 0.27).mul(band2).mul(BOW.second);
    const inside = float(1.0).sub(smoothstep(24.0, p0 + 0.3, theta)).mul(BOW.inside);
    return primary.add(secondary).add(inside);
}).setLayout({ name: 'sp_sprayBow', type: 'vec3', inputs: [{ name: 'theta', type: 'float' }] });

/** Transmittance only (for light that must fade with the air: glints, pollen, spray). */
export function airClarity(u, P) {
    const V = P.sub(u.eye);
    const d = max(length(V), 1e-3);
    const rd = V.div(d);
    const tau = layerDepth(u.hazeDensity.mul(1.0 / 2600), float(HAZE_HEIGHT), u.eye.y, rd.y, d)
        .add(layerDepth(u.mistDensity.mul(1.0 / 420), float(MIST_HEIGHT), u.eye.y, rd.y, d));
    return exp(tau.negate());
}
