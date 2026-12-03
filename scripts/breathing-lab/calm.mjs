// The calm meter: how restless is a breathing world, as numbers.
//
//   node calm.mjs <vitePort> <world> [mood=0] [seconds=one breath x2] [extra query, e.g. "air=120"]
//
// Runs the world LIVE in the playground (30 fps cap, its own breath pattern), grabs a small frame
// about ten times a second, and measures on display values (0..255 luma, a 32 x 18 block grid):
//
//   flash      the largest change of the whole frame's mean luma in 100 ms, as % of full white.
//              A soothing world stays under ~1.0; anything over 2 is a visible flash.
//   localP99   99th percentile of a block's luma change in 100 ms (0..255). Sparks and flicker.
//              Calm worlds: 2..6. Over ~12 the eye is pulled around.
//   flicker    direction changes per second of the busiest blocks' brightness (those moving more
//              than 3/255 each way). Breath-paced light: under 1. Fire or lightning flicker: 3..6.
//   breathSwing  mean luma at the fullest minus at the emptiest frame, % of white: how much the
//              whole picture brightens with the in-breath (legibility of the breath).
//
// Prints one JSON line. Compare before and after; lower is calmer for the first three.
import { openChrome, sleep } from './cdp.mjs';
import { PATTERNS, resolve } from './patterns.mjs';

const [vitePort, world, mood = '0', secondsArg, extra = ''] = process.argv.slice(2);
if (!vitePort || !world) { console.error('usage: node calm.mjs <vitePort> <world> [mood] [seconds] [extra query]'); process.exit(2); }
const pattern = PATTERNS[world];
const cycle = pattern.reduce((a, b) => a + b, 0);
const seconds = Number(secondsArg) || Math.max(cycle * 2, 16);
const W = 1280;
const H = 720;
const chrome = await openChrome({ width: W, height: H });
try {
    const q = new URLSearchParams({
        effect: 'breathing', world, mood, seed: '0.5', quality: 'High', maxFps: '30', pattern: pattern.join(','),
    });
    await chrome.navigate(`http://127.0.0.1:${vitePort}/playground.html?${q}${extra ? `&${extra}` : ''}`);
    let ready = false;
    for (let i = 0; i < 480 && !ready; i++) {
        await sleep(250);
        ready = (await chrome.evaluate('window.__PLAYGROUND_READY__ === true')) === true;
    }
    await chrome.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '#hud,#err,.ref-wrap{display:none!important}'; document.head.appendChild(s); return 1; })()`);
    await sleep(4000);
    const frames = [];
    const started = Date.now();
    let next = started;
    while (Date.now() - started < seconds * 1000) {
        const wait = next - Date.now();
        if (wait > 0) await sleep(wait);
        next += 100;
        const at = Date.now();
        // The page's own scene clock at this frame tells where in the breath it is.
        const r = await chrome.send('Page.captureScreenshot', {
            format: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: W, height: H, scale: 0.25 },
        });
        const breath = await chrome.evaluate('window.__BREATH_LAB__?.host?.uniforms?.breath?.value ?? -1');
        if (r.result?.data) frames.push({ at, breath, data: r.result.data });
    }
    const heard = chrome.drain();
    const result = await chrome.evaluate(`(async () => {
        const frames = ${JSON.stringify(frames.map((f) => ({ at: f.at, breath: f.breath, data: f.data })))};
        const GX = 32, GY = 18;
        const canvas = new OffscreenCanvas(GX * 4, GY * 4);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const grids = [];
        for (const f of frames) {
            const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + f.data)).blob());
            ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
            const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            const grid = new Float32Array(GX * GY);
            for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
                const i = (y * canvas.width + x) * 4;
                grid[(y >> 2) * GX + (x >> 2)] += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 16;
            }
            grids.push(grid);
        }
        const mean = (g) => g.reduce((a, b) => a + b, 0) / g.length;
        let flash = 0;
        const local = [];
        const turns = new Float32Array(GX * GY);
        const lastDir = new Int8Array(GX * GY);
        const swing = new Float32Array(GX * GY);
        for (let k = 1; k < grids.length; k++) {
            const dt = Math.max(40, frames[k].at - frames[k - 1].at) / 100;
            flash = Math.max(flash, Math.abs(mean(grids[k]) - mean(grids[k - 1])) / dt);
            for (let b = 0; b < GX * GY; b++) {
                const d = (grids[k][b] - grids[k - 1][b]) / dt;
                local.push(Math.abs(d));
                if (Math.abs(d) > 3) {
                    const dir = d > 0 ? 1 : -1;
                    if (lastDir[b] && dir !== lastDir[b]) turns[b] += 1;
                    lastDir[b] = dir;
                    swing[b] += Math.abs(d);
                }
            }
        }
        local.sort((a, b) => a - b);
        const span = (frames[frames.length - 1].at - frames[0].at) / 1000;
        const busiest = [...turns].sort((a, b) => b - a).slice(0, 12);
        let full = null, empty = null;
        frames.forEach((f, k) => {
            if (f.breath < 0) return;
            if (!full || f.breath > full.breath) full = { breath: f.breath, luma: mean(grids[k]) };
            if (!empty || f.breath < empty.breath) empty = { breath: f.breath, luma: mean(grids[k]) };
        });
        return {
            frames: frames.length, seconds: +span.toFixed(1),
            flash: +(flash / 2.55).toFixed(2),
            localP99: +local[Math.floor(local.length * 0.99)].toFixed(1),
            localMax: +local[local.length - 1].toFixed(1),
            flicker: +(busiest.reduce((a, b) => a + b, 0) / busiest.length / span).toFixed(2),
            breathSwing: full && empty ? +((full.luma - empty.luma) / 2.55).toFixed(1) : null,
            meanLuma: +(grids.reduce((a, g) => a + mean(g), 0) / grids.length / 2.55).toFixed(1),
        };
    })()`);
    console.log(JSON.stringify({ world, mood, ...result, console: heard.length ? heard : 'clean' }));
} finally {
    await chrome.close();
}
