import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { stillfallProgress } from '../../src/core/stillfall/stillfall-progress.js';
import { installStillfallHud, readSolvedStillfall } from '../../src/ui/stillfall/stillfall-hud.js';

const KEY = 'serenity.stillfall.solved';

afterEach(() => {
    stillfallProgress.restore([]);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function solveWhileBlocked() {
    const disk = new Map([[KEY, '["retired"]']]);
    vi.stubGlobal('localStorage', {
        getItem: (id) => disk.get(id) ?? null,
        setItem: vi.fn((id, value) => disk.set(id, value))
            .mockImplementationOnce(() => { throw new Error('quota'); }),
    });
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal('window', new EventTarget());
    const hud = installStillfallHud();
    hud.hide();
    stillfallProgress.restore(['retired']);
    vi.spyOn(hud, 'render').mockImplementation(() => {});
    vi.spyOn(hud.atlas, 'load').mockImplementation(() => {});
    stillfallProgress.markSolved('first-fall');
    hud.onState({
        active: true, outcome: 'solved', puzzle: { id: 'first-fall' }, bank: [],
    });
    expect(disk.get(KEY)).toBe('["retired"]');
    return { disk, hud };
}

describe('Stillfall solve recovery', () => {
    it('keeps unsaved solves visible in the menu and records without writing during reads', () => {
        const { hud } = solveWhileBlocked();
        const visible = readSolvedStillfall();
        expect(localStorage.setItem).toHaveBeenCalledOnce();
        hud.onState({ active: false });
        expect(visible).toEqual(['retired', 'first-fall']);
    });

    it.each(['puzzle', 'exit', 'hidden', 'pagehide'])('retries on %s without requiring another win', (route) => {
        const { disk, hud } = solveWhileBlocked();
        disk.set(KEY, '["other-device"]');
        if (route === 'puzzle') {
            hud.onState({
                active: true, outcome: 'open', puzzle: { id: 'second-wave' }, bank: [],
            });
        } else if (route === 'exit') hud.onState({ active: false });
        else if (route === 'hidden') {
            document.hidden = true;
            document.dispatchEvent(new Event('visibilitychange'));
        } else window.dispatchEvent(new Event('pagehide'));
        expect(JSON.parse(disk.get(KEY))).toEqual(['other-device', 'retired', 'first-fall']);
        expect(stillfallProgress.solvedIds()).toEqual(readSolvedStillfall());
        const read = vi.spyOn(localStorage, 'getItem');
        hud.onState({ active: false });
        window.dispatchEvent(new Event('pagehide'));
        expect(read).not.toHaveBeenCalled();
        expect(localStorage.setItem).toHaveBeenCalledTimes(2);
    });

    it('leaves unreadable data in place until the original can be restored', () => {
        const { disk, hud } = solveWhileBlocked();
        disk.set(KEY, '{broken');
        hud.onState({ active: false });
        expect(disk.get(KEY)).toBe('{broken');
        expect(readSolvedStillfall()).toContain('first-fall');
        disk.set(KEY, '["second-wave"]');
        window.dispatchEvent(new Event('pagehide'));
        expect(JSON.parse(disk.get(KEY))).toEqual(['second-wave', 'retired', 'first-fall']);
    });
});
