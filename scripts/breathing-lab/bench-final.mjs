// The final A/B of the living pass: every world's GPU cost, base (origin/main) against the pass,
// alternating base and new for each world and tier in one sitting; then the calm meter on the new
// code for every mood. Runs gpums.mjs / calm.mjs as children, one at a time.
//   node bench-final.mjs <basePort> <newPort> <outDir> [gpu|calm|both] [worlds,comma]
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [basePort, newPort, outDir, what = 'both', only = ''] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const WORLDS = ['deep-relaxation', 'box-breathing', 'calm-sleep', 'energizing', 'coherence', 'triangle',
    'volcanic-fire', 'ocean-breath', 'zen-garden', 'cosmic-breath', 'forest-breath', 'electric-storm']
    .filter((w) => !only || only.split(',').includes(w));

function run(script, args) {
    const r = spawnSync(process.execPath, [path.join(here, script), ...args], { encoding: 'utf8', timeout: 240000 });
    const line = (r.stdout || '').trim().split('\n').filter((l) => l.startsWith('{')).pop();
    try { return JSON.parse(line); } catch { return { error: (r.stderr || r.stdout || 'no output').slice(0, 300) }; }
}

if (what === 'gpu' || what === 'both') {
    const file = path.join(outDir, 'gpu-ab.jsonl');
    for (const world of WORLDS) {
        for (const quality of ['High', 'Low']) {
            // base, new, new, base: each side gets one early and one late slot.
            for (const [side, port] of [['base', basePort], ['new', newPort], ['new', newPort], ['base', basePort]]) {
                const r = run('gpums.mjs', [port, world, '0', quality]);
                const row = { at: new Date().toISOString(), side, ...r };
                appendFileSync(file, `${JSON.stringify(row)}\n`);
                console.log(side, world, quality, r.gpuMs?.p50 ?? r.error);
            }
        }
    }
}
if (what === 'calm' || what === 'both') {
    const file = path.join(outDir, 'calm-final.jsonl');
    for (const world of WORLDS) {
        for (const mood of (process.env.MOODS || '0,1,2,3').split(',')) {
            const r = run('calm.mjs', [newPort, world, mood, '', 'antialias=0']);
            appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...r })}\n`);
            console.log('calm', world, mood, r.flash ?? r.error, r.localP99, r.breathSwing);
        }
    }
}
