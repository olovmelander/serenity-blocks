/**
 * A shader cache large enough for the game (Windows).
 *
 * Chromium keeps compiled WebGPU shaders in a cache of 6 MiB: on disk, and in memory in its GPU
 * process, which is filled from the disk at start and is the only place a compile looks. This
 * game's shaders are several times that (the Odyssey map alone sends 318 shader modules), so on
 * every launch after the first most of them were compiled again: about 260 of 300 for the map
 * (8 s of worker-thread time), 0.4 s of a 2.1 s map load, and stops of 50-90 ms while the loading
 * cover fades (measured 2026-12-10, docs/ODYSSEY_PERF_AUDIT_2026-12-09.md, section 14).
 *
 * `--gpu-disk-cache-size-kb` sets both sizes, but each process reads it from its own command line
 * and Chromium does not pass it on to the GPU process. `--gpu-launcher` is a prefix Chromium puts
 * in front of the GPU process's command line: given this executable followed by the size switch,
 * the GPU process starts as it always does (same binary, same sandbox) and finds the switch.
 *
 * The prefix is split on spaces and a quoted path does not survive (the GPU process then fails to
 * start and Chromium ends the app: "GPU process isn't usable. Goodbye."). So the launcher must be
 * one token: the executable's own path when it has no space, else its 8.3 short path, else the
 * cache stays as Chromium ships it. And every launch is guarded: the state file says "pending"
 * until the game has run for some seconds with its page loaded (Chromium ends the app at once when
 * it cannot start a GPU process) or has quit in the ordinary way; a launch that finds "pending"
 * knows the last one died first, and the game starts without the launcher from then on (for this
 * executable and version). So the worst a machine this was not tried on can see is one launch that
 * fails.
 *
 * Switch off: SERENITY_SHADER_CACHE=0.
 */
