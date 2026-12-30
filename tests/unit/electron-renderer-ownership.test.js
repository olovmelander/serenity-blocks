import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { decideRendererRecovery, isFatalLoadFailure } from '../../electron/renderer-recovery.js';

// Exercise the real window listeners without starting Electron or accessing a player profile.
const source = readFileSync(new URL('../../electron/main.js', import.meta.url), 'utf8');
const start = source.indexOf('// Crashes, hangs and load failures');
const lifecycle = source.slice(start, source.indexOf('\n// -----', start));

function fakeWindow() {
    const webContents = Object.assign(new EventEmitter(), {
        isCrashed: () => false,
        forcefullyCrashRenderer: vi.fn(),
        reload: vi.fn(),
    });
    return Object.assign(new EventEmitter(), { webContents, close: vi.fn(), isDestroyed: () => false });
}

function setup() {
    const owner = fakeWindow();
    const prompts = [];
    const flush = Promise.withResolvers();
    const context = {
        mainWindow: owner,
        rendererCrashes: [],
        rendererReloadRequestedAt: null,
        decideRendererRecovery,
        isFatalLoadFailure,
        requestRendererQuitFlush: vi.fn(() => flush.promise),
        ipcMain: new EventEmitter(),
        isPackaged: true,
        diagnosticLog: vi.fn(),
        console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
        app: { quit: vi.fn() },
        dialog: {
            showMessageBox: (window, options) => {
                const question = Promise.withResolvers();
                prompts.push({ ...question, window, options });
                return question.promise;
            },
        },
        AbortController,
        setTimeout,
        clearTimeout,
    };
    runInNewContext(`function install() {\n${lifecycle}\ninstall();`, context);
    const fail = () => owner.webContents.emit('did-fail-load', {}, -6, 'unavailable', '', true);
    const crash = () => owner.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    return {
        owner, context, prompts, flush, fail, crash,
    };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the game window owns its recovery decisions', () => {
    it('does not kill a responsive renderer if Reload resolves after the prompt was aborted', async () => {
        const { owner, prompts } = setup();
        owner.emit('unresponsive');
        owner.emit('responsive');
        prompts[0].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
        expect(owner.webContents.reload).not.toHaveBeenCalled();
    });

    it('allows one live Reload choice, then tracks real crashes after loading succeeds', async () => {
        const { owner, prompts, crash } = setup();
        owner.emit('unresponsive');
        owner.emit('unresponsive');
        expect(prompts).toHaveLength(1);
        prompts[0].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.forcefullyCrashRenderer).toHaveBeenCalledOnce();
        owner.webContents.emit('did-finish-load');
        crash();
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.reload).toHaveBeenCalledTimes(2);
    });

    it('withdraws a hang dialog when a crash already owns recovery', async () => {
        const { owner, prompts, crash } = setup();
        owner.emit('unresponsive');
        crash();
        expect(prompts[0].options.signal.aborted).toBe(true);
        prompts[0].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
        expect(owner.webContents.reload).toHaveBeenCalledOnce();
    });

    it('cannot reload a replacement window from an earlier crash', async () => {
        const { owner, context, crash } = setup();
        crash();
        owner.emit('closed');
        context.mainWindow = fakeWindow();
        await vi.advanceTimersByTimeAsync(0);
        expect(context.mainWindow.webContents.reload).not.toHaveBeenCalled();
    });

    it('merges repeated failures and ignores late Quit after a successful load', async () => {
        const {
            context, owner, fail, prompts,
        } = setup();
        fail();
        fail();
        expect(prompts).toHaveLength(1);
        owner.webContents.emit('did-finish-load');
        prompts[0].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        expect(context.app.quit).not.toHaveBeenCalled();
        fail();
        prompts[1].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        expect(context.app.quit).toHaveBeenCalledOnce();
    });

    it('keeps the existing fallback if Reload itself fails in a live window', async () => {
        const {
            context, owner, fail, prompts,
        } = setup();
        fail();
        owner.webContents.reload.mockImplementationOnce(() => { throw new Error('unavailable'); });
        prompts[0].resolve({ response: 0 });
        await vi.advanceTimersByTimeAsync(0);
        expect(context.app.quit).toHaveBeenCalledOnce();
    });

    it('does not reload a second time for the intentional kill', async () => {
        const { owner, prompts } = setup();
        owner.emit('unresponsive');
        prompts[0].resolve({ response: 1 });
        await vi.advanceTimersByTimeAsync(0);
        owner.webContents.emit('render-process-gone', {}, { reason: 'killed' });
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.reload).toHaveBeenCalledOnce();
        expect(prompts).toHaveLength(1);
    });

    it('keeps a second crash in control until the player chooses Reload', async () => {
        const { owner, prompts, crash } = setup();
        crash();
        crash();
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.reload).not.toHaveBeenCalled();
        expect(prompts).toHaveLength(1);
        prompts[0].resolve({ response: 0 });
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.reload).toHaveBeenCalledOnce();
    });

    it('cannot close a replacement from the old save flush or restart a closing page', async () => {
        const {
            owner, context, flush, crash,
        } = setup();
        owner.emit('close', { preventDefault: vi.fn() });
        crash();
        await vi.advanceTimersByTimeAsync(0);
        expect(owner.webContents.reload).not.toHaveBeenCalled();
        owner.emit('closed');
        context.mainWindow = fakeWindow();
        flush.resolve('timed-out');
        await vi.advanceTimersByTimeAsync(0);
        expect(context.mainWindow.close).not.toHaveBeenCalled();
    });
});
