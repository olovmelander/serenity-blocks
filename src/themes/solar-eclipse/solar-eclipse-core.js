/**
 * Solar Eclipse — the numbers of the scene (CPU only, three-free).
 *
 * The lens stands on a flooded salt flat at the moment of totality and looks, through a long
 * lens, across the mirror to the ranges and the volcano on the far shore and up to the eclipsed
 * sun. The water is a mirror: below the horizon every pixel sees the sky again, turned over and
 * stirred by whatever has disturbed the water. Everything in the sky is a DIRECTION (the dome is
 * drawn round the lens), so the scene is a set of angles:
 *
 *   world      x east (right), y up, z south: the lens looks north (−Z), almost level.
 *   ground     the water's plane, MIRROR.eye metres below the lens: (x, z) in metres.
 *   sun        the sun's own tangent plane: a point of the sky is (x, y) in SOLAR RADII from the
 *              sun's centre, x to the right and y up on the screen (gnomonic: tan of the angle
 *              off the sun's direction over tan of the sun's radius). The corona, the
 *              prominences, the moon and the beads are all drawn in it.
 *   solar      the same plane turned by the sun's axis (`axis`): y is solar north, so the
 *              streamer belt lies along x and the polar plumes stand on the y axis.
 *
 * The moon is a little larger than the sun (MOON.ratio) and wanders a little off its centre, so
 * a thin pink sliver of chromosphere creeps round the limb; when the board asks for the diamond
 * ring it slides off far enough for the photosphere to break through one lunar valley.
 */

import { bakeCloudRelief } from './solar-eclipse-cloud-relief.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const WORLD = Object.freeze({
    /** The sun's angular radius as a share of the vertical field of view (a long lens). */
    sunShare: 0.1,
    /** Where the sun stands when the card leaves free space on its left (screen fractions). */
    sunScreenX: 0.2,
    sunScreenY: 0.292,
    /**
     * Where the horizon sits on screen at rest (a fraction of the height from the top): low
     * enough that the sun's reflection stands in the mirror below it.
     */
    horizonY: 0.56,
    /** The radius everything in the sky is drawn at. */
    skyRadius: 4000,
});

/**
 * The salt mirror: a flat flooded with a film of still water over a crust of salt polygons.
 *
 *   eye          the lens's height above the water (m)
 *   cell         the salt polygons' size (m); `rim` the half-width of the dry ridge between two
 *   polygonsTo   beyond this distance (m) the polygons are lost in the mirror
 *   floor        the share of the sky the water returns even looking steeply down (Fresnel's own
 *                minimum is lifted: the film lies over white salt)
 *   swell        the long, faint swell: (wavelength m, slope, heading radians, speed m/s)
 *   ripples      ring sources the gameplay can drop at once
 *   rippleSpeed  how fast a ring spreads (m/s), `rippleLength` its wavelength (m), `rippleLife`
 *                the seconds it takes to die away
 */
export const MIRROR = Object.freeze({
    eye: 1.7,
    cell: 1.55,
    rim: 0.05,
    polygonsTo: 60,
    floor: 0.46,
    swell: Object.freeze([
        Object.freeze([6.5, 0.0021, 0.35, 0.9]),
        Object.freeze([3.1, 0.0017, -0.9, 0.6]),
        Object.freeze([1.4, 0.0014, 2.2, 0.45]),
    ]),
    ripples: 8,
    rippleSpeed: 1.35,
    rippleLength: 0.8,
    rippleLife: 5.5,
});

/**
 * The clouds low over the far shore: rows of heaped cloud standing at set distances, farthest
 * first, each drawn as the face it turns to the lens (seen side on, a row keeps its lumps; a flat
 * deck seen this low would be squashed into dashes). Their bases stand `base` km above the water;
 * where a row lies beyond the moon's shadow (`shadowEdge` km from the lens, nearer on the bright
 * side of the shadow, UMBRA) it is in sunlight and burns; nearer it is dark, its base lit from
 * below by the band of light all round.
 *
 *   distance  km from the lens
 *   depth     how tall its heaps grow above the base (km)
 *   lump      a heap's width (km); `squash` how much wider than tall its heaps are read
 *   cover     how much of the row is cloud (0..1)
 *   wind      its drift along the horizon (km/s)
 *   aerial    how far it sinks into the air behind it
 */
export const CLOUDS = Object.freeze({
    base: 2.4,
    opacity: 0.94,
    shadowEdge: 52,
    rows: Object.freeze([
        Object.freeze({
            distance: 150, depth: 0.9, lump: 3.0, squash: 1.7, cover: 0.72, wind: 0.012, aerial: 0.34,
        }),
        Object.freeze({
            distance: 66, depth: 1.2, lump: 2.8, squash: 1.8, cover: 0.7, wind: 0.009, aerial: 0.14,
        }),
        Object.freeze({
            distance: 40, depth: 1.05, lump: 3.4, squash: 2.1, cover: 0.6, wind: 0.007, aerial: 0.05,
        }),
    ]),
});

/** A cloud row's base and top as altitudes seen from the lens (radians). */
export function cloudRowSpan(row) {
    return {
        base: Math.atan(CLOUDS.base / row.distance),
        top: Math.atan((CLOUDS.base + row.depth * 1.35) / row.distance),
    };
}

/** The highest any cloud of the rows is drawn (radians of altitude). */
export const CLOUDS_TOP = CLOUDS.rows.reduce((m, row) => Math.max(m, cloudRowSpan(row).top), 0);

/**
 * Towers of cumulus standing far beyond the moon's shadow, along the horizon: in full sunlight,
 * they burn while everything round the lens is dark. The relief rolls in the wind.
 *
 *   span     noise units per radian of bearing and of height (a head is as tall as it is wide)
 *   top      the tallest head's altitude (radians)
 *   drift    the heads' and the feet's drift along the horizon (noise units a second): the heads
 *            run ahead of the feet they stand on, so a tower grows, leans and falls apart
 *   boil     how fast the heads climb through the field (noise units a second)
 *   sunGate  how close to the sun's bearing (radians) they sink away, so no head stands in the
 *            black disc
 */
