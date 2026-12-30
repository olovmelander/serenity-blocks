/**
 * Process-local fixture for bench-board-frames. Run only in its CLI process.
 * Load real game modules from cwd, allowing one harness to compare revisions.
 * Outside Vite there is no theme icon glob and no browser Phaser runtime.
 */
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = pathToFileURL(`${process.cwd()}/`);
registerHooks({
    load(url, ctx, next) {
        const result = next(url, ctx);
        if (!url.endsWith('/theme-thumbnail-manifest.js')) return result;
        return { ...result, source: `import.meta.glob=()=>({});\n${result.source}` };
    },
    resolve(specifier, ctx, next) {
        if (specifier === 'phaser') return { url: 'data:text/javascript,export default %7B%7D', shortCircuit: true };
        if (specifier.startsWith('@utils/')) {
            return { url: new URL(`src/utils/${specifier.slice(7)}`, root).href, shortCircuit: true };
        }
        return next(specifier, ctx);
    },
});
const mod = (id) => import(new URL(`src/${id}.js`, root));
// Keep stdout machine-readable. Never swallow renderer exceptions.
console.log = () => {};
console.debug = console.log;
const { GameState } = await mod('core/game');
const { particlePool } = await mod('utils/object-pool');
const { OpponentWatchManager } = await mod('ui/opponent-watch-manager');
const { OnlineMultiplayerMode } = await mod('core/game-modes/OnlineMultiplayerMode');
const { FFAGameStateP2P } = await mod('core/multiplayer/ffa-p2p-game-state');
const { createBoardScene } = await mod('rendering/phaser/board-scene');
const { SharedEffects } = await mod('rendering/phaser/shared-effects');
const { CanvasBoardEffects } = await mod('ui/effects/canvas-board-effects');
const { OnlineVersusHud } = await mod('ui/online-versus-hud');
const { TetrominoStyleManager } = await mod('rendering/tetromino-style-manager');
const { MULTIPLAYER_EVENTS, onMultiplayerEvent } = await mod('events/multiplayer-events');
const { LocalMultiplayerMode } = await mod('core/game-modes/LocalMultiplayerMode');
const { COLORS, SHAPES, PLAYER_COLORS } = await mod('core/constants');
const { onlineLayout } = await mod('ui/online-versus-layout');
function Scene(key) {
    this.time = { now: 1 };
    this.scene = { key, systems: { time: this.time } };
}
const BoardScene = createBoardScene({ Scene });
const quiet = () => {};
const nil = () => null;
let now = 10000;
let seed;
let metrics = {};
let digest = 0;
const RAF = new Map();
let frameId = 0;
Date.now = () => Math.floor(now);
Object.defineProperty(globalThis, 'performance', {
    configurable: true,
    value: { now: () => now, mark: quiet, measure: quiet },
});
Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
};
globalThis.requestAnimationFrame = (cb) => {
    RAF.set(++frameId, cb);
    return frameId;
};
globalThis.cancelAnimationFrame = (id) => RAF.delete(id);
globalThis.getComputedStyle = () => ({ position: 'relative', getPropertyValue: () => '' });
globalThis.window = {
    innerWidth: 1920,
    innerHeight: 1080,
    addEventListener: quiet,
    removeEventListener: quiet,
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
    settingsManager: { get: () => ({ reducedMotion: false }) },
    themeManager: {},
};
globalThis.document = {
    defaultView: window,
    getElementById: nil,
    createElement: (n) => (n === 'canvas' ? canvas(120, 240, 'overlay') : elem()),
};
console.error = (...args) => {
    throw args.find((x) => x instanceof Error) ?? Error(args.join(' '));
};
function elem() {
    return {
        style: { setProperty: quiet, removeProperty: quiet },
        dataset: {},
        classList: {
            add: quiet, remove: quiet, toggle: quiet, contains: () => false,
        },
        contains: () => true,
        appendChild: quiet,
        remove: quiet,
        querySelector: nil,
        querySelectorAll: () => [],
        setAttribute: quiet,
        removeAttribute: quiet,
    };
}
let check = false;
function fold(str) {
    for (let i = 0; i < str.length; i++) digest = Math.imul(digest ^ str.charCodeAt(i), 16777619) >>> 0;
}
const ops = [
    'arc', 'beginPath', 'clearRect', 'clip', 'closePath', 'createLinearGradient',
    'createRadialGradient', 'fill', 'fillRect', 'lineTo', 'moveTo', 'rect',
    'restore', 'save', 'stroke', 'drawImage',
];
function canvas(width, height, kind) {
    const c = Object.assign(elem(), {
        width,
        height,
        getBoundingClientRect() {
            metrics.rects++;
            return { width: this.width, height: this.height };
        },
    });
    const cx = { canvas: c };
    const grad = {
        addColorStop(...args) {
            metrics[kind]++;
            if (check) fold(`grad${args.join(':')}`);
        },
    };
    ops.forEach((key) => {
        cx[key] = (...args) => {
            metrics[kind]++;
            if (check) fold(kind + key + args.join(':'));
            return key === 'createLinearGradient' || key === 'createRadialGradient' ? grad : undefined;
        };
    });
    const context = check
        ? new Proxy(cx, {
            set(o, k, v) {
                fold(`${k}=${v}`);
                o[k] = v;
                return true;
            },
        })
        : cx;
    c.getContext = () => context;
    return c;
}
const drawKeys = [
    'beginPath', 'closePath', 'fillGradientStyle', 'fillPath', 'fillRect', 'fillStyle',
    'lineStyle', 'lineTo', 'moveTo', 'setBlendMode', 'strokePath', 'fillTriangle',
    'lineBetween', 'strokeCircle',
];
function graphics(which) {
    const g = {
        commandBuffer: [],
        clear() {
            this.commandBuffer.length = 0;
            metrics[which]++;
            return this;
        },
    };
    for (const [idx, key] of drawKeys.entries()) {
        g[key] = function enqueue(...args) {
            this.commandBuffer.push(idx, ...args);
            return this;
        };
    }
    return g;
}
function makeScene() {
    const b = new BoardScene();
    b.styleManager = new TetrominoStyleManager(window.themeManager, window.settingsManager);
    b.boardGraphics = graphics('static');
    b.pieceGraphics = graphics('dynamic');
    b.effectsGraphics = graphics('effects');
    b.blindGraphics = graphics('reveal');
    b.sharedEffects = new SharedEffects(b);
    b._firstRenderEmitted = true;
    return b;
}
class Watch extends OpponentWatchManager {
    setupEventListeners() {}

