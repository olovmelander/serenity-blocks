import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { createJourneyFlowOverlay, DEPARTURE_MS } from '../../src/ui/odyssey/JourneyFlowOverlay.js';
import { getLevelById } from '../../src/core/odyssey/data/levels.js';
import { CHAPTER_CONFIGS } from '../../src/core/odyssey/data/chapters.js';
import { getOdysseyChapterLook, odysseyLookHex } from '../../src/core/odyssey/data/chapter-looks.js';

function eventTarget(properties = {}) {
    const listeners = new Map();
    return {
        ...properties,
        addEventListener(type, listener) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(listener);
        },
        removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
        dispatch(type, detail = {}) {
            const event = {
                target: this, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...detail,
            };
            listeners.get(type)?.forEach((listener) => listener(event));
            return event;
        },
        listenerCount() { return [...listeners.values()].reduce((sum, group) => sum + group.size, 0); },
    };
}

function createElement(tagName) {
    return eventTarget({
        tagName,
        children: [],
        dataset: {},
        style: { setProperty: vi.fn() },
        textContent: '',
        className: '',
        hidden: false,
        isConnected: true,
        appendChild(child) { this.children.push(child); return child; },
        remove() { this.isConnected = false; },
        focus(options) { document.activeElement = this; this.focusOptions = options; },
    });
}
function nodes(element) { return [element, ...element.children.flatMap(nodes)]; }
function action(modal, name) { return nodes(modal).find((node) => node.dataset.flowAction === name); }
function markup(modal) { return nodes(modal).map((node) => node.textContent).join(' '); }
function createOverlay(options = {}) {
    return createJourneyFlowOverlay({
        level: getLevelById(1), nextLevel: getLevelById(2), results: { stars: 2 }, ...options,
    });
}

