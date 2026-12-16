import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import * as THREE from 'three';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { CHAPTER_CONFIGS } from '../../src/core/odyssey/data/chapters.js';
import { resolveChapterBlendState } from '../../src/rendering/odyssey/ChapterEnvironmentManager.js';
import { resolveChapterArrivalProgress } from '../../src/rendering/odyssey/odyssey-chapter-arrival.js';
import { resolveIslandCloseUp } from '../../src/rendering/odyssey/odyssey-island-close-ups.js';
import { seamHalfWidth } from '../../src/rendering/odyssey/transitions/odyssey-seam-schedule.js';
import {
    OdysseyBoardController,
    normalizeOdysseyWheelDelta,
    shouldRouteOdysseyWheel,
    ODYSSEY_ORB_GLIDE,
    ODYSSEY_WHEEL_ROUTE_HOLD_MS,
} from '../../src/rendering/odyssey/OdysseyBoardController.js';

function createTarget(options = {}) {
    const attrs = { ...(options.attrs || {}) };
    if (options.wheelLock) {
        attrs['data-odyssey-wheel-lock'] = 'true';
    }

    const target = {
        parentElement: options.parent || null,
        parentNode: options.parent || null,
        dataset: options.dataset || {},
        clientHeight: options.clientHeight ?? 0,
        scrollHeight: options.scrollHeight ?? 0,
        __style: {
            overflowY: options.overflowY ?? 'visible',
            overflow: options.overflow ?? 'visible',
        },
        getAttribute(name) {
            return attrs[name] ?? null;
        },
    };

    target.closest = (selector) => {
        if (selector !== '[data-odyssey-wheel-lock="true"]') {
            return null;
        }

        let current = target;
        while (current) {
            if (typeof current.getAttribute === 'function'
                && current.getAttribute('data-odyssey-wheel-lock') === 'true') {
                return current;
            }
            current = current.parentElement || current.parentNode || null;
        }
        return null;
    };

    return target;
}

function createCanvas(rect = {
    left: 0,
    top: 0,
    right: 1280,
    bottom: 720,
    width: 1280,
    height: 720,
}) {
    return {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        getBoundingClientRect: vi.fn(() => rect),
        style: {},
        parentNode: {
            removeChild: vi.fn(),
        },
    };
}

function createNavigationController() {
    const controller = Object.create(OdysseyBoardController.prototype);
    const nodePosition = new THREE.Vector3(4, 10, -20);
    Object.assign(controller, {
        selectedLevelId: 5,
        selectionSequence: 0,
        nodeManager: {
            nodes: new Map([[6, { config: { chapter: 2 }, pathPosition: 0.2 }]]),
            getNodePosition: vi.fn(() => nodePosition),
            setNodeSelected: vi.fn(),
        },
        cameraController: {
            getCurrentPosition: vi.fn(() => 0.1),
            travelToPosition: vi.fn().mockResolvedValue(),
            setCurrentPosition: vi.fn(),
            setFollowMode: vi.fn(),
            focusOnNode: vi.fn().mockResolvedValue(),
        },
        environmentManager: {
            getBlendState: vi.fn(() => ({ activeChapter: 1 })),
            environments: new Map(Array.from({ length: 8 }, (_, index) => [index + 1, {
                prewarmed: true, _renderWarmed: true,
            }])),
            suppressedChapters: new Set(),
        },
        _markInteraction: vi.fn(),
        _requestChapterEnvironment: vi.fn().mockResolvedValue(),
        computeTravelDuration: vi.fn(() => 2400),
        onLevelSelect: vi.fn(),
    });
    return { controller, nodePosition };
}

