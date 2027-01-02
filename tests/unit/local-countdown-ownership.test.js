import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { LocalMultiplayerMode } from '../../src/core/game-modes/LocalMultiplayerMode.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));

describe('Local multiplayer countdown ownership', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function createCountdown() {
        vi.useFakeTimers();
        const container = { style: {}, isConnected: true };
        const frames = new Map();
        let nextFrame = 0;
        vi.stubGlobal('document', { getElementById: (id) => (id === 'multiplayer-container' ? container : null) });
        vi.stubGlobal('requestAnimationFrame', (callback) => {
            const id = nextFrame++;
            frames.set(id, callback);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
        const mode = new LocalMultiplayerMode({});
        mode._deactivatePhaserMultiplayerUI = vi.fn();
        mode._hideMultiplayerBoardsForCountdown();
        mode._revealMultiplayerBoardsForCountdown();
        return { mode, frames, style: container.style };
    }

    it('does not reveal a replacement countdown from a previously queued frame', () => {
        const { mode, frames, style } = createCountdown();
        const firstFrame = frames.get(0);
        mode._hideMultiplayerBoardsForCountdown();
        firstFrame();
        vi.runAllTimers();
        expect(style).toEqual({ opacity: '0', transition: 'none' });
        expect(frames.size).toBe(0);
    });

    it('keeps the full fade on a replacement and releases its transition on schedule', () => {
        const { mode, frames, style } = createCountdown();
        frames.get(0)();
        vi.advanceTimersByTime(200);
        mode._hideMultiplayerBoardsForCountdown();
        mode._revealMultiplayerBoardsForCountdown({ fadeMs: 400 });
        expect(style.opacity).toBe('0');
        frames.get(1)();
        vi.advanceTimersByTime(459);
        expect(style).toEqual({ opacity: '1', transition: 'opacity 400ms ease-out' });
        vi.advanceTimersByTime(1);
        expect(style.transition).toBe('');
    });

    it.each(['onStop', 'onDeactivate'])('cleans up before %s yields and respects other styles', async (exit) => {
        const { mode, frames, style } = createCountdown();
        style.transition = 'transform 1s';
        const closing = mode[exit]();
        expect(frames.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        await closing;
        expect(style.transition).toBe('transform 1s');
    });

    it('still cancels a throttled frame after the fade timeout has elapsed', async () => {
        const { mode, frames, style } = createCountdown();
        vi.advanceTimersByTime(320);
        expect(style.transition).toBe('');
        await mode.onStop();
        expect(frames.size).toBe(0);
        expect(style.opacity).toBe('0');
    });

    it('shows the current match when the frame arrives after its timeout', () => {
        const { frames, style } = createCountdown();
        vi.advanceTimersByTime(320);
        frames.get(0)();
        expect(style).toEqual({ opacity: '1', transition: '' });
    });
});