    startAnimationLoop() {}

    _renderMiniBoard(...a) {
        metrics.paint++;
        return super._renderMiniBoard(...a);
    }

    _drawCohesiveGrid(...a) {
        metrics.grid++;
        return super._drawCohesiveGrid(...a);
    }

    _computeBoardHash(...a) {
        metrics.hash++;
        return super._computeBoardHash(...a);
    }

    _countOccupiedCells(...a) {
        metrics.scan++;
        return super._countOccupiedCells(...a);
    }
}
function seat(watch, p, block) {
    const id = p.steamId;
    const c = canvas(block * 10, block * 20, 'board');
    const frame = elem();
    const element = elem();
    const nextCtxs = [36, 28, 22].map((s) => canvas(s, s, 'next').getContext());
    element.querySelector = (selector) => {
        if (selector === 'canvas.opponent-grid') return c;
        return ['.opponent-frags', '.opponent-next-piece.highlight'].includes(selector) ? elem() : null;
    };
    const board = {
        canvas: c,
        ctx: c.getContext(),
        element,
        frame,
        playerKey: id,
        nextCtxs,
        garbageMeter: elem(),
        garbageFill: elem(),
        garbageSegments: elem(),
    };
    watch.playerBoards.set(id, board);
    watch._boardEffects.set(
        id,
        new CanvasBoardEffects(frame, {
            baseCanvas: c, width: c.width, height: c.height, blockSize: block,
        }),
    );
    watch.allPlayers.push({
        id, isAlive: true, steamId: id, name: p.name,
    });
    watch.watchedPlayers.push(id);
}
const types = Object.keys(SHAPES);
function pick() {
    return types[Math.floor(Math.random() * types.length)];
}
// 82–83 settled cells, including four garbage rows. Alternate one O lock per second.
function makePile(player) {
    const grid = Array.from({ length: 24 }, () => Array(10).fill(null));
    let id = 0;
    for (let y = 23; y >= 20; y--) {
        const gap = (y + player) % 10;
        id++;
        for (let x = 0; x < 10; x++) {
            if (x !== gap) grid[y][x] = { id, type: 'GARBAGE', color: PLAYER_COLORS[(player + y) % 8] };
        }
    }
    for (let y = 19; y >= 12; y -= 2) {
        const shift = (y + player) % 3;
        for (let x = shift; x < 9; x += 3) {
            id++;
            const type = ['O', 'T', 'J', 'L', 'S', 'Z'][Math.floor(Math.random() * 6)];
            const shape = SHAPES[type].filter((row) => row.some(Boolean));
            for (let i = 0; i < shape.length; i++) {
                for (let j = 0; j < shape[i].length; j++) {
                    if (shape[i][j] && x + j < 10) grid[y + i - 1][x + j] = { id, type, color: COLORS[type] };
                }
            }
        }
    }
    return grid;
}
function makePlayer(i) {
    const gameState = new GameState();
    const a = makePile(i);
    const b = a.map((row) => row.slice());
    for (let y = 10; y < 12; y++) for (let x = 3; x < 5; x++) b[y][x] = { id: 123, type: 'O', color: COLORS.O };
    const type = pick();
    const currentPiece = {
        type, x: 3, y: 4, shape: SHAPES[type], rotation: 0, color: COLORS[type],
    };
    Object.assign(gameState, {
        boardGrid: a,
        boardVersion: 1,
        currentPiece,
        nextPieces: ['I', 'O', 'T', 'S', 'Z'],
    });
    const entries = Array.from({ length: i % 4 }, () => ({
        type: 'line',
        color: PLAYER_COLORS[i],
        lines: 1,
    }));
    return {
        steamId: `P${i}`,
        name: `Player${i}`,
        color: PLAYER_COLORS[i],
        gameState,
        boards: [a, b],
        isAlive: true,
        frags: 0,
        garbageQueue: {
            entries,
            getTotalLines() {
                return entries.length;
            },
        },
    };
}
function install({ kind, n }) {
    seed = 0x5eed23;
    now = 10000;
    frameId = 0;
    RAF.clear();
    const local = kind === 'local';
    const online = kind === 'online';
    const players = Array.from({ length: n }, (_, i) => makePlayer(i));
    const scenes = Array.from({ length: local ? n : 1 }, makeScene);
    const localMode = Object.assign(Object.create(LocalMultiplayerMode.prototype), {
        boardScenes: scenes,
        multiplayerState: { players: players.map((p) => p.gameState) },
    });
    let mode;
    let ffa;
    let watch;
    let unsub;
    if (online) {
        const layout = onlineLayout({ width: 1920, height: 1080, opponents: n - 1 });
        const block = layout.fieldBlock;
        assert.ok(Number.isInteger(block) && block > 0);
        watch = new Watch(elem());
        watch.styleManager = new TetrominoStyleManager(window.themeManager, window.settingsManager);
        watch.localPlayerId = 'P0';
        watch._fieldLayout = { block };
        for (const p of players.slice(1)) seat(watch, p, block);
        watch.autoWatchSignature = watch._buildAutoSignature();
        ffa = Object.assign(Object.create(FFAGameStateP2P.prototype), {
            localPlayerId: 'P0',
            players: new Map(players.map((p) => [p.steamId, p])),
            _renderPayload: {
                players: Array.from({ length: 8 }, () => ({})),
                playerCount: 0,
                fromLoopFrame: false,
            },
        });
        const hud = new OnlineVersusHud();
        mode = Object.assign(new OnlineMultiplayerMode({}), {
            mainBoardScene: scenes[0],
            steamNetworking: { steamId: 'P0' },
            ffaGameState: ffa,
            hud,
            opponentWatchManager: watch,
            lastPlayerSignature: players.map((p) => p.steamId).join('|'),
            lastNextPieceIds: 'I,O,T,S,Z',
        });
        unsub = onMultiplayerEvent(MULTIPLAYER_EVENTS.RENDER_FRAME, (e) => mode._handleRenderFrame(e));
    }
    return {
        players,
        scenes,
        mode,
        ffa,
        watch,
        localMode,
        close() {
            unsub?.();
            watch?.destroy();
            mode?.hud.destroy();
            scenes.forEach((scene) => scene.styleManager.destroy());
            assert.equal(particlePool.getActiveCount(), 0, 'Leaked tile particles');
            RAF.clear();
        },
    };
}
function reset() {
    digest = 2166136261;
    metrics = {
        board: 0,
        next: 0,
        overlay: 0,
        static: 0,
        dynamic: 0,
        effects: 0,
        reveal: 0,
        rects: 0,
        hash: 0,
        grid: 0,
        scan: 0,
        paint: 0,
        ticks: 0,
    };
}
const avg = (s) => (s.length ? s.reduce((a, b) => a + b, 0) / s.length : null);
function quant(s, r) {
    return s[Math.floor((s.length - 1) * r)];
}
const us = (ns) => (ns === null ? null : Math.round(ns / 100) / 10);
const clock = process.hrtime.bigint;
// Phaser can replay cached drawing commands without calling the graphics
// methods again. Include the retained layers on each frame in seat order.
function traceBoard(scene) {
    const layers = [
        scene.boardGraphics.commandBuffer, scene.pieceGraphics.commandBuffer,
        scene.effectsGraphics.commandBuffer, scene.blindGraphics.commandBuffer,
    ];
    for (const layer of layers) metrics.commandWords += layer.length;
    fold(JSON.stringify(layers));
}

