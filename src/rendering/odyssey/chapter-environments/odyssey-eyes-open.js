/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview THE EYES OPEN (2026-12-06, docs/ODYSSEY_INTO_SPACE_2026-10.md section 11). Olov, on
 * chapter 6's galaxy, giant and hole: they "just pops up in front of the eyes from nowhere".
 *
 * The galaxy, the Milky Way and the far stars each faded up whole: one multiply on all of their
 * light, so every stage on the way was a see-through copy of the finished thing. A faint thing in
 * a dark sky does not arrive like that. When a bright light beside it dies (here the aurora) the
 * eye adapts, and what it can see grows from the brightest down: a galaxy's core first, as a
 * star; then its bulge and its brightest suns; then the light of its arms; the faint rim last.
 * The stars come out the same way at dusk, a few and then many.
 *
 * So each light is given a RANK (0 the faintest of its kind, 1 the brightest) and an arrival `out`
 * (0..1) shows it by `eyesOpenShown`: the brightest starts at once, the faintest last, and each
 * takes `soft` of the arrival to come up, so nothing switches on. (A thing must not seem to grow
 * as it comes: where its ranks would open it from the inside out on a travelling outline, give its
 * size first with its points and bring its light up together, as the galaxy does.)
 * At `out` 1 every light is whole, exactly; at 0 none shows.
 */
import {
    clamp, float, log2, max, smoothstep,
} from 'three/tsl';

/**
 * The faintest light starts at this share of what the arrival has left after `soft`: a little
 * under 1, so that it too is whole at `out` 1 with room to spare (and the picture there is
 * exactly the one without an arrival).
 */
export const EYES_OPEN_LAST_START = 0.97;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth01 = (x) => {
    const t = clamp01(x);
    return t * t * (3 - (2 * t));
};

/**
 * Where a light of `luminance` stands between the `faintest` and the `brightest` of its kind, by
 * stops (the eye's own scale): 0 at or under the faintest, 1 at or over the brightest.
 * @param {number} luminance
 * @param {number} faintest
 * @param {number} brightest
 * @returns {number}
 */
export function lightRank(luminance, faintest, brightest) {
    const low = Math.log2(faintest);
    return clamp01((Math.log2(Math.max(luminance, faintest)) - low) / (Math.log2(brightest) - low));
}

/**
 * How much of a light of `rank` shows when the arrival has come `out`.
 * @param {number} rank 0 the faintest .. 1 the brightest
 * @param {number} out the arrival, 0..1
 * @param {number} soft the share of the arrival one light takes to come up (0..1, exclusive)
 * @returns {number} 0..1
 */
export function eyesOpenShown(rank, out, soft) {
    const start = (1 - clamp01(rank)) * (1 - soft) * EYES_OPEN_LAST_START;
    return smooth01((out - start) / soft);
}

/** `lightRank` as a node (`faintest` and `brightest` are numbers). */
export const lightRankNode = (luminance, faintest, brightest) => {
    const low = Math.log2(faintest);
    return clamp(log2(max(luminance, faintest)).sub(low).div(Math.log2(brightest) - low), 0.0, 1.0);
};

/**
 * `eyesOpenShown` as a node (`soft` is a number). No variable of its own, so it can be built
 * outside a `Fn` (a material's slot) as well as inside one.
 */
export const eyesOpenNode = (rank, out, soft) => {
    const start = float(1.0).sub(clamp(rank, 0.0, 1.0)).mul((1 - soft) * EYES_OPEN_LAST_START);
    return smoothstep(start, start.add(soft), out);
};
