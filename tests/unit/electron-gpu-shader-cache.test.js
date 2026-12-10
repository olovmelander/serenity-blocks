import {
    describe, expect, it, vi,
} from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    SHADER_CACHE_CONFIRM_MS,
    SHADER_CACHE_KB,
    SHADER_CACHE_STATE_FILE,
    applyShaderCache,
    isLauncherToken,
    planShaderCache,
    readShaderCacheState,
    startShaderCache,
    windowsShortPath,
} from '../../electron/gpu-shader-cache.js';

/**
 * Chromium's shader cache is 6 MiB and its size switch does not reach the GPU process: the game
 * passes it through the GPU launcher prefix. A launcher Chromium cannot start ends the app at
 * start, so what is pinned here is when the launcher is set, and that a launch which died with it
 * is never repeated.
 */
const STEAM_EXE = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Serenity Blocks\\Serenity Blocks.exe';
const STEAM_SHORT = 'C:\\PROGRA~2\\Steam\\STEAMA~1\\common\\SERENI~1\\SERENI~1.EXE';
const PLAIN_EXE = 'C:\\Games\\SerenityBlocks\\SerenityBlocks.exe';
const VERSION = '44.9.3';
const keyOf = (exe) => `${VERSION}|${exe}`;

/** The file system of one install: the executable and, when given, its short name. */
function install({ exe = STEAM_EXE, short = STEAM_SHORT } = {}) {
    const real = (path) => {
        if (path === exe || (short && path === short)) return exe;
        throw new Error(`ENOENT ${path}`);
    };
    return {
        exists: (path) => path === exe || (!!short && path === short),
        realpath: real,
        shortPath: vi.fn(() => short),
    };
}

const plan = (overrides = {}) => planShaderCache({
    platform: 'win32',
    execPath: STEAM_EXE,
    electronVersion: VERSION,
    env: {},
    ...install(),
    ...overrides,
});

describe('gpu shader cache: the launcher token', () => {
    it('takes an absolute exe path with no space or quote', () => {
        expect(isLauncherToken(PLAIN_EXE)).toBe(true);
        expect(isLauncherToken(STEAM_SHORT)).toBe(true);
    });

    it('refuses what Chromium would split or could not start', () => {
        expect(isLauncherToken(STEAM_EXE)).toBe(false);
        expect(isLauncherToken(`"${PLAIN_EXE}"`)).toBe(false);
        expect(isLauncherToken('C:\\Games\\it\'s\\game.exe')).toBe(false);
        expect(isLauncherToken('C:\\Games\\tab\there\\game.exe')).toBe(false);
        expect(isLauncherToken('game.exe')).toBe(false);
        expect(isLauncherToken('C:\\Games\\game')).toBe(false);
        expect(isLauncherToken('/usr/lib/game/game')).toBe(false);
        expect(isLauncherToken(null)).toBe(false);
    });
});

describe('gpu shader cache: the plan for a launch', () => {
    it('uses the executable itself when its path has no space', () => {
        const files = install({ exe: PLAIN_EXE, short: null });
        const result = plan({ execPath: PLAIN_EXE, ...files });
        expect(result).toMatchObject({ apply: true, launcher: PLAIN_EXE, reason: 'applied' });
        expect(result.state).toEqual({
            version: 1, key: keyOf(PLAIN_EXE), sizeKb: SHADER_CACHE_KB, status: 'pending', launcher: PLAIN_EXE,
        });
        expect(files.shortPath).not.toHaveBeenCalled();
    });

    it('uses the short path of an install under a folder with spaces', () => {
        const result = plan();
        expect(result).toMatchObject({ apply: true, launcher: STEAM_SHORT });
        expect(result.state.status).toBe('pending');
    });

    it('leaves the cache alone where the drive has no short names, and does not ask again', () => {
        const files = install({ short: null });
        const first = plan(files);
        expect(first).toMatchObject({ apply: false, launcher: null, reason: 'no-launcher-path' });
        expect(first.state).toMatchObject({ status: 'unavailable', key: keyOf(STEAM_EXE) });

        const second = plan({ ...files, state: first.state });
        expect(second).toMatchObject({ apply: false, reason: 'no-launcher-path', state: null });
        expect(files.shortPath).toHaveBeenCalledTimes(1);
    });

    it('refuses a short path that is not this executable, or still has a space', () => {
        const other = install();
        other.realpath = (path) => (path === STEAM_SHORT ? 'C:\\Other\\other.exe' : STEAM_EXE);
        expect(plan(other).apply).toBe(false);
        expect(plan({ ...install(), shortPath: () => STEAM_EXE }).apply).toBe(false);
        expect(plan({ ...install(), shortPath: () => null }).apply).toBe(false);
    });

    it('never tries again after a launch that died with the launcher set', () => {
        const pending = plan().state;
        const died = plan({ state: pending });
        expect(died).toMatchObject({ apply: false, launcher: null, reason: 'last-launch-died' });
        expect(died.state).toMatchObject({ status: 'failed', key: keyOf(STEAM_EXE) });

        const later = plan({ state: died.state });
        expect(later).toMatchObject({ apply: false, reason: 'failed-before', state: null });
    });

    it('keeps the launcher of a launch that went well, without asking for the short path again', () => {
        const files = install();
        const ok = { ...plan(files).state, status: 'ok' };
        files.shortPath.mockClear();
        const next = plan({ ...files, state: ok });
        expect(next).toMatchObject({ apply: true, launcher: STEAM_SHORT });
        expect(next.state.status).toBe('pending');
        expect(files.shortPath).not.toHaveBeenCalled();
    });

    it('starts over for another executable or another Electron', () => {
        const failed = { ...plan().state, status: 'failed' };
        expect(plan({ state: failed, electronVersion: '45.0.0' }).apply).toBe(true);
        const moved = install({ exe: PLAIN_EXE, short: null });
        expect(plan({ state: failed, execPath: PLAIN_EXE, ...moved }).apply).toBe(true);
    });

    it('looks for the launcher again when the kept one is gone', () => {
        const ok = { ...plan().state, status: 'ok', launcher: 'C:\\PROGRA~2\\Old\\OLD~1.EXE' };
        const files = install();
        expect(plan({ ...files, state: ok })).toMatchObject({ apply: true, launcher: STEAM_SHORT });
        expect(files.shortPath).toHaveBeenCalledTimes(1);
    });

    it('stays out of the way off Windows, when switched off, and for somebody debugging the GPU process', () => {
        expect(plan({ platform: 'darwin' })).toMatchObject({ apply: false, reason: 'not-windows', state: null });
        expect(plan({ platform: 'linux' }).apply).toBe(false);
        expect(plan({ env: { SERENITY_SHADER_CACHE: '0' } })).toMatchObject({
            apply: false, reason: 'switched-off', state: null,
        });
        expect(plan({ launcherSet: true })).toMatchObject({
            apply: false, reason: 'launcher-already-set', state: null,
        });
    });
});