describe('Odyssey journey flow overlay', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('document', eventTarget({
            createElement,
            activeElement: null,
            hidden: false,
            hasFocus: vi.fn(() => true),
        }));
        vi.stubGlobal('window', eventTarget());
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('briefly celebrates a familiar orb and advances once without another confirmation', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        expect(markup(modal)).toContain('Orb 1 · Complete');
        expect(markup(modal)).toContain(getLevelById(2).name);
        expect(nodes(modal).find((node) => node.role === 'img').ariaLabel).toBe('2 of 3 stars earned');
        // Nothing new to read: a brief beat, longer than the old 2.6 s so the stars can land.
        expect(modal.autoContinueMs).toBeGreaterThanOrEqual(3400);
        expect(modal.autoContinueMs).toBeLessThanOrEqual(6000);
        vi.advanceTimersByTime(modal.autoContinueMs - 1);
        expect(onChoose).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        action(modal, 'next').dispatch('click');
        action(modal, 'map').dispatch('click');
        expect(onChoose).toHaveBeenCalledOnce();
        modal.dispose();
    });

    it('gives each arrival a distinct horizon and retains the full heading and objective', () => {
        const artwork = new Set();
        for (const chapter of CHAPTER_CONFIGS) {
            const nextLevel = getLevelById([1, 6, 11, 19, 27, 35, 49, 57][chapter.id - 1]);
            const modal = createOverlay({
                variant: 'chapter', nextLevel, chapter, reducedMotion: true,
            });
            const find = (name) => nodes(modal).find((element) => element.className === `ody-flow__${name}`);
            expect(find('title').textContent).toBe(chapter.name);
            expect(find('horizon').ariaHidden).toBe('true');
            expect(find('horizon').innerHTML).toContain('<svg');
            artwork.add(find('horizon').innerHTML);
            expect(find('goal').textContent).toBeTruthy();
            expect(find('orb-label').textContent).toContain(nextLevel.name);
            modal.dispose();
        }
        expect(artwork.size).toBe(8);
    });

    it('briefs a chapter\'s first orb as it stands, the rule that raises the stakes first', () => {
        const rulesOf = (modal) => nodes(modal).filter((node) => node.className === 'ody-flow__changes')
            .filter((list) => !list.hidden).flatMap((list) => list.children.map((item) => item.textContent));
        // After a duel the ceremony says what changes from it; the arrival says the orb's own rules.
        const crossing = createOverlay({
            level: getLevelById(5), nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1], autoContinue: false,
        });
        expect(rulesOf(crossing)[0]).toMatch(/^Solo play resumes/);
        action(crossing, 'next').dispatch('click');
        crossing.beginTransit();
        crossing.showChapter();
        expect(rulesOf(crossing)).toEqual(['20-row well · 5 rows to dig through.']);
        crossing.dispose();
        // Opened out of order, with no orb before it, the arrival reads the same.
        const direct = createOverlay({ variant: 'chapter', nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1] });
        expect(rulesOf(direct)).toEqual(['20-row well · 5 rows to dig through.']);
        direct.dispose();
        // A time limit, reversed controls and a duel come before anything else an orb has to say.
        const first = (levelId) => {
            const modal = createOverlay({
                variant: 'chapter', nextLevel: getLevelById(levelId), chapter: CHAPTER_CONFIGS[getLevelById(levelId).chapter - 1],
            });
            const [rule] = rulesOf(modal);
            modal.dispose();
            return rule;
        };
        expect(first(15)).toBe('Reach the goal within 4:30.');
        expect(first(51)).toBe('Left and right controls are reversed.');
        expect(first(10)).toMatch(/^Clear two or more lines with one piece to send attack rows/);
        // An orb with nothing to add shows its goal and no list.
        expect(first(11)).toBeUndefined();
    });

    it('gives a first arrival\'s world a moment alone, and none with reduced motion', () => {
        const room = (options) => {
            const modal = createOverlay({
                variant: 'chapter', nextLevel: getLevelById(1), chapter: CHAPTER_CONFIGS[0], ...options,
            });
            const set = modal.style.setProperty.mock.calls.find(([name]) => name === '--ody-arrival-room');
            const { entrance } = modal.dataset;
            modal.dispose();
            return [entrance, set ? set[1] : null];
        };
        expect(room({ entrance: 'reveal' })).toEqual(['reveal', '1400ms']);
        expect(room({ entrance: 'reveal', reducedMotion: true })).toEqual(['reveal', null]);
        // Every other arrival follows a ride that has already shown the world.
        expect(room({})).toEqual(['direct', null]);
    });

    it('never auto-advances when the player has disabled it', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose, autoContinue: false });
        vi.advanceTimersByTime(100000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(action(modal, 'pause').hidden).toBe(true);
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('makes a first-time theme and song the hero, and lingers until they can be read', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            onChoose,
            nowPlaying: true,
            results: {
                stars: 2,
                themeUnlock: {
                    persisted: true, themeIds: ['cinder-drift'], totalOwned: 2, totalThemes: 69,
                },
            },
        });
        const reward = nodes(modal).find((node) => node.className.includes('ody-theme-reward--ceremony'));
        expect(nodes(modal).find((node) => node.className === 'ody-flow__achievement').textContent)
            .toBe(getLevelById(1).name);
        expect(markup(modal)).toContain('New theme unlocked');
        expect(markup(modal)).toContain('New song · Cinder Drift');
        expect(markup(modal)).toContain('Playing now');
        expect(markup(modal)).toContain('2 of 69 themes collected');
        expect(reward.dataset.celebrating).toBe('true');
        expect(nodes(reward).some((node) => node.tagName === 'button')).toBe(false);
        // A fresh reward is never cut off: its reading time sets the beat.
        expect(modal.autoContinueMs).toBeGreaterThanOrEqual(6500);
        expect(modal.autoContinueMs).toBeLessThanOrEqual(11500);
        vi.advanceTimersByTime(0);
        const eyebrow = nodes(modal).find((node) => node.className === 'ody-flow__eyebrow');
        expect(document.activeElement).toBe(eyebrow);
        modal.dispatch('focusin', { target: eyebrow });
        vi.advanceTimersByTime(2600);
        expect(onChoose).not.toHaveBeenCalled();
        vi.advanceTimersByTime(modal.autoContinueMs - 2601);
        expect(onChoose).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
        expect(document.listenerCount()).toBe(0);
        expect(window.listenerCount()).toBe(0);
    });

    it('settles a theme reveal on Pause and retires it before the chapter vista', () => {
        const modal = createOverlay({
            results: {
                themeUnlock: {
                    persisted: true, themeIds: ['cinder-drift'], totalOwned: 2, totalThemes: 69,
                },
            },
        });
        const reward = nodes(modal).find((node) => node.className.includes('ody-theme-reward'));
        action(modal, 'pause').dispatch('click');
        expect(reward.dataset.celebrating).toBe('false');
        modal.beginTransit();
        modal.showChapter();
        expect(reward.hidden).toBe(true);
        modal.dispose();
    });

    it('keeps save failure readable without adding a pause or blocking existing controls', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            onChoose,
            results: { themeUnlock: { persisted: false, failure: 'collection' } },
        });
        expect(markup(modal)).toContain('Your completed orb is saved');
        vi.advanceTimersByTime(0);
        expect(document.activeElement.className).toBe('ody-flow__eyebrow');
        expect(modal.autoContinueMs).toBeGreaterThanOrEqual(6500);
        vi.advanceTimersByTime(modal.autoContinueMs);
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.beginTransit();
        modal.showChapter();
        modal.dispose();
        expect(document.listenerCount()).toBe(0);
        expect(window.listenerCount()).toBe(0);
    });

    it('gives unlimited reading time when enlarged content pushes Pause below the viewport', () => {
        const onChoose = vi.fn();
        window.innerHeight = 600;
        const modal = createOverlay({ onChoose });
        action(modal, 'pause').getBoundingClientRect = () => ({ top: 650, bottom: 694 });
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(modal.dataset.autoRunning).toBe('false');
        expect(markup(modal)).toContain('Paused to give you time to read.');
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('keeps flowing while every control and the next orb are in view', () => {
        const onChoose = vi.fn();
        window.innerHeight = 667;
        const modal = createOverlay({ onChoose });
        ['next', 'pause', 'details', 'map'].forEach((name) => {
            action(modal, name).getBoundingClientRect = () => ({ top: 562, bottom: 606 });
        });
        nodes(modal).find((node) => node.className === 'ody-flow__preference')
            .getBoundingClientRect = () => ({ top: 614, bottom: 642 });
        vi.advanceTimersByTime(modal.autoContinueMs);
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    const part = (className) => (modal) => nodes(modal).find((node) => node.className === className);
    it.each([
        ['Map', (modal) => action(modal, 'map')],
        ['Results', (modal) => action(modal, 'details')],
        ['the auto-continue preference', part('ody-flow__preference')],
        ['the charm line', part('ody-flow__found')],
    ])('holds the countdown when %s falls below the fold', (label, find) => {
        const onChoose = vi.fn();
        window.innerHeight = 667;
        const modal = createOverlay({ onChoose, results: { stars: 2, charmsFound: ['tide'] } });
        // Pause and the next orb are in view; one other visible part is not.
        action(modal, 'pause').getBoundingClientRect = () => ({ top: 562, bottom: 606 });
        find(modal).getBoundingClientRect = () => ({ top: 650, bottom: 694 });
        vi.advanceTimersByTime(20000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(modal.dataset.autoRunning).toBe('false');
        expect(markup(modal)).toContain('Paused to give you time to read.');
        modal.dispose();
    });

    it('holds for reading when the reward itself is cut off', () => {
        const onChoose = vi.fn();
        window.innerHeight = 600;
        const modal = createOverlay({
            onChoose,
            results: {
                stars: 2,
                themeUnlock: {
                    persisted: true, themeIds: ['cinder-drift'], totalOwned: 2, totalThemes: 69,
                },
            },
        });
        const reward = nodes(modal).find((node) => node.className.includes('ody-theme-reward--ceremony'));
        reward.getBoundingClientRect = () => ({ top: 420, bottom: 690 });
        action(modal, 'pause').getBoundingClientRect = () => ({ top: 520, bottom: 564 });
        vi.advanceTimersByTime(12000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(markup(modal)).toContain('Paused to give you time to read.');
        modal.dispose();
    });

    it('holds an active countdown if a resize moves Pause out of view', () => {
        const onChoose = vi.fn();
        window.innerHeight = 800;
        const modal = createOverlay({ onChoose });
        action(modal, 'pause').getBoundingClientRect = () => ({ top: 650, bottom: 694 });
        vi.advanceTimersByTime(500);
        expect(modal.dataset.autoRunning).toBe('true');
        window.innerHeight = 400;
        window.dispatch('resize');
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(modal.dataset.autoRunning).toBe('false');
        modal.dispose();
    });

    it('keeps the next goal and changed rules in the same composition through preparation', async () => {
        const onChoose = vi.fn();
        const onTransit = vi.fn();
        const modal = createOverlay({ onChoose });
        const goal = nodes(modal).find((node) => node.className === 'ody-flow__goal');
        const changes = nodes(modal).find((node) => node.className === 'ody-flow__changes');
        expect(goal.textContent).toBe('Trigger 3 cascades');
        expect(markup(changes)).toContain('falling blocks clear again');
        action(modal, 'next').dispatch('click');
        expect(modal.beginTransit({ onChoose: onTransit })).toBe(true);
        expect(nodes(modal)).toContain(goal);
        expect(nodes(modal)).toContain(changes);
        expect(modal.dataset.continuation).toBe('true');
        expect(action(modal, 'pause').hidden).toBe(false);
        expect(nodes(modal).find((node) => node.type === 'checkbox').disabled).toBe(true);
        const covered = modal.cover();
        await vi.advanceTimersByTimeAsync(100);
        expect(await covered).toBe(true);
        action(modal, 'map').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        expect(onTransit).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });

    it('can deliberately pause preparation for reading without needing to leave the window', async () => {
        const modal = createOverlay({ autoContinue: false });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        action(modal, 'pause').dispatch('click');
        const ready = vi.fn();
        const waiting = modal.waitUntilVisible().then(ready);
        await vi.advanceTimersByTimeAsync(10000);
        expect(ready).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(action(modal, 'resume'));
        action(modal, 'resume').dispatch('click');
        await waiting;
        expect(ready).toHaveBeenCalledWith(true);
        modal.dispose();
    });

    it('keeps the same briefing and live controls through scenic emergence, travel and entry', async () => {
        const onTransit = vi.fn();
        const modal = createOverlay();
        const goal = nodes(modal).find((node) => node.className === 'ody-flow__goal');
        const changes = nodes(modal).find((node) => node.className === 'ody-flow__changes');
        action(modal, 'next').dispatch('click');
        modal.beginTransit({ onChoose: onTransit });
        for (const stage of ['emerging', 'travel', 'entering']) {
            expect(modal.setScenic(stage)).toBe(true);
            expect(modal.dataset.worldStage).toBe(stage);
            expect(modal.inert).toBe(false);
            expect(action(modal, 'pause').hidden).toBe(false);
            expect(action(modal, 'map').hidden).toBe(false);
            expect(nodes(modal)).toContain(goal);
            expect(nodes(modal)).toContain(changes);
        }
        action(modal, 'pause').dispatch('click');
        expect(modal.dataset.visibilityHeld).toBe('true');
        const held = modal.waitUntilVisible();
        action(modal, 'resume').dispatch('click');
        expect(await held).toBe(true);
        expect(markup(modal)).toContain('Entering your next orb…');
        expect(modal.inert).toBe(false);
        document.dispatch('keydown', { key: 'Escape' });
        expect(onTransit).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });

    it('automatically holds overflowing scenic text once and respects Resume across later stages and resizes', async () => {
        const modal = createOverlay({ variant: 'transit' });
        const content = nodes(modal).find((node) => node.className === 'ody-flow__content');
        content.clientHeight = 240;
        content.scrollHeight = 520;
        modal.setScenic('emerging');
        // Reading room is measured once the docked briefing's entrance has settled.
        await vi.advanceTimersByTimeAsync(600);
        expect(modal.dataset.visibilityHeld).not.toBe('true');
        await vi.advanceTimersByTimeAsync(80);
        expect(modal.dataset.visibilityHeld).toBe('true');
        expect(document.activeElement).toBe(action(modal, 'resume'));
        expect(markup(modal)).toContain('Journey paused to give you time to read.');
        const held = modal.waitUntilVisible();
        action(modal, 'resume').dispatch('click');
        expect(await held).toBe(true);
        modal.setScenic('travel');
        window.dispatch('resize');
        await vi.advanceTimersByTimeAsync(0);
        expect(modal.dataset.visibilityHeld).toBe('false');
        expect(await modal.waitUntilVisible()).toBe(true);
        expect(markup(modal)).toContain('Following the path to your next orb…');
        modal.dispose();
    });

    it('holds on a scenic resize that makes previously fitting content scroll', async () => {
        const modal = createOverlay({ variant: 'transit' });
        const content = nodes(modal).find((node) => node.className === 'ody-flow__content');
        content.clientHeight = 360;
        content.scrollHeight = 300;
        modal.setScenic('travel');
        await vi.advanceTimersByTimeAsync(0);
        expect(modal.dataset.visibilityHeld).not.toBe('true');
        content.clientHeight = 200;
        window.dispatch('resize');
        expect(modal.dataset.visibilityHeld).toBe('true');
        modal.dispose();
    });

    it('preserves final Ready input ownership and leaves scenic presentation on cancellation', async () => {
        const modal = createOverlay({ variant: 'transit' });
        modal.setScenic('entering');
        const revealing = modal.reveal();
        expect(modal.inert).toBe(true);
        await vi.advanceTimersByTimeAsync(360);
        expect(await revealing).toBe(true);
        window.dispatch('blur');
        expect(modal.dataset.visibilityHeld).toBe('true');
        expect(modal.inert).toBe(false);
        modal.retainCover();
        expect(modal.dataset.worldStage).toBeUndefined();
        expect(modal.dataset.retained).toBe('true');
        expect(modal.setScenic('travel')).toBe(false);
        expect(await modal.waitUntilVisible()).toBe(false);
        modal.dispose();
    });

    it('keeps a reduced-motion world seek opaque through entry until the final reveal', async () => {
        const modal = createOverlay({ variant: 'transit', reducedMotion: true });
        modal.setScenic('travel');
        expect(modal.dataset.scenicCovered).toBeUndefined();
        const cover = modal.cover();
        expect(modal.dataset.scenicCovered).toBe('true');
        await vi.advanceTimersByTimeAsync(100);
        expect(await cover).toBe(true);
        modal.setScenic('entering');
        expect(modal.dataset.scenicCovered).toBe('true');
        expect(modal.inert).toBe(false);
        const reveal = modal.reveal();
        expect(modal.dataset.revealing).toBe('true');
        expect(modal.inert).toBe(true);
        await vi.advanceTimersByTimeAsync(100);
        expect(await reveal).toBe(true);
        modal.setScenic(false);
        expect(modal.dataset.scenicCovered).toBeUndefined();
        modal.dispose();
    });

    it('restores ordinary transit presentation and never changes chapter arrival through the scenic API', () => {
        const modal = createOverlay({ variant: 'transit' });
        modal.setScenic('travel');
        expect(modal.setScenic(false)).toBe(true);
        expect(modal.dataset.worldStage).toBeUndefined();
        expect(markup(modal)).toContain('Preparing your next orb…');
        expect(modal.setScenic('unknown')).toBe(false);
        modal.dispose();
        const chapter = createOverlay({ variant: 'chapter' });
        expect(chapter.setScenic('travel')).toBe(false);
        expect(chapter.dataset.worldStage).toBeUndefined();
        expect(action(chapter, 'next').textContent).toBe('Begin chapter');
        chapter.dispose();
    });

    it('holds after Pause and lets the player deliberately continue', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        vi.advanceTimersByTime(2000);
        action(modal, 'pause').dispatch('click');
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(action(modal, 'next'));
        expect(action(modal, 'next').textContent).toBe('Continue now');
        expect(action(modal, 'pause').disabled).toBe(true);
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('persists preference changes while holding the current celebration', () => {
        const onChoose = vi.fn();
        const onAutoContinueChange = vi.fn();
        const modal = createOverlay({ onChoose, onAutoContinueChange });
        const checkbox = nodes(modal).find((node) => node.type === 'checkbox');
        checkbox.checked = false;
        checkbox.dispatch('change');
        checkbox.checked = true;
        checkbox.dispatch('change');
        vi.advanceTimersByTime(10000);
        expect(onAutoContinueChange.mock.calls).toEqual([[false], [true]]);
        expect(onChoose).not.toHaveBeenCalled();
        modal.dispose();
    });

    it('holds if focus moves to secondary actions or a pointer interaction starts', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        modal.dispatch('focusin', { target: action(modal, 'details') });
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        modal.dispose();
        const second = createOverlay({ onChoose });
        second.dispatch('pointerdown');
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        second.dispose();
    });

    it('never skips the chapter reveal, even with auto-continue enabled', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            variant: 'chapter', nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1], onChoose,
        });
        expect(markup(modal)).toContain(CHAPTER_CONFIGS[1].name);
        expect(markup(modal)).toContain(CHAPTER_CONFIGS[1].subtitle);
        // The scenery is described in the Atlas, beside its picture; an arrival says what is played.
        expect(markup(modal)).not.toContain(CHAPTER_CONFIGS[1].narrative.intro);
        expect(markup(modal)).toContain('Clear 20 lines');
        expect(nodes(modal).some((node) => node.type === 'checkbox')).toBe(false);
        vi.advanceTimersByTime(100000);
        expect(document.activeElement.className).toBe('ody-flow__title');
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('starts a retained chapter at its heading and reveals deliberate keyboard destinations', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ chapter: CHAPTER_CONFIGS[1], nextLevel: getLevelById(6), onChoose });
        const content = nodes(modal).find((node) => node.className === 'ody-flow__content');
        const title = nodes(modal).find((node) => node.className === 'ody-flow__title');
        modal.beginTransit();
        modal.scrollTop = 240;
        content.scrollTop = 120;
        modal.showChapter();
        expect(modal.scrollTop).toBe(0);
        expect(content.scrollTop).toBe(0);
        expect(document.activeElement).toBe(title);
        expect(title.tabIndex).toBe(-1);
        // Focused to be read out, not to be pressed: no focus ring round the heading.
        expect(title.dataset.focusRing).toBe('none');
        document.dispatch('keydown', { key: 'Tab' });
        expect(document.activeElement).toBe(action(modal, 'next'));
        expect(action(modal, 'next').focusOptions?.preventScroll).not.toBe(true);
        action(modal, 'map').focus();
        document.dispatch('keydown', { key: 'Tab' });
        expect(document.activeElement).toBe(action(modal, 'next'));
        expect(action(modal, 'next').focusOptions?.preventScroll).not.toBe(true);
        document.dispatch('keydown', { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(action(modal, 'map'));
        expect(action(modal, 'map').focusOptions?.preventScroll).not.toBe(true);
        expect(onChoose).not.toHaveBeenCalled();
        modal.dispose();
    });

    it('scrolls Begin into view after keyboard Resume without starting the chapter', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ variant: 'chapter', chapter: CHAPTER_CONFIGS[1], onChoose });
        vi.advanceTimersByTime(0);
        window.dispatch('blur');
        document.dispatch('keydown', { key: 'Enter' });
        expect(modal.dataset.visibilityHeld).toBe('false');
        expect(document.activeElement).toBe(action(modal, 'next'));
        expect(action(modal, 'next').focusOptions.preventScroll).toBe(false);
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('morphs the same completion owner into an untimed chapter and keeps Map above its next entry', async () => {
        const onCompletion = vi.fn();
        const onChapter = vi.fn();
        const onEntry = vi.fn();
        const modal = createOverlay({
            nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1], onChoose: onCompletion,
        });
        const promise = nodes(modal).find((node) => node.className === 'ody-flow__subtitle');
        expect(promise.hidden).toBe(true);
        const listeners = document.listenerCount();
        action(modal, 'next').dispatch('click');
        modal.beginTransit({ onChoose: onEntry });
        modal.setScenic('travel');
        expect(action(modal, 'pause').hidden).toBe(false);
        expect(promise.hidden).toBe(true);
        window.dispatch('blur');
        expect(modal.showChapter({ onChoose: onChapter })).toBe(true);
        expect(modal.dataset.variant).toBe('chapter');
        expect(modal.dataset.worldStage).toBeUndefined();
        expect(promise.hidden).toBe(false);
        expect(action(modal, 'next').hidden).toBe(true);
        action(modal, 'resume').dispatch('click');
        expect(action(modal, 'next').textContent).toBe('Begin chapter');
        expect(action(modal, 'next').hidden).toBe(false);
        await vi.advanceTimersByTimeAsync(100000);
        expect(onChapter).not.toHaveBeenCalled();
        expect(document.listenerCount()).toBe(listeners);
        action(modal, 'next').dispatch('click');
        expect(onChapter).toHaveBeenCalledExactlyOnceWith('next');
        modal.beginTransit({ onChoose: onEntry });
        expect(modal.setScenic('entering')).toBe(true);
        expect(modal.dataset.worldStage).toBe('entering');
        expect(action(modal, 'pause').hidden).toBe(false);
        expect(promise.hidden).toBe(false);
        await vi.advanceTimersByTimeAsync(DEPARTURE_MS);
        expect(promise.hidden).toBe(true);
        action(modal, 'map').dispatch('click');
        expect(onEntry).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });

    it('removes a reduced-motion seek cover only when the settled chapter is presented', async () => {
        const modal = createOverlay({
            variant: 'transit', reducedMotion: true, nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1],
        });
        modal.setScenic('travel');
        const cover = modal.cover();
        await vi.advanceTimersByTimeAsync(100);
        expect(await cover).toBe(true);
        expect(modal.dataset.scenicCovered).toBe('true');
        expect(nodes(modal).find((node) => node.className === 'ody-flow__subtitle').hidden).toBe(true);
        modal.showChapter();
        expect(modal.dataset.scenicCovered).toBeUndefined();
        expect(modal.dataset.covered).toBe('false');
        expect(nodes(modal).find((node) => node.className === 'ody-flow__subtitle').hidden).toBe(false);
        modal.dispose();
    });

    it('requires an uninterrupted visible fade after blur during the overlapping board reveal', async () => {
        const modal = createOverlay({ variant: 'transit' });
        modal.setScenic('entering');
        const settled = vi.fn();
        const reveal = modal.reveal().then(settled);
        await vi.advanceTimersByTimeAsync(180);
        window.dispatch('blur');
        await vi.advanceTimersByTimeAsync(1000);
        expect(settled).not.toHaveBeenCalled();
        action(modal, 'resume').dispatch('click');
        await vi.advanceTimersByTimeAsync(359);
        expect(settled).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await reveal;
        expect(settled).toHaveBeenCalledExactlyOnceWith(true);
        expect(modal.inert).toBe(true);
        modal.dispose();
    });

    it('stops background auto-advance and requires deliberate resume after returning', async () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        vi.advanceTimersByTime(1000);
        document.hidden = true;
        document.dispatch('visibilitychange');
        const settled = vi.fn();
        const ready = modal.waitUntilVisible().then(settled);
        document.hidden = false;
        document.dispatch('visibilitychange');
        vi.advanceTimersByTime(10000);
        await Promise.resolve();
        expect(settled).not.toHaveBeenCalled();
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'resume').dispatch('click');
        await ready;
        expect(settled).toHaveBeenCalledWith(true);
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('detects an already hidden tab and ignores resume until it is visible', async () => {
        document.hidden = true;
        const modal = createOverlay({ variant: 'transit' });
        const settled = vi.fn();
        const ready = modal.waitUntilVisible().then(settled);
        action(modal, 'resume').dispatch('click');
        await Promise.resolve();
        expect(settled).not.toHaveBeenCalled();
        document.hidden = false;
        action(modal, 'resume').dispatch('click');
        await ready;
        expect(settled).toHaveBeenCalledWith(true);
        modal.dispose();
    });

    it('holds on window blur independently of tab visibility', async () => {
        const modal = createOverlay({ variant: 'transit' });
        window.dispatch('blur');
        expect(action(modal, 'resume').hidden).toBe(false);
        modal.setStatus('A scene is warming');
        expect(markup(modal)).toContain('Journey paused.');
        const wait = modal.waitUntilVisible();
        modal.dispose();
        expect(await wait).toBe(false);
    });

    it('can resume a visibility wait after a chapter choice has already fired', async () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ variant: 'chapter', onChoose });
        action(modal, 'next').dispatch('click');
        document.hidden = true;
        const ready = modal.waitUntilVisible();
        expect(action(modal, 'resume').hidden).toBe(false);
        document.hidden = false;
        action(modal, 'resume').dispatch('click');
        expect(await ready).toBe(true);
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.dispose();
    });

    it('keeps chapter presence ownership through entry and enables one Map cancellation', async () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            variant: 'chapter', nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1], onChoose,
        });
        action(modal, 'next').dispatch('click');
        expect(modal.beginTransit()).toBe(true);
        expect(modal.beginTransit()).toBe(false);
        expect(modal.dataset.variant).toBe('transit');
        expect(modal.dataset.covered).toBe('true');
        expect(action(modal, 'next').hidden).toBe(true);
        const title = nodes(modal).find((node) => node.className === 'ody-flow__title');
        expect(title.textContent).toBe(CHAPTER_CONFIGS[1].name);
        expect(modal.dataset.departing).toBe('true');
        await vi.advanceTimersByTimeAsync(DEPARTURE_MS);
        expect(title.textContent).toBe(getLevelById(6).name);
        expect(nodes(modal).find((node) => node.className === 'ody-flow__subtitle').hidden).toBe(true);
        window.dispatch('blur');
        const ready = modal.waitUntilVisible();
        action(modal, 'resume').dispatch('click');
        expect(await ready).toBe(true);
        expect(action(modal, 'next').hidden).toBe(true);
        document.dispatch('keydown', { key: 'Escape' });
        action(modal, 'map').dispatch('click');
        expect(onChoose.mock.calls).toEqual([['next'], ['map']]);
        modal.dispose();
    });

    it('records a quick blur and resume even when the ready gate has not polled yet', () => {
        const modal = createOverlay({ variant: 'transit' });
        const generation = modal.visibilityGeneration;
        window.dispatch('blur');
        action(modal, 'resume').dispatch('click');
        expect(modal.dataset.visibilityHeld).toBe('false');
        expect(modal.visibilityGeneration).toBeGreaterThan(generation);
        const resumedGeneration = modal.visibilityGeneration;
        document.hidden = true;
        document.dispatch('visibilitychange');
        expect(modal.visibilityGeneration).toBeGreaterThan(resumedGeneration);
        modal.dispose();
    });

    it('consumes gameplay and menu keys during the transparent ready cue but preserves Escape', async () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ variant: 'transit', onChoose });
        const revealed = modal.reveal();
        await vi.advanceTimersByTimeAsync(360);
        expect(await revealed).toBe(true);
        for (const key of ['Enter', ' ', 'Tab', 'p', 'ArrowDown']) {
            const event = document.dispatch('keydown', { key, stopImmediatePropagation: vi.fn() });
            expect(event.preventDefault).toHaveBeenCalledOnce();
            expect(event.stopImmediatePropagation).toHaveBeenCalledOnce();
        }
        expect(onChoose).not.toHaveBeenCalled();
        document.dispatch('keydown', { key: 'Escape' });
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });

    it('covers preparation and retains visibility ownership after the reveal', async () => {
        const modal = createOverlay({ variant: 'transit' });
        const covered = modal.cover();
        expect(modal.dataset.covered).toBe('true');
        await vi.advanceTimersByTimeAsync(420);
        expect(await covered).toBe(true);
        modal.setStatus('Ready');
        expect(markup(modal)).toContain('Ready');
        const revealed = modal.reveal();
        expect(modal.dataset.revealing).toBe('true');
        expect(modal.inert).toBe(true);
        await vi.advanceTimersByTimeAsync(360);
        expect(await revealed).toBe(true);
        expect(modal.isConnected).toBe(true);
        expect(modal.dataset.revealed).toBe('true');
        window.dispatch('blur');
        expect(modal.dataset.visibilityHeld).toBe('true');
        expect(modal.inert).toBe(false);
        const resumed = modal.waitUntilVisible();
        action(modal, 'resume').dispatch('click');
        expect(await resumed).toBe(true);
        expect(modal.inert).toBe(true);
        modal.dispose();
        expect(document.listenerCount()).toBe(0);
        expect(window.listenerCount()).toBe(0);
    });

    it('resolves outstanding cover, reveal and visibility waits false on cancellation', async () => {
        const modal = createOverlay({ variant: 'transit' });
        const cover = modal.cover();
        const reveal = modal.reveal();
        document.hidden = true;
        const visible = modal.waitUntilVisible();
        modal.dispose();
        modal.dispose();
        expect(await Promise.all([cover, reveal, visible])).toEqual([false, false, false]);
        expect(await modal.cover()).toBe(false);
        expect(await modal.waitUntilVisible()).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        expect(document.listenerCount()).toBe(0);
        expect(window.listenerCount()).toBe(0);
    });

    it('uses a short dissolve without changing progression rules for reduced motion', async () => {
        const modal = createOverlay({ variant: 'transit', reducedMotion: true });
        const covered = modal.cover();
        await vi.advanceTimersByTimeAsync(100);
        expect(await covered).toBe(true);
        expect(modal.dataset.reducedMotion).toBe('true');
        const reveal = modal.reveal();
        await vi.advanceTimersByTimeAsync(100);
        expect(await reveal).toBe(true);
        modal.dispose();
    });

    it('retains an opaque cover during cancellation without allowing stale continuations', async () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ variant: 'transit', onChoose });
        const cover = modal.cover();
        const reveal = modal.reveal();
        document.hidden = true;
        const visible = modal.waitUntilVisible();
        modal.retainCover();
        expect(await Promise.all([cover, reveal, visible])).toEqual([false, false, false]);
        expect(modal.isConnected).toBe(true);
        expect(modal.dataset.retained).toBe('true');
        expect(modal.dataset.covered).toBe('true');
        expect(modal.dataset.revealing).toBe('false');
        expect(modal.dataset.visibilityHeld).toBe('false');
        expect(modal.inert).toBe(false);
        expect(action(modal, 'map').disabled).toBe(true);
        action(modal, 'map').dispatch('click');
        expect(onChoose).not.toHaveBeenCalled();
        modal.setStatus('A stale preparation completed');
        expect(markup(modal)).toContain('Returning to the map…');
        expect(await modal.cover()).toBe(false);
        expect(await modal.reveal()).toBe(false);
        expect(await modal.waitUntilVisible()).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        expect(document.listenerCount()).toBe(0);
        modal.dispose();
        expect(modal.isConnected).toBe(false);
    });

    it('ignores held activation keys and leaves focused buttons in charge of Enter', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        const held = document.dispatch('keydown', { key: 'Enter', repeat: true });
        expect(held.preventDefault).toHaveBeenCalledOnce();
        document.dispatch('keydown', { key: ' ' });
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'details').focus();
        const enter = document.dispatch('keydown', { key: 'Enter' });
        expect(enter.preventDefault).not.toHaveBeenCalled();
        action(modal, 'details').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('details');
        modal.dispose();
    });

    it('says under the stars what the clear did to the save and what the next star asks', () => {
        const modal = createOverlay({
            level: getLevelById(30),
            nextLevel: getLevelById(31),
            results: {
                stars: 2, previousBestStars: null, cascades: 10, maxCascadeDepth: 3, combo: 3,
                piecesPlaced: 85, bonuses: [false, false],
            },
        });
        const notes = nodes(modal).find((node) => node.className === 'ody-flow__star-notes');
        expect(notes.children.map((node) => [node.className, node.textContent])).toEqual([
            ['ody-flow__star-notes__change', 'First clear'],
            ['ody-flow__star-notes__next', 'Next star: Reach a 4-wave chain (you: 3) or Finish within 70 pieces (you: 85)'],
        ]);
        modal.dispose();
    });

    it('offers Play again while a star is missing: after the stay actions, on R once, never on a held key', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            onChoose, canReplay: true, results: { stars: 2, previousBestStars: null, bonuses: [false] },
        });
        const replay = action(modal, 'replay');
        expect([replay.hidden, replay.textContent]).toEqual([false, 'Play again']);
        const order = nodes(modal).map((node) => node.dataset.flowAction).filter(Boolean);
        expect(order.indexOf('replay')).toBeGreaterThan(order.indexOf('pause'));
        expect(order.indexOf('replay')).toBeLessThan(order.indexOf('details'));
        const held = document.dispatch('keydown', { key: 'r', repeat: true });
        expect(held.preventDefault).toHaveBeenCalledOnce();
        document.dispatch('keydown', { key: 'r', ctrlKey: true });
        expect(onChoose).not.toHaveBeenCalled();
        document.dispatch('keydown', { key: 'R' });
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('replay');
        document.dispatch('keydown', { key: 'r' });
        replay.dispatch('click');
        expect(onChoose).toHaveBeenCalledOnce();
        modal.dispose();
    });

    it('keeps Play again away once every star is saved, and wherever it is not offered', () => {
        const complete = createOverlay({ canReplay: true, results: { stars: 3, previousBestStars: 2 } });
        expect(action(complete, 'replay').hidden).toBe(true);
        complete.dispose();
        const onChoose = vi.fn();
        const notOffered = createOverlay({ onChoose, results: { stars: 1, previousBestStars: null } });
        expect(action(notOffered, 'replay').hidden).toBe(true);
        document.dispatch('keydown', { key: 'r' });
        expect(onChoose).not.toHaveBeenCalled();
        notOffered.dispose();
    });

    it('traps Tab, holds auto-advance while navigating, and cancels via Escape', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ onChoose });
        const checkbox = nodes(modal).find((node) => node.type === 'checkbox');
        checkbox.focus();
        const forward = document.dispatch('keydown', { key: 'Tab' });
        expect(forward.preventDefault).toHaveBeenCalledOnce();
        expect(document.activeElement).toBe(action(modal, 'next'));
        document.dispatch('keydown', { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(checkbox);
        vi.advanceTimersByTime(10000);
        expect(onChoose).not.toHaveBeenCalled();
        document.dispatch('keydown', { key: 'Escape' });
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });

    it('keeps Map cancellation available during preparation', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({ variant: 'transit', onChoose });
        expect(action(modal, 'next').hidden).toBe(true);
        action(modal, 'map').dispatch('click');
        action(modal, 'map').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('map');
        modal.dispose();
    });
    it('lets the ceremony depart in place before the briefing docks over the world', () => {
        const modal = createOverlay();
        expect(modal.dataset.layout).toBe('ceremony');
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('emerging');
        // The visible composition keeps its layout while it fades: no scrim drop, no jump.
        expect(modal.dataset.departing).toBe('true');
        expect(modal.dataset.layout).toBe('ceremony');
        expect(modal.dataset.worldStage).toBe('emerging');
        vi.advanceTimersByTime(DEPARTURE_MS - 1);
        expect(modal.dataset.layout).toBe('ceremony');
        vi.advanceTimersByTime(1);
        expect(modal.dataset.departing).toBe('false');
        expect(modal.dataset.layout).toBe('scenic');
        modal.dispose();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('never carries a held countdown fill onto a later action', () => {
        const modal = createOverlay({ nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1] });
        expect(modal.dataset.autoState).toBe('running');
        action(modal, 'pause').dispatch('click');
        expect(modal.dataset.autoState).toBe('held');
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        expect(modal.dataset.autoState).toBe('off');
        modal.showChapter();
        expect(modal.dataset.autoState).toBe('off');
        expect(action(modal, 'next').textContent).toBe('Begin chapter');
        modal.dispose();
    });

    it('shows a retained map cover even when Map arrives mid-departure', () => {
        const modal = createOverlay();
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('emerging');
        expect(modal.dataset.departing).toBe('true');
        modal.retainCover();
        expect(modal.dataset.departing).toBe('false');
        expect(modal.dataset.layout).toBe('transit');
        expect(markup(modal)).toContain('Returning to the map…');
        expect(vi.getTimerCount()).toBe(0);
        modal.dispose();
    });

    it('docks immediately under reduced motion', () => {
        const modal = createOverlay({ reducedMotion: true });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('emerging');
        expect(modal.dataset.departing).toBe('false');
        expect(modal.dataset.layout).toBe('scenic');
        modal.dispose();
    });

    it('speaks the chapter left behind on the way out and names the crossing', () => {
        const modal = createOverlay({
            level: getLevelById(5),
            nextLevel: getLevelById(6),
            chapter: CHAPTER_CONFIGS[1],
            fromChapter: CHAPTER_CONFIGS[0],
        });
        const farewell = nodes(modal).find((node) => node.className === 'ody-flow__farewell');
        expect(farewell.textContent).toBe(CHAPTER_CONFIGS[0].narrative.outro);
        expect(farewell.hidden).toBe(true);
        expect(markup(modal)).toContain('Chapter 1 complete · Next, Chapter 2');
        expect(markup(modal)).toContain('A new chapter awaits');
        // The ceremony wears the chapter it closes (the one table's light), the journey the next.
        const colors = modal.style.setProperty.mock.calls.filter(([name]) => name === '--ody-flow-color');
        expect(colors.at(-1)[1]).toBe(odysseyLookHex(getOdysseyChapterLook(1).accent));
        expect(modal.dataset.odyChapter).toBe('1');
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        expect(modal.style.setProperty.mock.calls.filter(([name]) => name === '--ody-flow-color').at(-1)[1])
            .toBe(odysseyLookHex(getOdysseyChapterLook(2).accent));
        expect(modal.dataset.odyChapter).toBe('2');
        expect(nodes(modal).find((node) => node.className === 'ody-flow__title').textContent)
            .toBe(CHAPTER_CONFIGS[1].name);
        modal.setScenic('travel');
        vi.advanceTimersByTime(DEPARTURE_MS);
        expect(farewell.hidden).toBe(false);
        expect(markup(modal)).toContain('Crossing into Chapter 2…');
        modal.showChapter({ completedChapter: { id: 1 } });
        expect(farewell.hidden).toBe(true);
        modal.dispose();
    });

    it('lets the farewell give way before a small screen would stop the crossing', async () => {
        const modal = createOverlay({
            level: getLevelById(5),
            nextLevel: getLevelById(6),
            chapter: CHAPTER_CONFIGS[1],
            fromChapter: CHAPTER_CONFIGS[0],
        });
        const content = nodes(modal).find((node) => node.className === 'ody-flow__content');
        const farewell = nodes(modal).find((node) => node.className === 'ody-flow__farewell');
        content.clientHeight = 360;
        Object.defineProperty(content, 'scrollHeight', { get: () => (farewell.hidden ? 340 : 520) });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('travel');
        await vi.advanceTimersByTimeAsync(DEPARTURE_MS + 700);
        expect(farewell.hidden).toBe(true);
        expect(modal.dataset.visibilityHeld).not.toBe('true');
        expect(markup(modal)).toContain('Crossing into Chapter 2…');
        modal.setScenic('entering');
        await vi.advanceTimersByTimeAsync(0);
        expect(farewell.hidden).toBe(true);
        expect(modal.dataset.visibilityHeld).not.toBe('true');
        modal.dispose();
    });

    it('does not claim a chapter complete while the save shows orbs left in it', () => {
        const modal = createOverlay({
            level: getLevelById(5),
            nextLevel: getLevelById(6),
            chapter: CHAPTER_CONFIGS[1],
            fromChapter: CHAPTER_CONFIGS[0],
        });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.showChapter({
            completedChapter: {
                id: 1, completed: 1, total: 5, stars: 1, maxStars: 15,
            },
        });
        const recognition = nodes(modal).find((node) => node.className === 'ody-flow__recognition');
        // The stars are counted with Odyssey's one star (gold), "stars" said to readers.
        expect(nodes(recognition).map((node) => node.textContent).join(''))
            .toBe('Chapter 1 behind you · 1 of 5 orbs · 1 of 15 stars');
        expect(nodes(recognition).find((node) => node.className === 'sb-ody-star is-earned')).toBeTruthy();
        expect(recognition.dataset.complete).toBe('false');
        modal.dispose();
    });

    it('recognises the finished chapter and breathes with the player until they begin', () => {
        const onChoose = vi.fn();
        const modal = createOverlay({
            level: getLevelById(5),
            nextLevel: getLevelById(6),
            chapter: CHAPTER_CONFIGS[1],
            fromChapter: CHAPTER_CONFIGS[0],
        });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('travel');
        vi.advanceTimersByTime(DEPARTURE_MS);
        expect(modal.showChapter({
            onChoose,
            completedChapter: {
                id: 1, completed: 5, total: 5, stars: 12, maxStars: 15,
            },
        })).toBe(true);
        const recognition = nodes(modal).find((node) => node.className === 'ody-flow__recognition');
        expect(recognition.hidden).toBe(false);
        expect(nodes(recognition).map((node) => node.textContent).join(''))
            .toBe('Chapter 1 complete · 5 of 5 orbs · 12 of 15 stars');
        expect(recognition.dataset.complete).toBe('true');
        const breath = nodes(modal).find((node) => node.className === 'ody-breath');
        expect(breath).toBeTruthy();
        expect(breath.dataset.running).toBe('false');
        // The arrival breathes with the new chapter's world: Deep Ocean's is Ocean Tide.
        expect(breath.dataset.world).toBe('ocean-breath');
        expect(nodes(breath).find((node) => node.className === 'ody-breath__world-name').textContent)
            .toBe('Ocean Tide');
        vi.advanceTimersByTime(900);
        expect(breath.dataset.running).toBe('true');
        window.dispatch('blur');
        expect(breath.dataset.running).toBe('false');
        action(modal, 'resume').dispatch('click');
        vi.advanceTimersByTime(900);
        expect(breath.dataset.running).toBe('true');
        // Rest is untimed: the light keeps breathing, and Begin stays the only way on.
        vi.advanceTimersByTime(120000);
        expect(onChoose).not.toHaveBeenCalled();
        action(modal, 'next').dispatch('click');
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('next');
        modal.beginTransit();
        expect(breath.dataset.leaving).toBe('true');
        expect(breath.dataset.running).toBe('false');
        vi.advanceTimersByTime(DEPARTURE_MS);
        expect(breath.isConnected).toBe(false);
        modal.dispose();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('says what a finished chapter opened, and greets that world as yours on arrival', () => {
        const breathUnlock = { worlds: ['ocean-breath'], sessions: ['TIDE'] };
        const modal = createOverlay({
            level: getLevelById(5),
            nextLevel: getLevelById(6),
            chapter: CHAPTER_CONFIGS[1],
            fromChapter: CHAPTER_CONFIGS[0],
            results: { stars: 3, breathUnlock },
        });
        const opening = nodes(modal).find((node) => node.className === 'ody-flow__breath-opening');
        expect(opening).toBeTruthy();
        expect(markup(opening)).toContain('New breath');
        expect(markup(opening)).toContain('Ocean Tide and Sukha Tide are yours now');
        expect(nodes(opening).find((node) => node.className === 'ody-flow__breath-art').style.backgroundImage)
            .toBe('url("./assets/breathing/ocean-breath.webp")');
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('travel');
        vi.advanceTimersByTime(DEPARTURE_MS);
        modal.showChapter({
            completedChapter: {
                id: 1, completed: 5, total: 5, stars: 15, maxStars: 15,
            },
        });
        const breath = nodes(modal).find((node) => node.className === 'ody-breath');
        expect(breath.dataset.worldOpened).toBe('true');
        expect(nodes(breath).find((node) => node.className === 'ody-breath__world-new').textContent).toBe('Yours now');
        modal.dispose();
        // An orb within a chapter opens no world, whatever it is handed.
        const within = createOverlay({ results: { stars: 2, breathUnlock } });
        expect(nodes(within).find((node) => node.className === 'ody-flow__breath-opening')).toBeUndefined();
        within.dispose();
    });

    it('starts a directly created chapter with its breathing light and releases it on dispose', () => {
        const modal = createOverlay({ variant: 'chapter', nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1] });
        const breath = nodes(modal).find((node) => node.className === 'ody-breath');
        expect(breath).toBeTruthy();
        vi.advanceTimersByTime(1000);
        expect(breath.dataset.running).toBe('true');
        modal.dispose();
        expect(breath.dataset.running).toBe('false');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('releases a retained cover without leaving a breathing loop behind', () => {
        const modal = createOverlay({ variant: 'chapter', nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1] });
        const breath = nodes(modal).find((node) => node.className === 'ody-breath');
        vi.advanceTimersByTime(1000);
        modal.retainCover();
        expect(breath.isConnected).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        modal.dispose();
    });

    it('gives a familiar completion the cleared orb as art, and the cover the orb ahead', () => {
        const orbArts = (modal) => nodes(modal).filter((node) => node.className.split(' ').includes('sb-orb-art'));
        const modal = createOverlay({ level: getLevelById(7), nextLevel: getLevelById(8) });
        const hero = nodes(modal).find((node) => node.className === 'ody-flow__art');
        expect(hero.ariaHidden).toBe('true');
        // The portal's orbits frame the world; the old numbered core is gone.
        expect(nodes(hero).some((node) => node.className === 'ody-flow__portal')).toBe(true);
        expect(nodes(modal).some((node) => node.className === 'ody-flow__core')).toBe(false);
        const [cleared, ahead] = orbArts(modal);
        expect(cleared.dataset).toMatchObject({ orb: 'done', state: 'cleared', odyChapter: '2' });
        expect(markup(cleared)).toContain('7');
        expect(nodes(cleared).find((node) => node.className === 'sb-orb-art__image').src)
            .toContain('luminous-tides');
        expect(ahead.dataset).toMatchObject({ orb: 'next', state: 'next' });
        expect(nodes(ahead).find((node) => node.className === 'sb-orb-art__image').src).toContain('koi-pond');
        modal.dispose();
        // The opaque cover between orbs shows only where the journey is going.
        const cover = createOverlay({ variant: 'transit', level: getLevelById(11), nextLevel: getLevelById(12) });
        expect(orbArts(cover).map((art) => art.dataset.orb)).toEqual(['next']);
        expect(markup(orbArts(cover)[0])).toContain('12');
        cover.dispose();
        // A rival orb wears its VS, as on the map.
        const rival = createOverlay({ level: getLevelById(10), nextLevel: getLevelById(11) });
        expect(orbArts(rival)[0].dataset.kind).toBe('rival');
        rival.dispose();
    });

    it('wears keycaps only for keys and pad buttons that really act', () => {
        const caps = (button) => button.children.filter((node) => node.tagName === 'kbd')
            .map((node) => `${node.textContent}:${'key' in node.dataset ? 'key' : 'pad'}`);
        const modal = createOverlay();
        expect(caps(action(modal, 'next'))).toEqual(['Enter:key', 'A:pad']);
        expect(caps(action(modal, 'resume'))).toEqual(['Enter:key', 'A:pad']);
        expect(caps(action(modal, 'pause'))).toEqual(['Enter:key', 'A:pad']);
        expect(caps(action(modal, 'map'))).toEqual(['Esc:key', 'B:pad']);
        // Results has no key of its own: no cap pretends otherwise.
        expect(caps(action(modal, 'details'))).toEqual([]);
        action(modal, 'next').children.filter((node) => node.tagName === 'kbd')
            .forEach((cap) => expect(cap.ariaHidden).toBe('true'));
        modal.dispose();
    });

    it('relabels Continue as Begin chapter without dropping its keycaps', () => {
        const modal = createOverlay({
            level: getLevelById(5), nextLevel: getLevelById(6), chapter: CHAPTER_CONFIGS[1], autoContinue: false,
        });
        action(modal, 'next').dispatch('click');
        modal.beginTransit();
        modal.setScenic('travel');
        vi.advanceTimersByTime(DEPARTURE_MS);
        modal.showChapter();
        const primary = action(modal, 'next');
        expect(primary.textContent).toBe('Begin chapter');
        expect(primary.children.filter((node) => node.tagName === 'kbd').map((node) => node.textContent))
            .toEqual(['Enter', 'A']);
        // The arrival's untimed note rides in the action bar that stays in view.
        const actions = nodes(modal).find((node) => node.className === 'ody-flow__actions');
        const note = nodes(actions).find((node) => node.className === 'ody-flow__breath');
        expect(note.hidden).toBe(false);
        expect(note.textContent).toContain('as long as you like');
        modal.dispose();
    });

    it('lets Enter pause the travelling journey, as its keycap says, and Enter resume it', () => {
        const onTransit = vi.fn();
        const modal = createOverlay({ autoContinue: false });
        action(modal, 'next').dispatch('click');
        modal.beginTransit({ onChoose: onTransit });
        modal.setScenic('travel');
        // Focus left the controls (a click on the world): Enter is still the default action.
        document.activeElement = null;
        const enter = document.dispatch('keydown', { key: 'Enter' });
        expect(enter.preventDefault).toHaveBeenCalledOnce();
        expect(modal.dataset.visibilityHeld).toBe('true');
        expect(action(modal, 'resume').hidden).toBe(false);
        expect(document.activeElement).toBe(action(modal, 'resume'));
        document.activeElement = null;
        document.dispatch('keydown', { key: 'Enter' });
        expect(modal.dataset.visibilityHeld).toBe('false');
        expect(onTransit).not.toHaveBeenCalled();
        modal.dispose();
    });
});
