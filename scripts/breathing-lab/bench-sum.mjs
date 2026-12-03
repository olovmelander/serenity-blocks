// Summarise gpu-ab.jsonl: per world and tier, lowest and both readings of each side, and the change.
import { readFileSync } from 'node:fs';
const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const by = new Map();
for (const r of rows) {
    if (!r.gpuMs) continue;
    const k = `${r.world}|${r.quality}`;
    if (!by.has(k)) by.set(k, { base: [], new: [] });
    by.get(k)[r.side].push(r.gpuMs.p50);
}
for (const [k, v] of by) {
    const lb = Math.min(...v.base), ln = Math.min(...v.new);
    const pct = v.base.length && v.new.length ? ((ln / lb - 1) * 100).toFixed(1) : '?';
    console.log(k.padEnd(24), 'new', v.new.map((x) => x.toFixed(3)).join(',').padEnd(13), 'base', v.base.map((x) => x.toFixed(3)).join(',').padEnd(13), `lowest ${ln.toFixed(3)} / ${lb.toFixed(3)} = ${pct} %`);
}
