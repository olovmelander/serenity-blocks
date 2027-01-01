import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import NeonDuskTheme from '../../src/themes/neon-dusk/neon-dusk-theme.js';
import NimbusVeilTheme from '../../src/themes/nimbus-veil/nimbus-veil-theme.js';
import SynthwaveSunsetTheme from '../../src/themes/synthwave-sunset/synthwave-sunset-theme.js';
import { getGpuLossStats } from '../../src/utils/gpu-loss-coordinator.js';

// Exercise the real renderer selection, stop, restart and bus. Only the device
// and canvas are synthetic. Trigger their events as the browser would.
vi.mock('three/webgpu', async (importOriginal) => {
    const three = await importOriginal();
    class Renderer {
        constructor({ forceWebGL }) {
            this.isWebGPURenderer = true;
            this.domElement = Object.assign(new EventTarget(), { style: {} });
            this.loss = Promise.withResolvers();
            this.backend = forceWebGL
                ? { isWebGLBackend: true, gl: { isContextLost: () => this.contextLost } }
                : { isWebGPUBackend: true, device: { lost: this.loss.promise } };
            this.dispose = vi.fn(async () => {});
            this.setSize = vi.fn();
            this.setClearColor = vi.fn();
            this.setPixelRatio = vi.fn();
        }
    }
    return { ...three, WebGPURenderer: Renderer };
});

const themes = [NimbusVeilTheme, NeonDuskTheme, SynthwaveSunsetTheme].map((Theme) => ({ Theme, name: Theme.name }));

describe.each(themes)('$name renderer recovery', ({ Theme }) => {
    let owner;
    let visits;
    const shared = { loadTheme: vi.fn() };

    beforeEach(() => {
        vi.stubGlobal('window', {
            location: { search: '' },
            settings: {},
            innerWidth: 480,
            innerHeight: 300,
            devicePixelRatio: 1,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            cancelAnimationFrame: vi.fn(),
        });
        vi.stubGlobal('document', { getElementById: () => null, querySelectorAll: () => [] });
        visits = [];
        owner = new Theme();
        owner.initializeRendererCandidate = vi.fn(async () => {});
        owner.createScene = async (generation) => {
            owner.flags = owner.readFlags();
            owner.time = owner.takeRestartTime(0);
            owner.level = owner.restartRun?.level ?? 1;
            await owner.initRenderer({ appendChild: vi.fn() }, generation);
            visits.push(owner.renderer);
        };
    });
    afterEach(() => {
        owner.cleanup();
        vi.unstubAllGlobals();
    });

    it('restarts on WebGL2 after device loss, then survives context restoration at the same level', async () => {
        await owner.start(shared);
        const first = owner.renderer;
        expect(first.backend.isWebGPUBackend).toBe(true);
        owner.level = 8;
        owner.time = 115.5;
        first.loss.resolve({ reason: 'unknown' });
        await vi.waitFor(() => expect(visits).toHaveLength(2));
        expect(first.dispose).toHaveBeenCalledOnce();
        expect(owner.time).toBe(115.5);
        expect(owner.level).toBe(8);
        const second = owner.renderer;
        expect(second.backend.isWebGLBackend).toBe(true);
        expect(getGpuLossStats()?.registeredSurfaces).toBe(0);
        owner.time = 128;
        second.contextLost = true;
        const event = new Event('webglcontextlost', { cancelable: true });
        second.domElement.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(owner.isPaused).toBe(true);
        second.contextLost = false;
        second.domElement.dispatchEvent(new Event('webglcontextrestored'));
        await vi.waitFor(() => expect(visits).toHaveLength(3));
        expect(second.dispose).toHaveBeenCalledOnce();
        expect(owner.renderer.backend.isWebGLBackend).toBe(true);
        expect(owner.time).toBe(128);
        expect(owner.level).toBe(8);
        expect(owner.isPaused).toBe(false);
        expect(second.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))).toBe(true);
    });

    it('defers recovery for a parked surface until the manager starts it again', async () => {
        await owner.start(shared);
        owner.time = 23;
        owner.pause();
        owner.renderer.loss.resolve({ reason: 'unknown' });
        await vi.waitFor(() => expect(owner.rebuildPending).toBe(true));
        expect(owner.isPaused).toBe(true);
        expect(visits).toHaveLength(1);
        expect(owner.resume()).toBe(false);
        await owner.start(shared);
        expect(owner.renderer.backend.isWebGLBackend).toBe(true);
        expect(owner.time).toBe(23);
        expect(visits).toHaveLength(2);
    });

    it('forgets a lost WebGL context if stopped before the browser restores it', async () => {
        window.location.search = '?forceWebGL=1';
        await owner.start(shared);
        const first = owner.renderer;
        expect(first.backend.isWebGLBackend).toBe(true);
        owner.time = 80;
        first.contextLost = true;
        first.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        expect(first.dispose).toHaveBeenCalledOnce();
        owner.stop();
        await owner.start(shared);
        first.contextLost = false;
        first.domElement.dispatchEvent(new Event('webglcontextrestored'));
        await Promise.resolve();
        expect(first.dispose).toHaveBeenCalledOnce();
        expect(visits).toHaveLength(2);
        expect(owner.time).toBe(0);
        expect(owner.renderer).toBe(visits[1]);
    });

    it('does not rebuild a retired renderer or let its loss change a later start', async () => {
        await owner.start(shared);
        const first = owner.renderer;
        expect(getGpuLossStats()?.registeredSurfaces).toBe(1);
        first.loss.resolve({ reason: 'unknown' });
        owner.stop();
        expect(getGpuLossStats()?.registeredSurfaces).toBe(0);
        await owner.start(shared);
        expect(visits).toHaveLength(2);
        expect(owner.renderer.backend.isWebGPUBackend).toBe(true);
        owner.renderer.loss.resolve({ reason: 'destroyed' });
        await Promise.resolve();
        await Promise.resolve();
        expect(visits).toHaveLength(2);
        expect(owner.renderer).toBe(visits[1]);
    });
});
