import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    canNavigateOdysseyMap, createOdysseyMapPadControls, installOdysseyMapInput, moveOdysseyMapSelection,
    playOdysseyMapSelection, stepOdysseyMapSelection,
} from '../../src/ui/odyssey/odyssey-map-input.js';

const CHAPTER_STARTS = [1, 6, 11, 19, 27, 35, 49, 57];
const journey = (selectedLevelId, currentLevel = 4) => ({
    selectedLevelId, currentLevel, totalLevels: 60, chapterStarts: CHAPTER_STARTS,
});

function createMode(overrides = {}) {
    return {
        isActive: true,
        isInBoardView: true,
        isEnteringLevel: false,
        levelCompleting: false,
        selectedLevelId: null,
        odysseyState: { currentLevel: 4, isLevelUnlocked: (id) => id <= 4 },
        levelRegistry: {
            getTotalLevels: () => 60,
            getChapter: (id) => ({ levelRange: [CHAPTER_STARTS[id - 1]] }),
            getAllChapters: () => CHAPTER_STARTS.map((start) => ({ levelRange: [start, start] })),
        },
        boardController: { selectLevel: vi.fn() },
        launchOdysseyLevel: vi.fn().mockResolvedValue(true),
        _isOdysseyNavigatorOpen: () => false,
        deps: {},
        ...overrides,
    };
}