describe('gpu shader cache: the switches', () => {
    it('sets the size for the browser and hands it to the GPU process through the launcher', () => {
        const commandLine = { appendSwitch: vi.fn() };
        applyShaderCache(commandLine, STEAM_SHORT);
        expect(commandLine.appendSwitch.mock.calls).toEqual([
            ['gpu-disk-cache-size-kb', '262144'],
            ['gpu-launcher', `${STEAM_SHORT} --gpu-disk-cache-size-kb=262144`],
        ]);
    });
});

describe('gpu shader cache: the short path', () => {
    it('asks cmd with the path in the environment, and returns its last line', () => {
        const run = vi.fn(() => `\r\n${STEAM_SHORT}\r\n`);
        const env = { ComSpec: 'C:\\Windows\\System32\\cmd.exe' };
        expect(windowsShortPath(STEAM_EXE, { run, env })).toBe(STEAM_SHORT);
        const [command, args, options] = run.mock.calls[0];
        expect(command).toBe('C:\\Windows\\System32\\cmd.exe');
        expect(args.join(' ')).not.toContain('Serenity');
        expect(options.env.SERENITY_EXE_PATH).toBe(STEAM_EXE);
        expect(options.windowsVerbatimArguments).toBe(true);
        expect(options.timeout).toBeGreaterThan(0);
    });

    it('is null when cmd fails or answers nothing', () => {
        expect(windowsShortPath(STEAM_EXE, { run: () => { throw new Error('spawn'); }, env: {} })).toBeNull();
        expect(windowsShortPath(STEAM_EXE, { run: () => '\r\n', env: {} })).toBeNull();
    });
});

