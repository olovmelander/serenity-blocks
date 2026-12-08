/**
 * What the journey sounds like where the eye is (odyssey-sound-mix.js): the chapter beds follow the
 * chapters' own crossfade, the sea splits at the surface, and the black hole's tone grows with the
 * hole on the way in and gives way to the fold. On the live layout.
 */
import { describe, expect, it } from 'vitest';
import {
    ODYSSEY_SOUND_HOLE_FIRST_LIGHT, ODYSSEY_SOUND_MIX, createOdysseySoundMix, holeFill, odysseySoundMix,
} from '../../src/rendering/odyssey/composition/odyssey-sound-mix.js';
import { DEEP_SPACE_BEATS } from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { GREAT_HOLE_WAKE } from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-life.js';
import {
    CH7_APPROACH, CH7_FALL, resolveBlackHoleFall,
} from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import { getActiveOdysseyChapterPositions } from '../../src/rendering/odyssey/path-utils.js';
import { resolveChapterBlendState } from '../../src/rendering/odyssey/ChapterEnvironmentManager.js';
import { CHAPTER_CONFIGS } from '../../src/core/odyssey/data/chapters.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';

const positions = getActiveOdysseyChapterPositions();
const weightsAt = (progress) => resolveChapterBlendState(progress, CHAPTER_CONFIGS, positions).weights;
const mixAt = (progress, eyeY = null) => odysseySoundMix({
    progress, chapterPositions: positions, weights: weightsAt(progress), eyeY,
});
/** Progress `share` of the way through chapter `c`. */
const inChapter = (c, share) => positions[c - 1] + ((positions[c] - positions[c - 1]) * share);
const ch7At = (local) => inChapter(7, local);

describe('the chapter beds', () => {
    it('play each chapter\'s own bed in the middle of it, and nothing else', () => {
        for (const c of [1, 4, 5, 8]) {
            const { beds, hole, muffle } = mixAt(inChapter(c, 0.5));
            beds.forEach((level, i) => expect(level, `chapter ${c}, bed ${i}`).toBe(i === c ? 1 : 0));
            expect(hole).toEqual({ body: 0, upper: 0, open: 0 });
            expect(muffle).toBe(0);
        }
    });

    it('hand over with the chapters\' crossfade, never adding up to more than one', () => {
        for (let p = 0; p <= 1; p += 0.0005) {
            const { beds, muffle } = mixAt(p, ODYSSEY_SEA_LEVEL + 40);
            beds.forEach((level) => expect(level).toBeGreaterThanOrEqual(0));
            expect(beds.reduce((sum, level) => sum + level, 0), `progress ${p}`).toBeLessThanOrEqual(1 + 1e-9);
            expect(muffle).toBeGreaterThanOrEqual(0);
            expect(muffle).toBeLessThanOrEqual(1);
        }
        // Across the 3-4 seam the island's surf gives way to the mountain wind.
        const seam = positions[3];
        const before = mixAt(seam - 0.001, ODYSSEY_SEA_LEVEL + 40).beds;
        const after = mixAt(seam + 0.001, ODYSSEY_SEA_LEVEL + 40).beds;
        expect(before[3]).toBeGreaterThan(before[4]);
        expect(after[4]).toBeGreaterThan(after[3]);
    });

    it('wake Space\'s near-silence with the hole: half before its first light, whole once it blazes', () => {
        expect(ODYSSEY_SOUND_HOLE_FIRST_LIGHT).toBe(DEEP_SPACE_BEATS.hole[0]);
        const asleep = mixAt(inChapter(6, ODYSSEY_SOUND_HOLE_FIRST_LIGHT - 0.1));
        expect(asleep.beds[6]).toBeCloseTo(ODYSSEY_SOUND_MIX.spaceAsleep, 9);
        // From the last orb before the mouth (the full blaze) on.
        const blaze = positions[6] - GREAT_HOLE_WAKE.lifeOut[0] + 0.0005;
        expect(mixAt(blaze).beds[6]).toBeCloseTo(weightsAt(blaze)[6], 9);
    });

    it('keep calm without a layout or weights', () => {
        const quiet = odysseySoundMix({ progress: Number.NaN, chapterPositions: null, weights: null });
        expect(quiet).toEqual(createOdysseySoundMix());
        const out = createOdysseySoundMix();
        expect(odysseySoundMix({ progress: 0.5, chapterPositions: positions, weights: null }, out)).toBe(out);
        expect(out.beds.every((level) => level === 0)).toBe(true);
    });
});

