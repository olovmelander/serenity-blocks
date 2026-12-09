/* eslint-disable import/first */
/**
 * The look-around sky built ahead of play (InfinityAscent.prepareStage, and Odyssey's
 * prepareOdysseyTowerLook on the way in to a tall well).
 *
 * The sky owns a GPU device. Left to the director's start timer it was made 1.2 s into the first
 * tall orb of a session, and making it held the GPU process for 33 ms: one dropped frame in play
 * (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14). Odyssey now asks for it while the entry's gate
 * covers the screen. The sky also keeps the colours it is lent before it is built.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { looseNode, looseWindow } from './helpers/loose-dom.js';

const built = [];

vi.mock('../../src/ui/infinity/ascent/ascent-sky-stage.js', () => ({
    AscentSkyStage: class AscentSkyStage {
        constructor(options) {
            this.options = options;
            this.tints = null;
            this.disposed = false;
            this.draw = vi.fn();
            built.push(this);
        }

        init() { return Promise.resolve(true); }

        setTints(tints) { this.tints = tints; }

        dispose() { this.disposed = true; }

        getDiagnostics() { return { backend: 'fake' }; }
    },
}));

import { InfinityAscent } from '../../src/ui/infinity/ascent/infinity-ascent.js';
import { setExplorationSignal } from '../../src/core/exploration-signal.js';
import {
    prepareOdysseyTowerLook, startOdysseyTowerLook, usesOdysseyTowerLook,
} from '../../src/ui/odyssey/odyssey-tower-look.js';

const host = () => ({
    getBoardScene: () => null,
    getGameState: () => null,
    getMinimap: () => null,
    getBoardJuice: () => null,
    isRunning: () => true,
    settings: () => ({ graphicsQuality: 'Medium' }),
    soundManager: null,
    themeManager: null,
    gamepadController: null,
});

/** Let the director's dynamic import and its then() run. */
async function settle() {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => { setImmediate(resolve); });
}

/**
 * An Odyssey mode as the look reads it: a well of `rows` (plus the hidden four), twenty shown.
 * `camera: false` is the scene on the way in, before its create() has set the Infinity camera up.
 */
function odysseyMode({
    rows = 24, duel = null, isInfinityMode = true, camera = true,
} = {}) {
    const session = {
        gameState: { isInfinityMode, board: Array.from({ length: rows + 4 }, () => []) },
        duel,
    };
    const mode = {
        deps: {},
        boardScene: {
            boardConfig: { rows: 20 },
            cameraSettings: camera ? { visibleRows: 20, currentTopRow: rows - 16 } : null,
        },
        gameState: session.gameState,
        _activeLevelSession: session,
        _towerLook: null,
        _isLevelSessionActive: () => true,
    };
    return { mode, session };
}

describe('the look-around sky, built ahead of play', () => {
    beforeEach(() => {
        built.length = 0;
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const documentNode = looseNode('document');
        documentNode.querySelector = () => null;
        documentNode.createElement = (tag) => looseNode(tag);
        vi.stubGlobal('document', documentNode);
        vi.stubGlobal('window', looseWindow({ settings: { keyBindings: {} } }));
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        setExplorationSignal(null);
    });

    it('builds the sky when asked ahead, before any session, and only once', async () => {
        const ascent = new InfinityAscent(host());
        ascent.prepareStage();
        await settle();
        expect(built).toHaveLength(1);
        expect(built[0].options).toEqual({ quality: 'Medium' });
        expect(ascent.stage).toBe(built[0]);

        // The session begins: its own timer finds the sky there.
        ascent.start();
        vi.advanceTimersByTime(1300);
        await settle();
        ascent.prepareStage();
        await settle();
        expect(built).toHaveLength(1);

        // It outlives the session (the next orb looks around under the same sky).
        ascent.stop();
        expect(built[0].disposed).toBe(false);
        ascent.dispose();
        expect(built[0].disposed).toBe(true);
    });

    it('still waits for its timer when nobody asks ahead, and builds nothing without a session', async () => {
        const ascent = new InfinityAscent(host());
        ascent._ensureStage();
        await settle();
        expect(built).toHaveLength(0);

        ascent.start();
        vi.advanceTimersByTime(1100);
        await settle();
        expect(built).toHaveLength(0);
        vi.advanceTimersByTime(200);
        await settle();
        expect(built).toHaveLength(1);
        ascent.dispose();
    });

    it('builds nothing when the director is gone before the sky arrives', async () => {
        const ascent = new InfinityAscent(host());
        ascent.prepareStage();
        ascent.dispose();
        await settle();
        expect(built).toHaveLength(0);
        expect(ascent.stage).toBeNull();
    });

    it('asks for the sky on the way in to a tall Odyssey well, never for a well that fits or a duel', async () => {
        // On the way in the scene has not set its camera up yet: the well's height decides.
        const tall = odysseyMode({ camera: false });
        expect(usesOdysseyTowerLook(tall.mode, tall.session)).toBe(false);
        expect(prepareOdysseyTowerLook(tall.mode, tall.session)).toBe(true);
        await settle();
        expect(built).toHaveLength(1);
        const director = tall.mode._towerLook;
        expect(director.running).toBe(false);

        // The run begins (the camera is there by then) under the same director and the same sky.
        tall.mode.boardScene.cameraSettings = { visibleRows: 20, currentTopRow: 8 };
        expect(startOdysseyTowerLook(tall.mode, tall.session)).toBe(true);
        expect(tall.mode._towerLook).toBe(director);
        vi.advanceTimersByTime(1300);
        await settle();
        expect(built).toHaveLength(1);
        director.dispose();

        const none = [
            odysseyMode({ rows: 16 }), odysseyMode({ rows: 16, camera: false }),
            odysseyMode({ duel: {} }), odysseyMode({ isInfinityMode: false, camera: false }),
        ];
        for (const { mode, session } of none) {
            expect(prepareOdysseyTowerLook(mode, session)).toBe(false);
            expect(mode._towerLook).toBeNull();
        }
        // A scene not made yet at all: twenty rows on screen is the rule.
        const sceneless = odysseyMode();
        sceneless.mode.boardScene = null;
        expect(prepareOdysseyTowerLook(sceneless.mode, sceneless.session)).toBe(true);
        sceneless.mode._towerLook.dispose();
        await settle();
        expect(built).toHaveLength(1);
    });
});

describe('the sky keeps the colours it is lent before it is built', () => {
    beforeEach(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const documentNode = looseNode('document');
        documentNode.querySelector = () => null;
        documentNode.createElement = (tag) => looseNode(tag);
        documentNode.body = looseNode('body');
        vi.stubGlobal('document', documentNode);
        vi.stubGlobal('window', looseWindow({}));
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('wears them once it is built (here on the CSS veil: no renderer starts in node)', async () => {
        const { AscentSkyStage } = await vi.importActual('../../src/ui/infinity/ascent/ascent-sky-stage.js');
        const stage = new AscentSkyStage({ quality: 'High' });
        stage.setTints({ glow: [201, 120, 40], night: [4, 5, 6], ground: [7, 8, 9] });
        expect(stage.container).toBeNull();

        expect(await stage.init()).toBe(true);
        expect(stage.backend).toBe('css');
        expect(stage.container.style['--ia-glow-rgb']).toBe('201, 120, 40');
        expect(stage.container.style['--ia-night-rgb']).toBe('4, 5, 6');
        expect(stage.container.style['--ia-ground-rgb']).toBe('7, 8, 9');
        stage.dispose();
    });
});
