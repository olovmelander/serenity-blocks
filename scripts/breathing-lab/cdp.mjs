// A private headless Chrome over CDP: no dependencies (Node 22+ global fetch and WebSocket).
// Real WebGPU on this machine's GPU. Stops only the Chrome it started.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const CHROME = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find((c) => c && existsSync(c));

/**
 * @param {{width?: number, height?: number, files?: boolean, uncapped?: boolean}} [options]
 *   files: allow file:// pages to read sibling files (contact sheets)
 */
export async function openChrome({ width = 1280, height = 720, files = false } = {}) {
    const profile = mkdtempSync(path.join(os.tmpdir(), 'serenity-breath-'));
    // Wide random range: several helpers run at once.
    const port = 20000 + Math.floor(Math.random() * 20000);
    const chrome = spawn(CHROME, [
        '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
        `--window-size=${width},${height}`, '--force-device-scale-factor=1',
        '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--hide-scrollbars',
        '--no-first-run', '--no-default-browser-check', '--disable-extensions',
        ...(files ? ['--allow-file-access-from-files'] : []),
        'about:blank',
    ], { stdio: 'ignore' });
    let target = null;
    for (let i = 0; i < 100 && !target; i++) {
        await sleep(200);
        try {
            target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((p) => p.type === 'page');
        } catch { /* starting */ }
    }
    if (!target) { try { chrome.kill(); } catch { /* gone */ } throw new Error('Chrome did not open a page'); }
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { socket.onopen = res; socket.onerror = rej; });
    let nextId = 1;
    const waiting = new Map();
    const heard = [];
    socket.onmessage = (event) => {
        const m = JSON.parse(event.data);
        if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); return; }
        const { method, params } = m;
        if (method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(params.type)) {
            heard.push(`[console.${params.type}] ${params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400)}`);
        } else if (method === 'Runtime.exceptionThrown') {
            heard.push(`[exception] ${(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text).slice(0, 500)}`);
        } else if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) {
            heard.push(`[log.${params.entry.level}] ${params.entry.text.slice(0, 400)}`);
        }
    };
    const send = (method, params = {}) => new Promise((resolve) => {
        const id = nextId++;
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
        return r.result?.result?.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await size(width, height);
    return {
        send,
        evaluate,
        size,
        /** Console warnings and errors heard since the last call. */
        drain() { const out = [...new Set(heard)]; heard.length = 0; return out; },
        async navigate(url) { await send('Page.navigate', { url }); await sleep(300); },
        async shot(format = 'png', quality = 90) {
            const r = await send('Page.captureScreenshot', format === 'png' ? { format } : { format, quality });
            return r.result?.data ? Buffer.from(r.result.data, 'base64') : null;
        },
        async close() {
            await Promise.race([send('Browser.close'), sleep(1500)]).catch(() => {});
            try { chrome.kill(); } catch { /* gone */ }
            await sleep(400);
            try { rmSync(profile, { recursive: true, force: true }); } catch { /* held */ }
        },
    };
}
