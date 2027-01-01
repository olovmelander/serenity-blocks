import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import WolfhourTheme from '../../src/themes/wolfhour/wolfhour-theme.js';

function setup() {
    vi.useFakeTimers();
    const theme = new WolfhourTheme();
    const effect = new THREE.Mesh();
    effect.visible = false;
    theme.scene = new THREE.Scene();
    theme.scene.add(effect);
    theme.camera = new THREE.OrthographicCamera();
    theme.effectPools = { starBurst: [effect] };
    const drew = [];
    theme.postProcessing = { render: () => drew.push(effect.visible) };
    const renderer = {
        isWebGPURenderer: true,
        compileAsync: vi.fn().mockResolvedValue(undefined),
        render: vi.fn(),
    };
    theme.renderer = renderer;
    return {
        theme, renderer, effect, drew,
    };
}

describe('Wolfhour startup GPU work', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('can abandon a startup renderer before its warm frame without leaving a compile behind', async () => {
        const { theme, renderer, drew } = setup();
        theme.runReactivePrewarm();
        const { warming } = theme;
        theme.renderer = null;
        await vi.advanceTimersByTimeAsync(0);
        await expect(warming).resolves.toBe(0);
        expect(drew).toEqual([]);
        expect(renderer.compileAsync).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('warms the parked effect through the real post pass and restores its visibility', async () => {
        const {
            theme, renderer, effect, drew,
        } = setup();
        theme.runReactivePrewarm();
        await vi.advanceTimersByTimeAsync(0);
        await expect(theme.warming).resolves.toBe(1);
        expect(drew).toEqual([true, false]);
        expect(effect.visible).toBe(false);
        expect(renderer.render).not.toHaveBeenCalled();
        expect(renderer.compileAsync).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('waits for the configured pass during a hidden WebGPU switch', async () => {
        const { theme, renderer } = setup();
        theme.isWebGPU = true;
        theme._prewarmHidden = true;
        let release;
        const pending = new Promise((resolve) => { release = resolve; });
        const compileAsync = vi.fn().mockReturnValue(pending);
        theme.postProcessing.scenePass = { compileAsync };
        const prepared = theme.runReactivePrewarm();
        expect(compileAsync).toHaveBeenCalledWith(renderer);
        expect(renderer.compileAsync).not.toHaveBeenCalled();
        const ready = vi.fn();
        prepared.then(ready);
        await vi.advanceTimersByTimeAsync(0);
        expect(ready).not.toHaveBeenCalled();
        release();
        await prepared;
        expect(ready).toHaveBeenCalledOnce();
    });

    it('allows the normal draw to take over on a rejected pass warm-up', async () => {
        const { theme, drew } = setup();
        theme.isWebGPU = true;
        theme._prewarmHidden = true;
        const failure = new Error('device unavailable');
        theme.postProcessing.scenePass = { compileAsync: vi.fn().mockRejectedValue(failure) };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            await theme.runReactivePrewarm();
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('Wolfhour'), failure);
            await vi.advanceTimersByTimeAsync(0);
            expect(drew).toEqual([true, false]);
        } finally {
            warn.mockRestore();
        }
    });

    it.each([[true, false], [false, true]])('avoids extra work for hidden=%s, WebGPU=%s', async (hidden, gpu) => {
        const { theme, drew } = setup();
        theme._prewarmHidden = hidden;
        theme.isWebGPU = gpu;
        const compileAsync = vi.fn();
        theme.postProcessing.scenePass = { compileAsync };
        await theme.runReactivePrewarm();
        await vi.advanceTimersByTimeAsync(0);
        expect(compileAsync).not.toHaveBeenCalled();
        expect(drew).toEqual([true, false]);
    });

    it('honours the diagnostic switch to omit warm work', () => {
        const { theme, renderer } = setup();
        theme.flags.noPrewarm = true;
        theme.runReactivePrewarm();
        expect(renderer.compileAsync).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});
