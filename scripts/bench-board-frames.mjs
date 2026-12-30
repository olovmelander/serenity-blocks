#!/usr/bin/env node
/**
 * CPU work per scheduled board update, in microseconds. This is a Node process
 * with command buffers, no compositor, scene boot, gameplay, packet decode or GPU.
 * Run under Node 24.13+ from the checkout to measure. The script may live elsewhere.
 *
 * node --single-threaded scripts/bench-board-frames.mjs --help
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
    options: {
        cases: { type: 'string', default: 'solo1,local4,online4,online8' },
        hz: { type: 'string', default: '60,120,240,400' },
        scenarios: { type: 'string', default: 'idle,play,fx' },
        warm: { type: 'string', default: '5' },
        seconds: { type: 'string', default: '12' },
        repeats: { type: 'string', default: '4' },
        host: { type: 'boolean' },
        sync: { type: 'boolean' },
        digest: { type: 'boolean' },
        help: { type: 'boolean' },
    },
});

if (values.help) {
    console.log(`Board rendering CPU probe (JSON Lines, time in µs, no display FPS)
  --cases solo1,local4,online4,online8   Solo and local use the play scenario
  --hz 60,120,240,400                    Scheduled updates per simulated second
  --scenarios idle,play,fx               Online only. FX adds clears and landings
  --warm 5 --seconds 12 --repeats 4      Compare medians after dropping rep 0
  --host                                 Skip client snapshot interpolation
  --sync                                 Synchronize changes across seats
  --digest                               Trace canvas or offline Phaser commands, disregard timings

Default palette, High, seed 0x5EED23, 1920x1080 layout, 30 Hz scripted motion.
CPU excludes snapshot generation and includes instrumentation between ticks.
Control CPU affinity and use identical options on both checkouts. For example

  taskset -c 2 node --single-threaded scripts/bench-board-frames.mjs > run.jsonl`);
    process.exit(0);
}

function integer(value, name, min = 1) {
    const n = Number(value);
    assert.ok(Number.isSafeInteger(n) && n >= min, `${name} requires an integer >= ${min}`);
    return n;
}

const rates = values.hz.split(',').map((rate) => integer(rate, 'hz', 30));
const scenarios = values.scenarios.split(',');
const repeats = integer(values.repeats, 'repeats');
const secs = integer(values.seconds, 'seconds');
const warm = integer(values.warm, 'warm', 0);
const cases = values.cases.split(',').map((name) => {
    const match = /^(solo1|local[2-4]|online[2-8])$/.test(name);
    assert.ok(match, `Unsupported case ${name}`);
    return { kind: name.slice(0, -1), n: Number(name.at(-1)) };
});
for (const name of scenarios) assert.ok(['idle', 'play', 'fx'].includes(name), `Unknown scenario ${name}`);
assert.equal(typeof process.threadCpuUsage, 'function', 'Run on Node 24.13 or newer');

const { run } = await import('./lib/board-frame-fixture.mjs');
for (let rep = 0; rep < repeats; rep++) {
    for (const hz of rates) {
        for (const { kind, n } of cases) {
            for (const scenario of kind === 'online' ? scenarios : ['play']) {
                const result = run({
                    kind,
                    n,
                    hz,
                    scenario,
                    secs,
                    warm,
                    host: Boolean(values.host),
                    aligned: Boolean(values.sync),
                    trace: Boolean(values.digest),
                });
                process.stdout.write(`${JSON.stringify({ rep, ...result })}\n`);
            }
        }
    }
}
