// Online versus soak: N windows of one Chromium on the mock transport, a bot in each, a
// chosen network; then a report of what each player experienced.
//
//   npm run dev                              (the dev server, http://localhost:5173)
//   node scripts/mp-soak.mjs --out=artifacts/mp-soak/lossy --players=2 --seconds=45 --impair="netImpair=lossy"
//   node scripts/mp-soak.mjs --report=artifacts/mp-soak/lossy
//
// Options: --players (2-8), --seconds (bot play), --impair (URL query for the impairment
// harness: netImpair=lossy|badwifi|burst|1, netDelay=a-b, netLoss=…; see
// src/core/network/network-impairment.js), --extra (more URL query, e.g. flags),
// --base (dev server URL), --chrome (a Chromium binary when Playwright's own is missing).
// --seed sets the first piece stream and each bot's action stream. Use netSeed
// in --impair for link randomness. Real frame and delivery times still vary.
// --suspendTheme isolates board and network work on software-only machines.
// A suspended run cannot measure full-game rendering performance.
// --probeResync requests one live recovery per peer after the key checks.
// --menu sends the online mode selection event on each page. Measure the
// full transition through the loading overlay before creating the lobby.
//
// Per window it records the own board's changes, every opponent board it displays, 16 probe
// key presses (applied inside the keydown event or not), frame times, long tasks, packet
// stats, the host's net events with reasons, and why inbound messages failed validation.
// The report derives input-to-board time, how late each player first sees each other board,
// flicker (an older board shown again after a newer one), own-board corrections, resyncs and
// rejected inputs.
//
// Numbers from a software-rendered container are inflated: compare runs with each other
// (same machine, same seed), never with hardware targets (ADR-0016).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { observePeerRecovery } from './mp-soak-recovery.mjs';

const args = Object.fromEntries(process.argv.slice(2).filter((arg) => arg.startsWith('--')).map((arg) => {
    const [key, ...value] = arg.slice(2).split('=');
    return [key, value.join('=') || true];
}));

async function loadPlaywright() {
    try {
        return createRequire(import.meta.url)('playwright');
    } catch {
        const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
        return createRequire(path.join(root, '/'))('playwright');
    }
}

