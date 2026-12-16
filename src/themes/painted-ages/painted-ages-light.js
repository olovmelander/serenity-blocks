/**
 * Painted Ages — the light every part shares (TSL).
 *
 *  - skyColour(u, dir): the sky as a function of a direction (zenith, the horizon band, the sun's
 *    aureole, the disc) — the dome along the view ray, water along its mirror ray;
 *  - aerial(u, P, colour): the air between the eye and a point: a haze whose density falls with
 *    height (integrated exactly along the ray), lit warm toward the sun, plus the valley mist that
 *    lies in the low ground at first light and dusk;
 *  - cloudShadow(u, P): the drifting shadows of the cloud deck on the land.
 *
 * Inline builders (they read uniforms and textures); the laid-out helpers are pure.
 */
import {
    Fn,
    abs,
    clamp,
    dot,
    exp,
    float,
    length,
    max,
    min,
    mix,
    normalize,
    pow,
    select,
    smoothstep,
    texture,
    vec2,
    vec3,
} from 'three/tsl';

/** Scale heights (metres) of the haze and the valley mist, and the mist's floor. */
export const HAZE_HEIGHT = 1300;
export const MIST_HEIGHT = 38;
export const MIST_FLOOR = 6;
/** The cloud deck's height (metres): where a sun ray meets it is where its shadow comes from. */
export const CLOUD_BASE = 2600;

/**
 * Optical depth of an exponential layer, density a·e^(−y/H), along a ray from height y0 with
 * vertical direction dy over length d (the exact integral; the level-ray limit where dy → 0).
 */
export const layerDepth = /* @__PURE__ */ Fn(([a, scale, y0, dy, d]) => {
    const b = float(1.0).div(scale);
    const start = a.mul(exp(y0.mul(b).negate()));
    const k = dy.mul(b).mul(d);
    const ramp = select(abs(k).lessThan(1e-4), d.mul(float(1.0).sub(k.mul(0.5))), float(1.0).sub(exp(k.negate())).div(dy.mul(b)));
    return start.mul(ramp);
}).setLayout({
    name: 'pa_layerDepth',
    type: 'float',
    inputs: [
        { name: 'a', type: 'float' }, { name: 'scale', type: 'float' }, { name: 'y0', type: 'float' },
        { name: 'dy', type: 'float' }, { name: 'd', type: 'float' },
    ],
});

/** Mie-like forward glow toward the sun: a broad aureole plus a tight one. */
export const sunGlow = (mu) => {
    const m = clamp(mu, 0.0, 1.0);
    const m2 = m.mul(m);
    const m4 = m2.mul(m2);
    const m16 = m4.mul(m4).mul(m4).mul(m4);
    return m4.mul(0.17).add(m16.mul(0.42)).add(m16.mul(m16).mul(0.33));
};

/**
 * The sky along a direction (linear, before exposure). `withSun` adds the disc (the dome draws it;
 * a mirror would too). Below the horizon the horizon band continues (what a reflection meets).
 */
export function skyColour(u, dir, { withSun = true } = {}) {
    const d = normalize(dir);
    const up = max(d.y, -0.08);
    const mu = dot(d, u.sunDir);
    // The horizon band: thick and warm toward the sun, thin and cool away from it.
    const band = exp(max(up, 0.0).mul(float(10.5).sub(clamp(mu, 0.0, 1.0).mul(3.4))).negate());
    const base = mix(u.zenith, u.horizon, band).toVar();
    // The sky's own brightening right at the horizon (looking through the most air).
    base.addAssign(u.haze.mul(exp(abs(up).mul(30.0).negate())).mul(0.35));
    // The sun's aureole, held a little above the horizon so it warms the band, not the land.
    const glow = sunGlow(mu).mul(u.glow).mul(smoothstep(-0.12, 0.02, up));
    base.addAssign(glow.mul(mix(float(1.0), float(0.45), u.sunUp.oneMinus())));
    // The twilight wedge: the sun below the horizon still lights the band above where it set.
    const twilight = smoothstep(-0.25, 0.9, mu).mul(exp(max(up, 0.0).mul(-9.0))).mul(u.sunUp.oneMinus());
    base.addAssign(u.glow.mul(twilight).mul(0.35));
    // A blush above the shadow of the earth, strongest opposite the sun at low light.
    const belt = exp(abs(up.sub(0.115)).mul(-19.0)).mul(smoothstep(0.32, 0.04, u.sunDir.y));
    base.addAssign(u.glow.mul(belt).mul(float(1.0).sub(sunGlow(mu))).mul(0.32));
    if (withSun) {
        // A slightly enlarged, limb-darkened disc through the haze at low sun.
        const r = max(float(1.0).sub(mu), 0.0).sqrt().mul(1.41421);
        const radius = mix(float(0.0062), float(0.0115), smoothstep(0.34, 0.0, u.sunDir.y));
        const disc = float(1.0).sub(smoothstep(radius.sub(u.pixelAngle.mul(1.3)), radius, r));
        const limb = float(0.55).add(float(0.45).mul(float(1.0).sub(r.div(radius)).clamp(0.0, 1.0).sqrt()));
        base.addAssign(u.sun.mul(disc).mul(limb).mul(9.0).mul(u.sunUp));
        // The glare round the disc (the air right beside the sun, which the bloom carries on):
        // a tight core and a wider skirt, in the sun's own colour.
        const outside = float(1.0).sub(disc);
        const corona = exp(r.div(-0.014)).mul(0.68).add(exp(r.div(-0.044)).mul(0.22));
        base.addAssign(u.sun.mul(corona).mul(outside).mul(u.sunUp));
    }
    return base;
}