import { execFileSync } from 'node:child_process';
import {
    existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

/** 256 MiB: this project's whole cache after days of play in every mode was 75 MB. */
export const SHADER_CACHE_KB = 262144;
export const SHADER_CACHE_STATE_FILE = 'gpu-shader-cache.json';
/** How long after its page has loaded a launch counts as one whose GPU process started. */
export const SHADER_CACHE_CONFIRM_MS = 5000;
const STATE_VERSION = 1;

/**
 * Whether Chromium's launcher prefix can carry `path` as one token: an absolute path to an .exe
 * with no whitespace and no quote in it.
 * @param {unknown} path
 * @returns {boolean}
 */
export function isLauncherToken(path) {
    return typeof path === 'string' && /^[A-Za-z]:\\[^\s"'<>|?*]+\.exe$/i.test(path);
}

/**
 * The 8.3 short form of a Windows path, or null (short names are off on many data drives).
 * The path travels in the environment, so nothing in it is read as a command.
 * @param {string} path
 * @param {{run?: Function, env?: Record<string, string|undefined>}} [options]
 * @returns {?string}
 */
export function windowsShortPath(path, { run = execFileSync, env = process.env } = {}) {
    try {
        const out = run(env.ComSpec || 'cmd.exe', [
            '/d', '/v:off', '/s', '/c',
            '"chcp 65001>nul & for %I in ("%SERENITY_EXE_PATH%") do @echo %~sI"',
        ], {
            env: { ...env, SERENITY_EXE_PATH: path },
            encoding: 'utf8',
            timeout: 3000,
            windowsHide: true,
            windowsVerbatimArguments: true,
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        const line = String(out).trim().split(/\r?\n/).pop()
            ?.trim();
        return line || null;
    } catch {
        return null;
    }
}

/**
 * @param {string} file
 * @param {{read?: Function}} [options]
 * @returns {?Record<string, any>}
 */
export function readShaderCacheState(file, { read = readFileSync } = {}) {
    try {
        const state = JSON.parse(String(read(file, 'utf8')));
        return state && typeof state === 'object' && state.version === STATE_VERSION ? state : null;
    } catch {
        return null;
    }
}

function sameFile(a, b, realpath) {
    try {
        return String(realpath(a)).toLowerCase() === String(realpath(b)).toLowerCase();
    } catch {
        return false;
    }
}

/**
 * Decide this launch from the state the last one left.
 * @param {object} input
 * @param {string} input.platform
 * @param {string} input.execPath
 * @param {string} input.electronVersion
 * @param {Record<string, string|undefined>} [input.env]
 * @param {?Record<string, any>} [input.state] the state file's content
 * @param {boolean} [input.launcherSet] a launcher is already on the command line (somebody debugging)
 * @param {(path: string) => boolean} [input.exists]
 * @param {(path: string) => string} [input.realpath]
 * @param {(path: string) => ?string} [input.shortPath]
 * @returns {{apply: boolean, launcher: ?string, reason: string, state: ?Record<string, any>}}
 *   `state`: what to write before going on (null: leave the file as it is)
 */
export function planShaderCache({
    platform,
    execPath,
    electronVersion,
    env = {},
    state = null,
    launcherSet = false,
    exists = existsSync,
    realpath = realpathSync.native,
    shortPath = windowsShortPath,
}) {
    const skip = (reason, next = null) => ({
        apply: false, launcher: null, reason, state: next,
    });
    if (platform !== 'win32') return skip('not-windows');
    if (env.SERENITY_SHADER_CACHE === '0') return skip('switched-off');
    if (launcherSet) return skip('launcher-already-set');
    const key = `${electronVersion}|${execPath}`;
    const base = { version: STATE_VERSION, key, sizeKb: SHADER_CACHE_KB };
    const known = state && state.key === key ? state : null;
    if (known?.status === 'failed') return skip('failed-before');
    if (known?.status === 'pending') {
        // The last launch set the launcher and never saw its GPU process: it died at start.
        return skip('last-launch-died', { ...base, status: 'failed', launcher: known.launcher ?? null });
    }
    const usable = (path) => isLauncherToken(path) && exists(path) && sameFile(path, execPath, realpath);
    let launcher = known && usable(known.launcher) ? known.launcher : null;
    if (!launcher && known?.status === 'unavailable') return skip('no-launcher-path');
    if (!launcher) {
        const candidate = isLauncherToken(execPath) ? execPath : shortPath(execPath);
        launcher = usable(candidate) ? candidate : null;
    }
    if (!launcher) return skip('no-launcher-path', { ...base, status: 'unavailable' });
    return {
        apply: true, launcher, reason: 'applied', state: { ...base, status: 'pending', launcher },
    };
}

/**
 * Put the two switches on the app's command line (before the app is ready).
 * @param {{appendSwitch: Function}} commandLine
 * @param {string} launcher
 * @param {number} [sizeKb]
 */
export function applyShaderCache(commandLine, launcher, sizeKb = SHADER_CACHE_KB) {
    commandLine.appendSwitch('gpu-disk-cache-size-kb', String(sizeKb));
    commandLine.appendSwitch('gpu-launcher', `${launcher} --gpu-disk-cache-size-kb=${sizeKb}`);
}

/**
 * Run the plan for this launch: read the state, write the next, set the switches.
 * @param {object} input
 * @param {{commandLine: {appendSwitch: Function, hasSwitch: Function}}} input.app
 * @param {string} input.userDataDir
 * @param {string} [input.platform]
 * @param {string} [input.execPath]
 * @param {string} [input.electronVersion]
 * @param {Record<string, string|undefined>} [input.env]
 * @param {{read?: Function, write?: Function, mkdir?: Function, exists?: Function,
 *   realpath?: Function, shortPath?: Function}} [input.io]
 * @returns {{applied: boolean, reason: string, launcher: ?string, confirm: () => void,
 *   release: () => void, fail: () => void}}
 *   confirm(): the GPU process is up. release(): the app is quitting in the ordinary way before
 *   that was known: not a failed launch. fail(): the GPU process could not be started. The first
 *   of the three to be called decides; the rest do nothing.
 */
export function startShaderCache({
    app,
    userDataDir,
    platform = process.platform,
    execPath = process.execPath,
    electronVersion = process.versions.electron,
    env = process.env,
    io = {},
}) {
    const read = io.read ?? readFileSync;
    const write = io.write ?? writeFileSync;
    const mkdir = io.mkdir ?? mkdirSync;
    const file = join(userDataDir, SHADER_CACHE_STATE_FILE);
    const save = (state) => {
        try {
            mkdir(dirname(file), { recursive: true });
            write(file, JSON.stringify(state));
            return true;
        } catch {
            return false;
        }
    };
    const plan = planShaderCache({
        platform,
        execPath,
        electronVersion,
        env,
        state: readShaderCacheState(file, { read }),
        launcherSet: app.commandLine.hasSwitch('gpu-launcher'),
        exists: io.exists,
        realpath: io.realpath,
        shortPath: io.shortPath,
    });
    // Without the "pending" mark on disk a launch that dies could not be told from one that never
    // tried: no mark, no launcher.
    const marked = plan.state ? save(plan.state) : true;
    const applied = plan.apply && marked;
    if (applied) applyShaderCache(app.commandLine, plan.launcher);
    let open = applied;
    const settle = (status) => {
        if (!open) return;
        open = false;
        save({ ...plan.state, status });
    };
    return {
        applied,
        reason: plan.apply && !marked ? 'state-not-writable' : plan.reason,
        launcher: applied ? plan.launcher : null,
        confirm: () => settle('ok'),
        release: () => settle('ok'),
        fail: () => settle('failed'),
    };
}