describe('gpu shader cache: one launch', () => {
    const USER_DATA = 'C:\\Users\\player\\AppData\\Roaming\\Serenity Blocks';
    // Joined as the module joins it: the separator is the machine's that runs the test.
    const STATE = join(USER_DATA, SHADER_CACHE_STATE_FILE);

    function launch({
        files = {}, hasLauncher = false, writable = true, ...overrides
    } = {}) {
        const app = { commandLine: { appendSwitch: vi.fn(), hasSwitch: vi.fn(() => hasLauncher) } };
        const io = {
            ...install(),
            read: (path) => {
                if (!(path in files)) throw new Error('ENOENT');
                return files[path];
            },
            write: vi.fn((path, text) => {
                if (!writable) throw new Error('EACCES');
                files[path] = text;
            }),
            mkdir: vi.fn(),
        };
        const cache = startShaderCache({
            app,
            userDataDir: USER_DATA,
            platform: 'win32',
            execPath: STEAM_EXE,
            electronVersion: VERSION,
            env: {},
            io,
            ...overrides,
        });
        return {
            app, cache, files, io, state: () => (STATE in files ? JSON.parse(files[STATE]) : null),
        };
    }

    it('marks the launch pending before it sets the launcher, and ok once the GPU process reports', () => {
        const run = launch();
        expect(run.cache).toMatchObject({ applied: true, reason: 'applied', launcher: STEAM_SHORT });
        expect(run.state().status).toBe('pending');
        expect(run.io.write.mock.invocationCallOrder[0])
            .toBeLessThan(run.app.commandLine.appendSwitch.mock.invocationCallOrder[0]);
        const launcher = `${STEAM_SHORT} --gpu-disk-cache-size-kb=${SHADER_CACHE_KB}`;
        expect(run.app.commandLine.appendSwitch).toHaveBeenCalledWith('gpu-launcher', launcher);

        run.cache.confirm();
        expect(run.state()).toMatchObject({ status: 'ok', launcher: STEAM_SHORT });
        run.cache.confirm();
        run.cache.release();
        expect(run.io.write).toHaveBeenCalledTimes(2);
    });

    it('starts without the launcher after a launch that died, and stays that way', () => {
        const first = launch();
        const second = launch({ files: first.files });
        expect(second.cache).toMatchObject({ applied: false, reason: 'last-launch-died', launcher: null });
        expect(second.app.commandLine.appendSwitch).not.toHaveBeenCalled();
        expect(second.state().status).toBe('failed');

        const third = launch({ files: second.files });
        expect(third.cache).toMatchObject({ applied: false, reason: 'failed-before' });
        expect(third.app.commandLine.appendSwitch).not.toHaveBeenCalled();
        third.cache.confirm();
        expect(third.state().status).toBe('failed');
    });

    it('does not count an ordinary quit before the GPU process reported as a failure', () => {
        const first = launch();
        first.cache.release();
        expect(first.state().status).toBe('ok');
        expect(launch({ files: first.files }).cache.applied).toBe(true);
    });

    it('gives the launcher up at once when the GPU process cannot be started', () => {
        const first = launch();
        first.cache.fail();
        expect(first.state().status).toBe('failed');
        first.cache.release();
        expect(first.state().status).toBe('failed');
        expect(launch({ files: first.files }).cache).toMatchObject({ applied: false, reason: 'failed-before' });
    });

    it('ignores a GPU process lost after the launch was confirmed', () => {
        const run = launch();
        run.cache.confirm();
        run.cache.fail();
        expect(run.state().status).toBe('ok');
    });

    it('sets no launcher when the mark cannot be written', () => {
        const run = launch({ writable: false });
        expect(run.cache).toMatchObject({ applied: false, reason: 'state-not-writable', launcher: null });
        expect(run.app.commandLine.appendSwitch).not.toHaveBeenCalled();
    });

    it('writes nothing where it does not apply', () => {
        const mac = launch({ platform: 'darwin' });
        expect(mac.cache).toMatchObject({ applied: false, reason: 'not-windows' });
        expect(mac.io.write).not.toHaveBeenCalled();
        const debugging = launch({ hasLauncher: true });
        expect(debugging.cache.applied).toBe(false);
        expect(debugging.io.write).not.toHaveBeenCalled();
    });

    it('reads only a state of its own version', () => {
        const stored = '{"version":1,"status":"ok"}';
        expect(readShaderCacheState('x', { read: () => stored })).toEqual({ version: 1, status: 'ok' });
        expect(readShaderCacheState('x', { read: () => '{"version":0,"status":"ok"}' })).toBeNull();
        expect(readShaderCacheState('x', { read: () => 'not json' })).toBeNull();
        expect(readShaderCacheState('x', { read: () => { throw new Error('ENOENT'); } })).toBeNull();
    });
});

describe('gpu shader cache: the wiring in electron/main.js', () => {
    const mainSource = readFileSync('electron/main.js', 'utf8');
    const at = (text) => {
        const index = mainSource.indexOf(text);
        expect(index, text).toBeGreaterThan(-1);
        return index;
    };

    it('starts only in the instance that holds the lock, before the app is ready', () => {
        const start = at("shaderCache = startShaderCache({ app, userDataDir: app.getPath('userData') });");
        expect(start).toBeGreaterThan(at('const gotLock = '));
        expect(start).toBeLessThan(at('app.whenReady()'));
        expect(mainSource).toMatch(/if \(gotLock\) \{\s*try \{\s*shaderCache = startShaderCache\(/);
    });

    it('confirms a launch only some seconds after the page loaded', () => {
        expect(mainSource).toMatch(
            // eslint-disable-next-line max-len
            /once\('did-finish-load', \(\) => \{[^}]*setTimeout\(\(\) => shaderCache\?\.confirm\(\), SHADER_CACHE_CONFIRM_MS\)/s,
        );
        expect(mainSource.match(/shaderCache\?\.confirm\(\)/g)).toHaveLength(1);
        expect(SHADER_CACHE_CONFIRM_MS).toBeGreaterThanOrEqual(3000);
    });

    it('gives up on a GPU process that cannot start, and lets an ordinary quit go', () => {
        expect(mainSource).toContain(
            "if (details.type === 'GPU' && details.reason === 'launch-failed') shaderCache?.fail();",
        );
        expect(mainSource).toMatch(/app\.on\('will-quit', \(\) => \{\s*shaderCache\?\.release\(\);/);
    });
});
