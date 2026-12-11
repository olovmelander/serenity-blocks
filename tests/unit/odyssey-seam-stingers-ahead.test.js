import {
    describe, expect, it, vi,
} from 'vitest';

import {
    ODYSSEY_SEAM_STINGER_REST_MS,
    OdysseyBoardController,
} from '../../src/rendering/odyssey/OdysseyBoardController.js';
import { getActiveOdysseyChapterPositions } from '../../src/rendering/odyssey/path-utils.js';
import { getOdysseyThresholdProfile } from '../../src/rendering/odyssey/transitions/ChapterThresholdDirector.js';

/**
 * The seams' stingers' noise beds are made while the map rests (perf audit 2026-12-11): a bed's
 * first making fell in the frame that crosses into the sea.
 */
describe('the seams\' stingers are made ready while the map rests', () => {
    const positions = getActiveOdysseyChapterPositions();
    const stingerOf = (k) => getOdysseyThresholdProfile(`${k}-${k + 1}`).stinger;
    const boardAt = ({
        idle = true, scrolling = false, ready = true, coverGone = true, rested = true,
    } = {}) => {
        const board = Object.create(OdysseyBoardController.prototype);
        board.presentationLayout = { chapterPositions: positions };
        board.soundManager = { prepareOdysseyStinger: vi.fn(() => ready) };
        board._isInteractionIdle = () => idle;
        board._isScrollIdle = () => !scrolling;
        board._revealHold = { settled: coverGone };
        // (The cover went long ago, unless the test is about the rest after it.)
        if (rested) board._seamStingersFrom = 0;
        return board;
    };

    it('the seam ahead first, then the one behind, one stinger a call, and each once', () => {
        const board = boardAt();
        // Resting at the journey's start: only the dive into the sea is near.
        board._prepareSeamStingers(0);
        expect(board.soundManager.prepareOdysseyStinger.mock.calls).toEqual([[stingerOf(1)]]);
        board._prepareSeamStingers(0);
        board._prepareSeamStingers(0);
        expect(board.soundManager.prepareOdysseyStinger).toHaveBeenCalledOnce();
        // In chapter 3: the seam into chapter 4 ahead, then the one from chapter 2 behind.
        const p = (positions[2] + positions[3]) / 2;
        board._prepareSeamStingers(p);
        board._prepareSeamStingers(p);
        board._prepareSeamStingers(p);
        expect(board.soundManager.prepareOdysseyStinger.mock.calls.map(([name]) => name))
            .toEqual([stingerOf(1), stingerOf(3), stingerOf(2)]);
        // In the last chapter there is no seam ahead, only the one behind.
        const last = boardAt();
        last._prepareSeamStingers(0.99);
        last._prepareSeamStingers(0.99);
        expect(last.soundManager.prepareOdysseyStinger.mock.calls).toEqual([[stingerOf(7)]]);
    });

    it('never on a glide or under the player\'s hand, and asks again while no sound may play yet', () => {
        const gliding = boardAt({ scrolling: true });
        gliding._prepareSeamStingers(0);
        expect(gliding.soundManager.prepareOdysseyStinger).not.toHaveBeenCalled();
        const busy = boardAt({ idle: false });
        busy._prepareSeamStingers(0);
        expect(busy.soundManager.prepareOdysseyStinger).not.toHaveBeenCalled();
        // (No audio context yet: nothing is marked made, and the next rest asks again.)
        const silent = boardAt({ ready: false });
        silent._prepareSeamStingers(0);
        silent._prepareSeamStingers(0);
        expect(silent.soundManager.prepareOdysseyStinger.mock.calls).toEqual([[stingerOf(1)], [stingerOf(1)]]);
        // A sound manager without it (an older one, a test's) is left alone.
        const bare = boardAt();
        bare.soundManager = {};
        expect(() => bare._prepareSeamStingers(0)).not.toThrow();
    });

    it('not under the loading cover, nor in the seconds after it has gone', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000);
        try {
            // The cover is up (or was never reported gone): nothing is asked, however long.
            const covered = boardAt({ coverGone: false, rested: false });
            covered._prepareSeamStingers(0);
            clock.mockReturnValue(100_000);
            covered._prepareSeamStingers(0);
            expect(covered.soundManager.prepareOdysseyStinger).not.toHaveBeenCalled();
            // The rest is counted from the first frame that sees the cover gone.
            covered._revealHold.settled = true;
            covered._prepareSeamStingers(0);
            clock.mockReturnValue(100_000 + ODYSSEY_SEAM_STINGER_REST_MS - 1);
            covered._prepareSeamStingers(0);
            expect(covered.soundManager.prepareOdysseyStinger).not.toHaveBeenCalled();
            clock.mockReturnValue(100_000 + ODYSSEY_SEAM_STINGER_REST_MS);
            covered._prepareSeamStingers(0);
            expect(covered.soundManager.prepareOdysseyStinger.mock.calls).toEqual([[stingerOf(1)]]);
            // A board without the hold (a test's bare one) asks for nothing and does not throw.
            const bare = boardAt();
            delete bare._revealHold;
            expect(() => bare._prepareSeamStingers(0)).not.toThrow();
            expect(bare.soundManager.prepareOdysseyStinger).not.toHaveBeenCalled();
        } finally {
            clock.mockRestore();
        }
        expect(ODYSSEY_SEAM_STINGER_REST_MS).toBeGreaterThanOrEqual(1000);
    });

    it('every seam\'s stinger is one the sound manager knows', async () => {
        const { SoundManager } = await import('../../src/audio/sound-manager.js');
        const manager = Object.create(SoundManager.prototype);
        for (let k = 1; k <= 7; k += 1) {
            expect(manager.odysseyStingerTones(stingerOf(k), 1, () => {}), stingerOf(k)).toBe(true);
        }
    });
});
