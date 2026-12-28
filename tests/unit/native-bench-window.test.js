import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { parsePlan } from '../../scripts/native-bench.mjs';

const windows = vi.hoisted(() => []);

// Stop at the first page navigation. The real worker has already created and shown its window.
vi.mock('electron', () => ({
    app: {
        setPath() {}, commandLine: { appendSwitch() {} }, on() {}, whenReady: () => Promise.resolve(),
    },
    screen: {
        getPrimaryDisplay: () => ({
            workArea: {
                x: -1920, y: 42, width: 1920, height: 1038,
            },
        }),
    },
    BrowserWindow: class {
        constructor(options) {
            this.options = options;
            this.webContents = { on() {} };
            windows.push(this);
        }

        show() { this.method = 'show'; }

        showInactive() { this.method = 'showInactive'; }

        loadURL() { return new Promise(() => {}); }
    },
}));

it.each([
    ['native', { x: -1920, y: 42 }, 'show'],
    ['fleet', { x: -2520, y: 0 }, 'showInactive'],
])('places the %s worker without changing the requested resolution', async (kind, position, method) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-window-'));
    const spec = path.join(dir, 'spec.json');
    const original = process.argv;
    vi.resetModules();
    vi.useFakeTimers();
    try {
        const options = kind === 'native' ? parsePlan([]).conditions : { width: 1920, height: 1080 };
        fs.writeFileSync(spec, JSON.stringify({ ...options, userDataDir: dir }));
        process.argv = [...original, `--spec=${spec}`];
        await import('../../scripts/theme-fleet-bench-worker.mjs');
        expect(windows.at(-1)).toMatchObject({
            options: {
                ...position, width: 1920, height: 1080, useContentSize: true,
            },
            method,
        });
    } finally {
        process.argv = original;
        vi.clearAllTimers();
        vi.useRealTimers();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
