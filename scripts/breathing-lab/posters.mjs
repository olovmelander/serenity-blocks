// Bake the Hub posters (public/assets/breathing/<id>.webp) on this machine's GPU, in a private
// headless Chrome: the same frame as scripts/capture-breathing.mjs --posters (mood 0, seed 0.5,
// breath 0.85, phase 0, progress 0.8, t 12, webp 0.8), at 902 x 562 like the shipped files.
// Usage: node posters.mjs <port> <repoRoot> [ids,comma,separated] [--out=DIR]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openChrome, sleep } from './cdp.mjs';

const [port = '5480', root = process.cwd(), only = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT = outArg ? outArg.slice(6) : path.join(root, 'public', 'assets', 'breathing');
const IDS = ['deep-relaxation', 'box-breathing', 'calm-sleep', 'energizing', 'coherence', 'triangle',
    'volcanic-fire', 'ocean-breath', 'zen-garden', 'cosmic-breath', 'forest-breath', 'electric-storm']
    .filter((id) => !only || only.split(',').includes(id));

mkdirSync(OUT, { recursive: true });
const chrome = await openChrome({ width: 722, height: 450 });
// 722 x 450 CSS px at 1.25 = 902 x 562 device px, the size the shipped posters have.
await chrome.send('Emulation.setDeviceMetricsOverride', { width: 722, height: 450, deviceScaleFactor: 1.25, mobile: false });
const report = [];
try {
    for (const id of IDS) {
        const url = `http://127.0.0.1:${port}/playground.html?effect=breathing&orbit=0&hud=0&t=12&maxFps=30&antialias=1&world=${id}&breath=0.5`;
        await chrome.navigate(url);
        let ready = false;
        for (let i = 0; i < 300 && !ready; i++) {
            await sleep(200);
            ready = await chrome.evaluate('window.__PLAYGROUND_READY__ === true && !!window.__BREATH_LAB__').catch(() => false);
        }
        if (!ready) { report.push(`${id}: not ready`); continue; }
        const data = await chrome.evaluate(`(async () => {
            const raf = () => new Promise((r) => requestAnimationFrame(r));
            const lab = window.__BREATH_LAB__;
            lab.setWorld('${id}', 0, 0.5);
            lab.setSession(null);
            lab.setBreath({ breath: 0.85, phase: 0, progress: 0.8 });
            lab.seekClock?.(12);
            window.__PLAYGROUND__.seek(12);
            for (let i = 0; i < 6; i++) await raf();
            window.__PLAYGROUND__.seek(12);
            await raf(); await raf();
            const c = document.querySelector('#stage canvas');
            return { w: c.width, h: c.height, url: c.toDataURL('image/webp', 0.8) };
        })()`);
        const bytes = Buffer.from(data.url.split(',')[1], 'base64');
        writeFileSync(path.join(OUT, `${id}.webp`), bytes);
        report.push(`${id}: ${data.w}x${data.h} ${bytes.length} B`);
        const heard = chrome.drain();
        if (heard.length) report.push(...heard.map((h) => `  ${h}`));
    }
} finally {
    await chrome.close();
}
console.log(report.join('\n'));