export function run({
    kind, n, hz, scenario, warm, secs, aligned, host, trace,
}) {
    check = trace;
    reset();
    const {
        players, scenes, mode, ffa, watch, localMode, close,
    } = install({ kind, n });
    const cells = players.map((p) => p.boards[0].flat().filter(Boolean).length);
    const samples = [];
    const peak = [];
    const rest = [];
    let threadStart;
    let threadTotal = 0;
    const stopThread = () => {
        if (!threadStart) return;
        const { user, system } = process.threadCpuUsage(threadStart);
        threadTotal += user + system;
        threadStart = null;
    };
    if (ffa) ffa.isHost = host;
    let snap = -1;
    const start = warm * hz;
    const total = (secs + warm) * hz;
    const traceBoards = trace && (kind === 'solo' || kind === 'local');
    for (let i = 0; i < total; i++) {
        now = 10000 + i * (1000 / hz);
        const tick = Math.floor((i * 30) / hz);
        const moved = tick !== snap;
        if (moved) {
            stopThread();
            snap = tick;
            // Build the next input sample outside the rendering timers.
            for (let j = 0; j < n; j++) {
                const p = players[j];
                const gs = p.gameState;
                const t = scenario === 'idle' ? 0 : tick + (aligned ? 0 : (j * 7) % 30);
                const piece = gs.currentPiece;
                const x = 1 + [0, 1, 2, 3, 4, 5, 4, 3, 2, 1][Math.floor(t / 3) % 10];
                const y = 4 + Math.floor((t % 30) / 8);
                if (piece.x !== x || piece.y !== y) {
                    gs.ghostCacheDirty = true;
                    piece.x = x;
                    piece.y = y;
                }
                const next = p.boards[Math.floor(t / 30) % 2];
                if (gs.boardGrid !== next) {
                    gs.boardGrid = next;
                    gs.boardVersion++;
                    gs.boardCacheDirty = true;
                    gs.ghostCacheDirty = true;
                }
            }
            if (mode && !host) {
                const snapshots = players.map((p) => ({
                    steamId: p.steamId,
                    grid: p.gameState.boardGrid.map((r) => r.slice()),
                    currentPiece: { ...p.gameState.currentPiece },
                    isAlive: true,
                    nextPieces: p.gameState.nextPieces,
                    blind: null,
                }));
                mode.snapshotInterpolator.addSnapshot(
                    { players: snapshots, timestamp: 10000 + (tick * 1000) / 30, snapshotSeq: tick + 1 },
                    { receivedAt: 10000 + (tick * 1000) / 30 },
                );
            }
        }
        // Warm-up state survives. Counters and timings start at the measurement boundary.
        if (i === start) {
            reset();
            if (traceBoards) metrics.commandWords = 0;
        }
        if (i >= start && !threadStart) threadStart = process.threadCpuUsage();
        const nPaint = metrics.paint;
        const before = clock();
        // One quad, one follow-up double and one landing per opponent per second.
        if (watch && scenario === 'fx' && moved) {
            for (let j = 1; j < n; j++) {
                const phase = (tick + (aligned ? 0 : (j * 7) % 30)) % 30;
                if (phase === 0) {
                    watch.triggerOpponentClear(`P${j}`, {
                        rows: [20, 21, 22, 23],
                        lineCount: 4,
                        cascadeCount: 1,
                    });
                }
                if (phase === 11) {
                    watch.triggerOpponentClear(`P${j}`, { rows: [22, 23], lineCount: 2, cascadeCount: 2 });
                }
                if (phase === 22) watch._boardEffects.get(`P${j}`).triggerLanding(40, 150, 30, players[j].color);
            }
        }
        if (mode) {
            ffa.renderAllPlayers(true);
            watch._animate();
        } else if (kind === 'local') localMode._syncBoardScenes();
        else scenes[0].syncFromGameState(players[0].gameState);
        for (const scene of scenes) {
            scene.time.now = now;
            scene.update(now, 1000 / hz);
        }
        if (RAF.size) {
            const q = Array.from(RAF.values());
            RAF.clear();
            for (const callback of q) {
                metrics.ticks++;
                callback(now);
            }
        }
        const dt = Number(clock() - before);
        if (i >= start) {
            if (traceBoards) scenes.forEach(traceBoard);
            samples.push(dt);
            (metrics.paint > nPaint ? peak : rest).push(dt);
        }
    }
    stopThread();
    close();
    samples.sort((a, b) => a - b);
    assert.ok(metrics.dynamic > 0);
    if (traceBoards) assert.ok(metrics.commandWords > 0, 'Empty Phaser command trace');
    if (watch) {
        assert.ok(metrics.hash > 0);
        if (scenario !== 'idle') assert.ok(metrics.paint > 0);
    }
    return {
        kind,
        n,
        hz,
        scenario,
        warm,
        secs,
        threadUs: Math.round((threadTotal * 10) / samples.length) / 10,
        aligned,
        client: kind === 'online' && !host,
        frames: samples.length,
        cells,
        block: watch?._fieldLayout.block,
        us: us(avg(samples)),
        p50: us(quant(samples, 0.5)),
        p95: us(quant(samples, 0.95)),
        p99: us(quant(samples, 0.99)),
        p999: us(quant(samples, 0.999)),
        max: us(samples.at(-1)),
        overBudget: samples.filter((ns) => ns > 1e9 / hz).length,
        paints: peak.length,
        paintUs: us(avg(peak)),
        restUs: us(avg(rest)),
        ...metrics,
        digest: check ? digest : undefined,
    };
}
