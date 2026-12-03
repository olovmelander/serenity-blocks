// GPU cost of a breathing world, measured cool: the playground at the stage's own drawing size
// (stage=1, antialias=0), 1920 x 1080, 30 fps cap, GPU timestamp queries over ~12 s of live breath.
//
//   node gpums.mjs <vitePort> <world> [mood=0] [quality=High] [extra query]
//
// Prints one JSON line: gpu ms per frame (p50, p95), cpu ms, the drawing size and draw calls.
// A 30 fps cap lets the GPU clock down between frames, so readings wobble by ~10 %: compare a
// before and an after taken minutes apart on a quiet machine, and repeat a surprising one.
import { openChrome, sleep } from './cdp.mjs';
import { PATTERNS } from './patterns.mjs';

const [vitePort, world, mood = '0', quality = 'High', extra = ''] = process.argv.slice(2);
if (!vitePort || !world) { console.error('usage: node gpums.mjs <vitePort> <world> [mood] [quality] [extra]'); process.exit(2); }
const chrome = await openChrome({ width: 1920, height: 1080 });
try {
    const q = new URLSearchParams({
        effect: 'breathing', world, mood, seed: '0.5', quality, maxFps: '30', stage: '1', antialias: '0',
        profile: '1', trackTimestamp: '1', pattern: PATTERNS[world].join(','),
    });
    await chrome.navigate(`http://127.0.0.1:${vitePort}/playground.html?${q}${extra ? `&${extra}` : ''}`);
    let ready = false;
    for (let i = 0; i < 480 && !ready; i++) {
        await sleep(250);
        ready = (await chrome.evaluate('window.__PLAYGROUND_READY__ === true')) === true;
    }
    await sleep(5000);
    await chrome.evaluate('window.__PLAYGROUND__.profile.reset(), 1');
    await sleep(12000);
    const snap = JSON.parse(await chrome.evaluate(`JSON.stringify((() => { const s = window.__PLAYGROUND__.profile.snapshot(); const d = window.__PLAYGROUND__.diagnostics(); return { gpu: s.gpuMs, cpu: s.cpuMs, res: s.internalResolution, draws: d?.drawCalls, backend: s.backend }; })())`));
    const heard = chrome.drain();
    const pick = (m) => (m ? { n: m.count ?? m.n, p50: +(m.p50 ?? 0).toFixed(3), p95: +(m.p95 ?? 0).toFixed(3), mean: +(m.mean ?? m.avg ?? 0).toFixed(3) } : null);
    console.log(JSON.stringify({
        world, mood, quality, gpuMs: pick(snap.gpu), cpuMs: pick(snap.cpu),
        size: snap.res ? `${snap.res.width}x${snap.res.height}` : null, draws: snap.draws, backend: snap.backend,
        console: heard.length ? heard : 'clean',
    }));
} finally {
    await chrome.close();
}
