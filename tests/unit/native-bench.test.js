import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getThemeIds } from '../../src/themes/theme-registry.js';
import { parsePlan, trials } from '../../scripts/native-bench.mjs';
import { compareNative } from '../../scripts/native-bench-compare.mjs';
import { startPreview } from '../../scripts/native-bench-preview.mjs';
import { preparePage, summarizeNative } from '../../scripts/native-bench-report.mjs';

const plan = parsePlan(['--themes=forest', '--seconds=10', '--repeat=1']);
const spec = { ...plan.conditions, ...trials(plan)[0] };

function fixture() {
    const snapshot = {
        playing: true,
        ready: true,
        sameRenderer: true,
        active: 'forest',
        quality: 'High',
        targetFps: 0,
        vsync: false,
        scale: 1,
        antialias: true,
        inner: [1920, 1080, 1],
    };
    const load = () => ({
        active: 'forest',
        state: 'running',
        timedOut: false,
        marks: { running: 110, full: 150, settled: 160 },
        frameTimes: [0, 20, 130, 160],
    });
    const window = (kind) => ({
        snapshot: { ...snapshot },
        kind,
        ms: 10130,
        events: kind === 'rest' ? 0 : 28,
        active: 'forest',
        errors: [],
        rings: { calls: [12, 12], tris: [240, 240] },
        frameTimes: [...Array.from({ length: 999 }, (_, i) => i * 10), 10020, 10120],
        presents: [{ key: '1|forest-theme', n: 400 }],
        gpuUtil: null,
    });
    return {
        themeId: 'forest',
        quality: 'High',
        targetFps: 0,
        vsync: false,
        phases: {
            start: { mode: 'single', anchor: 'nimbus-veil' },
            evalAfterLoad: { backend: 'webgpu', gpu: 'test-adapter', snapshot },
            load1: load(),
            load2: { ...load(), previousReady: spec.anchorTheme, snapshot: { ...snapshot, sameRenderer: false } },
            rest: window('rest'),
            storm1: window('storm'),
            storm2: window('storm'),
        },
    };
}

describe('matched native benchmark reports', () => {
    function compare(change) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-compare-'));
        const config = parsePlan(['--themes=forest', '--seconds=10', '--repeat=2']);
        function write(name) {
            const dir = path.join(root, name);
            fs.mkdirSync(dir);
            const report = {
                status: 'completed',
                startedAt: name,
                revision: { head: name, dirty: false },
                platform: ['win32', 'test', 'x64'],
                cpu: 'test',
                logicalCpus: 8,
                node: '24',
                build: 'fixture',
                plan: structuredClone(config),
                results: [],
            };
            trials(config).forEach(({ id }, index) => {
                const cell = fixture();
                cell.phases.evalAfterLoad.userAgent = 'electron';
                cell.phases.rest.heapMB = 0;
                for (const phase of ['rest', 'storm1', 'storm2']) {
                    Object.assign(cell.phases[phase], { canvasSize: [1920, 1080], pixelRatio: 1 });
                }
                if (name === 'after') change(cell.phases, index, report);
                report.results.push({ id });
                fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(cell));
            });
            fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report));
            return dir;
        }
        try {
            return compareNative(write('before'), write('after'));
        } finally {
            fs.rmSync(root, { force: true, recursive: true });
        }
    }

    it('recomputes medians, handles zero baselines and flags overlapping ranges', () => {
        const { comparisons } = compare(({ rest }, index) => {
            rest.frameTimes = Array.from({ length: 501 }, (_, i) => i * 20);
            rest.rings.tris = [244, 244];
            rest.heapMB = index ? 20 : 10;
        });
        const [idle, storm] = comparisons;
        expect(idle.metrics.p50).toMatchObject({
            before: { median: 10 }, after: { median: 20 }, delta: 10, percent: 100, rangesOverlap: false,
        });
        expect(idle.metrics.low01).toBeNull();
        expect(idle.metrics.heapMB).toMatchObject({ delta: 15, percent: null, rangesOverlap: false });
        expect(storm.metrics.fps.rangesOverlap).toBe(true);
        expect(storm.metrics.heapMB).toBeNull();
        expect(storm.metrics.p50.delta).toBe(0);
    });

    it.each([
        ['missing draws', (w) => { delete w.rings.calls; }],
        ['different draws', (w) => { w.rings.calls = [13, 13]; }],
        ['different geometry', (w) => { w.rings.tris = [245, 245]; }],
        ['different events', (w) => { w.events--; }],
        ['canvas resize', (w) => { w.canvasSize[1] = 900; }],
        ['pixel ratio', (w) => { w.pixelRatio = 2; }],
    ])('withholds numbers for just the affected window on %s', (_, alter) => {
        const { comparisons } = compare(({ storm1 }, index) => { if (index) alter(storm1); });
        expect(comparisons[0].metrics).toBeDefined();
        expect(comparisons[1].excluded).toBeTruthy();
        expect(comparisons[1].metrics).toBeUndefined();
        expect(comparisons[2].metrics).toBeDefined();
    });

    it('rejects dirty builds, mismatched hardware and errors hidden in a raw result', () => {
        expect(() => compare((_, i, report) => { report.revision.dirty = true; })).toThrow(/clean/);
        expect(() => compare(({ evalAfterLoad }) => { evalAfterLoad.gpu = 'other'; })).toThrow(/Adapter/);
        expect(() => compare(({ rest }) => { rest.errors.push('device lost'); })).toThrow(/device lost/);
    });
});