// ---------------------------------------------------------------------------------------
// In-page instrumentation (runs in every window once the match is live)
// ---------------------------------------------------------------------------------------
function instrumentPage() {
    const ffa = window.__getFfa?.();
    if (!ffa) return { local: null, joinFailed: true };
    const local = ffa.localPlayerId;
    const signature = (grid) => {
        if (!Array.isArray(grid)) return null;
        let cells = 0;
        let hash = 2166136261;
        for (let r = 0; r < grid.length; r++) {
            const row = grid[r];
            if (!Array.isArray(row)) continue;
            for (let c = 0; c < row.length; c++) {
                if (row[c]) {
                    cells++;
                    hash = Math.imul(hash ^ (r * 16 + c), 16777619) >>> 0;
                }
            }
        }
        return `${cells}:${hash}`;
    };
    const M = {
        local, own: [], seen: {}, frames: 0, frameTimes: [], longTasks: [], lat: [], sync: [], valFails: {},
    };
    window.__mpSoak = M;

    // Own board: the truth timeline of this player's board.
    let lastOwn = null;
    setInterval(() => {
        const gs = ffa.getLocalPlayer?.()?.gameState;
        const sig = signature(gs?.boardGrid || gs?.grid);
        if (sig && sig !== lastOwn) {
            lastOwn = sig;
            M.own.push([performance.timeOrigin + performance.now(), sig]);
        }
        if (M.pendingKey) {
            const x = gs?.currentPiece?.x;
            if (x !== undefined && x !== M.pendingKey.x0) {
                M.lat.push(performance.now() - M.pendingKey.t);
                M.pendingKey = null;
            } else if (performance.now() - M.pendingKey.t > 500) {
                M.lat.push(-1);
                M.pendingKey = null;
            }
        }
    }, 2);

    // Opponent boards as displayed: wrap the watch manager's feed.
    const lastSeen = {};
    const wrapWatch = () => {
        const owm = window.__getMode?.()?.opponentWatchManager;
        if (!owm || owm.__mpSoakWrapped) return;
        const original = owm.updateFromState.bind(owm);
        owm.updateFromState = (states, ...options) => {
            const now = performance.timeOrigin + performance.now();
            for (const state of states || []) {
                const id = String(state?.id ?? state?.steamId);
                const sig = signature(state?.grid || state?.gameState?.boardGrid);
                if (sig && lastSeen[id] !== sig) {
                    lastSeen[id] = sig;
                    (M.seen[id] = M.seen[id] || []).push([now, sig]);
                }
            }
            return original(states, ...options);
        };
        owm.__mpSoakWrapped = true;
    };
    wrapWatch();
    setInterval(wrapWatch, 500);

    // Why inbound envelopes fail validation (replay = at or below the last sequence seen).
    const net = ffa.network;
    if (net && !net.__mpSoakWrapped) {
        const validate = net._validateEnvelope.bind(net);
        net._validateEnvelope = (envelope, from, channel, options) => {
            const key = `${from}:${envelope?.channel ?? channel}`;
            const last = net.recvSeqByPeer?.get?.(key) ?? -1;
            const ok = validate(envelope, from, channel, options);
            if (!ok) {
                const why = typeof envelope?.seq === 'number' && envelope.seq <= last ? 'replay' : 'other';
                const k = `${envelope?.msgType}|ch${envelope?.channel ?? channel}|${why}`;
                M.valFails[k] = (M.valFails[k] || 0) + 1;
            }
            return ok;
        };
        net.__mpSoakWrapped = true;
    }

    const tick = (t) => {
        M.frames++;
        M.frameTimes.push(t);
        if (M.frameTimes.length > 20000) M.frameTimes.shift();
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
        new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) M.longTasks.push(Math.round(entry.duration));
        }).observe({ type: 'longtask', buffered: false });
    } catch { /* no long-task timing in this browser */ }

    // Probe: was a left/right press applied inside its own keydown event?
    document.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            // Count a superseded probe as missed.
            if (M.pendingKey) M.lat.push(-1);
            M.pendingKey = { t: performance.now(), x0: ffa.getLocalPlayer?.()?.gameState?.currentPiece?.x };
        }
    }, true);
    window.addEventListener('keydown', (event) => {
        if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && M.pendingKey) {
            M.sync.push(ffa.getLocalPlayer?.()?.gameState?.currentPiece?.x !== M.pendingKey.x0);
        }
    }, false);
    return { local, players: [...ffa.players.keys()], seed: ffa.sharedSeed };
}

async function startBot(seed) {
    const helpers = new URL('/src/utils/helpers.js', window.location.href);
    const random = seed == null ? Math.random : (await import(helpers.href)).seededRandom(seed);
    let n = 0;
    window.__mpSoakBot = setInterval(() => {
        n++;
        const r = random();
        try {
            if (n % 6 === 0) window.hardDrop?.();
            else if (r < 0.45) window.move?.(random() < 0.5 ? -1 : 1);
            else if (r < 0.7) window.rotate?.('right');
            else window.softDrop?.();
        } catch { /* the board may be between rounds */ }
    }, 140);
}

function collectPage() {
    const M = window.__mpSoak;
    const ffa = window.__getFfa?.();
    if (!M || !ffa) return { joinFailed: true };
    const gaps = [];
    for (let i = 1; i < M.frameTimes.length; i++) gaps.push(M.frameTimes[i] - M.frameTimes[i - 1]);
    return {
        local: M.local,
        own: M.own,
        seen: M.seen,
        lat: M.lat,
        sync: M.sync,
        recovery: M.recovery(),
        longTasks: M.longTasks,
        valFails: M.valFails,
        frames: M.frames,
        gaps,
        packetStats: ffa.network?.getPacketStats?.() || null,
        phase: ffa.gamePhase,
        connected: [...ffa.players].filter(([, seat]) => !seat.isDisconnected).map(([id]) => id),
        netEvents: (ffa._netEventLog || []).map((e) => e.type + (e.data?.reason ? `:${e.data.reason}` : '')),
    };
}

