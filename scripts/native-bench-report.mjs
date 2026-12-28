import {
    frameStats, loadFreeze, ringStats, themePresentRate,
} from './lib/theme-fleet-bench-page.mjs';

// The fleet worker serializes this whole function into its evalAfterLoad hook.
// Inspect the active renderer, never the independent requestAdapter() at startup.
export async function preparePage(page, { targetFps, vsync, warmupMs }) {
    const app = page.serenityBlocks;
    const bench = page.__BENCH__;
    page.addEventListener('unhandledrejection', (event) => {
        if (bench.errors.length < 50) bench.errors.push(String(event.reason));
    });
    // Updating the settings store alone skips the Settings panel's apply callback.
    app.settingsManager.update({ targetFrameRate: targetFps, vsyncEnabled: vsync });
    await app.applyFrameRateSettings(app.settingsManager.get());
    await new Promise((resolve) => { setTimeout(resolve, warmupMs); });

    const renderer = app.themeManager.activeTheme?.renderer;
    const backend = renderer?.backend;
    const info = backend?.device?.adapterInfo;
    const context = (r) => r?.backend?.gl ?? (r?.isWebGLRenderer && r.getContext());
    const gl = context(renderer);
    let activeBackend = null;
    if (backend?.isWebGPUBackend) activeBackend = 'webgpu';
    else if (backend?.isWebGLBackend || renderer?.isWebGLRenderer) activeBackend = 'webgl2';
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info
        ? [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ')
        : ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    const snapshot = () => {
        const mode = app.gameModeManager.getCurrentMode();
        const theme = app.themeManager.activeTheme;
        const settings = app.settingsManager.get();
        const current = theme?.renderer;
        const canvas = current?.domElement;
        return {
            playing: app.gameModeManager.getCurrentModeId() === 'single' && mode?.isRunning && !mode.isPaused
                && !!mode.gameState && !mode.gameState.isPaused && !mode.gameState.isGameOver,
            active: theme?.name,
            sameRenderer: current === renderer,
            ready: theme?.lifecycleState === 'running' && !app.themeManager.isTransitioning
                && current === page.__THEME_PERF__.renderer && !!canvas?.isConnected
                && canvas.width > 0 && canvas.height > 0 && !context(current)?.isContextLost?.(),
            quality: settings.effectQuality,
            themeQuality: typeof theme?.quality === 'string' ? theme.quality : null,
            targetFps: app.frameRateController.targetFPS,
            vsync: app.frameRateController.vsyncEnabled,
            scale: settings.renderScale,
            antialias: settings.enableAntialiasing !== false,
            inner: [page.innerWidth, page.innerHeight, page.devicePixelRatio],
        };
    };
    const { take } = bench;
    // The fleet worker does not persist its intermediate switch back to the anchor.
    // Without this observation a failed switch away looks like a virtually free revisit.
    let previousReady = null;
    bench.take = () => {
        const current = snapshot();
        const report = {
            ...take(), snapshot: current, previousReady, pageError: bench.errors[0],
        };
        previousReady = current.playing && current.ready ? current.active : null;
        return report;
    };
    return {
        backend: activeBackend,
        gpu: gpu || null,
        fallback: info?.isFallbackAdapter === true,
        userAgent: page.navigator.userAgent,
        snapshot: snapshot(),
    };
}

function check(condition, message) {
    if (!condition) throw new Error(message);
}

// Invert the mean of the slowest fraction. A 0.1% low needs at least 1,000 intervals.
function lowFps(sorted, denominator) {
    if (sorted.length < denominator) return null;
    const count = Math.ceil(sorted.length / denominator);
    const ms = sorted.slice(0, count).reduce((sum, gap) => sum + gap, 0);
    return Number(((count * 1000) / ms).toFixed(1));
}

function validateSnapshot(name, snapshot, spec) {
    check(snapshot?.playing && snapshot.ready && snapshot.active === spec.themeId, `${name} inactive game or theme`);
    check(
        snapshot.quality === spec.quality && snapshot.scale === 1 && snapshot.antialias
        && snapshot.targetFps === spec.targetFps && snapshot.vsync === spec.vsync
        && snapshot.inner?.join() === [spec.width, spec.height, spec.scaleFactor].join(),
        `${name} settings, viewport or frame controller mismatch`,
    );
}

export function summarizeNative(cell, spec) {
    const phases = cell?.phases;
    check(!cell?.error && phases, cell?.error || 'missing phases');
    check(cell.themeId === spec.themeId && cell.quality === spec.quality && cell.vsync === spec.vsync
        && cell.targetFps === spec.targetFps, 'wrong worker settings');
    const { start, evalAfterLoad: probe } = phases;
    check(start?.mode === 'single' && start.anchor === spec.anchorTheme, 'incorrect startup mode or anchor');
    check(['webgpu', 'webgl2'].includes(probe?.backend) && probe.gpu, 'unknown backend or GPU');
    check(spec.backend === 'auto' || probe.backend === spec.backend, `unexpected backend ${probe.backend}`);
    check(
        !probe.fallback && !/swiftshader|llvmpipe|lavapipe|softpipe|software|basic render|\bwarp\b/i.test(probe.gpu),
        `software or fallback adapter ${probe.gpu}`,
    );
    validateSnapshot('warmup', probe.snapshot, spec);
    const errors = cell.console?.filter((line) => /\] (?:error|3):/.test(line)) || [];
    check(!errors.length, errors[0]);

    const result = {
        backend: probe.backend,
        gpu: probe.gpu,
        userAgent: probe.userAgent,
        bootMs: start.bootMs,
        consoleMessages: cell.console?.length ?? 0,
    };
    for (const phase of ['load1', 'load2']) {
        const load = phases[phase];
        check(
            load?.active === spec.themeId && load.state === 'running' && load.timedOut === false && !load.pageError
            && ['running', 'full', 'settled'].every((mark) => Number.isFinite(load.marks?.[mark])),
            `${phase} missing or incomplete switch`,
        );
        result[phase] = { ...load.marks, ...loadFreeze(load.frameTimes, load.longTasks) };
    }
    check(phases.load2.previousReady === spec.anchorTheme, 'load2 missing successful anchor switch');
    validateSnapshot('load2', phases.load2.snapshot, spec);
    for (const phase of ['rest', 'storm1', 'storm2']) {
        const win = phases[phase];
        check(win && !win.error && !win.errors?.length, `${phase} ${win?.error || win?.errors?.[0] || 'missing'}`);
        validateSnapshot(phase, win.snapshot, spec);
        check(win.snapshot.sameRenderer, `${phase} renderer changed during measurement`);
        const storm = phase !== 'rest';
        check(win.active === spec.themeId && win.kind === (storm ? 'storm' : 'rest')
            && (storm ? win.events > 0 : win.events === 0), `${phase} wrong theme or missing events`);
        const times = win.frameTimes;
        check(Array.isArray(times) && times.length >= 3
            && times.every((t, i) => Number.isFinite(t) && (!i || t > times[i - 1]))
            && Number.isFinite(win.ms) && win.ms >= spec.windowMs - 5
            && times.at(-1) - times[0] >= spec.windowMs * 0.8, `${phase} invalid or truncated timing data`);
        const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => b - a);
        const presents = themePresentRate(win.presents, spec.themeId, win.ms);
        const draws = ringStats(win.rings?.calls);
        check(presents > 0 || draws?.p50 > 0, `${phase} no theme rendering evidence`);
        result[phase] = {
            ...frameStats(times, { budgetMs: 1000 / (spec.targetFps || 400) }),
            low1: lowFps(gaps, 100),
            low01: lowFps(gaps, 1000),
            over50: gaps.filter((t) => t > 50).length,
            ms: win.ms,
            events: win.events,
            themePresentsPerSec: presents,
            busyMs: ringStats(win.busy),
            draws,
            triangles: ringStats(win.rings?.tris),
            procCpu: win.procCpu,
            heapMB: win.heapMB,
            gpuUtil: win.gpuUtil,
            pixelRatio: win.pixelRatio,
            canvas: win.canvasSize,
            themeQuality: win.snapshot.themeQuality,
        };
    }
    return result;
}