it('serves just the disposable build without taking over SIGTERM or leaving the port open', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-preview-'));
    try {
        fs.mkdirSync(path.join(root, 'dist'));
        fs.writeFileSync(path.join(root, 'dist/index.html'), 'test game');
        fs.writeFileSync(path.join(root, 'spec.json'), 'private worker configuration');
        const listeners = process.listeners('SIGTERM');
        const server = await startPreview(root, AbortSignal.timeout(10000));
        try {
            expect(process.listeners('SIGTERM')).toEqual(listeners);
            expect(new URL(server.baseUrl).hostname).toBe('127.0.0.1');
            expect(await (await fetch(server.baseUrl)).text()).toBe('test game');
            const sibling = await fetch(`${server.baseUrl}/spec.json`);
            expect(await sibling.text()).not.toContain('private worker configuration');
        } finally {
            await server.close();
        }
        await expect(fetch(server.baseUrl)).rejects.toThrow();
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}, 15000);

describe('native benchmark selection', () => {
    it('schedules independent passes in order with a different switch anchor for every target', () => {
        const jobs = trials(parsePlan(['--themes=all', '--quality=all']));
        expect(jobs).toHaveLength(getThemeIds().length * 6 * 2);
        expect(new Set(jobs.map((job) => job.id)).size).toBe(jobs.length);
        expect(jobs.every((job) => job.anchorTheme !== job.themeId)).toBe(true);
        expect(parsePlan([])).toMatchObject({ trials: 6, qualities: ['High'], repeat: 2 });
    });

    it.each(['--themes=bad', '--themes=forest,forest', '--quality=Custom', '--repeat=0', '--seconds=2.2',
        '--target-fps=75', '--unknown', '--backend=cpu', '--width=99999'])('rejects %s before starting', (arg) => {
        expect(() => parsePlan([arg])).toThrow();
    });
});

