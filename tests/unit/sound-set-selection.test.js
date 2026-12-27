import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { createSoundSets, SoundEffectPlayer } from '../../src/audio/sound-effects.js';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { SettingsManager } from '../../src/ui/settings.js';
import { GameState, hardDrop, spawnPiece } from '../../src/core/game.js';

afterEach(() => vi.unstubAllGlobals());

describe('sound profile selection before the first user gesture', () => {
    const sets = createSoundSets(vi.fn(), vi.fn(), vi.fn(), () => false);

    it('offers every implemented profile and restores each from settings', () => {
        const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
        const menu = html.match(/<select id="sfx-set"[^>]*>([\s\S]*?)<\/select>/)[1];
        const options = Array.from(menu.matchAll(/<option value="([^"]+)"/g), (match) => match[1]);
        expect(options.sort()).toEqual(Object.keys(sets).sort());
        const settings = new SettingsManager();
        try {
            for (const soundSet of options) {
                settings.update({ soundSet }, false);
                expect(settings.get().soundSet).toBe(soundSet);
                expect(typeof sets[soundSet].drop).toBe('function');
            }
        } finally {
            settings.dispose();
        }
    });

    it.each(['BloodMoon', 'constructor', '__proto__', null, ['Zen'], {}])(
        'repairs missing or inherited profile %j before audio starts',
        (value) => {
            let stored = JSON.stringify({ soundSet: value, sfxVolume: 0 });
            vi.stubGlobal('localStorage', {
                getItem: () => stored,
                setItem: (_, text) => { stored = text; },
            });
            const settings = new SettingsManager();
            try {
                expect(settings.load().soundSet).toBe('Zen');
                expect(JSON.parse(stored).soundSet).toBe('Zen');
                settings.update({ soundSet: 'Retro' }, false);
                settings.update({ soundSet: value }, false);
                expect(settings.get().soundSet).toBe('Zen');
                const manager = Object.create(SoundManager.prototype);
                manager.setSoundSet(value);
                expect(manager.soundSet).toBe('Zen');
                const player = new SoundEffectPlayer(sets, value);
                expect(player.soundSet).toBe('Zen');
                player.setSoundSet(value);
                expect(player.soundSet).toBe('Zen');
            } finally {
                settings.dispose();
            }
        },
    );

    it('still locks once and awards points once with a retired set and muted sound', () => {
        const player = new SoundEffectPlayer(sets, 'BloodMoon');
        const game = new GameState();
        game.nextPieces = ['T', 'I', 'L'];
        spawnPiece(game, vi.fn(), vi.fn());
        const onPieceLock = vi.fn();
        const drop = () => hardDrop(game, () => player.playDrop(), { onPieceLock }, { fixedTick: true });
        expect(drop()).toBe(true);
        expect(drop()).toBe(false);
        expect(onPieceLock).toHaveBeenCalledTimes(1);
        expect(game.score).toBe(50);
    });
});
