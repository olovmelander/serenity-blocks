/**
 * WHAT THE JOURNEY SOUNDS LIKE WHERE THE EYE IS (2026-12-08). Olov asked for sounds "in each chapter
 * or when we warp into the black hole", and then for everything recommended: a quiet bed under each
 * chapter's music, the music muffled under the sea and opening as the eye breaks the surface, and
 * the black hole's tone growing as the hole fills the view, the music sinking under it and opening
 * again inside the fold.
 *
 * A pure function of where the eye is, so the sound follows the player's own scrolling: stop and it
 * holds, scroll back and it falls away. OdysseyBoardController feeds it every frame and hands the
 * result to OdysseyJourneyAudio (src/audio/odyssey-journey-audio.js), which plays it.
 *
 *   beds[c]     chapter c's bed, 0..1: the chapters' own crossfade (the blend weights), except
 *               that the sea's two chapters split where the EYE is, under the surface (Deep Ocean)
 *               or over it (Surface World), so the crossing is the breach itself. Space's near-
 *               silence grows as the hole wakes; the fold's hum comes in as the fold opens.
 *   hole.body   the black hole's tone, 0..1: with the share of the sky the hole covers, from its
 *               resting size at the mouth to the horizon; it holds while the eye is inside and
 *               fades as the fold opens.
 *   hole.upper  its upper tones, which open as the hole fills the view.
 *   hole.open   how far its filter is open (the same fill).
 *   muffle      the music's low-pass, 0 open .. 1 shut (SoundManager.setMusicMuffle): under the
 *               sea by depth (darker deeper, open the moment the eye is out), and with the hole.
 */
import { greatHoleWakeAt } from '../chapter-environments/odyssey-great-hole-life.js';
import { resolveBlackHoleFall, CH7_FALL } from '../transitions/odyssey-black-hole-fall.js';
import { ODYSSEY_SEA_LEVEL } from '../world/odyssey-world-height.js';

/**
 * The hole's first light, as a share of chapter 6 (cosmic-expanse.js DEEP_SPACE_BEATS.hole[0]; a
 * test keeps the two equal). Read here as a number so the sound does not load chapter 6's module.
 */
export const ODYSSEY_SOUND_HOLE_FIRST_LIGHT = 0.44;

export const ODYSSEY_SOUND_MIX = Object.freeze({
    /** The surface: the eye counts as out of the water from `over` units above it, under it from
     * `under` units below (the crossing between). */
    surface: Object.freeze({ over: 0.6, under: 1.4 }),
    /** The music's muffle under the sea: `near` just under the surface, `deep` at `deepAt` units down. */
    water: Object.freeze({
        near: 0.6, deep: 0.85, nearAt: 8, deepAt: 120,
    }),
    /** Space's bed before the hole wakes, as a share of its level once it has. */
    spaceAsleep: 0.5,
    /** The hole's tone: how much of it grows with the fill (`grow`, eased by `ease`). */
    hole: Object.freeze({ ease: 0.7, upperFrom: 0.15, upperTo: 0.9 }),
    /** The music's muffle with the hole: `most` once the fill passes `to`. */
    holeMuffle: Object.freeze({ most: 0.8, from: 0.08, to: 0.7 }),
});

const clamp01 = (x) => (x > 0 ? Math.min(1, x) : 0); // NaN reads as 0
const smoothstep = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - (2 * t));
};

/** The share of the hole's full (horizon) size a view covers, by solid angle: 0 at rest, 1 at the horizon. */
export function holeFill(alpha) {
    const cap = (a) => 1 - Math.cos(a);
    const rest = cap(CH7_FALL.restAlpha);
    const full = cap(CH7_FALL.horizonAlpha);
    return clamp01((cap(Number.isFinite(alpha) ? alpha : 0) - rest) / (full - rest));
}

/** A fresh result to reuse every frame. */
export function createOdysseySoundMix() {
    return {
        beds: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        hole: { body: 0, upper: 0, open: 0 },
        muffle: 0,
        under: 0,
    };
}

/**
 * @param {object} input
 * @param {number} input.progress the eye's path progress
 * @param {number[]} input.chapterPositions the live chapter starts (index 0 = chapter 1 .. 8 = the end)
 * @param {Record<number, number>|null} input.weights the chapters' blend weights (ChapterEnvironmentManager)
 * @param {?number} [input.eyeY] the eye's height in the world while the world draws, else null
 * @param {ReturnType<typeof createOdysseySoundMix>} [out]
 * @returns {ReturnType<typeof createOdysseySoundMix>}
 */
export function odysseySoundMix({
    progress, chapterPositions, weights, eyeY = null,
}, out = createOdysseySoundMix()) {
    const M = ODYSSEY_SOUND_MIX;
    const { beds, hole } = out;
    for (let c = 1; c <= 8; c++) beds[c] = clamp01(weights?.[c] ?? 0);

    // The sea's two chapters split where the eye is.
    const sea = beds[2] + beds[3];
    const depth = Number.isFinite(eyeY) ? ODYSSEY_SEA_LEVEL - eyeY : null;
    const under = sea > 0 && depth !== null ? smoothstep(-M.surface.over, M.surface.under, depth) : 0;
    if (sea > 0 && depth !== null) {
        beds[2] = sea * under;
        beds[3] = sea * (1 - under);
    }
    out.under = under;
    const darker = depth !== null ? smoothstep(M.water.nearAt, M.water.deepAt, depth) : 0;
    const waterMuffle = sea * under * (M.water.near + ((M.water.deep - M.water.near) * darker));

    // The black hole: its wake through chapter 6, its size from the run-in to the horizon, the fold.
    const ch6 = chapterPositions?.[5];
    const ch7 = chapterPositions?.[6];
    let holeMuffle = 0;
    hole.body = 0;
    hole.upper = 0;
    hole.open = 0;
    if (Number.isFinite(ch6) && Number.isFinite(ch7) && ch7 > ch6 && Number.isFinite(progress)) {
        const { wake } = greatHoleWakeAt(progress, ch6 + ((ch7 - ch6) * ODYSSEY_SOUND_HOLE_FIRST_LIGHT), ch7);
        beds[6] *= M.spaceAsleep + ((1 - M.spaceAsleep) * clamp01(wake));
        const fall = resolveBlackHoleFall(progress, chapterPositions);
        const fold = clamp01(fall.fold);
        const fill = holeFill(fall.alpha);
        const stays = 1 - fold;
        hole.body = (fill ** M.hole.ease) * stays;
        hole.upper = smoothstep(M.hole.upperFrom, M.hole.upperTo, fill) * stays;
        hole.open = fill * stays;
        holeMuffle = M.holeMuffle.most * smoothstep(M.holeMuffle.from, M.holeMuffle.to, fill) * stays;
        // The fold's hum comes in as the fold opens: before it (the 6-7 seam, the plunge) the hole's
        // tone is chapter 7's sound. (`fold` is 0 before the mouth and 1 from the fold on.)
        beds[7] *= fold;
    }
    out.muffle = Math.max(waterMuffle, holeMuffle);
    return out;
}
