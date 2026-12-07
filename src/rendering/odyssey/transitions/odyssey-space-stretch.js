// @ts-check
/**
 * CHAPTER 6 IS LONGER IN SPACE (2026-12-07). The owner, the same day the hero frame "looks amazing
 * and perfect": "I want to make chapter 6 a bit longer in space. Right now we have too many orbs
 * packed into a short distance, so I want the path to be longer, with a bit more space between the
 * orbs ... keeping it as visually stunning as it is now."
 *
 * Chapter 6 is lengthened the way the fold and the city were (odyssey-fold-stretch.js,
 * odyssey-city-stretch.js): progress `p` is arc length over the whole journey and hundreds of
 * things are placed by it, so the chapter keeps its share of progress, and its rail is LONGER IN THE
 * WORLD than that share. Here the rail is today's RE-PACED (odyssey-space-repaced-curve.js,
 * OdysseySpaceRepacedCurve): at every progress it points exactly where today's points, and a unit of
 * progress covers `rate(p)` times the world. From the run-in on (orb 48 into the mouth) the rail is
 * today's moved by one offset, so the dive, chapter 7 and chapter 8 are today's, moved.
 *
 * EVEN GAPS. Today orbs 35-48 are ~23 u apart, except 42 -> 43 -> 44 at 11.5 u. The rate is shaped
 * so every gap from orb 35 to orb 48 is the same in the world, `rate` times today's mean gap: the
 * stretch's EXTRA world is a monotone cubic (Fritsch-Carlson) through the orbs, flat at both ends,
 * so the rate never drops under 1 and the eye's world speed never jumps. The orbs keep their
 * progress, so every beat, shot and close-up keyed to progress is unchanged.
 *
 * Why it ends `runIn` before chapter 7's start: the run-in from orb 48 into the mouth is the dive's
 * own approach (CH7_APPROACH), and stays today's. Orb 48 sits a hair past that end (local 0.922
 * against 0.9185), so its gap from orb 47 ends with ~1 u of open rail.
 *
 * Pure and three-free, like the other stretches' schedules. The rate can be set for the session
 * (path-utils reads `?odysseySpaceStretch=<k>`; 0 or 1 lays today's rail).
 */

export const CH6_SPACE_STRETCH = Object.freeze({
    /** Each gap between orbs 35 and 48 in the world, against today's mean gap there. */
    rate: 1.75,
    /** Chapter 6's local progress where the stretch begins (0: orb 35, on the 5 -> 6 boundary). */
    from: 0,
    /** Where it ends: this much progress before chapter 7's start. Equal to CH7_APPROACH.runIn
     * (odyssey-black-hole-fall.js), not imported: that module reaches path-utils through the seam
     * schedule, and path-utils reaches this one. Pinned equal by test. */
    runIn: 0.0095,
    /** Chapter 6's local progress of orbs 35 to 48 in the live layout (pinned by test): where the
     * world measure is evened. */
    orbs: Object.freeze([
        0, 0.078044597, 0.156089194, 0.227272727, 0.305317324, 0.383361921, 0.460548885,
        0.538593482, 0.577615780, 0.616638079, 0.694682676, 0.766723842, 0.843910806, 0.921955403,
    ]),
});

/** @type {number|null} the session's rate (null: CH6_SPACE_STRETCH.rate) */
let rateOverride = null;

/**
 * @typedef {object} SpaceStretchTable
 * @property {number} a where the stretch begins (absolute progress)
 * @property {number} b where it ends
 * @property {number} k the rate it was built for
 * @property {number} gap the evened gap (progress of world measure), 0 when not evened
 * @property {Float64Array} xs the knots (progress), xs[0] = a, last = b
 * @property {Float64Array} es the stretch's extra world up to each knot (units of the journey's
 *   length): its world from `a` less the progress
 * @property {Float64Array} ds the extra's slope at each knot (the rate less 1)
 * @property {number} extra the stretch's whole extra world (units of the journey's length)
 */