describe('Odyssey map travel by keys and pad', () => {
    beforeEach(() => {
        vi.stubGlobal('document', {
            hidden: false,
            hasFocus: () => true,
            getElementById: () => null,
            querySelector: () => null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('steps orb by orb and chapter by chapter from the selection, or from the orb that waits', () => {
        expect(stepOdysseyMapSelection(journey(null), 'next')).toBe(5);
        expect(stepOdysseyMapSelection(journey(7), 'previous')).toBe(6);
        expect(stepOdysseyMapSelection(journey(1), 'previous')).toBe(1);
        expect(stepOdysseyMapSelection(journey(60), 'next')).toBe(60);
        expect(stepOdysseyMapSelection(journey(7), 'next-chapter')).toBe(11);
        expect(stepOdysseyMapSelection(journey(58), 'next-chapter')).toBe(60);
        expect(stepOdysseyMapSelection(journey(7), 'previous-chapter')).toBe(6);
        expect(stepOdysseyMapSelection(journey(6), 'previous-chapter')).toBe(1);
        expect(stepOdysseyMapSelection(journey(40), 'first')).toBe(1);
        expect(stepOdysseyMapSelection(journey(40), 'current')).toBe(4);
        expect(stepOdysseyMapSelection(journey(9), 'sideways')).toBe(9);
    });

    it('answers only while the map itself is on screen', () => {
        expect(canNavigateOdysseyMap(createMode())).toBe(true);
        expect(canNavigateOdysseyMap(createMode({ isInBoardView: false }))).toBe(false);
        expect(canNavigateOdysseyMap(createMode({ isEnteringLevel: true }))).toBe(false);
        expect(canNavigateOdysseyMap(createMode({ _chapterFlowActive: true, _journeyFlowOperation: {} }))).toBe(false);
        expect(canNavigateOdysseyMap(createMode({ _isOdysseyNavigatorOpen: () => true }))).toBe(false);
        expect(canNavigateOdysseyMap(createMode({ _firstArrival: {} }))).toBe(false);
        expect(canNavigateOdysseyMap(createMode(), {
            getElementById: (id) => (id === 'odyssey-flow-overlay' ? {} : null),
        })).toBe(false);
        expect(canNavigateOdysseyMap(null)).toBe(false);
    });

    it('travels the board to the stepped orb and plays only an open selection', () => {
        const mode = createMode();
        expect(moveOdysseyMapSelection(mode, 'next')).toBe(5);
        expect(mode.boardController.selectLevel).toHaveBeenCalledWith(5);
        mode.selectedLevelId = 5;
        expect(playOdysseyMapSelection(mode)).toBe(false);
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        mode.selectedLevelId = 3;
        expect(playOdysseyMapSelection(mode)).toBe(true);
        expect(mode.launchOdysseyLevel).toHaveBeenCalledWith(3, { source: 'map-input' });
        mode.isEnteringLevel = true;
        expect(moveOdysseyMapSelection(mode, 'next')).toBeNull();
    });

    it('lands on the opening flight\'s orb when a step cuts the flight short', () => {
        // A saved journey opens with a flight from orb 1 to the player's orb (odyssey-opening-sweep.js).
        // A step forward used to be counted from that orb and landed on the locked one beside it.
        for (const move of ['next', 'previous', 'next-chapter', 'previous-chapter']) {
            const mode = createMode({ _openingFlightTo: 4 });
            expect(moveOdysseyMapSelection(mode, move)).toBe(4);
            expect(mode.boardController.selectLevel).toHaveBeenCalledWith(4);
            // The flight is over: the next step is an ordinary one.
            expect(mode._openingFlightTo).toBeNull();
            mode.selectedLevelId = 4;
            expect(moveOdysseyMapSelection(mode, 'previous')).toBe(3);
        }
        // A place asked for by name is where the map goes, flight or not.
        const mode = createMode({ _openingFlightTo: 4 });
        expect(moveOdysseyMapSelection(mode, 'first')).toBe(1);
        expect(moveOdysseyMapSelection(mode, 'chapter', 3)).toBe(CHAPTER_STARTS[2]);
    });

    it('steps on from the orb the map is headed to, before its focus has settled', () => {
        // Audit 2026-10-18: the mode hears of a selection only when its ~0.8 s focus ends, so
        // held or quick keys stepped again from the same orb and moved one orb in all.
        const board = { selectedLevelId: null };
        board.selectLevel = vi.fn((id) => { board.selectedLevelId = id; });
        const mode = createMode({ selectedLevelId: 2, boardController: board });
        expect(moveOdysseyMapSelection(mode, 'next')).toBe(3);
        expect(moveOdysseyMapSelection(mode, 'next')).toBe(4);
        expect(moveOdysseyMapSelection(mode, 'previous')).toBe(3);
        expect(mode.selectedLevelId).toBe(2); // the focus has not landed yet
        expect(playOdysseyMapSelection(mode)).toBe(true);
        expect(mode.launchOdysseyLevel).toHaveBeenCalledWith(3, { source: 'map-input' });
    });

    it('visits the start of every chapter and returns to the saved orb without playing', () => {
        const mode = createMode({ selectedLevelId: 59 });
        const dispose = installOdysseyMapInput(mode);
        const onClick = document.addEventListener.mock.calls.find(([type]) => type === 'click')[1];
        const press = (chapter, detail = 1) => {
            const button = { dataset: { odyChapter: String(chapter) }, blur: vi.fn() };
            const selector = chapter ? '.odyssey-map-stop' : '#odyssey-map-current';
            onClick({
                target: { closest: (query) => (query.includes(selector) ? button : null) },
                preventDefault: vi.fn(),
                detail,
            });
            return button;
        };
        CHAPTER_STARTS.forEach((_, i) => press(i + 1));
        expect(press(null).blur).toHaveBeenCalledOnce();
        mode.odysseyState.currentLevel = 5;
        expect(press(null, 0).blur).not.toHaveBeenCalled();
        press(9);
        mode._isOdysseyNavigatorOpen = () => true;
        press(2);
        press(null);
        mode._isOdysseyNavigatorOpen = () => false;
        dispose();
        press(null);
        expect(mode.boardController.selectLevel.mock.calls.flat()).toEqual([...CHAPTER_STARTS, 4, 5]);
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
    });

    it('keeps the previous Play action inert until the last of two overlapping trips finishes', async () => {
        const panel = { inert: false };
        const button = { setAttribute: vi.fn(), removeAttribute: vi.fn() };
        document.getElementById = (id) => {
            if (id === 'odyssey-level-panel') return panel;
            return id === 'odyssey-map-current' ? button : null;
        };
        const travelToLevel = vi.fn();
        const stops = [];
        travelToLevel.mockImplementation(() => new Promise((resolve) => { stops.push(resolve); }));
        const mode = createMode({ boardController: { travelToLevel } });
        moveOdysseyMapSelection(mode, 'chapter', 7);
        moveOdysseyMapSelection(mode, 'current');
        expect(travelToLevel.mock.calls).toEqual([[49], [4]]);
        expect(button.setAttribute).toHaveBeenCalledWith('aria-busy', 'true');
        stops[0](false);
        await Promise.resolve();
        expect(panel.inert).toBe(true);
        stops[1](true);
        await Promise.resolve();
        expect(panel.inert).toBe(false);
        expect(button.removeAttribute).toHaveBeenCalledWith('aria-busy');
    });

    it('owns arrows, Home, End and Enter on the document while leaving focused controls theirs', () => {
        const mode = createMode({ selectedLevelId: 2 });
        const dispose = installOdysseyMapInput(mode);
        const onKeyDown = document.addEventListener.mock.calls[0][1];
        const press = (key, init = {}) => {
            const event = { key, preventDefault: vi.fn(), ...init };
            onKeyDown(event);
            return event;
        };
        expect(press('ArrowRight').preventDefault).toHaveBeenCalled();
        expect(mode.boardController.selectLevel).toHaveBeenLastCalledWith(3);
        expect(press('ArrowUp').preventDefault).toHaveBeenCalled();
        expect(mode.boardController.selectLevel).toHaveBeenLastCalledWith(6);
        expect(press('End').preventDefault).toHaveBeenCalled();
        expect(mode.boardController.selectLevel).toHaveBeenLastCalledWith(4);
        expect(press('Enter').preventDefault).toHaveBeenCalled();
        expect(mode.launchOdysseyLevel).toHaveBeenCalledWith(2, { source: 'map-input' });
        const onButton = press('Enter', {
            target: { closest: (selector) => (selector.includes('button') ? {} : null) },
        });
        expect(onButton.preventDefault).not.toHaveBeenCalled();
        expect(press('ArrowLeft', { target: { closest: (selector) => (selector.includes('input') ? {} : null) } })
            .preventDefault).not.toHaveBeenCalled();
        expect(press('x').preventDefault).not.toHaveBeenCalled();
        dispose();
        expect(document.removeEventListener).toHaveBeenCalledWith('keydown', onKeyDown, true);
    });

    it('steps on a fresh D-pad press, repeats while held, and plays on a fresh A', () => {
        let time = 0;
        const controller = {
            isAxisNegative: (gamepad, axis) => gamepad.axes[axis] < -0.25,
            isAxisPositive: (gamepad, axis) => gamepad.axes[axis] > 0.25,
        };
        const onMove = vi.fn();
        const onPlay = vi.fn();
        const controls = createOdysseyMapPadControls(controller, {
            isActive: () => true, onMove, onPlay, now: () => time,
        });
        const pad = (pressed = [], axes = [0, 0]) => ({
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })), axes,
        });
        controls.process(pad([15]), 0);
        expect(onMove).toHaveBeenCalledExactlyOnceWith('next');
        time = 300;
        controls.process(pad([15]), 0);
        expect(onMove).toHaveBeenCalledOnce();
        time = 430;
        controls.process(pad([15]), 0);
        expect(onMove).toHaveBeenCalledTimes(2);
        time = 500;
        controls.process(pad([15]), 0);
        expect(onMove).toHaveBeenCalledTimes(2);
        time = 620;
        controls.process(pad([15]), 0);
        expect(onMove).toHaveBeenCalledTimes(3);
        controls.process(pad([], [0, 0.9]), 0);
        expect(onMove).toHaveBeenLastCalledWith('previous-chapter');
        controls.process(pad([]), 0);
        controls.process(pad([0]), 0);
        expect(onPlay).toHaveBeenCalledOnce();
        controls.process(pad([0]), 0);
        expect(onPlay).toHaveBeenCalledOnce();
        expect(controls.process(pad([0]), 1)).toBe(false);
    });

    it('returns to the current orb on a fresh X press only', () => {
        const onMove = vi.fn();
        const controls = createOdysseyMapPadControls({
            isAxisNegative: () => false, isAxisPositive: () => false,
        }, { isActive: () => true, onPlay: vi.fn(), onMove });
        const press = (pressed) => controls.process({ buttons: { 2: { pressed } } }, 0);
        press(true);
        press(false);
        press(true);
        press(true);
        controls.reset();
        press(true);
        expect(onMove).toHaveBeenCalledExactlyOnceWith('current');
    });

    it('opens the charm guide on a fresh Y, never on one held from before', () => {
        const controller = { isAxisNegative: () => false, isAxisPositive: () => false };
        const onCharms = vi.fn();
        const controls = createOdysseyMapPadControls(controller, {
            isActive: () => true, onMove: vi.fn(), onPlay: vi.fn(), onCharms, now: () => 0,
        });
        const pad = (pressed = []) => ({
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })), axes: [0, 0],
        });
        controls.process(pad([3]), 0);
        expect(onCharms).not.toHaveBeenCalled();
        controls.process(pad([]), 0);
        controls.process(pad([3]), 0);
        controls.process(pad([3]), 0);
        expect(onCharms).toHaveBeenCalledOnce();
        controls.process(pad([]), 0);
        controls.process(pad([3]), 0);
        expect(onCharms).toHaveBeenCalledTimes(2);
    });

    it('opens the charm guide from the header chip, and closes it with the map input', () => {
        const charmGuide = { open: vi.fn(() => true), close: vi.fn(() => true) };
        let padCallbacks = null;
        const gamepadController = {
            setOdysseyMapControls: (callbacks) => {
                padCallbacks = callbacks;
                return { dispose: vi.fn() };
            },
        };
        const dispose = installOdysseyMapInput(createMode({ deps: { gamepadController } }), { charmGuide });
        const onClick = document.addEventListener.mock.calls.find(([type]) => type === 'click')[1];
        const click = (onChip) => {
            const event = {
                preventDefault: vi.fn(),
                target: { closest: (selector) => (onChip && selector.includes('header-charms') ? {} : null) },
            };
            onClick(event);
            return event;
        };
        expect(click(false).preventDefault).not.toHaveBeenCalled();
        expect(charmGuide.open).not.toHaveBeenCalled();
        expect(click(true).preventDefault).toHaveBeenCalled();
        expect(charmGuide.open).toHaveBeenCalledOnce();
        padCallbacks.onCharms();
        expect(charmGuide.open).toHaveBeenCalledTimes(2);
        dispose();
        expect(charmGuide.close).toHaveBeenCalledOnce();
        expect(document.removeEventListener).toHaveBeenCalledWith('click', onClick);
        click(true);
        expect(charmGuide.open).toHaveBeenCalledTimes(2);
    });
});