/**
 * How thick the valley mist lies over a ground point, as a factor on its density (mean about 1):
 * banks and clear lanes at two scales, creeping slowly downwind. The mist is thin and lies low,
 * so a ray meets it near the point it ends on: reading it there is enough.
 */
export function mistPatches(u, noise, xz) {
    const drift = u.wind.mul(0.52);
    const a = texture(noise, xz.add(drift).mul(vec2(1 / 2180, 1 / 1090))).r;
    // The finer banks ride their own drift (`wind2`): they pass through the broad ones, so the
    // mist's lanes open and close rather than sliding by as one sheet.
    const b = texture(noise, xz.add(u.wind2.mul(0.3)).div(620.0).add(vec2(0.3, 0.7))).g;
    return smoothstep(0.34, 0.66, a.mul(0.62).add(b.mul(0.38))).mul(1.45).add(0.095);
}

/**
 * The air between the eye and a world point P over a surface colour `colour`. Returns the
 * composited colour. `mistScale` (a node, default 1) thickens or thins the valley mist there
 * (mistPatches).
 */
export function aerial(u, P, colour, mistScale = null) {
    const V = P.sub(u.eye);
    const d = max(length(V), 1e-3);
    const rd = V.div(d);
    // The haze: density per metre at sea level, set by the hour (thicker at first light, sunset).
    const hazeA = u.hazeDensity.mul(1.0 / 16000);
    const tauHaze = layerDepth(hazeA, float(HAZE_HEIGHT), u.eye.y, rd.y, d);
    // The valley mist: a thin layer on the valley floor (relative to its floor height).
    const mistA = u.mistDensity.mul(1.0 / 700);
    const tauFlat = layerDepth(mistA, u.mistHeight, u.eye.y.sub(MIST_FLOOR), rd.y, d);
    const tauMist = mistScale ? tauFlat.mul(mistScale) : tauFlat;
    const mu = dot(rd, u.sunDir);
    const sunward = sunGlow(mu);
    // In-scatter: the haze colour, warmed toward the sun; the mist paler and lit through.
    const hazeLight = u.haze.add(u.glow.mul(sunward).mul(0.47));
    const mistLight = u.mist.add(u.glow.mul(sunward).mul(0.26));
    // Oblique sunlight scatters in the distance even on crystalline days.
    const far = smoothstep(1800.0, 9200.0, d).mul(u.sunUp).mul(0.34);
    const tHaze = exp(tauHaze.add(far).negate());
    const tMist = exp(tauMist.negate());
    const throughMist = mix(mistLight, colour, tMist);
    return mix(hazeLight, throughMist, tHaze);
}

/** Transmittance only (for things that must fade with the air: sparks, ribbons). */
export function airClarity(u, P) {
    const V = P.sub(u.eye);
    const d = max(length(V), 1e-3);
    const rd = V.div(d);
    const hazeA = u.hazeDensity.mul(1.0 / 16000);
    const tau = layerDepth(hazeA, float(HAZE_HEIGHT), u.eye.y, rd.y, d)
        .add(layerDepth(u.mistDensity.mul(1.0 / 700), u.mistHeight, u.eye.y.sub(MIST_FLOOR), rd.y, d));
    return exp(tau.negate());
}

/**
 * The cloud deck's cover over a deck point `q` (metres, before any drift): two fields of the
 * noise, the broad one riding `wind` and the finer one `wind2`. They slide through each other,
 * so a cloud is where both happen to stand high: it forms, thickens and melts as they part,
 * instead of crossing the sky as a fixed shape. The sky and the land's shadows read the same.
 */
export function deckCover(u, noise, q) {
    const a = texture(noise, q.add(u.wind).div(14000.0)).r;
    const b = texture(noise, q.add(u.wind2).div(5200.0).add(vec2(0.37, 0.61))).g;
    const cover = a.mul(0.65).add(b.mul(0.35));
    const lo = float(1.0).sub(u.cloudCover);
    return smoothstep(lo, lo.add(0.22), cover);
}

/**
 * The moon's light on a surface with normal `n`: soft and unshadowed (a wrapped lobe), so the
 * hills keep their form in the dark hours. Black by day (`u.moon` is).
 */
export function moonLight(u, n) {
    const w = clamp(dot(n, u.moonDir).mul(0.6).add(0.4), 0.0, 1.0);
    return u.moon.mul(w.mul(w));
}

/**
 * The cloud deck's shadow at a world point: where the sun's ray through P meets the deck, the
 * deck's cover there (two drifting reads of the noise). 1 = in sun.
 */
export function cloudShadow(u, noise, P) {
    const lift = max(float(CLOUD_BASE).sub(P.y), 0.0).div(max(u.sunDir.y, 0.06));
    const thick = deckCover(u, noise, P.xz.add(u.sunDir.xz.mul(lift)));
    // A cloud's shadow has an edge: thin cloud lets the sun through, a body of it does not
    // (read straight, the cover laid a faint grey wash over half the land and no shadow at all).
    return float(1.0).sub(smoothstep(0.06, 0.6, thick).mul(u.cloudDepth));
}

export { min, pow, vec3 };
