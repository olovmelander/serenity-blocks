import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let reports;
let store;
let metrics;
let target;

beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    reports = await import('../../src/utils/desktop-performance-report.js');
    const { performanceMonitor } = await import('../../src/utils/performance-monitor.js');
    vi.spyOn(performanceMonitor, 'createDesktopInvestigationSnapshot').mockReturnValue({});
    store = vi.fn();
    metrics = vi.fn();
    target = new EventTarget();
    target.setTimeout = setTimeout;
    target.electronAPI = { storeDesktopPerformanceReport: store, getProcessMetrics: metrics };
    vi.stubGlobal('window', target);
});

afterEach(() => {
    reports.clearScheduledDesktopPerformanceReports();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function fixture() {
    const app = { cleanupHandlers: [], isCleaningUp: false };
    const interaction = vi.fn();
    reports.installDesktopBenchmarkReportHooks(app);
    app.cleanupHandlers.push(reports.installFirstInteractionPerformanceReport(app, interaction));
    const stop = () => {
        app.isCleaningUp = true;
        app.cleanupHandlers.splice(0).forEach((fn) => fn?.());
    };
    return { app, interaction, stop };
}

it('releases all first-input listeners and lets the replacement activate once', async () => {
    const first = fixture();
    first.stop();
    const next = fixture();
    for (const type of ['pointerdown', 'mousedown', 'keydown', 'wheel', 'touchstart']) {
        target.dispatchEvent(new Event(type));
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(first.interaction).not.toHaveBeenCalled();
    expect(next.interaction).toHaveBeenCalledOnce();
    expect(store).toHaveBeenCalledOnce();
    next.stop();
});

it('cancels the old menu timer and installs the replacement hooks', async () => {
    const show = () => target.dispatchEvent(new CustomEvent('modalShown', { detail: { modalName: 'start' } }));
    const first = fixture();
    show();
    first.stop();
    expect(vi.getTimerCount()).toBe(0);
    const next = fixture();
    show();
    await vi.advanceTimersByTimeAsync(710);
    expect(store).toHaveBeenCalledExactlyOnceWith({ stage: 'menu-idle', snapshot: {} });
    next.stop();
});

it('drops process metrics that arrive after shutdown', async () => {
    const { app, stop } = fixture();
    const late = Promise.withResolvers();
    metrics.mockReturnValueOnce(late.promise);
    const write = reports.storeDesktopPerformanceReport('settings-open', app);
    stop();
    late.resolve({});
    await write;
    expect(store).not.toHaveBeenCalled();
});

it('skips the report if the first input starts services that outlive the app', async () => {
    const { interaction, stop } = fixture();
    const pending = Promise.withResolvers();
    interaction.mockReturnValueOnce(pending.promise);
    target.dispatchEvent(new Event('keydown'));
    expect(interaction).toHaveBeenCalledOnce();
    stop();
    pending.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(metrics).not.toHaveBeenCalled();
});

it('handles snapshot failures without an unhandled rejection', async () => {
    const { app, stop } = fixture();
    app.settingsManager = { get() { throw new Error('test unavailable settings'); } };
    await expect(reports.storeDesktopPerformanceReport('settings-open', app)).resolves.toBeNull();
    expect(store).not.toHaveBeenCalled();
    stop();
});
