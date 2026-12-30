#!/usr/bin/env node
// Compare two complete native-bench directories. Recheck each worker's raw
// observations with the same validator instead of trusting summary tables.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { parsePlan, trials } from './native-bench.mjs';
import { summarizeNative } from './native-bench-report.mjs';

function requireMatch(ok, message) {
    if (!ok) throw new Error(message);
}

function loadRun(directory) {
    const read = (file) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    const report = read('report.json');
    const { plan, revision, results } = report;
    requireMatch(
        report.status === 'completed' && revision?.head && revision.dirty === false,
        'Use a completed run from a clean Git revision',
    );
    const c = plan.conditions;
    // Validate theme names, passes and all dimensions before using a job ID as a file name.
    const expected = parsePlan([
        `--themes=${plan.themes.join(',')}`, `--quality=${plan.qualities.join(',')}`,
        `--repeat=${plan.repeat}`, `--backend=${c.backend}`, `--seconds=${c.windowMs / 1000}`,
        `--target-fps=${c.targetFps}`, `--width=${c.width}`, `--height=${c.height}`,
        ...(c.vsync ? ['--vsync'] : []),
    ]);
    requireMatch(
        isDeepStrictEqual(plan, expected) && plan.repeat >= 2 && results.length === plan.trials,
        'Expected a complete native plan with at least two passes',
    );
    const jobs = trials(plan);
    const rows = jobs.map((job, i) => {
        requireMatch(results[i]?.id === job.id && !results[i].error, `Invalid trial ${job.id}`);
        const row = summarizeNative(read(`${job.id}.json`), { ...c, ...job });
        requireMatch(row.userAgent && row.gpu && row.backend, `Missing renderer identity in ${job.id}`);
        return { ...job, ...row };
    });
    const {
        platform, cpu, logicalCpus, node, build,
    } = report;
    requireMatch(platform?.length === 3 && cpu && logicalCpus && node && build, 'Missing environment');
    return {
        head: revision.head,
        startedAt: report.startedAt,
        environment: {
            platform, cpu, logicalCpus, node, build, plan,
        },
        rows,
    };
}

// Draw and triangle distributions must match within and across repeats.
// In particular, a missed effect can otherwise look like a faster storm.
function checkWindows(windows) {
    const first = windows[0];
    for (const w of windows) {
        requireMatch(w.canvas?.length === 2 && w.canvas.every((n) => n > 0) && w.pixelRatio > 0
            && isDeepStrictEqual(w.canvas, first.canvas) && w.pixelRatio === first.pixelRatio
            && w.themeQuality === first.themeQuality, 'Canvas or quality mismatch');
        requireMatch(w.events === first.events, 'Effect counts differ');
        for (const p of ['p50', 'p95']) {
            requireMatch(w.draws?.[p] > 0 && w.draws[p] === first.draws[p], 'Draw counts missing or different');
            requireMatch(
                Number.isFinite(w.triangles?.[p]) && w.triangles[p] >= 0,
                'Missing triangle counts',
            );
        }
    }
    for (const p of ['p50', 'p95']) {
        const values = windows.map((w) => w.triangles[p]);
        requireMatch(Math.max(...values) <= Math.min(...values) * 1.02, 'Triangle counts vary by more than 2%');
    }
}

function series(values) {
    const ordered = values.toSorted((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
    return { min: ordered[0], median, max: ordered.at(-1) };
}

function difference(a, b) {
    if (![...a, ...b].every(Number.isFinite)) return null;
    const before = series(a);
    const after = series(b);
    const delta = after.median - before.median;
    const rounded = (x) => Number(x.toFixed(3));
    return {
        before,
        after,
        delta: rounded(delta),
        percent: before.median === 0 ? null : rounded((100 * delta) / before.median),
        rangesOverlap: before.max >= after.min && after.max >= before.min,
    };
}

export function compareNative(beforeDirectory, afterDirectory) {
    const a = loadRun(beforeDirectory);
    const b = loadRun(afterDirectory);
    requireMatch(a.startedAt && b.startedAt && a.startedAt !== b.startedAt, 'Use two distinct captures');
    requireMatch(isDeepStrictEqual(a.environment, b.environment), 'Machine, build or benchmark settings differ');
    const { backend, gpu, userAgent } = a.rows[0];
    const groups = new Map();
    for (const [arm, rows] of [a.rows, b.rows].entries()) {
        for (const row of rows) {
            requireMatch(
                row.backend === backend && row.gpu === gpu && row.userAgent === userAgent,
                `Adapter, renderer or browser changed at ${row.id}`,
            );
            const key = `${row.themeId}/${row.quality}`;
            if (!groups.has(key)) groups.set(key, [[], []]);
            groups.get(key)[arm].push(row);
        }
    }
    const comparisons = [];
    for (const [scene, pair] of groups) {
        for (const phase of ['rest', 'storm1', 'storm2']) {
            const [before, after] = pair.map((rows) => rows.map((row) => row[phase]));
            try {
                checkWindows([...before, ...after]);
            } catch (error) {
                comparisons.push({ scene, phase, excluded: error.message });
                continue;
            }
            const metrics = {};
            for (const field of ['fps', 'low1', 'low01', 'p50', 'p95', 'p99', 'over50', 'heapMB']) {
                metrics[field] = difference(before.map((w) => w[field]), after.map((w) => w[field]));
            }
            metrics.busyP95 = difference(before.map((w) => w.busyMs?.p95), after.map((w) => w.busyMs?.p95));
            comparisons.push({ scene, phase, metrics });
        }
    }
    return {
        before: a.head, after: b.head, ...a.environment, backend, gpu, userAgent, comparisons,
    };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    try {
        requireMatch(process.argv.length === 4, 'Pass the two native-bench output directories in time order');
        const result = compareNative(process.argv[2], process.argv[3]);
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        if (result.comparisons.some((c) => c.excluded)) process.exitCode = 1;
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