/** @type {{ k: number, start: number, end: number, table: SpaceStretchTable|null }|null} */
let cache = null;

/**
 * Lay the stretch at another rate for the session (`?odysseySpaceStretch=<k>`): 1 or less lays
 * today's rail; null or a non-number goes back to CH6_SPACE_STRETCH.rate.
 * @param {number|null} rate
 */
export function setSpaceStretchRate(rate) {
    rateOverride = Number.isFinite(rate) ? Number(rate) : null;
    cache = null;
}

/** The rate the stretch is laid at this session. */
export function getSpaceStretchRate() {
    return rateOverride ?? CH6_SPACE_STRETCH.rate;
}

/**
 * Slopes for a monotone cubic through (xs, es), flat at both ends: the weighted harmonic mean of
 * the neighbouring secants (Fritsch-Butland, Brodlie's weights), never more than three times the
 * lesser, so the cubic never falls between two knots that rise.
 */
function monotoneSlopes(xs, es) {
    const n = xs.length - 1;
    const ds = new Float64Array(n + 1);
    for (let j = 1; j < n; j += 1) {
        const h0 = xs[j] - xs[j - 1];
        const h1 = xs[j + 1] - xs[j];
        const d0 = (es[j] - es[j - 1]) / h0;
        const d1 = (es[j + 1] - es[j]) / h1;
        if (d0 > 0 && d1 > 0) {
            const w1 = (2 * h1) + h0;
            const w2 = h1 + (2 * h0);
            ds[j] = (w1 + w2) / ((w1 / d0) + (w2 / d1));
        }
    }
    return ds;
}

/**
 * The measure's knots: the stretch's start, every orb inside it, its end. Each orb's world measure
 * from the start puts it one even gap after the one before, from the last orb at or before the
 * start (orb 35); the first orb at or past the end sits its open rail beyond it.
 * @returns {{ xs: number[], ws: number[], gap: number }|null} null where the gaps cannot be evened
 *   without shortening a gap (a rate under ~1.1)
 */
function evenKnots(k, start, span, a, b) {
    const orbs = CH6_SPACE_STRETCH.orbs.map((x) => start + (span * x));
    let m = 0;
    for (let i = 0; i < orbs.length; i += 1) if (orbs[i] <= a + 1e-12) m = i;
    const n = orbs.length - 1;
    if (!(n > m)) return null;
    const gap = (k * (orbs[n] - orbs[m])) / (n - m);
    const worldAt = (i) => (orbs[m] - a) + ((i - m) * gap);
    const xs = [a];
    const ws = [0];
    let past = -1;
    for (let i = m + 1; i <= n; i += 1) {
        if (orbs[i] >= b - 1e-9) {
            past = i;
            break;
        }
        xs.push(orbs[i]);
        ws.push(worldAt(i));
    }
    // The end: one even gap's share before the first orb past it, or (no orb past it) on at the rate.
    const last = xs.length - 1;
    ws.push(past > 0 ? worldAt(past) - (orbs[past] - b) : ws[last] + (k * (b - xs[last])));
    xs.push(b);
    // Every stretch of it at least as long as today's (the stretch never shortens the rail).
    for (let j = 0; j < xs.length - 1; j += 1) {
        if (!((ws[j + 1] - ws[j]) >= (xs[j + 1] - xs[j]) * (1 + 1e-9))) return null;
    }
    return { xs, ws, gap };
}

function buildTable(k, start, end) {
    const S = CH6_SPACE_STRETCH;
    const span = end - start;
    const a = start + (span * S.from);
    const b = end - S.runIn;
    if (!(b > a)) return null;
    const even = evenKnots(k, start, span, a, b);
    // Without even gaps: one cubic, flat at both ends, with the stretch's mean rate `k`.
    const xs = even ? even.xs : [a, b];
    const ws = even ? even.ws : [0, k * (b - a)];
    const es = Float64Array.from(ws, (w, j) => w - (xs[j] - a));
    return {
        a,
        b,
        k,
        gap: even ? even.gap : 0,
        xs: Float64Array.from(xs),
        es,
        ds: monotoneSlopes(xs, es),
        extra: es[es.length - 1],
    };
}