describe('OdysseyBoardController chapter framing', () => {
    const registry = new LevelRegistry();
    const layout = registry.getPresentationLayout();

    it.each([11, 13, 16, 23, 24, 30, 34, 35])('matches the reveal and click views at orb %i', async (levelId) => {
        const { controller } = createNavigationController();
        const level = registry.resolveLevelPresentation(levelId);
        controller.levelData = [level];
        controller.revealLevelId = levelId;
        controller.presentationLayout = layout;
        controller.nodeManager.nodes = new Map([[levelId, { config: level, pathPosition: level.pathPosition }]]);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: level.chapter });
        const cc = controller.cameraController;
        cc.settleAt = vi.fn();
        expect(controller._seatRevealOrb(controller._resolveRevealSeat())).toBe(true);
        const first = cc.focusOnNode.mock.calls[0][2];
        expect(first.railProgress).toBe(level.pathPosition);
        if (levelId === 35) {
            expect(first.viewDir.length()).toBeCloseTo(1);
            expect(first.viewDir.y).toBeCloseTo(0);
        } else if ([11, 16, 24].includes(levelId)) {
            expect(first.viewDir).toBeNull();
        } else {
            expect(first.viewDir.length()).toBeCloseTo(1);
            expect(first.viewDir).toEqual(resolveIslandCloseUp(levelId));
        }
        controller.selectedLevelId = levelId - 1;
        // A second click can start before the previous glide finishes.
        // The destination is selected already, but the weather is still moving.
        const from = registry.resolveLevelPresentation(levelId - 1).pathPosition;
        cc.getCurrentPosition.mockReturnValue(from);
        const visible = (from + level.pathPosition) / 2;
        cc.getSceneryProgress = vi.fn(() => visible);
        await controller.travelToLevel(levelId);
        const { sceneryFrom, ...framing } = cc.focusOnNode.mock.calls[1][2];
        expect(framing).toEqual(first);
        expect(sceneryFrom).toBe([4, 5].includes(level.chapter) ? visible : undefined);
    });

    it.each([2, 3, 4, 5, 6, 7, 8])('frames chapter %i beyond its seam and selects its first orb', async (chapterId) => {
        const { controller } = createNavigationController();
        const level = registry.resolveLevelPresentation(registry.getChapterStartLevel(chapterId));
        controller.presentationLayout = layout;
        controller.selectedLevelId = level.id - 1;
        controller.nodeManager.nodes = new Map([[level.id, { config: level, pathPosition: level.pathPosition }]]);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: chapterId - 1 });

        const before = resolveChapterBlendState(level.pathPosition, CHAPTER_CONFIGS, layout.chapterPositions);
        expect(before.inSeam).toBe(true);
        expect(before.weights[chapterId]).toBeCloseTo(0.5);
        await expect(controller.travelToLevel(level.id, {
            chapterArrival: true, focus: false, travelDuration: 2200,
        })).resolves.toBe(true);

        const [destination] = controller.cameraController.setCurrentPosition.mock.calls[0];
        const arrival = resolveChapterBlendState(destination, CHAPTER_CONFIGS, layout.chapterPositions);
        expect(destination).toBeGreaterThan(layout.chapterPositions[chapterId - 1] + seamHalfWidth(chapterId - 1));
        expect(destination).toBeLessThan(layout.chapterPositions[chapterId]);
        expect(arrival.inSeam).toBe(false);
        expect(arrival.activeChapter).toBe(chapterId);
        expect(arrival.weights[chapterId]).toBe(1);
        expect(controller.cameraController.travelToPosition).toHaveBeenCalledWith(destination, 2200);
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
        expect(controller.selectedLevelId).toBe(level.id);
        expect(controller.nodeManager.nodes.get(level.id).pathPosition).toBe(level.pathPosition);
        expect(controller.nodeManager.setNodeSelected).toHaveBeenLastCalledWith(level.id, true);
        expect(controller.onLevelSelect).toHaveBeenCalledWith(level.id, {
            chapterId, settled: true, traveled: true,
        });
    });

    it.each([6, 35, 57])('parks an ordinary click on opener %i past its seam, focusing the orb', async (levelId) => {
        // Audit 2026-10-18: parked at its own progress, L6 sat in full 1->2 steam. The scenery
        // parks as an arrival does; the camera still comes forward to the orb where it was authored.
        const { controller, nodePosition } = createNavigationController();
        const level = registry.resolveLevelPresentation(levelId);
        controller.presentationLayout = layout;
        controller.nodeManager.nodes = new Map([[levelId, { config: level, pathPosition: level.pathPosition }]]);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: level.chapter });
        await controller.travelToLevel(levelId);
        const [destination] = controller.cameraController.setCurrentPosition.mock.calls[0];
        const arrival = resolveChapterArrivalProgress(level.chapter, level.pathPosition, layout.chapterPositions);
        expect(destination).toBe(arrival);
        expect(destination).toBeGreaterThan(level.pathPosition);
        expect(resolveChapterBlendState(destination, CHAPTER_CONFIGS, layout.chapterPositions).inSeam).toBe(false);
        expect(controller.cameraController.focusOnNode).toHaveBeenCalledWith(nodePosition, expect.any(Number), expect.any(Object));
    });

    it('parks an ordinary click on opener 49 inside The Tide without whipping backwards across the horizon', async () => {
        // P1-A: Orb 49 sits at the black hole mouth (0.8709) while its Tide park sits past the
        // 170 deg hairpin (0.8941). Calling focusOnNode on the pre-horizon mouth node flew 35.8 u
        // backwards out of the black hole; clicking Orb 49 now stays inside The Tide cleanly.
        const { controller } = createNavigationController();
        const level = registry.resolveLevelPresentation(49);
        controller.presentationLayout = layout;
        controller.nodeManager.nodes = new Map([[49, { config: level, pathPosition: level.pathPosition }]]);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 7 });
        await controller.travelToLevel(49);
        const [destination] = controller.cameraController.setCurrentPosition.mock.calls[0];
        const arrival = resolveChapterArrivalProgress(7, level.pathPosition, layout.chapterPositions);
        expect(destination).toBe(arrival);
        expect(destination).toBeGreaterThan(level.pathPosition);
        expect(resolveChapterBlendState(destination, CHAPTER_CONFIGS, layout.chapterPositions).inSeam).toBe(false);
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
    });

    it('parks an ordinary click on chapter 1\'s closing orb before its seam, focusing the orb', async () => {
        // 2026-11-27: parked at its own progress, L5 (an Earth Core orb) stood in chapter 2's
        // water. The scenery parks before the sea is drawn; the camera still comes to the orb,
        // looking back down the throat.
        const { controller, nodePosition } = createNavigationController();
        const level = registry.resolveLevelPresentation(5);
        controller.presentationLayout = layout;
        controller.nodeManager.nodes = new Map([[5, { config: level, pathPosition: level.pathPosition }]]);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 1 });
        await controller.travelToLevel(5);
        const [destination] = controller.cameraController.setCurrentPosition.mock.calls[0];
        expect(destination).toBe(resolveChapterArrivalProgress(1, level.pathPosition, layout.chapterPositions));
        expect(destination).toBeLessThan(level.pathPosition);
        const parked = resolveChapterBlendState(destination, CHAPTER_CONFIGS, layout.chapterPositions);
        expect(parked.inSeam).toBe(false);
        expect(parked.weights[1]).toBe(1);
        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.focusOnNode).toHaveBeenCalledWith(
            nodePosition,
            expect.any(Number),
            expect.objectContaining({ viewDir: expect.objectContaining({ isVector3: true }) }),
        );
    });

    it('keeps a mid-chapter orb at its authored position', async () => {
        const { controller } = createNavigationController();
        controller.presentationLayout = layout;
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        await controller.travelToLevel(6);
        expect(controller.cameraController.setCurrentPosition).toHaveBeenCalledWith(0.2);
    });

    it('moves beyond the seam even when its incoming chapter is already active', async () => {
        const { controller } = createNavigationController();
        const level = registry.resolveLevelPresentation(6);
        controller.presentationLayout = layout;
        controller.nodeManager.nodes.get(6).pathPosition = level.pathPosition;
        controller.cameraController.getCurrentPosition.mockReturnValue(level.pathPosition);
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        await controller.travelToLevel(6, { chapterArrival: true, focus: false, travelDuration: 0 });
        const [destination] = controller.cameraController.setCurrentPosition.mock.calls[0];
        expect(destination).toBeGreaterThan(level.pathPosition + seamHalfWidth(1));
        expect(controller.cameraController.travelToPosition).toHaveBeenCalledWith(destination, 0);
        expect(controller.onLevelSelect).toHaveBeenCalledWith(6, {
            chapterId: 2, settled: true, traveled: false,
        });
    });

    it('clamps a chapter vista before its outgoing seam using the live layout', () => {
        const customPositions = [...layout.chapterPositions];
        customPositions[2] = 0.11;
        const destination = resolveChapterArrivalProgress(2, 0.109, customPositions);
        expect(destination).toBeLessThan(customPositions[2] - seamHalfWidth(2));
        expect(destination).toBeGreaterThan(customPositions[1] + seamHalfWidth(1));
        const arrival = resolveChapterBlendState(destination, CHAPTER_CONFIGS, customPositions);
        expect(arrival.inSeam).toBe(false);
        expect(arrival.weights[2]).toBe(1);
    });

    it('keeps overlapping custom seam destinations inside their chapter and tolerates missing layouts', () => {
        const overlappingPositions = [...layout.chapterPositions];
        overlappingPositions[2] = 0.07;
        expect(resolveChapterArrivalProgress(2, 0.09, overlappingPositions)).toBe(0.07);
        expect(resolveChapterArrivalProgress(2, 0.0649)).toBe(0.0649);
    });

    it('retains panoramic follow framing on chapter travel without skipping selection or arrival', async () => {
        const { controller } = createNavigationController();
        await expect(controller.travelToLevel(6, { focus: false, travelDuration: 2200 })).resolves.toBe(true);
        // The player is waiting on the destination: its build goes ahead of the background ones.
        expect(controller._requestChapterEnvironment).toHaveBeenCalledWith(2, { urgent: true });
        expect(controller.cameraController.travelToPosition).toHaveBeenCalledWith(0.2, 2200);
        expect(controller.cameraController.setCurrentPosition).toHaveBeenCalledWith(0.2);
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
        expect(controller.nodeManager.setNodeSelected).toHaveBeenNthCalledWith(1, 5, false);
        expect(controller.nodeManager.setNodeSelected).toHaveBeenNthCalledWith(2, 6, true);
        expect(controller.onLevelSelect).toHaveBeenCalledWith(6, {
            chapterId: 2, settled: true, traveled: true,
        });
    });

    it('continues to focus the orb on ordinary map selection', async () => {
        const { controller, nodePosition } = createNavigationController();
        await expect(controller.travelToLevel(6)).resolves.toBe(true);
        // (520 ms until 2026-11-25: the settle into the close-up after a ride.)
        // (railProgress: the orb's, so chapter 6's far scene keeps pace with the eye's glide there.)
        expect(controller.cameraController.focusOnNode)
            .toHaveBeenCalledWith(nodePosition, ODYSSEY_ORB_GLIDE.settle, { viewDir: null, railProgress: 0.2 });
    });

    it('does not publish a panoramic arrival superseded during travel', async () => {
        const { controller } = createNavigationController();
        controller.cameraController.travelToPosition.mockImplementation(async () => {
            controller.selectionSequence += 1;
        });
        await expect(controller.travelToLevel(6, { focus: false })).resolves.toBe(false);
        expect(controller.cameraController.setCurrentPosition).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('follows the actual path within one chapter only when explicitly requested', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        const isPaused = vi.fn(() => false);
        await expect(controller.travelToLevel(6, {
            pathTravel: true, focus: false, travelDuration: 1500, isPaused,
        })).resolves.toBe(true);
        expect(controller.cameraController.travelToPosition).toHaveBeenCalledWith(0.2, 1500, {
            isCurrent: expect.any(Function), isPaused,
        });
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).toHaveBeenCalledWith(6, {
            chapterId: 2, settled: true, traveled: false,
        });
    });

    it('treats the minimum trip of a caller as a floor under the computed trip, never a cap', async () => {
        // Audit 2026-10-23: the journey's fixed 2.2 s ran the black hole's whole plunge, which
        // computeTravelDuration gives ~2.6 s more, in the time of an ordinary crossing.
        const { controller } = createNavigationController();
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        controller.cameraController.prefersReducedMotion = () => false;
        controller.computeTravelDuration = vi.fn(() => 4100);
        await controller.travelToLevel(6, { pathTravel: true, focus: false, minTravelDuration: 1500 });
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBe(4100);
        controller.computeTravelDuration = vi.fn(() => 950);
        await controller.travelToLevel(6, { pathTravel: true, focus: false, minTravelDuration: 1500 });
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBe(1500);
    });

    it('keeps ordinary same-chapter map selection unchanged', async () => {
        const { controller, nodePosition } = createNavigationController();
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        await expect(controller.travelToLevel(6)).resolves.toBe(true);
        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        // One glide from close-up to close-up, timed by the way (a fixed 800 ms until 2026-11-25).
        const [, glide] = controller.cameraController.focusOnNode.mock.calls.at(-1);
        expect(controller.cameraController.focusOnNode)
            .toHaveBeenCalledWith(nodePosition, glide, { viewDir: null, railProgress: 0.2 });
        expect(glide).toBeGreaterThanOrEqual(ODYSSEY_ORB_GLIDE.least);
        expect(glide).toBeLessThanOrEqual(ODYSSEY_ORB_GLIDE.most);
    });

    it('gives a trip the player asks for across chapters its time, and leaves measured rides alone', async () => {
        // Measured 2026-11-25: an arrow key to the next chapter rode 254 u of rail in 1.2 s.
        const { controller } = createNavigationController();
        controller.cameraController.prefersReducedMotion = () => false;
        controller.computeTravelDuration = vi.fn(() => 1160);
        await controller.travelToLevel(6);
        const asked = ODYSSEY_ORB_GLIDE.tripBase + ((0.2 - 0.1) * ODYSSEY_ORB_GLIDE.tripPerJourney);
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBeCloseTo(asked, 6);
        expect(asked).toBeGreaterThan(2200);
        // The journey's own flow from an orb to the next keeps its measure...
        await controller.travelToLevel(6, { pathTravel: true, focus: false, minTravelDuration: 1500 });
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBe(1500);
        // ...a longer computed trip (the dive, the breach) is never shortened...
        controller.computeTravelDuration = vi.fn(() => 5200);
        await controller.travelToLevel(6);
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBe(5200);
        // ...and reduced motion still cuts.
        controller.cameraController.prefersReducedMotion = () => true;
        await controller.travelToLevel(6);
        expect(controller.cameraController.travelToPosition.mock.calls.at(-1)[1]).toBe(0);
        expect(controller.cameraController.focusOnNode.mock.calls.at(-1)[1]).toBe(0);
    });

    it('times a glide inside a chapter by how far the eye has to go', async () => {
        const { controller, nodePosition } = createNavigationController();
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        controller.cameraController.config = { focusDistance: 10 };
        const glideFrom = async (distance) => {
            controller.camera = { position: nodePosition.clone().add(new THREE.Vector3(0, 0, distance)) };
            await controller.travelToLevel(6);
            return controller.cameraController.focusOnNode.mock.calls.at(-1)[1];
        };
        // A neighbour 33 u off: a fixed 800 ms until 2026-11-25, 100 u/s through the middle.
        expect(await glideFrom(43)).toBe(ODYSSEY_ORB_GLIDE.least + (33 * ODYSSEY_ORB_GLIDE.perUnit));
        expect(await glideFrom(10)).toBe(ODYSSEY_ORB_GLIDE.least);
        expect(await glideFrom(400)).toBe(ODYSSEY_ORB_GLIDE.most);
        expect(await glideFrom(43)).toBeGreaterThan(1600);
    });

    it('passes a zero-duration authored seek for reduced-motion source framing', async () => {
        const { controller } = createNavigationController();
        await expect(controller.travelToLevel(6, {
            pathTravel: true, focus: false, travelDuration: 0,
        })).resolves.toBe(true);
        expect(controller.cameraController.travelToPosition).toHaveBeenCalledWith(0.2, 0, {
            isCurrent: expect.any(Function), isPaused: undefined,
        });
    });

    it('does not start travel when cancelled while its environment is preparing', async () => {
        const { controller } = createNavigationController();
        controller._requestChapterEnvironment.mockImplementation(async () => controller.cancelTravel());
        await expect(controller.travelToLevel(6, { pathTravel: true })).resolves.toBe(false);
        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.setFollowMode).toHaveBeenCalledOnce();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it.each([
        'failed', 'already pending', 'completed without an environment',
    ])('does not move into a destination whose request %s', async (state) => {
        const { controller } = createNavigationController();
        controller.environmentManager.environments.delete(2);
        controller.pendingChapterLoads = new Set(state === 'already pending' ? [2] : []);
        controller.environmentManager.createChapterEnvironment = state === 'failed'
            ? vi.fn().mockRejectedValue(new Error('chapter unavailable'))
            : vi.fn().mockResolvedValue(null);
        controller.environmentManager.updateVisibility = vi.fn();
        controller._queueChapterPrewarm = vi.fn();
        controller._requestChapterEnvironment = OdysseyBoardController.prototype._requestChapterEnvironment;

        await expect(controller.travelToLevel(6, { chapterArrival: true, focus: false })).resolves.toBe(false);

        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.setCurrentPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
        expect(controller.environmentManager.createChapterEnvironment)
            .toHaveBeenCalledTimes(state === 'already pending' ? 0 : 1);
    });

    it('also guards same-chapter path travel when its environment is absent', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.getBlendState.mockReturnValue({ activeChapter: 2 });
        controller.environmentManager.environments.delete(2);
        controller._requestChapterEnvironment.mockResolvedValue(false);

        await expect(controller.travelToLevel(6, { pathTravel: true, focus: false })).resolves.toBe(false);

        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.setCurrentPosition).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('accepts a destination created while the request was awaited', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.environments.delete(2);
        controller._requestChapterEnvironment.mockImplementation(async () => {
            controller.environmentManager.environments.set(2, { prewarmed: false, _renderWarmed: false });
            return true;
        });

        await expect(controller.travelToLevel(6, { pathTravel: true, focus: false })).resolves.toBe(true);

        expect(controller.cameraController.travelToPosition).toHaveBeenCalledOnce();
    });

    it('keeps existing destinations usable without requiring a completed background render-warm', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.environments.set(2, { prewarmed: true, _renderWarmed: false });

        await expect(controller.travelToLevel(6, { pathTravel: true, focus: false })).resolves.toBe(true);

        expect(controller.cameraController.travelToPosition).toHaveBeenCalledOnce();
    });

    it('accepts a suppressed destination supplied by the active continuous world', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.environments.delete(2);
        controller.environmentManager.suppressedChapters.add(2);
        controller.oneWorld = { group: new THREE.Group() };
        controller._requestChapterEnvironment.mockResolvedValue(true);

        await expect(controller.travelToLevel(6, { pathTravel: true, focus: false })).resolves.toBe(true);

        expect(controller.cameraController.travelToPosition).toHaveBeenCalledOnce();
    });

    it('does not treat a suppressed destination as ready without a built continuous world', async () => {
        const { controller } = createNavigationController();
        controller.environmentManager.environments.delete(2);
        controller.environmentManager.suppressedChapters.add(2);
        controller.oneWorld = null;
        controller._requestChapterEnvironment.mockResolvedValue(true);

        await expect(controller.travelToLevel(6, { pathTravel: true, focus: false })).resolves.toBe(false);

        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.setCurrentPosition).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('does not publish an arrival when the camera reports cancellation', async () => {
        const { controller } = createNavigationController();
        controller.cameraController.travelToPosition.mockResolvedValue(false);
        await expect(controller.travelToLevel(6, { pathTravel: true })).resolves.toBe(false);
        expect(controller.cameraController.setCurrentPosition).not.toHaveBeenCalled();
        expect(controller.cameraController.focusOnNode).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('checks flow ownership again after environment preparation and after camera focus', async () => {
        const { controller } = createNavigationController();
        let current = true;
        controller._requestChapterEnvironment.mockImplementation(async () => { current = false; });
        await expect(controller.travelToLevel(6, { isCurrent: () => current })).resolves.toBe(false);
        expect(controller.cameraController.travelToPosition).not.toHaveBeenCalled();
        current = true;
        controller._requestChapterEnvironment.mockResolvedValue(true);
        controller.cameraController.focusOnNode.mockImplementation(async () => { current = false; });
        await expect(controller.travelToLevel(6, { isCurrent: () => current })).resolves.toBe(false);
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('does not change selection for an already-stale or disposed owner', async () => {
        const { controller } = createNavigationController();
        await expect(controller.travelToLevel(6, { isCurrent: () => false })).resolves.toBe(false);
        controller._disposed = true;
        await expect(controller.travelToLevel(6)).resolves.toBe(false);
        expect(controller.selectedLevelId).toBe(5);
        expect(controller.nodeManager.setNodeSelected).not.toHaveBeenCalled();
        expect(controller.onLevelSelect).not.toHaveBeenCalled();
    });

    it('cancels camera motion and momentum when navigation ownership is released', () => {
        const { controller } = createNavigationController();
        controller.cameraController.travelModel = { velocity: 1, inputVelocity: 2 };
        controller.cancelTravel();
        expect(controller.selectionSequence).toBe(1);
        expect(controller.cameraController.setFollowMode).toHaveBeenCalledOnce();
        expect(controller.cameraController.travelModel).toEqual({ velocity: 0, inputVelocity: 0 });
    });
});

describe('OdysseyBoardController wheel routing', () => {
    beforeEach(() => {
        vi.stubGlobal('window', {
            innerHeight: 720,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
        vi.stubGlobal('document', {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            body: {},
            documentElement: {},
            elementFromPoint: vi.fn(() => null),
        });
        vi.stubGlobal('getComputedStyle', vi.fn((element) => element?.__style || {
            overflowY: 'visible',
            overflow: 'visible',
        }));
    });

    it('retains a live settings reader for the resident world camera', () => {
        let reducedMotion = false;
        const getReducedMotion = () => reducedMotion;
        const controller = new OdysseyBoardController({}, { getReducedMotion });
        expect(controller.getReducedMotion).toBe(getReducedMotion);
        expect(controller.getReducedMotion()).toBe(false);
        reducedMotion = true;
        expect(controller.getReducedMotion()).toBe(true);
    });

    it('reads the current global game setting when no explicit settings reader is supplied', () => {
        window.settings = { reducedMotion: false };
        const controller = new OdysseyBoardController({});
        expect(controller.getReducedMotion()).toBe(false);
        window.settings = { reducedMotion: true };
        expect(controller.getReducedMotion()).toBe(true);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('routes wheel input from canvas, header, and level panel targets', () => {
        const container = {
            clientHeight: 720,
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                right: 1280,
                bottom: 720,
            }),
        };
        const controller = new OdysseyBoardController(container);
        controller.isActive = true;
        controller.isRenderingPaused = false;
        controller.cameraController = {
            scroll: vi.fn(),
        };

        const targets = [
            createTarget(),
            createTarget(),
            createTarget(),
        ];

        targets.forEach((target, index) => {
            const preventDefault = vi.fn();
            controller.onWheel({
                target,
                clientX: 100 + (index * 40),
                clientY: 120 + (index * 20),
                deltaY: 120,
                deltaMode: 0,
                ctrlKey: false,
                preventDefault,
            });
            expect(preventDefault).toHaveBeenCalledTimes(1);
        });

        expect(controller.cameraController.scroll).toHaveBeenCalledTimes(3);
        expect(controller.cameraController.scroll).toHaveBeenNthCalledWith(1, 0.12);
        expect(controller.cameraController.scroll).toHaveBeenNthCalledWith(2, 0.12);
        expect(controller.cameraController.scroll).toHaveBeenNthCalledWith(3, 0.12);
    });

    it('answers a scroll once: the wheel events that follow at the same place take the answer, for a moment', () => {
        // (Perf audit 2026-12-11: each wheel event asked the page where the map lies and what
        // scrolls round the pointer, and the browser laid the page out again in every frame.)
        const rect = {
            left: 0, top: 0, right: 1280, bottom: 720,
        };
        const container = { clientHeight: 720, getBoundingClientRect: vi.fn(() => rect) };
        const controller = new OdysseyBoardController(container);
        controller.isActive = true;
        controller.isRenderingPaused = false;
        let now = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        const asked = () => container.getBoundingClientRect.mock.calls.length;
        const map = createTarget();
        const at = (target, clientX = 300, clientY = 200) => controller.shouldHandleWheelEvent({ target, clientX, clientY });

        expect(at(map)).toBe(true);
        expect(asked()).toBe(1);
        // A frame later, and a few more: the same scroll, not asked again.
        for (let k = 0; k < 10; k += 1) {
            now += 4.2;
            expect(at(map)).toBe(true);
        }
        expect(asked()).toBe(1);
        // The answer is let go after ODYSSEY_WHEEL_ROUTE_HOLD_MS, counted from when it was given.
        now = 1000 + ODYSSEY_WHEEL_ROUTE_HOLD_MS;
        expect(at(map)).toBe(true);
        expect(asked()).toBe(2);
        // Another place or another element is another question, at once.
        now += 1;
        expect(at(map, 301, 200)).toBe(true);
        expect(asked()).toBe(3);
        const locked = createTarget({ parent: createTarget({ wheelLock: true }) });
        now += 1;
        expect(at(locked, 301, 200)).toBe(false);
        expect(asked()).toBe(4);
        // A "no" stands as long as a "yes" does (a sheet under the pointer scrolls itself).
        now += 1;
        expect(at(locked, 301, 200)).toBe(false);
        expect(asked()).toBe(4);
        // A paused or inactive board says no at once, whatever it answered a moment ago,
        // and asks afresh when it is back.
        now += 1;
        expect(at(map, 5, 5)).toBe(true);
        controller.isRenderingPaused = true;
        expect(at(map, 5, 5)).toBe(false);
        controller.isRenderingPaused = false;
        const before = asked();
        expect(at(map, 5, 5)).toBe(true);
        expect(asked()).toBe(before + 1);
        // A clock that steps back (a page restored) never keeps an old answer alive.
        now -= 500;
        expect(at(map, 5, 5)).toBe(true);
        expect(asked()).toBe(before + 2);
    });

    it('reads the map\'s height only for a wheel delta counted in pages', () => {
        const height = vi.fn(() => 720);
        const container = {
            getBoundingClientRect: () => ({
                left: 0, top: 0, right: 1280, bottom: 720,
            }),
        };
        Object.defineProperty(container, 'clientHeight', { get: height });
        const controller = new OdysseyBoardController(container);
        controller.isActive = true;
        controller.isRenderingPaused = false;
        controller.cameraController = { scroll: vi.fn() };
        const wheel = (deltaY, deltaMode) => controller.onWheel({
            target: createTarget(), clientX: 100, clientY: 100, deltaY, deltaMode, ctrlKey: false, preventDefault: vi.fn(),
        });
        // Pixels and lines: the height is not asked for, and the scroll is what it was.
        wheel(120, 0);
        wheel(3, 1);
        expect(height).not.toHaveBeenCalled();
        expect(controller.cameraController.scroll).toHaveBeenNthCalledWith(1, 0.12);
        expect(controller.cameraController.scroll).toHaveBeenNthCalledWith(2, 0.048);
        // Pages: measured against the map's height (and clamped as ever).
        wheel(0.1, 2);
        expect(height).toHaveBeenCalledTimes(1);
        expect(controller.cameraController.scroll.mock.calls[2][0]).toBeCloseTo(0.072, 6);
    });

    it('does not route wheel input into locked or scrollable overlays', () => {
        const containerRect = {
            left: 0,
            top: 0,
            right: 1280,
            bottom: 720,
        };
        const lockedOverlay = createTarget({ wheelLock: true });
        const lockedChild = createTarget({ parent: lockedOverlay });
        const scrollablePanel = createTarget({
            overflowY: 'auto',
            clientHeight: 200,
            scrollHeight: 640,
        });
        const scrollableChild = createTarget({ parent: scrollablePanel });

        expect(shouldRouteOdysseyWheel({
            isActive: true,
            isRenderingPaused: false,
            containerRect,
            target: lockedChild,
            clientX: 320,
            clientY: 180,
        })).toBe(false);

        expect(shouldRouteOdysseyWheel({
            isActive: true,
            isRenderingPaused: false,
            containerRect,
            target: scrollableChild,
            clientX: 320,
            clientY: 180,
        })).toBe(false);
    });

    it('normalizes wheel delta modes and clamps extreme input', () => {
        expect(normalizeOdysseyWheelDelta({
            deltaY: 120,
            deltaMode: 0,
            ctrlKey: false,
        }, 720)).toBeCloseTo(0.12, 5);

        expect(normalizeOdysseyWheelDelta({
            deltaY: 3,
            deltaMode: 1,
            ctrlKey: false,
        }, 720)).toBeCloseTo(0.048, 5);

        expect(normalizeOdysseyWheelDelta({
            deltaY: 1,
            deltaMode: 2,
            ctrlKey: false,
        }, 720)).toBeCloseTo(0.24, 5);

        expect(normalizeOdysseyWheelDelta({
            deltaY: 9999,
            deltaMode: 0,
            ctrlKey: false,
        }, 720)).toBeCloseTo(0.24, 5);

        expect(normalizeOdysseyWheelDelta({
            deltaY: 120,
            deltaMode: 0,
            ctrlKey: true,
        }, 720)).toBe(0);
    });

    it('registers and removes stable interaction listeners deterministically', () => {
        const canvas = createCanvas();
        const controller = new OdysseyBoardController({
            clientWidth: 1280,
            clientHeight: 720,
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                right: 1280,
                bottom: 720,
            }),
        });
        controller.renderer = {
            domElement: canvas,
            dispose: vi.fn(),
        };
        controller.scene = {
            traverse: vi.fn(),
        };
        controller.composer = {
            dispose: vi.fn(),
        };
        controller.postProcessingStack = {
            dispose: vi.fn(),
        };
        controller.environmentManager = {
            dispose: vi.fn(),
        };
        controller.pathRenderer = {
            dispose: vi.fn(),
        };
        controller.nodeManager = {
            dispose: vi.fn(),
        };

        controller.setupInteraction();
        controller.setupInteraction();

        // mousemove, mouseleave (the look around re-centres), click and the three touch events.
        expect(canvas.addEventListener).toHaveBeenCalledTimes(6);
        expect(document.addEventListener).toHaveBeenCalledTimes(1);
        expect(document.addEventListener).toHaveBeenCalledWith(
            'wheel',
            controller.boundHandlers.wheel,
            { capture: true, passive: false },
        );
        expect(window.addEventListener).toHaveBeenCalledTimes(1);
        expect(window.addEventListener).toHaveBeenCalledWith(
            'resize',
            controller.boundHandlers.resize,
        );

        controller.dispose();

        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'mousemove',
            controller.boundHandlers.mousemove,
        );
        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'mouseleave',
            controller.boundHandlers.mouseleave,
        );
        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'click',
            controller.boundHandlers.click,
        );
        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'touchstart',
            controller.boundHandlers.touchstart,
        );
        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'touchmove',
            controller.boundHandlers.touchmove,
        );
        expect(canvas.removeEventListener).toHaveBeenCalledWith(
            'touchend',
            controller.boundHandlers.touchend,
        );
        expect(document.removeEventListener).toHaveBeenCalledWith(
            'wheel',
            controller.boundHandlers.wheel,
            { capture: true, passive: false },
        );
        expect(window.removeEventListener).toHaveBeenCalledWith(
            'resize',
            controller.boundHandlers.resize,
        );
    });
});