// ---------------------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------------------
async function run() {
    const { chromium } = await loadPlaywright();
    const launch = {
        args: [
            '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
            '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
        ],
    };
    if (args.chrome) launch.executablePath = String(args.chrome);
    const browser = await chromium.launch(launch);
    try {
        await runMatch(browser);
    } finally {
        await browser.close();
    }
}

async function runMatch(browser) {
    const out = String(args.out || path.join('artifacts', 'mp-soak', 'run'));
    const players = Number(args.players || 2);
    const seconds = Number(args.seconds || 45);
    if (!Number.isInteger(players) || players < 2 || players > 8) throw new Error('--players must be 2–8');
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('--seconds must be positive');
    const seed = args.seed === undefined ? null : Number(args.seed);
    const suspendTheme = args.suspendTheme === true;
    const probeResync = args.probeResync === true;
    const menu = args.menu === true;
    if (seed !== null && (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xFFFFFFFF || args.seed === true)) {
        throw new Error('--seed requires an unsigned 32-bit integer');
    }
    const base = String(args.base || 'http://localhost:5173');
    const query = (s) => (typeof s === 'string' && s ? `&${s}` : '');
    const wait = { timeout: 60000, polling: 150 };
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const pages = [];
    const entries = [];
    const logs = [];
    const open = async (index) => {
        const page = await context.newPage();
        const tag = index === 0 ? 'host' : `p${index}`;
        page.on('pageerror', (error) => logs.push({ tag, kind: 'pageerror', text: error.message.slice(0, 300) }));
        page.on('console', (message) => {
            const text = message.text();
            if (text.startsWith('📡 [NET]')) logs.push({ tag, kind: 'net', text });
            else if (message.type() === 'error' && !/Music switch|play\(\) failed|favicon/.test(text)) {
                logs.push({ tag, kind: 'console-error', text: text.slice(0, 300) });
            } else if (/desync|divergence|migrat|rejected|timeout/i.test(text) && !/Mock (sent|received)/.test(text)) {
                logs.push({ tag, kind: 'console', text: text.slice(0, 240) });
            }
        });
        const loadingAt = performance.now();
        await page.goto(
            `${base}/?skipIntro=1${query(args.impair)}${query(args.extra)}`,
            { waitUntil: 'domcontentloaded' },
        );
        await page.waitForFunction(() => typeof window.localMpHost === 'function'
            && typeof window.localMpJoin === 'function', null, wait);
        const loadMs = Math.round(performance.now() - loadingAt);
        if (suspendTheme) {
            await page.evaluate(() => {
                // This opt-in diagnostic applies from the waiting room onward.
                window.themeManager.suspendThemes();
                window.themeManager.resumeThemes = async () => {};
            });
        }
        pages.push({
            page, tag, index, loadMs,
        });
    };

    // Load every client before opening a lobby so later boots do not
    // consume an earlier player's handshake or heartbeat window.
    const inOrder = (list, action) => list.reduce((prev, item) => prev.then(() => action(item)), Promise.resolve());
    await inOrder(Array.from({ length: players }, (_, i) => i), open);
    if (menu) {
        await inOrder(pages, async ({ page, tag, loadMs }) => {
            const selectedAt = performance.now();
            await page.evaluate(() => {
                window.dispatchEvent(new CustomEvent('startGameWithMode', { detail: { mode: 'online-multiplayer' } }));
            });
            try {
                await page.waitForFunction(() => {
                    const mode = window.__getMode?.();
                    return mode?.isRunning && mode.lobbyBrowser?.isVisible
                        && !document.getElementById('cinematic-loading-overlay');
                }, null, wait);
            } catch (error) {
                throw new Error(`${tag} did not reach the online lobby browser`, { cause: error });
            }
            const menuMs = Math.round(performance.now() - selectedAt);
            entries.push({ tag, loadMs, menuMs });
            console.log(`${tag} reached lobby browser in ${menuMs}ms`);
        });
    }
    const lobbyAt = performance.now();
    const { page: host } = pages[0];
    const lobby = await host.evaluate((n) => window.localMpHost({ autoStart: false, maxPlayers: n }), players);
    if (!lobby) throw new Error('Host failed to create a mock lobby');
    await inOrder(pages.slice(1), async ({ page: peer, tag }) => {
        if (await peer.evaluate(() => window.localMpJoin()) !== lobby) {
            throw new Error(`${tag} failed to join the host lobby`);
        }
    });
    const waitForPages = (phase, condition) => Promise.all(pages.map(async ({ page, tag }) => {
        try {
            await page.waitForFunction(condition, players, wait);
        } catch (error) {
            throw new Error(`${tag} did not reach ${phase}`, { cause: error });
        }
    }));
    await waitForPages('the full lobby roster', (n) => window.__getFfa()?.players?.size === n);
    const startedAt = performance.now();
    const lobbyMs = Math.round(startedAt - lobbyAt);
    await host.evaluate(() => {
        const mode = window.__getMode();
        const config = mode.ffaGameState.matchConfig;
        config.endCondition = 'frags';
        config.endConditionValue = 99; // rounds end, the match does not
    });
    // localMpJoin readies each peer. Sending a second READY here could mask
    // a lost action or arrive with the waiting room's nonce after GO.
    await host.evaluate(() => window.__getFfa().setReady(true));
    await host.waitForFunction(() => window.__getFfa().allPlayersReady(), null, wait);
    await host.evaluate((firstSeed) => {
        const game = window.__getFfa();
        const start = game.startMatch;
        if (firstSeed !== null) game.startMatch = () => start.call(game, firstSeed);
        try {
            window.__getMode().lobbyWaitingRoom.startMatch();
        } finally {
            game.startMatch = start;
        }
    }, seed);
    // A snapshot can say "playing" before a peer finishes its countdown.
    await waitForPages('active play', () => {
        const game = window.__getFfa();
        return game?.gamePhase === 'playing' && game.loopRunning && window.__getMode()?.isInMatch;
    });
    const startupMs = Math.round(performance.now() - startedAt);
    await host.waitForTimeout(1500);

    const samplePages = (measure) => Promise.all(pages.map(async ({ page, tag }) => ({
        tag, ...(await page.evaluate(measure).catch((e) => ({ error: e.message }))),
    })));
    const ids = await samplePages(instrumentPage);
    const live = pages.filter((_, i) => !ids[i].joinFailed && !ids[i].error);
    await Promise.all(live.map(({ page }) => page.evaluate(observePeerRecovery)));
    const keys = Array.from({ length: 16 }, (_, i) => (i % 2 ? 'ArrowLeft' : 'ArrowRight'));
    await inOrder(keys, async (key) => {
        await Promise.all(live.map(({ page }) => page.keyboard.press(key)));
        await host.waitForTimeout(260);
    });
    if (probeResync) {
        await Promise.all(live.filter(({ index }) => index > 0).map(async ({ page, tag }) => {
            const before = await page.evaluate(() => {
                const count = window.__mpSoak.recovery().completed.length;
                return window.__getFfa()?._requestResync() ? count : null;
            });
            if (before === null) throw new Error(`${tag} could not request a live resync`);
            await page.waitForFunction(
                (n) => window.__mpSoak.recovery().completed.length > n,
                before,
                { timeout: 30000, polling: 100 },
            );
        }));
    }
    await Promise.all(live.map(({ page, index }) => page.evaluate(startBot, seed === null ? null : seed + index)));
    await host.waitForTimeout(seconds * 1000);
    await Promise.all(live.map(({ page }) => page.evaluate(() => clearInterval(window.__mpSoakBot))));
    await host.waitForTimeout(1500);

    const results = await samplePages(collectPage);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'raw.json'), JSON.stringify({
        players,
        seconds,
        seed,
        suspendTheme,
        probeResync,
        menu,
        entries,
        lobbyMs,
        impair: query(args.impair).slice(1),
        extra: query(args.extra).slice(1),
        startupMs,
        ids,
        results,
        logs,
    }));
    console.log(`wrote ${path.join(out, 'raw.json')} (startup ${startupMs} ms)`);
    report(out);
}

