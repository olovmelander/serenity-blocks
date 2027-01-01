import { describe, expect, it } from 'vitest';
import { REVISION, WebGPURenderer } from 'three/webgpu';
import {
    createTargetUrl,
    rendererChecks,
} from '../../scripts/lib/theme-capture-backend.mjs';

const baseUrl = 'http://127.0.0.1:4174';
const runId = 'local test';

describe('strict Three.js lifecycle captures', () => {
    it.each([null, 'webgpu', 'webgl2'])('selects the game path for %s', (backend) => {
        const url = new URL(createTargetUrl({ baseUrl, runId, backend }));
        expect(url.searchParams.get('forceWebGL')).toBe(backend === 'webgl2' ? '1' : null);
        expect(url.searchParams.get('captureBust')).toBe(runId);
        for (const flag of ['themeValidation', 'skipIntro', 'noThemeWarm', 'unlockAll']) {
            expect(url.searchParams.get(flag)).toBe('1');
        }
    });

    it.each([false, true])('checks backend flags despite the shared canvas label, fallback %s', async (forceWebGL) => {
        const labels = new Map();
        const canvas = { setAttribute: (key, value) => labels.set(key, value) };
        const renderer = new WebGPURenderer({ canvas, forceWebGL });
        try {
            // The installed library establishes the flags, label and device-loss
            // contract. Only the two positive render observations are synthetic.
            expect(renderer.info.render.calls).toBe(0);
            const state = {
                engine: labels.get('data-engine'),
                nodeRenderer: renderer.isWebGPURenderer,
                webgpu: renderer.backend.isWebGPUBackend === true,
                webgl2: renderer.backend.isWebGLBackend === true,
                lost: renderer._isDeviceLost,
                drew: true,
            };
            const lifecycle = {
                firstRenderProbe: { renderer: state },
                secondRenderProbe: { renderer: { ...state } },
            };
            const check = (backend, revision = REVISION) => (
                rendererChecks(lifecycle, backend, revision).map((visit) => visit.passed)
            );
            const lane = forceWebGL ? 'webgl2' : 'webgpu';
            expect(check(lane)).toEqual([true, true]);
            expect(check(forceWebGL ? 'webgpu' : 'webgl2')).toEqual([false, false]);
            expect(check(lane, Number(REVISION) - 1)).toEqual([false, false]);
            for (const bad of [{ drew: false }, { lost: true }, { nodeRenderer: false }, { engine: null }]) {
                lifecycle.secondRenderProbe.renderer = { ...state, ...bad };
                expect(check(lane)).toEqual([true, false]);
            }
            delete lifecycle.secondRenderProbe;
            expect(check(lane)).toEqual([true, false]);
        } finally {
            await renderer.dispose();
        }
    });
});