describe('the sea', () => {
    // A progress where both sea chapters are in play (the 2-3 seam), and one deep in chapter 2.
    const seam = positions[2];
    const deep = inChapter(2, 0.5);

    it('splits at the surface: under it Deep Ocean, over it Surface World', () => {
        const sea = weightsAt(seam)[2] + weightsAt(seam)[3];
        expect(sea).toBeGreaterThan(0.99);
        const under = mixAt(seam, ODYSSEY_SEA_LEVEL - 20);
        expect(under.beds[2]).toBeCloseTo(sea, 9);
        expect(under.beds[3]).toBe(0);
        const over = mixAt(seam, ODYSSEY_SEA_LEVEL + 20);
        expect(over.beds[2]).toBe(0);
        expect(over.beds[3]).toBeCloseTo(sea, 9);
        // The crossing is the surface itself: half and half within a unit or two of it.
        const at = mixAt(seam, ODYSSEY_SEA_LEVEL);
        expect(at.under).toBeGreaterThan(0.05);
        expect(at.under).toBeLessThan(0.95);
        expect(mixAt(seam, ODYSSEY_SEA_LEVEL - ODYSSEY_SOUND_MIX.surface.under).under).toBe(1);
        expect(mixAt(seam, ODYSSEY_SEA_LEVEL + ODYSSEY_SOUND_MIX.surface.over).under).toBe(0);
    });

    it('muffles the music under the water, darker deeper, and opens it the moment the eye is out', () => {
        const { water } = ODYSSEY_SOUND_MIX;
        expect(mixAt(deep, ODYSSEY_SEA_LEVEL - water.nearAt).muffle).toBeCloseTo(water.near, 6);
        expect(mixAt(deep, ODYSSEY_SEA_LEVEL - water.deepAt).muffle).toBeCloseTo(water.deep, 6);
        let last = 0;
        for (let depth = 0; depth <= 200; depth += 5) {
            const { muffle } = mixAt(deep, ODYSSEY_SEA_LEVEL - depth);
            expect(muffle).toBeGreaterThanOrEqual(last - 1e-12);
            last = muffle;
        }
        expect(mixAt(seam, ODYSSEY_SEA_LEVEL + 2).muffle).toBe(0);
        // Nowhere outside the sea's two chapters is the music muffled by the water.
        expect(mixAt(inChapter(1, 0.5), ODYSSEY_SEA_LEVEL - 100).muffle).toBe(0);
        expect(mixAt(inChapter(4, 0.5), ODYSSEY_SEA_LEVEL - 100).muffle).toBe(0);
    });

    it('follows the chapters\' crossfade when the world is not drawn (no eye height)', () => {
        const blind = mixAt(seam, null);
        expect(blind.beds[2]).toBeCloseTo(weightsAt(seam)[2], 9);
        expect(blind.beds[3]).toBeCloseTo(weightsAt(seam)[3], 9);
        expect(blind.muffle).toBe(0);
    });
});

describe('the black hole', () => {
    it('measures the hole by the share of the sky it covers: none at rest, all at the horizon', () => {
        expect(holeFill(CH7_FALL.restAlpha)).toBe(0);
        expect(holeFill(CH7_FALL.horizonAlpha)).toBeCloseTo(1, 12);
        expect(holeFill(Number.NaN)).toBe(0);
        expect(holeFill(Math.PI / 2)).toBe(1);
    });

    it('is silent before the hole begins to loom', () => {
        const mix = mixAt(positions[6] - CH7_APPROACH.runIn - 0.002);
        expect(mix.hole).toEqual({ body: 0, upper: 0, open: 0 });
        expect(mix.muffle).toBe(0);
    });

    it('grows with the hole from the run-in to the horizon, the music sinking under it', () => {
        const from = positions[6] - CH7_APPROACH.runIn;
        const to = ch7At(CH7_FALL.horizon);
        const last = { body: 0, upper: 0, muffle: 0 };
        for (let i = 0; i <= 200; i++) {
            const mix = mixAt(from + ((to - from) * (i / 200)));
            expect(mix.hole.body).toBeGreaterThanOrEqual(last.body - 1e-9);
            expect(mix.hole.upper).toBeGreaterThanOrEqual(last.upper - 1e-9);
            expect(mix.muffle).toBeGreaterThanOrEqual(last.muffle - 1e-9);
            // The upper tones wait until the hole is a real part of the sky.
            if (mix.hole.open <= ODYSSEY_SOUND_MIX.hole.upperFrom) expect(mix.hole.upper).toBe(0);
            Object.assign(last, { body: mix.hole.body, upper: mix.hole.upper, muffle: mix.muffle });
        }
        const atHorizon = mixAt(to);
        const stays = 1 - resolveBlackHoleFall(to, positions).fold;
        expect(atHorizon.hole.body).toBeCloseTo(stays, 6);
        expect(atHorizon.muffle).toBeCloseTo(ODYSSEY_SOUND_MIX.holeMuffle.most * stays, 6);
        // Halfway through the approach it is already well on its way, and not yet whole.
        const half = mixAt((from + to) / 2).hole.body;
        expect(half).toBeGreaterThan(0.05);
        expect(half).toBeLessThan(0.95);
    });

    it('gives way to the fold: the tone and the muffle go, the fold\'s hum comes in', () => {
        const inside = ch7At(CH7_FALL.foldTo + 0.05);
        const mix = mixAt(inside);
        expect(mix.hole).toEqual({ body: 0, upper: 0, open: 0 });
        expect(mix.muffle).toBe(0);
        expect(mix.beds[7]).toBeCloseTo(weightsAt(inside)[7], 9);
        expect(mix.beds[7]).toBeGreaterThan(0.99);
        // Before the fold opens (the 6-7 seam, the plunge) the hole's tone is chapter 7's sound.
        const mouth = positions[6] + 0.0005;
        expect(weightsAt(mouth)[7]).toBeGreaterThan(0);
        expect(mixAt(mouth).beds[7]).toBe(0);
    });
});