// ---------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------
function report(dir) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'raw.json'), 'utf8'));
    const pct = (values, p) => {
        if (!values.length) return null;
        const sorted = [...values].sort((a, b) => a - b);
        return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))]);
    };
    const fmt = (values) => (values.length
        ? `n=${values.length} p50=${pct(values, 0.5)} p90=${pct(values, 0.9)}`
            + ` p99=${pct(values, 0.99)} max=${Math.round(Math.max(...values))}`
        : 'n=0');
    const results = raw.results.filter((r) => !r.joinFailed && !r.error);
    console.log(`players=${raw.players} seconds=${raw.seconds} impair="${raw.impair}"`
        + ` extra="${raw.extra}" startup=${raw.startupMs}ms`);
    if (raw.seed != null) console.log(`seed=${raw.seed}`);
    if (raw.lobbyMs != null) console.log(`lobby=${raw.lobbyMs}ms`);
    if (raw.menu) {
        for (const entry of raw.entries || []) {
            console.log(`${entry.tag} load=${entry.loadMs}ms menu=${entry.menuMs}ms`);
        }
    }
    if (raw.suspendTheme) console.log('Theme suspended for board and network diagnostics');
    if (raw.probeResync) console.log('Includes a requested live resync on each peer');
    for (const r of raw.results.filter((row) => row.joinFailed || row.error)) {
        console.log(`!! ${r.tag} never reached the match (${r.error || 'no game state'})`);
    }

    console.log('\n# Own movement latency (ms) and presses applied during keydown');
    for (const r of results) {
        const ok = (r.lat || []).filter((x) => x >= 0);
        const sync = r.sync || [];
        console.log(`${r.tag}: ${fmt(ok)} missed=${(r.lat || []).length - ok.length}`
            + ` inEvent=${sync.filter(Boolean).length}/${sync.length}`);
    }

    if (results.some((r) => r.recovery)) {
        console.log('\n# Completed peer resync freezes (ms) and time before the first READY');
        for (const { tag, recovery } of results) {
            if (!recovery) continue;
            const {
                completed, cancelled, partial, pendingMs,
            } = recovery;
            const durations = completed.map((s) => s.ms);
            const ready = completed.map((s) => s.wait).filter(Number.isFinite);
            console.log(`${tag}: ${fmt(durations)} >=1s=${durations.filter((ms) => ms >= 1000).length}`
                + ` cancelled=${cancelled.length} partial=${partial}`
                + ` pendingMs=${pendingMs == null ? '-' : Math.round(pendingMs)}`
                + ` | before READY ${fmt(ready)}`);
        }
    }

    console.log('\n# First observation of each board change (ms) and returns to older boards');
    for (const src of results) {
        for (const obs of results) {
            if (obs === src) continue;
            const seen = obs.seen?.[src.local] || [];
            const truth = src.own || [];
            const lags = [];
            let unmatched = 0;
            let flicker = 0;
            let prev = -1;
            const first = new Map();
            for (const [t, sig] of seen) {
                let index = -1;
                for (let i = truth.length - 1; i >= 0; i--) {
                    const [tt, ss] = truth[i];
                    if (tt > t + 50) continue;
                    if (t - tt > 5000) break;
                    if (ss === sig) { index = i; break; }
                }
                if (index < 0) { unmatched++; continue; }
                if (index < prev) flicker++;
                prev = Math.max(prev, index);
                if (!first.has(index)) { first.set(index, t); lags.push(t - truth[index][0]); }
            }
            console.log(`${src.tag} -> ${obs.tag}: ${fmt(lags)} flicker=${flicker}`
                + ` unmatched=${unmatched}/${seen.length} neverShown=${truth.length - first.size}`);
        }
    }

    console.log('\n# Own board changes and corrections (returns to an earlier board)');
    for (const r of results) {
        const own = r.own || [];
        const lastIndex = new Map();
        let corrections = 0;
        own.forEach(([, sig], i) => {
            // An empty board starts a round: its first lock can repeat the last round's.
            if (sig.split(':')[0] === '0') lastIndex.clear();
            else if (lastIndex.has(sig) && i - lastIndex.get(sig) >= 2) corrections++;
            lastIndex.set(sig, i);
        });
        console.log(`${r.tag}: changes=${own.length} corrections=${corrections}`);
    }

    console.log('\n# Frames (ms between animation frames) and long tasks (ms)');
    for (const r of results) {
        const gaps = r.gaps || [];
        console.log(`${r.tag}: ${fmt(gaps)} >50ms=${gaps.filter((g) => g > 50).length}`
            + ` | longTasks ${fmt(r.longTasks || [])}`);
        // A window the browser throttled (hidden or starved) plays slow motion: say so.
        if (pct(gaps, 0.9) > 250) console.log(`!! ${r.tag}'s frames were throttled: discard this run`);
    }

    console.log('\n# Host net events (type:reason), packet stats, and inbound validation failures');
    for (const r of results) {
        const events = {};
        for (const e of r.netEvents || []) events[e] = (events[e] || 0) + 1;
        const ps = r.packetStats || {};
        console.log(`${r.tag}: received=${ps.received} decodeFailures=${ps.decodeFailures}`
            + ` validationFailures=${ps.validationFailures}`
            + ` resyncRequestsSent=${ps.resyncRequestsSent} aheadOfBaselineDeltas=${ps.aheadOfBaselineDeltas}`);
        if (Object.keys(events).length) console.log(`  events ${JSON.stringify(events)}`);
        if (r.valFails && Object.keys(r.valFails).length) console.log(`  validation ${JSON.stringify(r.valFails)}`);
    }

    console.log('\n# Errors and notable console lines');
    const counts = {};
    for (const entry of raw.logs.filter((l) => l.kind !== 'net')) {
        const key = `${entry.tag} ${entry.kind}: ${entry.text.slice(0, 140)}`;
        counts[key] = (counts[key] || 0) + 1;
    }
    Object.entries(counts).slice(0, 40).forEach(([key, n]) => console.log(`${n}× ${key}`));

    // Keep reporting partial evidence, but never let a failed join or a dead
    // renderer count as a successful run. Older reports lack the final roster.
    const issues = [];
    if (raw.menu) {
        const measured = (ms) => Number.isFinite(ms) && ms >= 0;
        const timings = new Map((raw.entries || []).map((entry) => [entry.tag, entry]));
        if (!measured(raw.lobbyMs) || !measured(raw.startupMs)
            || raw.entries?.length !== raw.players || timings.size !== raw.players
            || results.some(({ tag }) => !measured(timings.get(tag)?.loadMs) || !measured(timings.get(tag)?.menuMs))) {
            issues.push('missing menu entry or lobby timing');
        }
    }
    if (results.length !== raw.players || new Set(results.map((r) => r.local)).size !== raw.players) {
        issues.push(`expected ${raw.players} distinct players`);
    }
    for (const r of results) {
        if (!r.local || !['playing', 'finished'].includes(r.phase) || !r.own?.length || !(r.frames > 0)) {
            issues.push(`${r.tag} has no usable match trace (phase=${r.phase})`);
        }
        if (r.connected && (r.connected.length !== raw.players
            || results.some((p) => !r.connected.includes(p.local)))) {
            issues.push(`${r.tag} lost a connected player`);
        }
        if (raw.probeResync && r.tag !== 'host' && !r.recovery?.completed?.length) {
            issues.push(`${r.tag} did not complete a live resync`);
        }
        if (r.packetStats?.decodeFailures > 0) issues.push(`${r.tag} had a packet decode failure`);
    }
    if (raw.seed != null && (raw.ids?.length !== raw.players || raw.ids.some((entry) => entry.seed !== raw.seed))) {
        issues.push('initial seed mismatch');
    }
    // Both clients can finish with the same winner after a timeout eliminates a
    // healthy player. A later reconnect can even restore the full roster.
    if (raw.logs.some(({ text }) => /(?:Host gone|departed mid-round) \(timeout\):/.test(text))) {
        issues.push('unexpected player timeout');
    }
    if (raw.logs.some((entry) => entry.kind === 'pageerror')) issues.push('uncaught page exception');
    if (issues.length) {
        console.error('Invalid multiplayer soak —', issues.join(', '));
        process.exitCode = 1;
    }
}

if (args.report) report(String(args.report));
else await run();
