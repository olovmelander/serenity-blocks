import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    OdysseyCharmIconStage, OdysseyCharmIconTray, createOdysseyCharmIconNode, createOdysseyCharmIconRenderer,
    disposeOdysseyCharmIconStage, getOdysseyCharmIconStage,
} from '../../src/ui/odyssey/odyssey-charm-icon-stage.js';
import {
    ODYSSEY_CHARM_ICON_IDS, createOdysseyCharmIcon, createOdysseyCharmIconCamera, createOdysseyCharmIconLights,
} from '../../src/rendering/odyssey/odyssey-charm-icons.js';

function fakeRenderer({ failRender = false } = {}) {
    const calls = [];
    return {
        calls,
        autoClear: true,
        backend: { isWebGPUBackend: true },
        domElement: { tag: 'canvas', width: 0, height: 0 },
        setClearColor: vi.fn(),
        setPixelRatio: vi.fn(),
        setSize: vi.fn((width, height) => calls.push(['size', width, height])),
        setScissorTest: vi.fn((on) => calls.push(['scissorTest', on])),
        setViewport: vi.fn((...args) => calls.push(['viewport', ...args])),
        setScissor: vi.fn((...args) => calls.push(['scissor', ...args])),
        clear: vi.fn(() => calls.push(['clear'])),
        render: vi.fn(() => {
            if (failRender) throw new Error('device lost');
            calls.push(['render']);
        }),
        dispose: vi.fn(async () => {}),
    };
}

/** A slot canvas in a box, as a sheet or a chip would hold it. */
function fakeCanvas(width, height, { connected = true, context = true } = {}) {
    const host = { dataset: {} };
    const ctx = { clearRect: vi.fn(), drawImage: vi.fn() };
    const canvas = {
        tag: 'canvas',
        width: 0,
        height: 0,
        isConnected: connected,
        parentElement: host,
        getBoundingClientRect: () => ({ width, height }),
        getContext: () => (context ? ctx : null),
    };
    return { canvas, ctx, host };
}

function stubDom() {
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => { frames.push(callback); return frames.length; }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('document', {
        hidden: false,
        createElement: (tag) => ({
            tag,
            width: 0,
            height: 0,
            className: '',
            textContent: '',
            dataset: {},
            isConnected: true,
            children: [],
            parentElement: null,
            setAttribute: vi.fn(),
            appendChild(child) {
                child.parentElement = this;
                this.children.push(child);
                return child;
            },
            getContext: () => ({ clearRect: vi.fn(), drawImage: vi.fn() }),
            getBoundingClientRect: () => ({ width: 24, height: 24 }),
            remove: vi.fn(),
        }),
    });
    return frames;
}

describe('The charm icon scene', () => {
    it('builds every charm as a group on a state ring that stays level, and lights it by state', () => {
        ODYSSEY_CHARM_ICON_IDS.forEach((id) => {
            const icon = createOdysseyCharmIcon(id);
            expect(icon.id).toBe(id);
            expect(icon.group.children).toHaveLength(2);
            icon.setState('armed');
            expect(icon.getState()).toBe('armed');
            expect(icon.uniforms.uRing.value).toBe(1);
            icon.setState('used');
            expect(icon.uniforms.uDim.value).toBe(1);
            icon.setState('nonsense');
            expect(icon.getState()).toBe('ready');
            icon.update(2);
            expect(icon.uniforms.uSpin.value).toBeCloseTo(0.8);
            icon.dispose();
        });
        expect(createOdysseyCharmIcon('unknown')).toBeNull();
        const lights = createOdysseyCharmIconLights();
        expect(lights.lights).toHaveLength(2);
        lights.dispose();
        const camera = createOdysseyCharmIconCamera(2);
        expect(camera.right).toBeCloseTo(2.44);
    });
});

