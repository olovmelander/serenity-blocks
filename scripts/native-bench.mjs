#!/usr/bin/env node
// One production harness build, one loopback preview, one fresh Electron per measurement.
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getThemeIds } from '../src/themes/theme-registry.js';
import { spawnOwnedProcess, stopChildProcess } from './lib/stop-child-process.mjs';
import { preparePage, summarizeNative } from './native-bench-report.mjs';

const root = path.resolve(import.meta.dirname, '..');
const tiers = ['Minimal', 'Low', 'Medium', 'High', 'Ultra', 'Extreme'];

function selection(value, choices) {
    if (value === 'all') return choices;
    const values = value.split(',').map((part) => part.trim());
    if (values.some((v) => !choices.includes(v)) || new Set(values).size !== values.length) {
        throw new Error(`Invalid or duplicate selection ${value}. Choose from ${choices.join(', ')}`);
    }
    return values;
}

export function parsePlan(args) {
    const string = { type: 'string' };
    const { values } = parseArgs({
        args,
        options: {
            themes: string,
            quality: string,
            repeat: string,
            seconds: string,
            backend: string,
            width: string,
            height: string,
            'target-fps': string,
            vsync: { type: 'boolean' },
            plan: { type: 'boolean' },
            help: { type: 'boolean' },
        },
    });
    const number = (name, fallback, min, max) => {
        if (values[name] == null) return fallback;
        const n = Number(values[name]);
        if (!/^\d+$/.test(values[name]) || n < min || n > max) {
            throw new Error(`--${name} requires an integer from ${min} to ${max}`);
        }
        return n;
    };
    const backend = values.backend ?? 'auto';
    if (!['auto', 'webgpu', 'webgl2'].includes(backend)) throw new Error('Choose --backend=auto|webgpu|webgl2');
    const targetFps = number('target-fps', 0, 0, 240);
    if (![0, 30, 60, 120, 144, 240].includes(targetFps)) throw new Error('Unsupported --target-fps');
    const themes = selection(values.themes ?? 'forest,neon-district,black-hole', getThemeIds());
    const qualities = selection(values.quality ?? 'High', tiers);
    const repeat = number('repeat', 2, 1, 5);
    return {
        help: !!values.help,
        plan: !!values.plan,
        themes,
        qualities,
        repeat,
        trials: themes.length * qualities.length * repeat,
        conditions: {
            backend,
            targetFps,
            vsync: !!values.vsync,
            onScreen: true,
            scaleFactor: 1,
            width: number('width', 1920, 640, 7680),
            height: number('height', 1080, 360, 4320),
            introWaitMs: 12000,
            warmupMs: 3000,
            windowMs: number('seconds', 18, 5, 25) * 1000,
        },
    };
}

async function execute(command, args, env, signal, timeoutMs) {
    signal.throwIfAborted();
    const child = spawnOwnedProcess(command, args, { cwd: root, env, stdio: 'inherit' });
    try {
        const deadline = AbortSignal.timeout(timeoutMs);
        const [code, reason] = await once(child, 'exit', { signal: AbortSignal.any([signal, deadline]) });
        if (code !== 0) throw new Error(`${path.basename(command)} exited with ${reason || code}`);
    } catch (error) {
        if (error.cause?.name === 'TimeoutError') throw new Error(`Process timeout after ${timeoutMs} ms`);
        throw error;
    } finally {
        await stopChildProcess(child);
    }
}

