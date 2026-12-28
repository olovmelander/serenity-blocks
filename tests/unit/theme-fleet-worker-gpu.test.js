import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';

afterEach(() => {
    vi.doUnmock('electron');
    vi.resetModules();
});

// Run the actual worker. Electron can restart the GPU without a page error or lost renderer.
async function trial(when, type, reason) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-gpu-'));
    const spec = path.join(dir, 'spec.json');
    const outPath = path.join(dir, 'result.json');
    const app = new EventEmitter();
    const finished = new Promise((resolve) => { app.exit = resolve; });
    const signal = () => app.emit('child-process-gone', {}, { type, reason, exitCode: 512 });
    app.commandLine = { appendSwitch() {} };
    app.setPath = () => {};
    app.getAppMetrics = () => [];
    app.whenReady = async () => { if (when === 'boot') signal(); };
    vi.doMock('electron', () => ({
        app,
        contentTracing: {},
        screen: {},
        BrowserWindow: class {
            webContents = {
                on() {},
                debugger: { attach() {}, sendCommand() {}, detach() {} },
                async executeJavaScript() {
                    if (when === 'play') signal();
                    return { marks: {}, frameTimes: [0, 16, 32] };
                },
            };

            loadURL() {}

            showInactive() {}

            destroy() {}
        },
    }));
    fs.writeFileSync(spec, JSON.stringify({
        themeId: 'forest',
        anchorTheme: 'wolfhour',
        baseUrl: 'http://localhost',
        outPath,
        userDataDir: dir,
        width: 800,
        height: 480,
        secondVisit: false,
        settleMs: 0,
        gpuSampler: false,
    }));
    process.argv.push(`--spec=${spec}`);
    try {
        await import('../../scripts/theme-fleet-bench-worker.mjs');
        const code = await finished;
        return { code, cell: JSON.parse(fs.readFileSync(outPath, 'utf8')) };
    } finally {
        process.argv.pop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

describe('theme benchmark GPU process recovery', () => {
    it.each([['boot', 'boot'], ['play', 'start']])('rejects a recovered GPU loss during %s', async (when, phase) => {
        const { cell, code } = await trial(when, 'GPU', 'abnormal-exit');
        expect(cell.phases.storm2.frameTimes).toHaveLength(3);
        expect(code).toBe(1);
        expect(cell.error).toBe(`gpu-process-gone:abnormal-exit:512 during ${phase}`);
    });

    it.each([['GPU', 'clean-exit'], ['Utility', 'abnormal-exit']])('ignores %s %s', async (type, reason) => {
        const { cell, code } = await trial('play', type, reason);
        expect(code).toBe(0);
        expect(cell.error).toBeUndefined();
    });
});