describe('The charm icon stage', () => {
    let frames;
    beforeEach(() => {
        frames = stubDom();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        disposeOdysseyCharmIconStage();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('draws each showing slot’s icon into a tile of its own canvas and copies it into the slot', async () => {
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer, pixelRatio: 2 });
        const tide = fakeCanvas(40, 40);
        const hidden = fakeCanvas(0, 0); // display: none — not drawn
        const hearth = fakeCanvas(24, 30);
        const handles = [
            stage.mount(tide.canvas, 'tide'),
            stage.mount(hidden.canvas, 'still-air'),
            stage.mount(hearth.canvas, 'hearth', { state: 'armed' }),
        ];
        expect(handles.every(Boolean)).toBe(true);
        expect(stage.mount(fakeCanvas(10, 10, { context: false }).canvas, 'tide')).toBeNull();
        expect(stage.mount(fakeCanvas(10, 10).canvas, 'bogus')).toBeNull();
        expect(await stage.init()).toBe(true);
        expect(stage.getDiagnostics()).toMatchObject({
            backend: 'webgpu', ready: true, icons: [...ODYSSEY_CHARM_ICON_IDS], slots: 3,
        });
        expect(renderer.setPixelRatio).toHaveBeenCalledWith(1);
        expect(frames).toHaveLength(1); // the loop is armed
        renderer.calls.length = 0;
        stage.frame(1000);
        // Two tiles at device pixels (ratio 2), side by side, in one canvas as wide as both.
        expect(renderer.calls).toContainEqual(['size', 128, 80]);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        expect(renderer.calls).toContainEqual(['viewport', 0, 0, 80, 80]);
        expect(renderer.calls).toContainEqual(['scissor', 0, 0, 80, 80]);
        expect(renderer.calls).toContainEqual(['viewport', 80, 0, 48, 60]);
        expect(renderer.calls.filter(([kind]) => kind === 'clear')).toHaveLength(1);
        expect(renderer.calls[1]).toEqual(['scissorTest', false]);
        expect(renderer.calls.at(-1)).toEqual(['scissorTest', false]);
        // Each slot's canvas takes its tile, and its box shows the icon instead of the glyph.
        expect([tide.canvas.width, tide.canvas.height]).toEqual([80, 80]);
        expect(tide.ctx.drawImage).toHaveBeenCalledWith(renderer.domElement, 0, 0, 80, 80, 0, 0, 80, 80);
        expect(hearth.ctx.drawImage).toHaveBeenCalledWith(renderer.domElement, 80, 0, 48, 60, 0, 0, 48, 60);
        expect(tide.host.dataset.charmIcon).toBe('live');
        expect(hidden.host.dataset.charmIcon).toBeUndefined();
        expect(stage.icons.get('hearth').getState()).toBe('armed');
        // The loop: a frame at most every 33 ms, none while the page is hidden.
        renderer.render.mockClear();
        frames[0](1000);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        renderer.render.mockClear();
        frames.at(-1)(1010);
        expect(renderer.render).not.toHaveBeenCalled();
        frames.at(-1)(1050);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        document.hidden = true;
        renderer.render.mockClear();
        frames.at(-1)(1100);
        expect(renderer.render).not.toHaveBeenCalled();
        document.hidden = false;
        // A state change reaches the next frame; a released slot is not drawn and loses its flag.
        handles[0].setState('used');
        handles[2].release();
        renderer.render.mockClear();
        frames.at(-1)(1200);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(stage.icons.get('tide').getState()).toBe('used');
        expect(hearth.host.dataset.charmIcon).toBeUndefined();
        // A slot whose canvas has left the document is released on its own.
        tide.canvas.isConnected = false;
        frames.at(-1)(1300);
        expect(stage.getDiagnostics().slots).toBe(1);
        stage.dispose();
        expect(renderer.dispose).toHaveBeenCalledOnce();
        expect(cancelAnimationFrame).toHaveBeenCalled();
    });

    it('draws nothing for a slot that is laid out but not showing (the header under the navigator)', async () => {
        // The map's header keeps its layout under the navigator (visibility:hidden, opacity 0),
        // so its slots kept their boxes and were drawn, 30 times a second, for nobody.
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const header = fakeCanvas(24, 24);
        let showing = false;
        header.canvas.checkVisibility = vi.fn(() => showing);
        const card = fakeCanvas(40, 40);
        card.canvas.checkVisibility = () => true;
        stage.mount(header.canvas, 'tide');
        stage.mount(card.canvas, 'hearth');
        expect(await stage.init()).toBe(true);
        stage.frame(1000);
        expect(renderer.render).toHaveBeenCalledTimes(1); // the card, not the hidden header
        expect(header.ctx.drawImage).not.toHaveBeenCalled();
        expect(header.canvas.checkVisibility).toHaveBeenCalledWith({ visibilityProperty: true, opacityProperty: true });
        showing = true; // the navigator closes
        renderer.render.mockClear();
        stage.frame(1040);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        expect(header.ctx.drawImage).toHaveBeenCalled();
        stage.dispose();
    });

    it('sizes slots from their observed boxes instead of reading layout every frame', async () => {
        // Audit 2026-10-23: a getBoundingClientRect per slot on every drawn frame (30 a second).
        let observe = null;
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback) { observe = callback; }

            observe() {}

            unobserve() {}

            disconnect() {}
        });
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer, pixelRatio: 1 });
        const tide = fakeCanvas(40, 40);
        const reads = vi.spyOn(tide.canvas, 'getBoundingClientRect');
        stage.mount(tide.canvas, 'tide');
        expect(await stage.init()).toBe(true);
        stage.frame(1000);
        expect(renderer.render).not.toHaveBeenCalled(); // no box reported yet
        observe([{ target: tide.canvas, contentRect: { width: 40, height: 40 } }]);
        stage.frame(1033);
        expect(renderer.calls).toContainEqual(['size', 40, 40]);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        stage.frame(1066);
        expect(reads).not.toHaveBeenCalled();
        stage.dispose();
    });

    it('creates its pipelines before its first frame, off the frame (perf audit 2026-10-28)', async () => {
        // Its first frame lands on the map's reveal for a save holding a charm: pipelines made
        // there were made synchronously, on the GPU process the reveal is drawn on (ADR-0020).
        let finishCompile;
        const renderer = fakeRenderer();
        renderer.compileAsync = vi.fn(() => new Promise((resolve) => { finishCompile = resolve; }));
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const slot = fakeCanvas(24, 24);
        stage.mount(slot.canvas, 'tide');
        const ready = stage.init();
        await vi.waitFor(() => expect(renderer.compileAsync).toHaveBeenCalledOnce());
        expect(renderer.compileAsync).toHaveBeenCalledWith(stage.scene, stage.camera);
        expect(renderer.calls).toContainEqual(['size', 1, 1]); // nothing is made at a size of zero
        stage.frame(100);
        expect(renderer.render).not.toHaveBeenCalled(); // the glyph shows meanwhile
        expect(slot.host.dataset.charmIcon).toBeUndefined();
        finishCompile();
        expect(await ready).toBe(true);
        stage.frame(200);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(slot.host.dataset.charmIcon).toBe('live');
        stage.dispose();
    });

    it('compiles every icon, not the one its camera frames (perf audit 2026-12-09)', async () => {
        // three leaves an object outside the camera's view out of a compile, and the camera frames
        // one icon of four: the other three were compiled under the gate of the first orb.
        const culledDuring = [];
        let finishCompile;
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const meshes = () => {
            const found = [];
            stage.scene.traverse((object) => { if (object.isMesh) found.push(object); });
            return found;
        };
        renderer.compileAsync = vi.fn(() => {
            culledDuring.push(...meshes().map((mesh) => mesh.frustumCulled));
            return new Promise((resolve) => { finishCompile = resolve; });
        });
        const ready = stage.init();
        await vi.waitFor(() => expect(renderer.compileAsync).toHaveBeenCalledOnce());
        expect(culledDuring.length).toBeGreaterThanOrEqual(ODYSSEY_CHARM_ICON_IDS.length * 2);
        expect(culledDuring.every((culled) => culled === false)).toBe(true);
        // Still in view while the compile runs; culled again once it has landed.
        expect(meshes().every((mesh) => mesh.frustumCulled === false)).toBe(true);
        finishCompile();
        expect(await ready).toBe(true);
        expect(meshes().every((mesh) => mesh.frustumCulled === true)).toBe(true);
        stage.dispose();

        // Rolled back (?charmIconsWholeWarm=0): the compile sees what the camera sees.
        const culledBefore = [];
        const old = fakeRenderer();
        const before = new OdysseyCharmIconStage({ createRenderer: async () => old, wholeWarm: false });
        old.compileAsync = vi.fn(async () => {
            before.scene.traverse((object) => { if (object.isMesh) culledBefore.push(object.frustumCulled); });
        });
        expect(await before.init()).toBe(true);
        expect(culledBefore.length).toBeGreaterThan(0);
        expect(culledBefore.every((culled) => culled === true)).toBe(true);
        before.dispose();
    });

    it('warms the studio’s mipmap pipeline, then draws one unseen frame under an async session', async () => {
        // three's output pass and its mipmap pipeline are not part of a compileAsync: they were
        // made, synchronously, on the first frame a slot showed (the map's reveal).
        const order = [];
        const renderer = fakeRenderer();
        renderer.compileAsync = vi.fn(async () => { order.push('compile'); });
        const session = {
            settle: vi.fn(async () => { order.push('settle'); return true; }),
            end: vi.fn(() => { order.push('end'); }),
        };
        const warmMipmaps = vi.fn(async () => { order.push('mipmaps'); return 1; });
        let culledInWarmFrame = null;
        const stage = new OdysseyCharmIconStage({
            createRenderer: async () => renderer,
            warmMipmaps,
            beginWarmSession: vi.fn(async (owner) => {
                order.push('session');
                expect(owner).toMatchObject({ renderer, _prewarmHidden: true });
                return session;
            }),
        });
        renderer.render.mockImplementation(() => {
            order.push('render');
            culledInWarmFrame = [];
            stage.scene.traverse((object) => { if (object.isMesh) culledInWarmFrame.push(object.frustumCulled); });
        });
        const slot = fakeCanvas(24, 24);
        stage.mount(slot.canvas, 'tide');
        expect(await stage.init()).toBe(true);
        expect(order).toEqual(['mipmaps', 'compile', 'session', 'render', 'settle', 'end']);
        expect(warmMipmaps).toHaveBeenCalledWith(renderer, ['rgba8unorm']);
        expect(renderer.render).toHaveBeenCalledWith(stage.scene, stage.camera);
        expect(culledInWarmFrame.every((culled) => culled === false)).toBe(true);
        expect(session.settle).toHaveBeenCalledWith({ maxMs: 4000, quietFrames: 2 });
        // The warm frame showed nothing: no slot was drawn from it, and the glyph was still up.
        expect(slot.ctx.drawImage).not.toHaveBeenCalled();
        expect(slot.host.dataset.charmIcon).toBeUndefined();
        stage.frame(100);
        expect(slot.host.dataset.charmIcon).toBe('live');
        stage.dispose();
    });

    it('a warm frame that fails, or a backend with no async path, leaves the first frame to compile', async () => {
        // No session (the WebGL2 backend, a test's stand-in): no extra frame at all.
        const plain = fakeRenderer();
        const none = new OdysseyCharmIconStage({ createRenderer: async () => plain, beginWarmSession: async () => null });
        expect(await none.init()).toBe(true);
        expect(plain.render).not.toHaveBeenCalled();
        none.dispose();

        // The default session refuses a backend that is not three's WebGPU backend.
        const standIn = fakeRenderer();
        const byDefault = new OdysseyCharmIconStage({ createRenderer: async () => standIn });
        expect(await byDefault.init()).toBe(true);
        expect(standIn.render).not.toHaveBeenCalled();
        byDefault.dispose();

        // A warm frame that throws is not a lost device: the session ends and the stage is ready.
        const failing = fakeRenderer({ failRender: true });
        const session = { settle: vi.fn(async () => true), end: vi.fn() };
        const failed = new OdysseyCharmIconStage({
            createRenderer: async () => failing,
            beginWarmSession: async () => session,
            warmMipmaps: async () => { throw new Error('no device'); },
        });
        expect(await failed.init()).toBe(true);
        expect(session.settle).not.toHaveBeenCalled();
        expect(session.end).toHaveBeenCalledOnce();
        expect(failing.dispose).not.toHaveBeenCalled();
        failed.dispose();

        // Rolled back: no mipmap warm, no session, no frame.
        const off = fakeRenderer();
        const beginWarmSession = vi.fn();
        const warmMipmaps = vi.fn();
        const rolledBack = new OdysseyCharmIconStage({
            createRenderer: async () => off, wholeWarm: false, beginWarmSession, warmMipmaps,
        });
        expect(await rolledBack.init()).toBe(true);
        expect(beginWarmSession).not.toHaveBeenCalled();
        expect(warmMipmaps).not.toHaveBeenCalled();
        expect(off.render).not.toHaveBeenCalled();
        rolledBack.dispose();
    });

    it('a stage disposed during its warm frame ends the session and does not start', async () => {
        const renderer = fakeRenderer();
        let finishSettle;
        const session = {
            settle: vi.fn(() => new Promise((resolve) => { finishSettle = resolve; })),
            end: vi.fn(),
        };
        const stage = new OdysseyCharmIconStage({
            createRenderer: async () => renderer, beginWarmSession: async () => session,
        });
        const ready = stage.init();
        await vi.waitFor(() => expect(session.settle).toHaveBeenCalledOnce());
        stage.dispose();
        finishSettle(true);
        expect(await ready).toBe(false);
        expect(session.end).toHaveBeenCalledOnce();
        expect(stage.ready).toBe(false);
    });

    it('a compile that hangs or fails only leaves the first frame to compile, as before', async () => {
        vi.useFakeTimers();
        try {
            const hung = fakeRenderer();
            hung.compileAsync = vi.fn(() => new Promise(() => {}));
            const stage = new OdysseyCharmIconStage({ createRenderer: async () => hung });
            stage.mount(fakeCanvas(24, 24).canvas, 'tide');
            const ready = stage.init();
            await vi.advanceTimersByTimeAsync(4000);
            expect(await ready).toBe(true);
            stage.dispose();

            const broken = fakeRenderer();
            broken.compileAsync = vi.fn(async () => { throw new Error('no async path'); });
            const other = new OdysseyCharmIconStage({ createRenderer: async () => broken });
            other.mount(fakeCanvas(24, 24).canvas, 'tide');
            expect(await other.init()).toBe(true);
            other.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a lost device leaves the glyphs, and the renderer is cut loose from the shared device', async () => {
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const slot = fakeCanvas(24, 24);
        stage.mount(slot.canvas, 'tide');
        await stage.init();
        stage.frame(100);
        expect(slot.host.dataset.charmIcon).toBe('live');
        const { domElement } = renderer;
        renderer.onDeviceLost({ api: 'WebGPU', reason: 'unknown' });
        expect(stage.ready).toBe(false);
        expect(slot.host.dataset.charmIcon).toBeUndefined();
        expect(renderer.dispose).toHaveBeenCalledOnce();
        // releaseDisposedRenderer: the device's lost promise keeps only a husk.
        await vi.waitFor(() => expect(renderer.domElement).toBeNull());
        expect(domElement).not.toBeNull();
        stage.dispose();
    });

    it('keeps the glyphs without a renderer, and after a lost device', async () => {
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => null });
        const slot = fakeCanvas(24, 24);
        expect(stage.mount(slot.canvas, 'tide')).not.toBeNull();
        expect(await stage.init()).toBe(false);
        expect(slot.host.dataset.charmIcon).toBeUndefined();
        expect(() => stage.frame(0)).not.toThrow();
        stage.dispose();

        const failing = fakeRenderer({ failRender: true });
        const lost = new OdysseyCharmIconStage({ createRenderer: async () => failing });
        const lossy = fakeCanvas(24, 24);
        lost.mount(lossy.canvas, 'tide');
        await lost.init();
        lost.frame(100);
        expect(lost.ready).toBe(false);
        expect(lossy.host.dataset.charmIcon).toBeUndefined();
        expect(failing.dispose).toHaveBeenCalledOnce();
        lost.dispose();
        expect(failing.dispose).toHaveBeenCalledOnce();
    });

    it('under reduced motion draws each slot once and again on a state change, and a stage disposed while initialising lets its renderer go', async () => {
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ reducedMotion: true, createRenderer: async () => renderer });
        const slot = fakeCanvas(24, 24);
        const handle = stage.mount(slot.canvas, 'tide');
        await stage.init();
        frames.at(-1)(300);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        frames.at(-1)(600);
        frames.at(-1)(900);
        expect(renderer.render).toHaveBeenCalledTimes(1); // drawn once; no loop
        handle.setState('used');
        frames.at(-1)(1200);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        // A slot that appears later gets its frame too.
        const late = fakeCanvas(24, 24);
        stage.mount(late.canvas, 'hearth');
        frames.at(-1)(1500);
        expect(renderer.render).toHaveBeenCalledTimes(3);
        expect(late.host.dataset.charmIcon).toBe('live');
        stage.dispose();

        let resolveRenderer;
        const pendingStage = new OdysseyCharmIconStage({
            createRenderer: () => new Promise((resolve) => { resolveRenderer = resolve; }),
        });
        const pending = pendingStage.init();
        pendingStage.dispose();
        const lateRenderer = fakeRenderer();
        const { dispose } = lateRenderer;
        resolveRenderer(lateRenderer);
        expect(await pending).toBe(false);
        expect(dispose).toHaveBeenCalledOnce();
        await vi.waitFor(() => expect(lateRenderer.domElement).toBeNull());
    });

    it('releases the late renderer only after its async disposal, keeping the shared device alive', async () => {
        const done = Promise.withResolvers();
        const renderer = fakeRenderer();
        const device = { destroy: vi.fn() };
        const context = { unconfigure: vi.fn() };
        Object.assign(renderer.backend, { device, context });
        const dispose = renderer.dispose.mockReturnValue(done.promise);
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const pending = stage.init();
        stage.dispose();
        expect(await pending).toBe(false);
        expect(dispose).toHaveBeenCalledOnce();
        expect(renderer.backend.device).toBe(device);
        expect(context.unconfigure).not.toHaveBeenCalled();

        done.resolve();
        await vi.waitFor(() => expect(renderer.backend).toBeNull());
        expect(renderer.domElement).toBeNull();
        expect(context.unconfigure).toHaveBeenCalledOnce();
        expect(device.destroy).not.toHaveBeenCalled();
        expect(stage.renderer).toBeNull();
    });

    it('still drops the canvas when a late renderer throws during retirement', async () => {
        const renderer = fakeRenderer();
        const dispose = renderer.dispose.mockImplementation(() => { throw new Error('device gone'); });
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const pending = stage.init();
        stage.dispose();
        expect(await pending).toBe(false);
        expect(dispose).toHaveBeenCalledOnce();
        await vi.waitFor(() => expect(renderer.domElement).toBeNull());
        expect(renderer.backend).toBeNull();
    });

    it('serves the HUD tray: a canvas in each chip’s slot, states passed through, released with the tray', async () => {
        const renderer = fakeRenderer();
        const stage = new OdysseyCharmIconStage({ createRenderer: async () => renderer });
        const chip = (id, hidden = false) => {
            const slot = {
                dataset: {},
                children: [],
                appendChild(child) {
                    child.parentElement = this;
                    this.children.push(child);
                    return child;
                },
            };
            return {
                hidden, dataset: { charm: id }, slot, querySelector: () => slot,
            };
        };
        const chips = [chip('tide'), chip('hearth', true)];
        const list = { querySelectorAll: () => chips };
        const tray = new OdysseyCharmIconTray({ list, reducedMotion: true, stage });
        tray.setStates({ tide: 'armed' });
        expect(await tray.init()).toBe(true);
        expect(stage.reducedMotion).toBe(true);
        expect(chips[0].slot.children[0].className).toBe('charm-chip__canvas');
        expect(stage.getDiagnostics().slots).toBe(2);
        expect([...stage.slots][0].state).toBe('armed');
        tray.setStates({ tide: 'used', hearth: 'ready' });
        expect([...stage.slots].map((slot) => slot.state)).toEqual(['used', 'ready']);
        tray.dispose();
        expect(stage.getDiagnostics().slots).toBe(0);
        expect(await tray.init()).toBe(false);
        stage.dispose();
    });

    it('makes an icon node for the sheets and the map on the shared stage, with its glyph inside', async () => {
        const renderer = fakeRenderer();
        const shared = getOdysseyCharmIconStage();
        shared.createRenderer = async () => renderer;
        expect(getOdysseyCharmIconStage()).toBe(shared);
        const node = createOdysseyCharmIconNode('hearth');
        expect(node).toMatchObject({ tag: 'span', className: 'charm-sprite' });
        expect(node.dataset.charm).toBe('hearth');
        expect(node.children.map((child) => [child.tag, child.className]))
            .toEqual([['canvas', 'charm-sprite__canvas'], ['span', 'charm-sprite__glyph']]);
        expect(node.charmIcon).toBeTruthy();
        expect(shared.getDiagnostics().slots).toBe(1);
        expect(await shared.init()).toBe(true);
        shared.frame(50);
        expect(node.dataset.charmIcon).toBe('live');
        expect(createOdysseyCharmIconNode('bogus').charmIcon).toBeUndefined();
        disposeOdysseyCharmIconStage();
        expect(getOdysseyCharmIconStage()).not.toBe(shared);
    });

    it('starts on WebGL2 when access to WebGPU throws', async () => {
        vi.stubGlobal('navigator', { get gpu() { throw new DOMException('Denied', 'SecurityError'); } });
        const init = vi.fn(async () => fakeRenderer());
        expect(await createOdysseyCharmIconRenderer({ init })).toBeTruthy();
        expect(init).toHaveBeenCalledExactlyOnceWith(true);
    });

    it.each([
        ['?forceWebGL=1', true],
        ['?forceWebGL=0', false],
        ['?forceWebGL', true],
        ['?forceWebGL=On', true],
        ['', false],
    ])('respects %s when WebGPU is available', async (search, expected) => {
        vi.stubGlobal('location', { search });
        vi.stubGlobal('navigator', { gpu: {} });
        const init = vi.fn(async () => fakeRenderer());
        await createOdysseyCharmIconRenderer({ init });
        expect(init).toHaveBeenCalledExactlyOnceWith(expected);
    });

    it('falls back from WebGPU to the WebGL2 backend, and to nothing', async () => {
        const made = [];
        const init = vi.fn(async (forceWebGL) => {
            if (!forceWebGL) throw new Error('no adapter');
            const renderer = fakeRenderer();
            made.push(renderer);
            return renderer;
        });
        expect(await createOdysseyCharmIconRenderer({ init, forceWebGL: false })).toBe(made[0]);
        expect(init).toHaveBeenNthCalledWith(1, false);
        expect(init).toHaveBeenNthCalledWith(2, true);
        const broken = vi.fn(async () => { throw new Error('nothing'); });
        expect(await createOdysseyCharmIconRenderer({ init: broken, forceWebGL: true })).toBeNull();
        expect(broken).toHaveBeenCalledOnce();
        expect(await createOdysseyCharmIconRenderer({ init: broken, forceWebGL: false })).toBeNull();
    });
});