describe('native benchmark observations', () => {
    it('reads the actual WebGL backend on a WebGPURenderer and samples again after warm-up', async () => {
        const gl = { getExtension: () => ({}), getParameter: () => 'ANGLE test adapter' };
        const renderer = {
            isWebGPURenderer: true,
            backend: { isWebGLBackend: true, gl },
            domElement: { width: 800, height: 600, isConnected: true },
        };
        const mode = { isRunning: true, gameState: {} };
        const settings = { effectQuality: 'High', renderScale: 1 };
        const controller = { targetFPS: 60, vsyncEnabled: true };
        const page = {
            __BENCH__: { errors: [], take: () => ({ events: 15 }) },
            __THEME_PERF__: { renderer },
            addEventListener() {},
            navigator: { userAgent: 'test' },
            serenityBlocks: {
                settingsManager: { update: (patch) => Object.assign(settings, patch), get: () => settings },
                frameRateController: controller,
                applyFrameRateSettings({ targetFrameRate, vsyncEnabled }) {
                    controller.targetFPS = targetFrameRate;
                    controller.vsyncEnabled = vsyncEnabled;
                },
                gameModeManager: { getCurrentMode: () => mode, getCurrentModeId: () => 'single' },
                themeManager: { activeTheme: { renderer, name: 'forest', lifecycleState: 'running' } },
            },
        };
        const probe = await preparePage(page, { ...spec, warmupMs: 0 });
        expect(probe).toMatchObject({
            backend: 'webgl2', gpu: 'ANGLE test adapter', snapshot: { playing: true, ready: true, targetFps: 0 },
        });
        mode.gameState.isPaused = true;
        expect(page.__BENCH__.take()).toMatchObject({ events: 15, snapshot: { playing: false } });
        mode.gameState.isPaused = false;
        const switchTo = (name) => {
            const next = { ...renderer };
            page.__THEME_PERF__.renderer = next;
            page.serenityBlocks.themeManager.activeTheme = { name, renderer: next, lifecycleState: 'running' };
            return page.__BENCH__.take();
        };
        switchTo('nimbus-veil');
        expect(switchTo('forest')).toMatchObject({
            previousReady: 'nimbus-veil',
            snapshot: { active: 'forest', ready: true, sameRenderer: false },
        });
    });

    it('keeps elapsed-time FPS, worst tails, load freezes and theme presentation rate distinct', () => {
        const result = summarizeNative(fixture(), spec);
        expect(result.rest).toMatchObject({
            frames: 1000,
            fps: 98.8,
            p50: 10,
            p95: 10,
            p99: 10,
            low1: 45.5,
            low01: 10,
            over50: 1,
            max: 100,
            themePresentsPerSec: 39.5,
            gpuUtil: null,
        });
        expect(result.load1).toMatchObject({ longestFrameMs: 110, framesOver50: 1 });
        expect(result.storm2.draws.p50).toBe(12);
    });

    it('omits unsupported lows and presentation rates', () => {
        const cell = fixture();
        cell.phases.rest.frameTimes = Array.from({ length: 51 }, (_, i) => i * 200);
        cell.phases.rest.presents = [];
        expect(summarizeNative(cell, spec).rest).toMatchObject({
            low1: null, low01: null, themePresentsPerSec: null,
        });
    });

    it('rejects an incorrect backend even with a valid active renderer', () => {
        expect(() => summarizeNative(fixture(), { ...spec, backend: 'webgl2' })).toThrow(/backend/);
    });

    it.each([
        ['worker failure', (c) => { c.error = 'crash'; }, /crash/],
        ['console error', (c) => { c.console = ['[5s boot] error: crashed']; }, /crashed/],
        ['software GPU', (c) => { c.phases.evalAfterLoad.gpu = 'ANGLE SwiftShader'; }, /software/],
        ['fallback GPU', (c) => { c.phases.evalAfterLoad.fallback = true; }, /fallback/],
        ['incomplete switch', (c) => { c.phases.load2.timedOut = true; }, /load2/],
        ['failed switch away', (c) => { c.phases.load2.previousReady = 'forest'; }, /anchor/],
        ['inactive revisit', (c) => { c.phases.load2.snapshot.ready = false; }, /load2/],
        ['renderer replacement', (c) => { c.phases.storm1.snapshot.sameRenderer = false; }, /renderer/],
        ['wrong cap', (c) => { c.phases.rest.snapshot.targetFps = 60; }, /settings/],
        ['inactive game', (c) => { c.phases.storm1.snapshot.playing = false; }, /inactive/],
        ['missing events', (c) => { c.phases.storm2.events = 0; }, /events/],
        ['page error', (c) => { c.phases.storm2.errors = ['bad shader']; }, /bad shader/],
        ['backward time', (c) => { c.phases.rest.frameTimes[2] = 9; }, /timing/],
        ['truncated run', (c) => { c.phases.rest.frameTimes = [1, 2, 3]; }, /timing/],
        ['blank theme', (c) => { Object.assign(c.phases.rest, { presents: [], rings: {} }); }, /rendering/],
    ])('invalidates the entire trial on %s', (_, mutate, expected) => {
        const cell = fixture();
        mutate(cell);
        expect(() => summarizeNative(cell, spec)).toThrow(expected);
    });
});
