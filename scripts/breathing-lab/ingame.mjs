// Breathing worlds inside the real game, on this machine's GPU (a private headless Chrome): boot
// index.html, enter Serenity Mode through its card as a player does, open the shipping guide on each
// world in turn (the guide swaps worlds in place, so later worlds also run the world-change path),
// let it breathe, screenshot the page, and read the stage's diagnostics and the console. The same
// steps as scripts/capture-breathing-ingame.mjs, which needs Playwright.
//   node ingame.mjs <vitePort> <outDir> [worlds,comma|all] [width=1440] [height=900] [--webgl]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openChrome, sleep } from './cdp.mjs';

const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [port, outDir, list = 'all', w = '1440', h = '900'] = pos;
const WEBGL = process.argv.includes('--webgl');
const ALL = ['deep-relaxation', 'box-breathing', 'calm-sleep', 'energizing', 'coherence', 'triangle',
    'volcanic-fire', 'ocean-breath', 'zen-garden', 'cosmic-breath', 'forest-breath', 'electric-storm'];
const WORLDS = list === 'all' ? ALL : list.split(',');
const NOISE = /vite\]|GL Driver Message|WebGPU Context Provider|ReadPixels|Automatic fallback|SteamCloud|NotAllowedError/;
mkdirSync(outDir, { recursive: true });

const chrome = await openChrome({ width: Number(w), height: Number(h) });
const problems = [];
const report = [];
const waitFor = async (expr, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        if (await chrome.evaluate(expr).catch(() => false)) return true;
        await sleep(250);
    }
    return false;
};
try {
    await chrome.navigate(`http://127.0.0.1:${port}/index.html?skipIntro=1${WEBGL ? '&forceWebGL=1' : ''}`);
    if (!(await waitFor('!!window.breathingIndicator && !!document.querySelector("#serenity-card-btn") && document.querySelector("#serenity-card-btn").offsetParent !== null', 180000))) {
        throw new Error('the game did not boot to the Serenity card');
    }
    await chrome.evaluate('window.serenityBlocks?.settingsManager?.update?.({ targetFrameRate: 30 }), 1').catch(() => {});
    await chrome.evaluate('document.querySelector("#serenity-card-btn").click(), 1');
    await sleep(6000);
    for (const world of WORLDS) {
        const t0 = Date.now();
        await chrome.evaluate(`(() => { const g = window.breathingIndicator; g.canChoose = () => true; g.setTechnique(${JSON.stringify(world)}); if (!g.isActive) g.start(); return 1; })()`);
        const live = await waitFor(`(() => { const r = document.querySelector('.breath-guide'); return !!r && r.classList.contains('is-live') && window.breathingIndicator?.stage?.worldId === ${JSON.stringify(world)}; })()`, 120000);
        if (!live) problems.push(`${world}: never went live`);
        const liveAfter = ((Date.now() - t0) / 1000).toFixed(1);
        await sleep(6000);
        const png = await chrome.shot('png');
        const file = path.join(outDir, `game-${world}-${WEBGL ? 'webgl2' : 'webgpu'}-${w}x${h}.png`);
        if (png) writeFileSync(file, png);
        const diag = await chrome.evaluate('JSON.stringify(window.breathingIndicator?.stage?.getDiagnostics?.() ?? null)').catch(() => 'null');
        const heard = chrome.drain().filter((line) => !NOISE.test(line));
        problems.push(...heard.map((line) => `${world}: ${line}`));
        report.push({ world, liveAfter: Number(liveAfter), file, diag: JSON.parse(diag || 'null'), console: heard.length ? heard : 'clean' });
        console.log(world, 'live after', liveAfter, 's', heard.length ? `${heard.length} console lines` : 'console clean');
    }
} catch (error) {
    problems.push(`error: ${String(error?.message || error).slice(0, 400)}`);
} finally {
    await chrome.close();
}
writeFileSync(path.join(outDir, 'ingame-report.json'), JSON.stringify({ problems, report }, null, 1));
console.log('problems', JSON.stringify(problems, null, 1));