describe('OdysseyBoardController presentation layout', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('uses injected chapter positions when panning to a chapter', async () => {
        const controller = new OdysseyBoardController({
            clientWidth: 1280,
            clientHeight: 720,
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                right: 1280,
                bottom: 720,
            }),
        });
        controller.presentationLayout = {
            levelPositions: [0, 0.1, 0.2],
            chapterPositions: [0, 0.12, 0.33, 0.66, 1],
            totalLevels: 3,
            chapterRanges: [],
        };
        controller.environmentManager = {};
        controller._requestChapterEnvironment = vi.fn().mockResolvedValue(true);
        controller.cameraController = {
            panToPosition: vi.fn().mockResolvedValue(true),
        };

        await controller.panToChapter(3, 900);

        expect(controller._requestChapterEnvironment).toHaveBeenCalledWith(3, { urgent: true });
        expect(controller.cameraController.panToPosition).toHaveBeenCalledWith(0.33, 900);
    });

    it('applies a live layout override to path, nodes, camera, and chapter seams', async () => {
        const controller = new OdysseyBoardController({
            clientWidth: 1280,
            clientHeight: 720,
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                right: 1280,
                bottom: 720,
            }),
        });
        const initialCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 10, -10),
            new THREE.Vector3(0, 20, -20),
        ]);
        const nextCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-5, 15, -10),
            new THREE.Vector3(-15, 30, -40),
        ]);

        controller.levelData = [
            {
                id: 1, chapter: 1, pathPosition: 0.0, name: 'One',
            },
            {
                id: 2, chapter: 1, pathPosition: 0.2, name: 'Two',
            },
            {
                id: 3, chapter: 2, pathPosition: 0.4, name: 'Three',
            },
        ];
        controller.presentationLayout = {
            controlPoints: [
                { x: 0, y: 0, z: 0 },
                { x: 0, y: 10, z: -10 },
                { x: 0, y: 20, z: -20 },
            ],
            levelPositionsById: { 1: 0, 2: 0.2, 3: 0.4 },
            levelPositions: [0, 0.2, 0.4],
            chapterPositions: [0, 0.4, 1],
            totalLevels: 3,
            chapterRanges: [
                {
                    chapterId: 1,
                    startLevelId: 1,
                    endLevelId: 2,
                    startPosition: 0,
                    endPosition: 0.4,
                },
                {
                    chapterId: 2,
                    startLevelId: 3,
                    endLevelId: 3,
                    startPosition: 0.4,
                    endPosition: 1,
                },
            ],
        };
        controller.progressData = {
            furthestLevel: 3,
            levelProgress: {},
        };
        controller.pathRenderer = {
            pathCurve: initialCurve,
            rebuildPath: vi.fn(async () => {
                controller.pathRenderer.pathCurve = nextCurve;
            }),
            // The re-laid-out nodes move along the path, so the override re-syncs the lit
            // frontier (seamless pass): the renderer takes the furthest node's path position.
            setProgress: vi.fn(),
            setFocus: vi.fn(),
        };
        controller.nodeManager = {
            updateLayout: vi.fn(),
            updateFromProgress: vi.fn(),
            getFrontierPathPosition: vi.fn(() => 0.44),
        };
        controller.cameraController = {
            getCurrentPosition: vi.fn(() => 0.25),
            applyLayout: vi.fn(),
        };
        controller.environmentManager = {
            setChapterPositions: vi.fn(),
            updateVisibility: vi.fn(),
            updateGlobalEnvironment: vi.fn(),
        };

        await controller.applyLayoutOverride({
            controlPoints: [
                { x: 0, y: 0, z: 0 },
                { x: -5, y: 15, z: -10 },
                { x: -15, y: 30, z: -40 },
            ],
            levelPositionsById: { 1: 0.0, 2: 0.24, 3: 0.44 },
        });

        expect(controller.pathRenderer.rebuildPath).toHaveBeenCalledTimes(1);
        expect(controller.presentationLayout.levelPositions).toEqual([0, 0.24, 0.44]);
        expect(controller.presentationLayout.chapterPositions).toEqual([0, 0.44, 1]);
        expect(controller.nodeManager.updateLayout).toHaveBeenCalledWith(
            expect.arrayContaining([
                expect.objectContaining({ id: 2, pathPosition: 0.24 }),
            ]),
            nextCurve,
        );
        expect(controller.cameraController.applyLayout).toHaveBeenCalledWith(nextCurve, expect.objectContaining({
            levelPositions: [0, 0.24, 0.44],
            chapterPositions: [0, 0.44, 1],
            preservePosition: 0.25,
        }));
        expect(controller.environmentManager.setChapterPositions).toHaveBeenCalledWith([0, 0.44, 1]);
        // The lit frontier follows the furthest node's NEW path position, not a level fraction.
        expect(controller.pathRenderer.setProgress).toHaveBeenCalledWith(0.44);
    });
});