export const TOWERS = Object.freeze({
    span: 2.15,
    top: 0.116,
    drift: Object.freeze([0.0026, 0.0012]),
    boil: 0.0017,
    sunGate: 0.09,
});

/**
 * The altocumulus deck: a broken sheet of cloudlets `height` km over the water. Overhead it lies
 * in the moon's shadow, dark; toward the horizon it reaches out beyond the shadow's edge into the
 * sunlight and burns, so the edge of the shadow is drawn across the sky.
 *
 *   wave     typical cloudlet spacing (km), with heading in radians along the wind
 *   field    the size of the fields of cloudlets (km)
 *   drift    the deck's drift (km a second) and the fields' own slower drift, so cloudlets form
 *            and melt as they go
 *   fadeLow  below this altitude (radians) the deck is too foreshortened to draw
 */
export const DECK = Object.freeze({
    height: 4.6,
    wave: 1.15,
    heading: 0.6,
    field: 26,
    drift: Object.freeze([0.012, 0.0045]),
    fadeLow: Object.freeze([0.012, 0.045]),
});

/**
 * The lenticular cap over the volcano's summit: a stack of smooth lenses standing in the wind
 * (bearing offset from the summit, altitude over it, half-width, half-height, all radians).
 */
export const LENTICULAR = Object.freeze({
    az: 0.4 * DEG,
    over: 0.008,
    halfWidth: 3.9 * DEG,
    halfHeight: 0.0027,
    plates: 3,
});

/**
 * The weather: which clouds stand over the salt flat. The clock turns it, one weather after
 * another in a fixed order (a session never looks the same for long), each holding about a minute
 * and a half and handing over to the next across WEATHER_BLEND seconds.
 *
 *   rows        the bars of cloud low over the far shore
 *   towers      the sunlit towers beyond the shadow
 *   deck        the altocumulus deck, dark overhead, burning toward the horizon
 *   lenticular  the cap over the volcano
 */
export const WEATHER_KEYS = Object.freeze(['rows', 'towers', 'deck', 'lenticular']);
export const WEATHERS = Object.freeze([
    Object.freeze({
        name: 'banks', seconds: 72, rows: 0.84, towers: 0.68, deck: 0, lenticular: 0.72,
    }),
    Object.freeze({
        name: 'towers', seconds: 63, rows: 0.36, towers: 1, deck: 0, lenticular: 0,
    }),
    Object.freeze({
        name: 'clear', seconds: 57, rows: 0.19, towers: 0, deck: 0, lenticular: 1,
    }),
    Object.freeze({
        name: 'deck', seconds: 66, rows: 0.25, towers: 0, deck: 1, lenticular: 0,
    }),
    Object.freeze({
        name: 'storm', seconds: 74, rows: 0.6, towers: 0.85, deck: 0.55, lenticular: 0,
    }),
]);
export const WEATHER_BLEND = 22;
export const WEATHER_CYCLE = WEATHERS.reduce((s, w) => s + w.seconds, 0);

/**
 * The moon's shadow on the land: the lens does not stand at its middle, so its edge lies nearer
 * on one bearing (`az`, radians east of north: right of the line of sight) than on the opposite
 * one. There the band of light round the horizon burns brighter and reaches higher, and the
 * clouds are in sunlight nearer the lens; on the far side, under the sun, the air is darkest.
 * `lean` is how much brighter, as a share; the bearing swings by `drift` over `seconds` as the
 * shadow sweeps on.
 */
export const UMBRA = Object.freeze({
    az: 0.85, lean: 0.34, drift: 0.3, seconds: 310,
});

/** The bearing the shadow's edge lies nearest at time `t` (radians east of north). */
export function umbraAzAt(t) {
    return UMBRA.az + UMBRA.drift * Math.sin((t / UMBRA.seconds) * TAU);
}

/** Where the shadow ends on a bearing `az` (km), seen from the lens; nearest at umbraAz. */
export function shadowEdgeAt(az, umbraAz = UMBRA.az, reach = CLOUDS.shadowEdge) {
    return reach * (1 - UMBRA.lean * Math.cos(az - umbraAz));
}

/**
 * How far the shadow reaches (km, on average round the lens) at time `t`: it breathes slowly as
 * the shadow sweeps on, so the volcano's summit and the far clouds pass into the sunlight and out
 * of it again. `breath` is the share it swings by, `seconds` its period.
 */
export const SHADOW_BREATH = Object.freeze({ breath: 0.2, seconds: 173 });

export function shadowReachAt(t) {
    return CLOUDS.shadowEdge * (1 + SHADOW_BREATH.breath * Math.sin((t / SHADOW_BREATH.seconds) * TAU + 0.6));
}

/**
 * The ground point under a direction (unit, three numbers) that looks down at the water, into
 * `out` ([x, z, distance]); null when the direction does not meet the water.
 */
export function groundOf(d, out = [0, 0, 0]) {
    if (!(d[1] < -1e-5)) return null;
    const s = MIRROR.eye / -d[1];
    out[0] = d[0] * s;
    out[1] = d[2] * s;
    out[2] = Math.hypot(out[0], out[1]);
    return out;
}

/**
 * The slope a ring ripple gives the water at `rho` metres from its centre, `age` seconds after
 * it was dropped: a short train of crests spreading at MIRROR.rippleSpeed, dying away. The shader
 * reads the same formula (solar-eclipse-mirror.js).
 */