describe('Odyssey map input and the orb card', () => {
    /** The card as the view module reads it: its state on the panel, its parts by id. */
    function createCard({ levelId = '7', view = 'compact', dismissed = false } = {}) {
        const classes = new Set();
        const part = () => ({
            hidden: false, scrollTop: 0, textContent: '', setAttribute: vi.fn(), focus: vi.fn(), contains: () => false,
        });
        const parts = {
            'level-panel-summary': part(),
            'level-panel-story': part(),
            'level-panel-fold': part(),
            'level-panel-fold-label': part(),
            'level-panel-play-btn': part(),
        };
        const panel = {
            inert: false,
            dataset: { levelId, view, ...(dismissed ? { dismissed: levelId } : {}) },
            classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name) },
            contains: () => false,
            querySelector: (selector) => {
                const id = selector.replace(/^#/, '').replace(/:not\(\[hidden\]\)$/, '');
                return parts[id] || null;
            },
        };
        return { panel, parts };
    }

    function stubDocument(card = null) {
        const doc = {
            hidden: false,
            hasFocus: () => true,
            activeElement: null,
            getElementById: (id) => {
                if (card && id === 'odyssey-level-panel') return card.panel;
                return card?.parts[id] || null;
            },
            querySelector: () => null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        };
        vi.stubGlobal('document', doc);
        return doc;
    }
    afterEach(() => vi.unstubAllGlobals());

    it('takes a locked orb’s card back to the orb that waits, and never launches', async () => {
        const card = createCard({ levelId: '9' });
        stubDocument(card);
        let arrive;
        const travelToLevel = vi.fn(() => new Promise((resolve) => { arrive = resolve; }));
        const mode = createMode({ selectedLevelId: 9, boardController: { travelToLevel } });
        const dispose = installOdysseyMapInput(mode);
        const onClick = document.addEventListener.mock.calls.find(([type]) => type === 'click')[1];
        const press = (detail) => {
            const event = {
                detail,
                preventDefault: vi.fn(),
                target: { closest: (selector) => (selector === '#level-panel-travel-btn' ? {} : null) },
            };
            onClick(event);
            return event;
        };
        // A key's press (detail 0): the same travel as End, and the card that arrives is focused.
        expect(press(0).preventDefault).toHaveBeenCalled();
        expect(travelToLevel).toHaveBeenCalledExactlyOnceWith(4);
        expect(card.panel.inert).toBe(true);
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        arrive(true);
        await Promise.resolve();
        await Promise.resolve();
        expect(card.panel.inert).toBe(false);
        expect(card.parts['level-panel-play-btn'].focus).toHaveBeenCalledOnce();
        // A pointer's click travels the same way and leaves the focus alone.
        press(1);
        arrive(true);
        await Promise.resolve();
        await Promise.resolve();
        expect(travelToLevel).toHaveBeenCalledTimes(2);
        expect(card.parts['level-panel-play-btn'].focus).toHaveBeenCalledOnce();
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        dispose();
    });

    it('lets the keys that read Details scroll it, while left and right still step the map', () => {
        stubDocument();
        const mode = createMode({ selectedLevelId: 2 });
        const dispose = installOdysseyMapInput(mode);
        const onKeyDown = document.addEventListener.mock.calls[0][1];
        const inStory = { closest: (selector) => (selector === '#level-panel-story' ? {} : null) };
        const press = (key, target) => {
            const event = { key, preventDefault: vi.fn(), target };
            onKeyDown(event);
            return event;
        };
        ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].forEach((key) => {
            expect(press(key, inStory).preventDefault, key).not.toHaveBeenCalled();
        });
        expect(mode.boardController.selectLevel).not.toHaveBeenCalled();
        expect(press('ArrowRight', inStory).preventDefault).toHaveBeenCalled();
        expect(mode.boardController.selectLevel).toHaveBeenLastCalledWith(3);
        // Anywhere else the same keys are the map's.
        expect(press('ArrowUp', { closest: () => null }).preventDefault).toHaveBeenCalled();
        expect(mode.boardController.selectLevel).toHaveBeenLastCalledWith(6);
        dispose();
    });

    it('brings back a card put away for the view before it plays the orb', () => {
        const card = createCard({ levelId: '2', dismissed: true });
        stubDocument(card);
        const mode = createMode({ selectedLevelId: 2 });
        expect(playOdysseyMapSelection(mode)).toBe(true);
        expect(card.panel.dataset.dismissed).toBeUndefined();
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        // The card is in view again: now the press plays.
        expect(playOdysseyMapSelection(mode)).toBe(true);
        expect(mode.launchOdysseyLevel).toHaveBeenCalledExactlyOnceWith(2, { source: 'map-input' });
    });

    it('treats a held Enter as one press on the map’s own surfaces', () => {
        stubDocument();
        const mode = createMode({ selectedLevelId: 2 });
        const dispose = installOdysseyMapInput(mode);
        const onKeyDown = document.addEventListener.mock.calls[0][1];
        /** A key on a button that sits inside the surface `inside` names (null: none of the map's). */
        const press = (init, inside) => {
            const button = { closest: (selector) => (inside && selector.includes(inside) ? {} : null) };
            const event = {
                key: 'Enter',
                preventDefault: vi.fn(),
                stopImmediatePropagation: vi.fn(),
                target: { closest: (selector) => (selector.includes('button') ? button : null) },
                ...init,
            };
            onKeyDown(event);
            return event;
        };
        // The repeats of a held Enter never reach a button the focus has moved to: the card's
        // Play, the navigator's orb, the Chapters button, the pause plate's rows.
        ['#odyssey-board-overlay', '#odyssey-navigator-btn', '#odyssey-level-select', '#odyssey-charm-guide', '#pause-plate']
            .forEach((surface) => {
                const held = press({ repeat: true }, surface);
                expect(held.preventDefault, surface).toHaveBeenCalledOnce();
                expect(held.stopImmediatePropagation, surface).toHaveBeenCalledOnce();
            });
        // The press itself is the control's own, as before.
        const first = press({ repeat: false }, '#odyssey-board-overlay');
        expect(first.preventDefault).not.toHaveBeenCalled();
        expect(first.stopImmediatePropagation).not.toHaveBeenCalled();
        // Elsewhere (Settings' own sheet, a text field) the key is left alone, and so is Space,
        // which a button answers on release.
        expect(press({ repeat: true }, null).preventDefault).not.toHaveBeenCalled();
        expect(press({ repeat: true, key: ' ' }, '#odyssey-board-overlay').preventDefault).not.toHaveBeenCalled();
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        // Disposed with the mode: the guard goes with it.
        dispose();
        expect(press({ repeat: true }, '#pause-plate').preventDefault).not.toHaveBeenCalled();
    });

    it('ignores a controller press held from before the map had the pad', () => {
        stubDocument();
        // The controller counts its polls; the map is polled only while it owns the pad.
        const controller = { pollCount: 0, isAxisNegative: () => false, isAxisPositive: () => false };
        const calls = [];
        let time = 0;
        const controls = createOdysseyMapPadControls(controller, {
            isActive: () => true,
            onMove: (move) => calls.push(move),
            onPlay: () => calls.push('play'),
            onCharms: () => calls.push('charms'),
            onDetails: () => calls.push('details'),
            now: () => time,
        });
        const pad = (pressed = []) => ({
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })), axes: [0, 0],
        });
        const poll = (pressed) => { controller.pollCount += 1; time += 16; controls.process(pad(pressed), 0); };
        const sheetOwnsThePad = (polls) => { controller.pollCount += polls; time += polls * 16; };

        poll([]);
        poll([1]);
        expect(calls).toEqual(['details']);
        poll([]);
        // B closes a sheet and is still down when the map is polled again: not the map's press.
        sheetOwnsThePad(30);
        poll([1]);
        poll([1]);
        expect(calls).toEqual(['details']);
        poll([]);
        poll([1]);
        expect(calls).toEqual(['details', 'details']);

        // The A that chose "Show on the map" must not play the orb; X and Y wait the same way.
        poll([]);
        sheetOwnsThePad(12);
        poll([0, 2, 3]);
        poll([0, 2, 3]);
        expect(calls).toEqual(['details', 'details']);
        poll([]);
        poll([0]);
        expect(calls).toEqual(['details', 'details', 'play']);

        // A direction held through the handover counts as held: no step at once, then the repeat.
        poll([]);
        sheetOwnsThePad(12);
        poll([15]);
        expect(calls).toHaveLength(3);
        for (let i = 0; i < 30; i += 1) poll([15]); // 480 ms on
        expect(calls.slice(3)).toEqual(['next']);
        // Let go and pressed again, it steps at once.
        poll([]);
        poll([15]);
        expect(calls.slice(3)).toEqual(['next', 'next']);
    });

    it('opens and closes Details on a fresh B, and brings a put-away card back with it', () => {
        const card = createCard();
        stubDocument(card);
        const controller = { isAxisNegative: () => false, isAxisPositive: () => false };
        const onDetails = vi.fn();
        const controls = createOdysseyMapPadControls(controller, {
            isActive: () => true, onMove: vi.fn(), onPlay: vi.fn(), onDetails, now: () => 0,
        });
        const pad = (pressed = []) => ({
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })), axes: [0, 0],
        });
        controls.process(pad([1]), 0);
        expect(onDetails).not.toHaveBeenCalled(); // held from before the map had the pad
        controls.process(pad([]), 0);
        controls.process(pad([1]), 0);
        controls.process(pad([1]), 0);
        expect(onDetails).toHaveBeenCalledOnce();

        // What the map hands the pad: Details open, shut, and a card put away brought back compact.
        let padCallbacks = null;
        const gamepadController = { setOdysseyMapControls: (callbacks) => { padCallbacks = callbacks; return {}; } };
        const dispose = installOdysseyMapInput(createMode({ deps: { gamepadController } }));
        padCallbacks.onDetails();
        expect(card.panel.dataset.view).toBe('details');
        expect(card.parts['level-panel-story'].hidden).toBe(false);
        expect(card.parts['level-panel-summary'].hidden).toBe(true);
        expect(card.parts['level-panel-fold-label'].textContent).toBe('Less');
        padCallbacks.onDetails();
        expect(card.panel.dataset.view).toBe('compact');
        card.panel.dataset.dismissed = '7';
        padCallbacks.onDetails();
        expect(card.panel.dataset.dismissed).toBeUndefined();
        expect(card.panel.dataset.view).toBe('compact');
        dispose();
    });
});
