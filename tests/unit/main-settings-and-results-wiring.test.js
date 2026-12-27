/**
 * Behaviour that lives in src/main.js, which has no importable surface: these run its statements
 * and method bodies, as written there, against small stand-ins.
 *
 * The saved sound set was never applied at launch, so the sound set menu showed one set while the
 * game played Zen. Pausing in the moment between a top-out and the results sheet left the sheet
 * under Settings, and closing Settings hid it: a dead board with no way out.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const main = readFileSync('src/main.js', 'utf8');

/** The body of the brace block that opens at `from`. */
function block(from) {
    const open = main.indexOf('{', from);
    let depth = 0;
    for (let at = open; at < main.length; at += 1) {
        if (main[at] === '{') depth += 1;
        if (main[at] === '}') depth -= 1;
        if (depth === 0) return main.slice(open + 1, at);
    }
    throw new Error('unbalanced block');
}

function method(name) {
    const at = main.indexOf(`\n    ${name}() {`);
    expect(at).toBeGreaterThan(-1);
    // eslint-disable-next-line no-new-func -- runs the method as src/main.js has it
    return new Function(block(at));
}

describe('intro audio before the renderer finishes', () => {
    it.each([0, 0.2, 1])('restores music and effect gain before play at volume %s', (volume) => {
        const start = main.indexOf('await revealStartupShell();') + 'await revealStartupShell();'.length;
        const end = main.indexOf("updateStartupShellStatus('Loading game systems')", start);
        expect(end).toBeGreaterThan(start);
        const heard = [];
        const levels = {};
        const scope = {
            SettingsManager: class {
                load() { return { musicVolume: volume, sfxVolume: volume / 2 }; }
            },
            sharedSoundManager: {
                setMusicVolume(value) { levels.music = value; },
                setSFXVolume(value) { levels.sfx = value; },
            },
            ensureIntroMusicIsPlaying: async () => { heard.push({ ...levels }); },
            shouldDeferStartupAudio: () => false,
            shouldDeferInitialThemeLoad: () => false,
            isPackagedWindowsSafeMode: () => false,
            updateStartupShellStatus: vi.fn(),
        };
        // eslint-disable-next-line no-new-func -- exercise the actual bootstrap order with a silent player
        const intro = new Function(...Object.keys(scope), main.slice(start, end));
        intro(...Object.values(scope));
        expect(heard).toEqual([{ music: volume, sfx: volume / 2 }]);
    });
});

describe('the saved sound set', () => {
    it('is applied at launch, with the volumes', () => {
        const sync = block(main.indexOf('// Sync volume settings immediately after creation/loading'));
        expect(sync).toContain('setMusicVolume(currentSettings.musicVolume)');
        expect(sync).toContain('setSoundSet(currentSettings.soundSet)');
    });

    it('goes through the manager when it changes, which works before audio has started', () => {
        const at = main.indexOf('if (changes.soundSet) {');
        expect(at).toBeGreaterThan(-1);
        expect(block(at)).toContain('this.soundManager.setSoundSet(settings.soundSet)');
        expect(block(at)).not.toContain('sfxPlayer');
    });

    function themeLinkHandler() {
        const at = main.indexOf('onThemeLinkedSfxChange: (enabled) => {');
        expect(at).toBeGreaterThan(-1);
        // eslint-disable-next-line no-new-func -- runs the handler as src/main.js has it
        return new Function('enabled', 'THEME_SFX_MAP', block(at));
    }

    const app = (activeThemeName) => ({
        themeManager: { activeThemeName },
        settingsManager: { get: () => ({ soundSet: 'Retro' }) },
        soundManager: { setSoundSet: vi.fn() },
    });

    it('takes over from the theme\'s set when Theme-linked SFX is turned off', () => {
        const stub = app('forest');

        themeLinkHandler().call(stub, false, { forest: 'Nebula' });

        expect(stub.soundManager.setSoundSet).toHaveBeenCalledWith('Retro');
    });

    it('gives way to the theme\'s set when Theme-linked SFX is turned on', () => {
        const stub = app('forest');

        themeLinkHandler().call(stub, true, { forest: 'Nebula' });

        expect(stub.soundManager.setSoundSet).toHaveBeenCalledWith('Nebula');
    });

    it('waits for a theme when there is none to link to', () => {
        const stub = app(null);

        themeLinkHandler().call(stub, true, {});

        expect(stub.soundManager.setSoundSet).not.toHaveBeenCalled();
    });
});

describe('the results sheet and Settings', () => {
    const openSettingsMenu = method('openSettingsMenu');
    const resumeGame = method('resumeGame');

    function stoppedRun() {
        const visible = new Set();
        const mode = { isRunning: false, isPaused: false, getModeId: () => 'single' };
        return {
            visible,
            app: {
                // The app's own state: the run's state, which is over, belongs to the mode.
                gameState: { isGameOver: false, isPaused: false },
                gameplayInputQueue: [],
                inputController: { clearTimers() {} },
                gamepadController: { clearAllDasTimers() {} },
                gameModeManager: { getCurrentMode: () => mode },
                serenityHub: null,
                modalManager: {
                    show: (name) => visible.add(name),
                    hide: (name) => visible.delete(name),
                    isVisible: (name) => visible.has(name),
                    hideAll: () => visible.clear(),
                },
            },
        };
    }

    it('keeps the sheet when Settings, opened just before it arrived, closes over it', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const { app, visible } = stoppedRun();

        openSettingsMenu.call(app); // Escape in the moment after the top-out
        visible.add('gameOver'); // the sheet arrives under Settings
        visible.delete('settings'); // the player closes Settings
        resumeGame.call(app);

        expect(visible.has('gameOver')).toBe(true);
        expect(app.gameState.isPaused).toBe(false);
        vi.restoreAllMocks();
    });

    it('still clears the screen when there is no sheet to keep', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const { app, visible } = stoppedRun();

        openSettingsMenu.call(app);
        visible.add('leftover');
        visible.delete('settings');
        resumeGame.call(app);

        expect(visible.size).toBe(0);
        vi.restoreAllMocks();
    });
});