function revision() {
    const git = (...args) => execFileSync('git', args, {
        cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    try {
        return { head: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain') };
    } catch { return null; }
}

function save(out, report) {
    const temp = path.join(out, 'report.tmp');
    fs.writeFileSync(temp, JSON.stringify(report, null, 2));
    fs.renameSync(temp, path.join(out, 'report.json'));
    const lines = [
        '# Native Single Player measurements', '',
        `${report.startedAt} · ${report.revision?.head ?? 'unknown revision'} · ${report.status}`,
        '', 'Page animation frames per second. See report.json for workload, rendering cadence and adapter details.',
        '', '| Trial | Backend | Phase | FPS | 1% low | 0.1% low | p50 ms | p95 ms | p99 ms | >50 ms |',
        '|---|---|---|---:|---:|---:|---:|---:|---:|---:|',
    ];
    for (const trial of report.results) {
        if (trial.error) {
            lines.push(`| ${trial.id} | Invalid, see report.json | | | | | | | | |`);
            continue;
        }
        for (const phase of ['rest', 'storm1', 'storm2']) {
            const w = trial[phase];
            const row = [trial.id, trial.backend, phase, w.fps, w.low1, w.low01, w.p50, w.p95, w.p99, w.over50];
            lines.push(`| ${row.map((v) => v ?? '—').join(' | ')} |`);
        }
    }
    fs.writeFileSync(path.join(out, 'report.md'), `${lines.join('\n')}\n`);
}

function removeScratch(dir) {
    fs.rmSync(dir, {
        recursive: true, force: true, maxRetries: 5, retryDelay: 200,
    });
}

export function trials(plan) {
    const jobs = [];
    for (let pass = 1; pass <= plan.repeat; pass++) {
        for (const quality of plan.qualities) {
            for (const themeId of plan.themes) {
                jobs.push({
                    id: [themeId, quality, pass].join('-'),
                    themeId,
                    quality,
                    anchorTheme: themeId === 'nimbus-veil' ? 'astral-weave' : 'nimbus-veil',
                });
            }
        }
    }
    return jobs;
}

async function measure(electron, spec, scratch, signal) {
    const specPath = path.join(scratch, 'spec.json');
    fs.writeFileSync(specPath, JSON.stringify(spec));
    fs.mkdirSync(spec.userDataDir);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    try {
        await execute(
            electron,
            [path.join(root, 'scripts/theme-fleet-bench-worker.mjs'), `--spec=${specPath}`],
            env,
            signal,
            spec.hardTimeoutMs + 20000,
        );
    } catch (error) {
        const detail = fs.existsSync(spec.outPath) && JSON.parse(fs.readFileSync(spec.outPath, 'utf8')).error;
        throw detail ? new Error(`${error.message} (${detail})`) : error;
    } finally {
        removeScratch(spec.userDataDir);
    }
    return summarizeNative(JSON.parse(fs.readFileSync(spec.outPath, 'utf8')), spec);
}

async function run(plan) {
    // Electron resolves (and on first run downloads) its binary on require.
    // Keep --help, --plan and test imports free of that side effect.
    const requireTool = createRequire(import.meta.url);
    const electron = requireTool('electron');
    const { preview } = requireTool('vite');
    const vite = path.join(path.dirname(requireTool.resolve('vite/package.json')), 'bin/vite.js');
    const startedAt = new Date().toISOString();
    const report = {
        startedAt,
        revision: revision(),
        platform: [os.platform(), os.release(), os.arch()],
        cpu: os.cpus()[0]?.model,
        logicalCpus: os.cpus().length,
        node: process.version,
        build: 'Vite production with VITE_DEV_HARNESS=1',
        plan,
        status: 'in progress',
        results: [],
    };
    const directory = path.join(root, 'artifacts/native-bench');
    fs.mkdirSync(directory, { recursive: true });
    const out = fs.mkdtempSync(path.join(directory, `${startedAt.replace(/[:.]/g, '-')}-`));
    console.log('Writing results to', out);
    save(out, report);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-native-'));
    const controller = new AbortController();
    const { signal } = controller;
    const abort = () => controller.abort();
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    signals.forEach((s) => process.on(s, abort));
    let server;
    try {
        const dist = path.join(scratch, 'dist');
        await execute(process.execPath, [
            vite, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn',
        ], { ...process.env, VITE_DEV_HARNESS: '1', VITE_CACHE_DIR: path.join(scratch, 'cache') }, signal, 600000);
        server = await preview({
            root: scratch,
            configFile: false,
            build: { outDir: dist },
            preview: {
                host: '127.0.0.1', port: 0, open: false, cors: false,
            },
        });
        const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
        const c = plan.conditions;
        // Never overlap two Electron workloads or reuse a profile.
        await trials(plan).reduce(async (previous, job) => {
            await previous;
            signal.throwIfAborted();
            const { id } = job;
            console.log(`[${report.results.length + 1}/${plan.trials}]`, id);
            const spec = {
                ...c,
                ...job,
                baseUrl,
                userDataDir: path.join(scratch, id),
                outPath: path.join(out, `${id}.json`),
                query: c.backend === 'webgl2' ? { forceWebGL: '1' } : {},
                restMs: c.windowMs,
                stormMs: c.windowMs,
                settleMs: 0,
                hardTimeoutMs: 240000 + 3 * c.windowMs,
                evalAfterLoad: `(${preparePage.toString()})(window,${JSON.stringify(c)})`,
            };
            try {
                const row = await measure(electron, spec, scratch, signal);
                report.results.push({ id, ...row });
                console.log(row.backend, row.gpu, 'rest / storms FPS', row.rest.fps, row.storm1.fps, row.storm2.fps);
            } catch (error) {
                signal.throwIfAborted();
                report.results.push({ id, error: error.message });
                console.error(id, error.message);
                process.exitCode = 1;
            }
            save(out, report);
        }, Promise.resolve());
        report.status = report.results.some((r) => r.error) ? 'completed with invalid trials' : 'completed';
    } catch (error) {
        report.status = signal.aborted ? 'interrupted' : 'failed';
        report.error = error.message;
        throw error;
    } finally {
        signals.forEach((s) => process.off(s, abort));
        report.endedAt = new Date().toISOString();
        try {
            save(out, report);
            console.log('Report', path.join(out, 'report.md'));
        } finally {
            try { await server?.close(); } finally { removeScratch(scratch); }
        }
    }
}

async function main() {
    const plan = parsePlan(process.argv.slice(2));
    if (plan.help) {
        console.log(
            'node scripts/native-bench.mjs [--themes=forest,neon-district,black-hole|all] [--quality=High|all]',
            '\n  [--repeat=2] [--seconds=18] [--width=1920] [--height=1080] [--backend=auto|webgpu|webgl2]',
            '\n  [--target-fps=0] [--vsync] [--plan]\nSee docs/NATIVE_BENCH.md',
        );
    } else if (plan.plan) console.log(JSON.stringify(plan, null, 2));
    else await run(plan);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