export function ringSlope(rho, age, amp = 1) {
    if (!(age > 0)) return 0;
    const front = age * MIRROR.rippleSpeed;
    const k = (2 * Math.PI) / MIRROR.rippleLength;
    const x = rho - front;
    const width = MIRROR.rippleLength * (1.1 + age * 0.35);
    const envelope = Math.exp(-((x / width) ** 2)) * Math.exp(-age / (MIRROR.rippleLife * 0.4));
    // Spread over a growing ring: the slope falls as the ring widens.
    const spread = 1 / Math.sqrt(1 + front * 1.4);
    return amp * envelope * spread * Math.cos(k * x);
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => {
    const k = clamp01(t);
    return k * k * (3 - 2 * k);
};
/** Frame-rate independent ease factor: the share of the gap closed in `dt` at `rate` per second. */
export const approach = (rate, dt) => 1 - Math.exp(-rate * Math.max(0, dt));
/** An angle folded into (−π, π]. */
export const wrapAngle = (a) => a - TAU * Math.round(a / TAU);

/**
 * The weather at time `t` (seconds): every key's weight, the weather it is in (`index`, `name`)
 * and how far it has turned to the next (`turn`, 0..1 across the last WEATHER_BLEND seconds).
 */
export function weatherAt(t, out = {}) {
    const n = WEATHERS.length;
    let local = ((t % WEATHER_CYCLE) + WEATHER_CYCLE) % WEATHER_CYCLE;
    let i = 0;
    while (i < n - 1 && local >= WEATHERS[i].seconds) {
        local -= WEATHERS[i].seconds;
        i += 1;
    }
    const a = WEATHERS[i];
    const b = WEATHERS[(i + 1) % n];
    const k = smooth01((local - (a.seconds - WEATHER_BLEND)) / WEATHER_BLEND);
    for (let j = 0; j < WEATHER_KEYS.length; j += 1) {
        const key = WEATHER_KEYS[j];
        out[key] = lerp(a[key], b[key], k);
    }
    out.index = i;
    out.name = a.name;
    out.turn = k;
    return out;
}

export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A CSS hex colour → linear RGB in `out` (three numbers). Returns false if it is not a hex. */
export function hexToLinear(hex, out) {
    if (typeof hex !== 'string') return false;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return false;
    const v = Number.parseInt(m[1], 16);
    for (let i = 0; i < 3; i += 1) {
        const c = ((v >> (16 - i * 8)) & 255) / 255;
        out[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }
    return true;
}

/** A direction at world azimuth `az` (radians east of north) and altitude `alt`, into `out`. */
export function horizontal(az, alt, out = [0, 0, 0]) {
    const ca = Math.cos(alt);
    out[0] = Math.sin(az) * ca;
    out[1] = Math.sin(alt);
    out[2] = -Math.cos(az) * ca;
    return out;
}

/**
 * The sun's frame: its direction and the two unit vectors across it, `right` (level, to the
 * right on the screen) and `up` (toward the zenith).
 */
export function sunFrame(az, alt, out = {}) {
    const d = horizontal(az, alt, out.dir || (out.dir = [0, 0, 0]));
    const right = out.right || (out.right = [0, 0, 0]);
    const up = out.up || (out.up = [0, 0, 0]);
    // right = d × y, normalised; up = right × d.
    let rx = -d[2];
    let rz = d[0];
    const rn = Math.hypot(rx, rz) || 1;
    rx /= rn;
    rz /= rn;
    right[0] = rx;
    right[1] = 0;
    right[2] = rz;
    up[0] = -rz * d[1];
    up[1] = rz * d[0] - rx * d[2];
    up[2] = rx * d[1];
    return out;
}

/**
 * A point of the sun's plane (x, y in solar radii) → its world direction (unit), into `out`.
 * `tanR` is the tangent of the sun's angular radius.
 */
export function sunPlaneToWorld(frame, tanR, x, y, out = [0, 0, 0]) {
    let n = 0;
    for (let i = 0; i < 3; i += 1) {
        out[i] = frame.dir[i] + (frame.right[i] * x + frame.up[i] * y) * tanR;
        n += out[i] * out[i];
    }
    n = Math.sqrt(n) || 1;
    for (let i = 0; i < 3; i += 1) out[i] /= n;
    return out;
}

/** A world direction → the sun's plane (solar radii), into `out` ([x, y, front]). */
export function worldToSunPlane(frame, tanR, d, out = [0, 0, 0]) {
    const f = d[0] * frame.dir[0] + d[1] * frame.dir[1] + d[2] * frame.dir[2];
    const safe = Math.max(f, 1e-4);
    out[0] = (d[0] * frame.right[0] + d[1] * frame.right[1] + d[2] * frame.right[2]) / safe / tanR;
    out[1] = (d[0] * frame.up[0] + d[1] * frame.up[1] + d[2] * frame.up[2]) / safe / tanR;
    out[2] = f > 0 ? 1 : 0;
    return out;
}

// ── The noise the corona, the ranges and the prominences are cut from ────────────

export const NOISE_SIZE = 256;

/**
 * Four periodic fBm gradient-noise fields, one per channel, each stretched to 0..1. R starts at
 * four cells a tile, G at eight, B at sixteen, A at thirty-two (the finest grain).
 * @returns {Uint8Array} size × size × 4
 */
export function bakeNoise(seed = 2017, size = NOISE_SIZE) {
    const n = size;
    const rand = mulberry32(seed);
    const data = new Uint8Array(n * n * 4);
    const field = new Float32Array(n * n);
    const fade = (v) => v * v * v * (v * (v * 6 - 15) + 10);
    const first = [4, 8, 16, 32];
    for (let c = 0; c < 4; c += 1) {
        field.fill(0);
        let amp = 1;
        for (let o = 0; o < 5; o += 1) {
            const period = first[c] << o;
            if (period > n / 2) break;
            const gx = new Float32Array(period * period);
            const gy = new Float32Array(period * period);
            for (let i = 0; i < gx.length; i += 1) {
                const a = rand() * TAU;
                gx[i] = Math.cos(a);
                gy[i] = Math.sin(a);
            }
            const scale = period / n;
            for (let y = 0; y < n; y += 1) {
                const fy = y * scale;
                const y0 = Math.floor(fy);
                const ty = fy - y0;
                const y1 = (y0 + 1) % period;
                const sy = fade(ty);
                for (let x = 0; x < n; x += 1) {
                    const fx = x * scale;
                    const x0 = Math.floor(fx);
                    const tx = fx - x0;
                    const x1 = (x0 + 1) % period;
                    const sx = fade(tx);
                    const i00 = y0 * period + x0;
                    const i10 = y0 * period + x1;
                    const i01 = y1 * period + x0;
                    const i11 = y1 * period + x1;
                    const d00 = gx[i00] * tx + gy[i00] * ty;
                    const d10 = gx[i10] * (tx - 1) + gy[i10] * ty;
                    const d01 = gx[i01] * tx + gy[i01] * (ty - 1);
                    const d11 = gx[i11] * (tx - 1) + gy[i11] * (ty - 1);
                    const top = d00 + (d10 - d00) * sx;
                    const bottom = d01 + (d11 - d01) * sx;
                    field[y * n + x] += (top + (bottom - top) * sy) * amp;
                }
            }
            amp *= 0.5;
        }
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < field.length; i += 1) {
            if (field[i] < lo) lo = field[i];
            if (field[i] > hi) hi = field[i];
        }
        const inv = 255 / Math.max(1e-6, hi - lo);
        for (let i = 0; i < field.length; i += 1) data[i * 4 + c] = Math.round((field[i] - lo) * inv);
    }
    return data;
}

// ── The ranges ───────────────────────────────────────────────────────────────────

/**
 * The far shore, farthest first. Each is a crest line standing on the water's horizon: its
 * altitude (radians, seen from the lens) as a function of azimuth; where a crest dips below the
 * horizon there is open water to the sky.
 *
 *   distance  km, for the haze between it and the lens
 *   base      the crest's lowest altitude; `amp` how far its peaks rise above that
 *   cells     noise cells per radian of azimuth (larger = narrower peaks)
 *   sharp     how pointed the peaks are (the ridged noise's exponent)
 *   cone      a volcano standing on the range: its azimuth, its summit's altitude, its half
 *             width at the foot (radians; `skew` widens the left flank and steepens the right),
 *             the notch of its broken crater, and a lower parasitic `vent` on its left flank
 *
 * The farthest range stands outside the moon's shadow: it is still in sunlight, and glows.
 */
export const RANGES = Object.freeze([
    Object.freeze({
        name: 'sunlit', distance: 170, base: 0.002, amp: 0.022, cells: 13, sharp: 1.65, seed: 11,
    }),
    Object.freeze({
        name: 'far', distance: 95, base: 0.001, amp: 0.019, cells: 7, sharp: 1.6, seed: 23,
    }),
    Object.freeze({
        name: 'volcano',
        distance: 42,
        base: -0.0012,
        amp: 0.0055,
        cells: 6,
        sharp: 1.4,
        seed: 37,
        cone: Object.freeze({
            az: 17 * DEG,
            peak: 0.066,
            halfWidth: 9.9 * DEG,
            skew: 0.3,
            crater: 0.0043,
            vent: Object.freeze({ az: 8 * DEG, peak: 0.021, halfWidth: 3.8 * DEG }),
        }),
    }),
    Object.freeze({
        name: 'hills', distance: 24, base: -0.0022, amp: 0.014, cells: 5.5, sharp: 1.3, seed: 51,
    }),
    Object.freeze({
        name: 'shore', distance: 9, base: -0.0026, amp: 0.0082, cells: 9, sharp: 1.15, seed: 67,
    }),
    Object.freeze({
        name: 'isle', distance: 3.2, base: -0.0065, amp: 0.012, cells: 4, sharp: 1.2, seed: 83,
    }),
]);

/** One cone's profile at `az`: concave flanks, a truncated summit (1 there), −1 beyond its foot. */
function coneProfile(az, centre, halfWidth, skew = 0) {
    const off = az - centre;
    const x = Math.abs(off) / (halfWidth * (off < 0 ? 1 + skew : 1 - skew * 0.5));
    if (x >= 1) return -1;
    const flank = (1 - x) ** 1.75;
    // The summit is a little truncated: a soft minimum against the top, scaled so it is 1 there.
    const smin = (a, b) => 0.5 * (a + b - Math.sqrt((a - b) ** 2 + 0.0036));
    return smin(flank, 0.9) / smin(1, 0.9);
}

/**
 * A volcano's crest at `az` (radians): an uneven shield, its summit broken by a crater's notch,
 * a lower parasitic cone on its flank; −1 beyond its foot.
 */
export function coneAt(cone, az) {
    const main = coneProfile(az, cone.az, cone.halfWidth, cone.skew || 0);
    const notch = Math.exp(-(((az - cone.az) / (cone.halfWidth * 0.06)) ** 2));
    let h = main > 0 ? cone.peak * main - cone.crater * notch : -1;
    if (cone.vent) {
        const vent = coneProfile(az, cone.vent.az, cone.vent.halfWidth);
        if (vent > 0) h = Math.max(h, cone.vent.peak * vent);
    }
    return h;
}

/** The azimuths the crest table covers (radians either side of north) and its resolution. */
export const RIDGE_SPAN = 100 * DEG;
export const RIDGE_SAMPLES = 2048;

/** 1D gradient noise, periodic in `period` cells: −~0.5..~0.5. */
function gradient1D(grads, x) {
    const n = grads.length;
    const i0 = Math.floor(x);
    const t = x - i0;
    const a = grads[((i0 % n) + n) % n] * t;
    const b = grads[(((i0 + 1) % n) + n) % n] * (t - 1);
    const s = t * t * t * (t * (t * 6 - 15) + 10);
    return a + (b - a) * s;
}

/**
 * Every range's crest, sampled across RIDGE_SPAN either side of north: `crests[layer]` is a
 * Float32Array of RIDGE_SAMPLES altitudes (radians). `slopes[layer]` holds d(altitude)/d(azimuth)
 * per sample, which the shader reads to light the sunlit range's faces.
 */
export function bakeRanges(samples = RIDGE_SAMPLES) {
    const crests = [];
    const slopes = [];
    for (let layer = 0; layer < RANGES.length; layer += 1) {
        const range = RANGES[layer];
        const rand = mulberry32(9000 + range.seed * 131);
        // A slow envelope gathers the peaks into massifs and lets the crest sag between them.
        const envelope = new Float32Array(64);
        for (let i = 0; i < envelope.length; i += 1) envelope[i] = rand() * 2 - 1;
        const octaves = [];
        for (let o = 0; o < 5; o += 1) {
            const grads = new Float32Array(512);
            for (let i = 0; i < grads.length; i += 1) grads[i] = rand() * 2 - 1;
            octaves.push(grads);
        }
        const crest = new Float32Array(samples);
        for (let i = 0; i < samples; i += 1) {
            const az = ((i / (samples - 1)) * 2 - 1) * RIDGE_SPAN;
            let x = az * range.cells + range.seed * 3.7;
            let amp = 1;
            let sum = 0;
            let norm = 0;
            for (let o = 0; o < octaves.length; o += 1) {
                // Ridged: sharp crests where the noise crosses zero.
                const r = 1 - Math.abs(gradient1D(octaves[o], x) * 2.2);
                sum += Math.max(0, r) ** range.sharp * amp;
                norm += amp;
                amp *= o === 0 ? 0.61 : 0.55;
                x *= 2.13;
            }
            const h = sum / norm;
            const massif = clamp01(0.5 + gradient1D(envelope, az * 2.4 + range.seed) * 1.6);
            crest[i] = range.base + range.amp * h * h * 1.35 * (0.38 + 0.62 * massif);
            if (range.cone) {
                // Gullies cut the volcano's flanks: the ridged noise roughens its profile a little.
                const cone = coneAt(range.cone, az);
                if (cone > 0) {
                    const spur = gradient1D(octaves[3], az * 62) + 0.58 * gradient1D(octaves[2], az * 148)
                        + 0.24 * gradient1D(octaves[4], az * 247);
                    crest[i] = Math.max(crest[i], cone * (0.98 + 0.108 * (h - 0.5) + 0.078 * spur));
                }
            }
        }
        const slope = new Float32Array(samples);
        const daz = (2 * RIDGE_SPAN) / (samples - 1);
        for (let i = 0; i < samples; i += 1) {
            const a = crest[Math.max(0, i - 1)];
            const b = crest[Math.min(samples - 1, i + 1)];
            slope[i] = (b - a) / (daz * (i > 0 && i < samples - 1 ? 2 : 1));
        }
        crests.push(crest);
        slopes.push(slope);
    }
    return { crests, slopes, samples };
}

/** The noise's seed (the world's, and the worker's). */
export const NOISE_SEED = 2017;

export function bakeCumulus() {
    return bakeCloudRelief(mulberry32(8119));
}

/**
 * The noise, the relief of the cumulus banks and the ranges' crests depend on their seeds alone.
 * Pure (no three): the bake worker runs it (solar-eclipse-bakes.js).
 * @returns {{ noise: Uint8Array, relief: Uint8Array, ranges: ReturnType<typeof bakeRanges> }}
 */
export function bakeEclipseData() {
    return { noise: bakeNoise(NOISE_SEED), relief: bakeCumulus(), ranges: bakeRanges() };
}

/** A range's crest altitude at azimuth `az` (radians), read the way the shader reads it. */
export function crestAt(ranges, layer, az) {
    const table = ranges.crests[layer];
    const n = table.length;
    const f = clamp((az / RIDGE_SPAN + 1) * 0.5, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    return table[i] + (table[i + 1] - table[i]) * t;
}

/** The highest any crest reaches between two azimuths (radians). */
export function highestCrest(ranges, azFrom, azTo) {
    let best = -Infinity;
    const steps = 64;
    for (let layer = 0; layer < RANGES.length; layer += 1) {
        for (let s = 0; s <= steps; s += 1) {
            best = Math.max(best, crestAt(ranges, layer, lerp(azFrom, azTo, s / steps)));
        }
    }
    return best;
}

// ── The corona ───────────────────────────────────────────────────────────────────

/**
 * The corona's shape. Inside the source surface (`sourceSurface` solar radii) the field is a
 * dipole about the solar axis: a point at radius r and latitude λ lies on the field line whose
 * foot is at latitude acos(cos λ / √r). Lines whose feet lie below `cuspLatitude` close again
 * (the helmet arches of the streamer belt); the rest open, and above the source surface every
 * line runs straight out. The shader reads the same numbers.
 */
export const CORONA = Object.freeze({
    sourceSurface: 2.5,
    /** The last closed line's foot: acos(1/√2.5). */
    cuspLatitude: Math.acos(1 / Math.sqrt(2.5)),
    /** The K corona: bright inner term, slow outer term (relative brightness at the limb). */
    inner: 1.55,
    innerPower: 6.0,
    outer: 0.3,
    outerPower: 2.35,
    /** How much further a long exposure (a chain) carries the outer corona. */
    exposureGain: 2.4,
    /** The sun's axis on the sky: its resting tilt and how far it sways with the clock. */
    axis: 12 * DEG,
    axisSway: 13 * DEG,
    axisSeconds: 174,
});

/** Active-region streamers that rise one by one as the cycle climbs toward maximum. */
export const STREAMERS = 10;

/**
 * The extra streamers, seeded: (position angle off the solar equator, base half-width radians,
 * the cycle at which it appears, brightness).
 */
export const STREAMER_SET = Object.freeze((() => {
    const rand = mulberry32(1919);
    const set = [];
    for (let i = 0; i < STREAMERS; i += 1) {
        // Spread round the disc, with a lean toward the active latitudes.
        const side = i % 2 === 0 ? 1 : -1;
        const lat = side * (0.25 + rand() * 0.95);
        const east = rand() < 0.5 ? 0 : Math.PI;
        set.push(Object.freeze({
            angle: wrapAngle(east + (east === 0 ? lat : -lat)),
            width: 0.16 + rand() * 0.2,
            appears: 0.08 + (i / STREAMERS) * 0.82 + rand() * 0.06,
            power: 0.55 + rand() * 0.6,
        }));
    }
    return set;
})());

/**
 * How strongly each extra streamer stands at cycle `cycle` (0 = solar minimum, 1 = maximum),
 * written into `out` (STREAMERS numbers).
 */
export function streamersAt(cycle, out = new Float32Array(STREAMERS)) {
    for (let i = 0; i < STREAMERS; i += 1) {
        const s = STREAMER_SET[i];
        out[i] = smooth01((cycle - s.appears) / 0.18 + 0.5) * s.power;
    }
    return out;
}

/** The solar axis on the sky at time `t` (radians from the screen's vertical, + = leaning left). */
export function axisAt(t) {
    return CORONA.axis + CORONA.axisSway * Math.sin((t / CORONA.axisSeconds) * TAU);
}

// ── The moon ─────────────────────────────────────────────────────────────────────

export const MOON = Object.freeze({
    /** The moon's radius over the sun's: it covers the photosphere and most of the chromosphere. */
    ratio: 1.02,
    /** Its resting wander off the sun's centre (solar radii) and the wander's two periods. */
    wander: 0.0095,
    wanderA: 83,
    wanderB: 131,
    /** How far it slides off for the diamond ring (beyond 1 − ratio + the deepest valley). */
    diamond: 0.034,
    /** The deepest lunar valley along the limb (solar radii): where Baily's beads break through. */
    valley: 0.0045,
    /** The chromosphere's thickness above the photosphere, and how far a flash lifts it. */
    chromosphere: 0.038,
    flashLift: 0.03,
});

/** The moon's resting offset from the sun's centre at time `t`, into `out` (solar radii). */
export function moonWander(t, out = [0, 0]) {
    const a = (t / MOON.wanderA) * TAU;
    const b = (t / MOON.wanderB) * TAU + 1.3;
    out[0] = MOON.wander * (Math.cos(a) * 0.8 + Math.sin(b) * 0.2);
    out[1] = MOON.wander * (Math.sin(a) * 0.75 + Math.cos(b * 0.7) * 0.25);
    // Never farther than its bound: the photosphere stays covered at rest.
    const k = Math.min(1, MOON.wander / Math.max(1e-9, Math.hypot(out[0], out[1])));
    out[0] *= k;
    out[1] *= k;
    return out;
}

// ── The comet ────────────────────────────────────────────────────────────────────

/**
 * Now and then a sungrazing comet stands in the corona, as comets have at real eclipses: a bright
 * head a few solar radii off the limb, a straight blue ion tail and a broader, curved dust tail
 * streaming away from the sun. It comes every `period` seconds (the first `offset` seconds in),
 * brightens over `rise`, stands, and fades over `rise` again, `life` seconds in all. Each one
 * takes the next of `places`: (position angle in degrees, screen-aligned, the head's distance in
 * solar radii, which side its dust tail curls to).
 */
export const COMET = Object.freeze({
    period: 290,
    offset: 70,
    life: 80,
    rise: 10,
    places: Object.freeze([
        Object.freeze([142, 2.35, 1]),
        Object.freeze([204, 2.25, -1]),
        Object.freeze([118, 2.55, -1]),
        Object.freeze([166, 2.15, 1]),
    ]),
});

/**
 * The comet at time `t`: `power` 0..1 (0 when none stands), its position angle (radians), the
 * head's distance (solar radii) and its tail's curl, into `out`.
 */
export function cometAt(t, out = {}) {
    const k = Math.floor((t - COMET.offset) / COMET.period);
    const age = t - COMET.offset - k * COMET.period;
    const place = COMET.places[((k % COMET.places.length) + COMET.places.length) % COMET.places.length];
    out.index = k;
    out.angle = place[0] * DEG;
    out.distance = place[1];
    out.curl = place[2];
    out.power = t < COMET.offset || age > COMET.life
        ? 0
        : smooth01(age / COMET.rise) * (1 - smooth01((age - (COMET.life - COMET.rise)) / COMET.rise));
    return out;
}

// ── The sky's bright points ──────────────────────────────────────────────────────

/**
 * The planets and bright stars that come out at totality, placed off the sun in degrees of the
 * sun's own frame (x right, y up): (x, y, brightness, colour temperature 0 warm … 1 blue).
 */
export const BRIGHT_POINTS = Object.freeze([
    Object.freeze([28, 4.7, 4.4, 0.62]), // Venus
    Object.freeze([-8, 6.1, 2.1, 0.5]), // Jupiter
    Object.freeze([7.4, -3.2, 0.9, 0.35]), // Mercury, in the outer corona
    Object.freeze([4.2, 5.8, 0.55, 0.85]), // Regulus
    Object.freeze([-33, -2.5, 0.7, 0.2]), // Mars
    Object.freeze([21, 6.8, 0.75, 0.9]),
    Object.freeze([-41, 24, 0.6, 0.7]),
    Object.freeze([35, 1.8, 0.5, 0.25]),
]);

// ── The light of the hour ────────────────────────────────────────────────────────

/** Nearest wading birds, as [horizontal screen fraction, distance in metres]. */
export const NEAR_WADERS = Object.freeze([
    Object.freeze([0.834, 25]), Object.freeze([0.889, 32]), Object.freeze([0.945, 28]),
]);

/**
 * The light at totality, one palette per step of the wheel. Scene-linear colours authored
 * through the post's tone map. Every palette keeps the structure of a real totality sky: deep
 * blue air overhead, a saturated band of sunset light all round the horizon (the sky beyond the
 * moon's shadow is still in sunlight), a hot rim at the horizon itself and a belt of paler light
 * where the band gives way to the dark. They differ in the band's character, never by tinting
 * the whole sky one colour. They stand in hue order round the wheel (ember → gold → jade → azure
 * → violet → rose → ember), and their glow and band are staggered by a family, so two neighbours
 * never mix through grey.
 *
 * zenith, mid       the dark air overhead and a third of the way up
 * horizon           the band of light low in the sky, from beyond the moon's shadow
 * glow              the hot rim right at the horizon
 * belt              the paler light where the band gives way to the dark
 * haze              the mist in the valleys between the ranges
 * ridge             the near ranges, in the shadow
 * alpen             the farthest range and the clouds still in sunlight
 * coronaIn/Out      the corona's colour near the limb and far out
 * chromo            the chromosphere and the colourless prominences' pink
 * earth             earthshine on the moon's face
 * glowHeight        how high the horizon's rim reaches (radians of altitude)
 * bandHeight        how high the band reaches (radians of altitude)
 * starPower         how brightly the planets and stars show
 * cycle             where the solar cycle stands (0 minimum: long equatorial wings, polar plumes;
 *                   1 maximum: a round crown of streamers)
 * alpenPower        how strongly the sunlit range and the sunlit clouds glow
 */
export const PALETTE_KEYS = Object.freeze([
    'zenith', 'mid', 'horizon', 'glow', 'belt', 'haze', 'ridge', 'alpen', 'coronaIn', 'coronaOut', 'chromo', 'earth',
]);
export const PALETTE_SCALARS = Object.freeze(['glowHeight', 'bandHeight', 'starPower', 'cycle', 'alpenPower']);

export const PALETTES = Object.freeze([
    Object.freeze({
        // Amber rim, a red-orange band, a mauve belt under deep navy: the classic.
        name: 'ember',
        zenith: [0.0016, 0.0048, 0.025],
        mid: [0.007, 0.016, 0.074],
        horizon: [0.29, 0.041, 0.032],
        glow: [1.38, 0.54, 0.075],
        belt: [0.075, 0.013, 0.061],
        haze: [0.15, 0.055, 0.04],
        ridge: [0.0035, 0.004, 0.0095],
        alpen: [1.0, 0.34, 0.097],
        coronaIn: [1.0, 0.91, 0.77],
        coronaOut: [0.48, 0.76, 1.0],
        chromo: [1.0, 0.046, 0.215],
        earth: [0.45, 0.55, 0.8],
        glowHeight: 0.026,
        bandHeight: 0.055,
        starPower: 1.0,
        cycle: 0.12,
        alpenPower: 1.0,
    }),
    Object.freeze({
        // A golden rim, an amber band and a pale green belt (twilight's own) under deep blue.
        name: 'gold',
        zenith: [0.0015, 0.0042, 0.018],
        mid: [0.005, 0.017, 0.064],
        horizon: [0.245, 0.088, 0.01],
        glow: [1, 0.6, 0.13],
        belt: [0.042, 0.051, 0.036],
        haze: [0.14, 0.085, 0.035],
        ridge: [0.0035, 0.0045, 0.009],
        alpen: [0.95, 0.55, 0.16],
        coronaIn: [1.0, 0.96, 0.82],
        coronaOut: [0.88, 0.92, 1.0],
        chromo: [1.0, 0.2, 0.26],
        earth: [0.5, 0.58, 0.75],
        glowHeight: 0.03,
        bandHeight: 0.055,
        starPower: 0.95,
        cycle: 0.38,
        alpenPower: 1.05,
    }),
    Object.freeze({
        // A lemon rim, a coral band and an aquamarine belt under a deep teal sky.
        name: 'jade',
        zenith: [0.0008, 0.0042, 0.013],
        mid: [0.001, 0.025, 0.054],
        horizon: [0.22, 0.071, 0.045],
        glow: [0.92, 0.52, 0.17],
        belt: [0.005, 0.079, 0.098],
        haze: [0.1, 0.06, 0.05],
        ridge: [0.0025, 0.0048, 0.0075],
        alpen: [0.9, 0.5, 0.25],
        coronaIn: [0.95, 1.0, 0.92],
        coronaOut: [0.78, 0.95, 1.0],
        chromo: [1.0, 0.22, 0.42],
        earth: [0.4, 0.6, 0.7],
        glowHeight: 0.03,
        bandHeight: 0.05,
        starPower: 1.05,
        cycle: 0.72,
        alpenPower: 0.95,
    }),
    Object.freeze({
        // Thin, cold desert air: a white-gold rim, a peach band, an icy belt under cobalt.
        name: 'azure',
        zenith: [0.001, 0.003, 0.02],
        mid: [0.0032, 0.015, 0.096],
        horizon: [0.192, 0.071, 0.062],
        glow: [0.9, 0.66, 0.32],
        belt: [0.014, 0.051, 0.146],
        haze: [0.07, 0.075, 0.1],
        ridge: [0.0025, 0.004, 0.011],
        alpen: [0.9, 0.55, 0.42],
        coronaIn: [0.94, 0.97, 1.0],
        coronaOut: [0.75, 0.86, 1.0],
        chromo: [1.0, 0.2, 0.4],
        earth: [0.4, 0.55, 0.9],
        glowHeight: 0.032,
        bandHeight: 0.048,
        starPower: 1.15,
        cycle: 0.95,
        alpenPower: 0.9,
    }),
    Object.freeze({
        // A rose-orange rim, a magenta band and a violet belt under deep indigo.
        name: 'violet',
        zenith: [0.0032, 0.002, 0.02],
        mid: [0.015, 0.006, 0.072],
        horizon: [0.234, 0.024, 0.122],
        glow: [0.9, 0.27, 0.16],
        belt: [0.058, 0.018, 0.156],
        haze: [0.11, 0.045, 0.1],
        ridge: [0.0045, 0.003, 0.011],
        alpen: [0.92, 0.36, 0.42],
        coronaIn: [1.0, 0.93, 0.95],
        coronaOut: [0.88, 0.84, 1.0],
        chromo: [1.0, 0.16, 0.46],
        earth: [0.5, 0.5, 0.85],
        glowHeight: 0.028,
        bandHeight: 0.055,
        starPower: 1.1,
        cycle: 0.6,
        alpenPower: 1.0,
    }),
    Object.freeze({
        // A coral rim, a crimson band and a plum belt under a dark wine sky.
        name: 'rose',
        zenith: [0.0035, 0.002, 0.013],
        mid: [0.018, 0.005, 0.038],
        horizon: [0.296, 0.022, 0.037],
        glow: [0.98, 0.3, 0.12],
        belt: [0.092, 0.016, 0.081],
        haze: [0.15, 0.045, 0.06],
        ridge: [0.0045, 0.0028, 0.0085],
        alpen: [0.98, 0.36, 0.3],
        coronaIn: [1.0, 0.92, 0.88],
        coronaOut: [0.92, 0.86, 1.0],
        chromo: [1.0, 0.14, 0.34],
        earth: [0.5, 0.5, 0.75],
        glowHeight: 0.026,
        bandHeight: 0.055,
        starPower: 1.0,
        cycle: 0.3,
        alpenPower: 1.05,
    }),
]);

/**
 * The clock alone carries the light one palette on in this many seconds, whatever the level: a
 * level-up is a step added on top (solar-eclipse-world.js: wheel = clock / HOUR_SECONDS +
 * level − 1), never the only thing that moves it.
 */
export const HOUR_SECONDS = 100;
/**
 * The share of a step the light rests on a palette before it leaves, and again when it reaches
 * the next. Small on purpose: for the other 70 % of every step the light is visibly on its way.
 */
export const HOUR_REST = 0.15;

/**
 * The light at wheel position `wheel` (one unit per palette, wraps): a short rest, a long slow
 * turn into the next, a short rest there. Writes every colour (arrays of three) and scalar into
 * `out` and returns it.
 */
export function paletteAt(wheel, out = {}) {
    const n = PALETTES.length;
    const w = ((wheel % n) + n) % n;
    const i = Math.floor(w) % n;
    const f = w - Math.floor(w);
    const k = smooth01((f - HOUR_REST) / (1 - 2 * HOUR_REST));
    const a = PALETTES[i];
    const b = PALETTES[(i + 1) % n];
    for (let c = 0; c < PALETTE_KEYS.length; c += 1) {
        const key = PALETTE_KEYS[c];
        const dst = out[key] || (out[key] = [0, 0, 0]);
        for (let j = 0; j < 3; j += 1) dst[j] = lerp(a[key][j], b[key][j], k);
    }
    for (let c = 0; c < PALETTE_SCALARS.length; c += 1) {
        const key = PALETTE_SCALARS[c];
        out[key] = lerp(a[key], b[key], k);
    }
    out.index = i;
    out.turn = k;
    return out;
}

// ── The chain ────────────────────────────────────────────────────────────────────

/** How long the exposure is for a chain of `combo` clears: 0 at rest, toward 1. */
export function exposureFor(combo) {
    const n = Math.max(0, (combo || 0) - 1);
    // A slow start: two clears in a row reach a little further, eight reach the whole corona.
    return 1 - Math.exp(-((n / 4) ** 1.4));
}

// ── The board on the limb ────────────────────────────────────────────────────────

/**
 * Where on the limb a lock grows its prominence: the board laid over the top of the sun, left
 * column on the left limb, right column on the right (position angle, radians from the screen's
 * right, anticlockwise). A little beyond the horizontal at both ends, so ten columns spread over
 * 200°.
 */
export const LIMB_FROM = Math.PI + 10 * DEG;
export const LIMB_TO = -10 * DEG;

export function limbAngleFor(u) {
    return lerp(LIMB_FROM, LIMB_TO, clamp01(Number.isFinite(u) ? u : 0.5));
}

// ── The prominences ──────────────────────────────────────────────────────────────

/** Prominences the limb holds at once (a lock takes the oldest slot when all are held). */
export const PROMINENCES = 12;
/** Seconds a prominence stands before it fades by itself, and the fade. */
export const PROMINENCE_LIFE = 34;
export const PROMINENCE_FADE = 3;
/** Seconds a prominence takes to rise, and an eruption to clear the frame. */
export const PROMINENCE_RISE = 0.85;
export const ERUPTION_SECONDS = 3.6;
/** Prominence kinds: an arch of plasma, a ragged hedgerow, a jet (a clear with none held). */
export const KIND = Object.freeze({ arch: 0, hedge: 1, jet: 2 });

/**
 * A new prominence's shape from a seed in 0..1: half-width along the limb (radians), height
 * (solar radii) and kind. A hard drop raises a taller, wider arch.
 */
export function prominenceShape(seed, hard = false, out = {}) {
    const s = clamp01(seed);
    const arch = hard || s < 0.5;
    out.kind = arch ? KIND.arch : KIND.hedge;
    out.halfWidth = arch ? 0.11 + s * 0.26 : 0.14 + (s - 0.5) * 0.32;
    out.height = arch ? 0.305 + s * 0.39 : 0.315 + (s - 0.5) * 0.36;
    if (hard) {
        out.halfWidth *= 1.25;
        out.height *= 1.4;
    }
    return out;
}