/**
 * The stretch's table for a layout (built once per layout and rate).
 * @param {number[]|null|undefined} chapterPositions the live chapter boundaries
 * @returns {SpaceStretchTable|null} null without a usable layout or at a rate of 1 or less
 */
export function spaceStretchTable(chapterPositions) {
    const k = getSpaceStretchRate();
    const start = chapterPositions?.[5];
    const end = chapterPositions?.[6];
    if (!(k > 1) || !Number.isFinite(start) || !Number.isFinite(end) || !(end > start)) return null;
    if (cache && cache.k === k && cache.start === start && cache.end === end) return cache.table;
    const table = buildTable(k, start, end);
    cache = {
        k, start, end, table,
    };
    return table;
}

/** The knot interval holding `p` (a < p < b). */
function intervalOf(t, p) {
    const { xs } = t;
    let lo = 0;
    let hi = xs.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (xs[mid] <= p) lo = mid;
        else hi = mid;
    }
    return lo;
}

/**
 * The stretch in absolute progress: from orb 35 (chapter 6's start) to the run-in's start.
 * @param {number[]|null|undefined} chapterPositions
 * @returns {{ a: number, b: number, s: number }|null} (`s` is 0: the measure eases itself in)
 */
export function spaceStretchRange(chapterPositions) {
    const t = spaceStretchTable(chapterPositions);
    return t ? { a: t.a, b: t.b, s: 0 } : null;
}

/**
 * How much more world a unit of progress covers at `p` than on open rail: 1 outside the stretch,
 * 1 plus the extra's slope inside it (1 at both ends).
 * @param {number} p progress
 * @param {number[]|null|undefined} chapterPositions
 * @returns {number} >= 1
 */
export function spaceStretchRate(p, chapterPositions) {
    const t = spaceStretchTable(chapterPositions);
    if (!t || !Number.isFinite(p) || !(p > t.a) || !(p < t.b)) return 1;
    const j = intervalOf(t, p);
    const h = t.xs[j + 1] - t.xs[j];
    const x = (p - t.xs[j]) / h;
    const x2 = x * x;
    return 1 + ((((6 * x2) - (6 * x)) * t.es[j]) / h)
        + (((3 * x2) - (4 * x) + 1) * t.ds[j])
        + ((((6 * x) - (6 * x2)) * t.es[j + 1]) / h)
        + (((3 * x2) - (2 * x)) * t.ds[j + 1]);
}

/**
 * The stretch's extra world up to `p`, in units of the journey's length: 0 before it, its whole
 * extra from its end on.
 * @param {number} p progress
 * @param {number[]|null|undefined} chapterPositions
 * @returns {number}
 */
export function spaceStretchArea(p, chapterPositions) {
    const t = spaceStretchTable(chapterPositions);
    if (!t || !Number.isFinite(p) || !(p > t.a)) return 0;
    if (p >= t.b) return t.extra;
    const j = intervalOf(t, p);
    const h = t.xs[j + 1] - t.xs[j];
    const x = (p - t.xs[j]) / h;
    const x2 = x * x;
    const x3 = x2 * x;
    return (((2 * x3) - (3 * x2) + 1) * t.es[j])
        + ((x3 - (2 * x2) + x) * h * t.ds[j])
        + (((-2 * x3) + (3 * x2)) * t.es[j + 1])
        + ((x3 - x2) * h * t.ds[j + 1]);
}

/**
 * The world measure of progress through the stretch: `p` plus its extra up to `p` (equal to `p`
 * before it). Distances along the longer rail, in units of the journey's length.
 * @param {number} p progress
 * @param {number[]|null|undefined} chapterPositions
 * @returns {number}
 */
export function spaceStretchMeasure(p, chapterPositions) {
    if (!Number.isFinite(p)) return p;
    return p + spaceStretchArea(p, chapterPositions);
}
