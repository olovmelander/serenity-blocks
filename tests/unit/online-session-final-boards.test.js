import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { captureResultBoards, resultBoardFrame } from '../../src/core/multiplayer/ffa/result-boards.js';
import { createVersusGarbageQueue } from '../../src/core/multiplayer/versus-rules.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';
import { OnlineScoreboard } from '../../src/ui/online-scoreboard.js';
import { OnlineKillFeed } from '../../src/ui/online-kill-feed.js';
import { MultiplayerScoreboardOverlay } from '../../src/ui/multiplayer-scoreboard-overlay.js';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { seededRandom } from '../../src/utils/helpers.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../src/events/multiplayer-events.js';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, startSessionMatch,
} from './helpers/session-wire.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: class {} }));

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5630));
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const advance = (ms) => advanceFrames(vi, session.wire, ms);

function display(game) {
    const mode = new OnlineMultiplayerMode({});
    const update = vi.fn();
    Object.assign(mode, {
        ffaGameState: game,
        steamNetworking: game.network,
        opponentWatchManager: { updateFromState: update, setPlayers: vi.fn() },
        mainBoardScene: game.isSpectator ? null : { syncFromGameState: vi.fn() },
        _updateMatchBar: vi.fn(),
        _updateLocalStats: vi.fn(),
        _updateGarbageMeter: vi.fn(),
        _reconcileDeathOverlay: vi.fn(),
    });
    return { mode, update };
}

describe('the board under the victory crest', () => {
    it('retracts only the deaths and sends beyond the confirmed totals in this round', async () => {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'time', endConditionValue: 1 });
        host.matchStartTime = Date.now() - 62000;
        host.players.get('P1').gameState.score = 500;
        const send = () => host.attackRouter.routeAttack('P2', { depth: 3, holeMask: [1, 2] });
        send();
        host.fragTracker.checkMatchEnd();
        expect(host._resultConfirmation.result.winner).toBe('P1');
        send();
        host.fragTracker.recordDeath('P1');

        // Subscribe after the host's local events. Only the serialized notices reach this peer.
        const { mode } = display(peer);
        const list = { innerHTML: '' };
        const feed = new OnlineKillFeed({ querySelector: () => list });
        feed.addKill({
            victimId: 'P1', deaths: 1, victim: 'Prior', eventId: 'prior',
        });
        feed.addRoundMarker(2);
        feed.addKill({ victim: 'Legacy', eventId: 'unknown' });
        mode.killFeed = feed;
        mode._showDeathAnimation = vi.fn();
        mode._registerNetworkHandlers();
        try {
            wire.drain();
            const { finalStats } = peer.lastMatchResults;
            expect(finalStats.find((s) => s.steamId === 'P1').deaths).toBe(0);
            expect(finalStats.find((s) => s.steamId === 'P2').attacksSent).toBe(1);
            expect(feed.items.map((row) => row.type)).toEqual(['kill', 'garbage', 'garbage', 'kill', 'round', 'kill']);
            expect(list.innerHTML).toContain('P1');
            mode._showFinalStandings(finalStats);
            expect(feed.items.map((row) => row.type)).toEqual(['garbage', 'kill', 'round', 'kill']);
            expect(feed.items[0].attacksSent).toBe(1);
            expect(list.innerHTML).not.toContain('P1');
            expect(list.innerHTML).toMatch(/Legacy[\s\S]+Prior/);
        } finally {
            mode.cleanupHandlers.forEach((off) => off());
        }
    });

    it.each(['timed tie', 'equal stats', 'departure', 'survivor'])(
        'keeps the host winner at the top of both scoreboards after a %s',
        async (reason) => {
            session = await buildSession(vi, { hostId: 'Z', peerIds: ['A'] });
            const { host, peers: [peer] } = session;
            const survivor = reason === 'survivor';
            const departed = reason === 'departure';
            host.matchConfig = { gameType: survivor ? 'survivor' : 'ffa', endCondition: 'time', endConditionValue: 1 };
            host.matchStartTime = Date.now() - 62000;
            const z = host.players.get('Z');
            const a = host.players.get('A');
            z.name = 'Zenith';
            a.name = 'Aurora';
            z.gameState.score = 1000;
            a.gameState.score = departed || survivor ? 1500 : 1000;
            a.frags = reason === 'equal stats' ? 0 : 1;
            a.isAlive = !departed && !survivor;
            a.isDisconnected = departed;
            const winner = host.fragTracker.checkWinCondition([z, a].filter((p) => p.isAlive));
            expect(winner.steamId).toBe('Z');
            const stats = host.fragTracker.buildFinalStats(62000, winner.steamId);
            expect(stats.map((s) => [s.steamId, s.placement])).toEqual([['Z', 1], ['A', 2]]);
            peer.lastMatchResults = { winner: winner.steamId, finalStats: stats, boards: captureResultBoards(host) };
            const { mode } = display(peer);
            vi.spyOn(MultiplayerScoreboardOverlay.prototype, 'createUI').mockImplementation(() => {});
            mode.scoreboard = new OnlineScoreboard(null);
            mode.scoreboardOverlay = new MultiplayerScoreboardOverlay();
            vi.spyOn(mode.scoreboardOverlay, 'isVisible').mockReturnValue(true);
            const boards = [mode.scoreboard, mode.scoreboardOverlay];
            for (const board of boards) {
                board.listContainer = {};
                board.setGoal('time', 1);
            }
            mode._showFinalStandings(stats);
            for (const board of boards) {
                expect(board.players.map((p) => p.id)).toEqual(['Z', 'A']);
                expect(board.listContainer.innerHTML).toMatch(/Zenith[\s\S]+Aurora/);
                board.updatePlayers([{ id: 'Z', score: 0 }, { id: 'A', score: 5 }]);
                expect(board.players.map((p) => p.id)).toEqual(['A', 'Z']);
            }
        },
    );

    it.each(['H0', 'P1'])('shows the winning lock from %s even without a last playing snapshot', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'], watcherIds: ['W1'] });
        const { host, peers } = session;
        await startPlaying(vi, session, {
            gameType: 'ffa', endCondition: 'lines', endConditionValue: 2, attackRules: { disableAttacks: true },
        }, 1630);
        const winner = id === 'H0' ? host : peers[0];
        const place = async (x) => {
            dropAtColumn(winner, x);
            await advance(512);
        };
        await place(0);
        await place(2);
        await place(6);
        await place(8);
        const prior = structuredClone(host.buildStateSnapshot());
        const views = [host, ...peers].map(display);
        dropAtColumn(winner, 4);
        await advance(1300);
        for (const { mode, update } of views) {
            const result = mode.ffaGameState.lastMatchResults;
            expect(result.winner).toBe(id);
            mode._latestSnapshotPlayers = prior.players;
            mode.snapshotInterpolator.addSnapshot(prior);
            mode._showFinalStandings(result.finalStats);
            expect(mode._latestSnapshotPlayers).toBeNull();
            expect(update).toHaveBeenCalledOnce();
            const local = mode.steamNetworking.steamId === id;
            const board = local ? mode.mainBoardScene.syncFromGameState.mock.calls[0][0]
                : update.mock.calls[0][0].find((p) => p.steamId === id);
            expect(board.currentPiece).toBeNull();
            const rows = (board.boardGrid || board.grid).slice(-2);
            expect(rows.map((row) => row.filter(Boolean).length)).toEqual([10, 10]);
            mode._handleStateUpdate(prior);
            mode._processRenderFrame({ players: [] });
            expect(update).toHaveBeenCalledOnce();
            expect(mode._latestSnapshotPlayers).toBeNull();
        }
        expect(console.error).not.toHaveBeenCalled();
    });
});

describe('optional result frame', () => {
    it('holds the original pending rows and colours for owners, opponents and watchers', async () => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W1'] });
        const { host, peers } = session;
        const queue = host.players.get('H0').garbageQueue;
        queue.enqueue([
            { type: 'line', attackerId: 'P1', color: '#3388ff' },
            { type: 'blind', ticks: 5 },
            { type: 'line', attackerId: 'P1', color: '#ffaabb' },
        ]);
        const boards = captureResultBoards(host);
        queue.entries.length = 0;
        const stats = [{ steamId: 'H0' }, { steamId: 'P1' }];
        for (const game of [host, ...peers]) {
            game.lastMatchResults = { boards };
            const { mode, update } = display(game);
            mode._showFinalStandings(stats);
            const shown = game === host ? mode._updateGarbageMeter.mock.calls[0][0]
                : update.mock.calls[0][0].find((p) => p.steamId === 'H0').garbageQueue;
            expect(shown.getTotalLines()).toBe(2);
            expect(shown.entries.map((entry) => entry.color)).toEqual(['#3388ff', '#ffaabb']);
            expect(game.players.get('H0').garbageQueue.getTotalLines()).toBe(0);
        }
    });

    it('holds eight full boards, including mixed garbage colours, blind cells and raised pieces', () => {
        const ids = Array.from({ length: 8 }, (_, i) => `P${i}`);
        const makeCell = (x, y) => ({
            x,
            y,
            id: y * 10 + x,
            type: 'GARBAGE',
            color: x % 2 ? '#cc2277' : '#2266ff',
            shape: [[1]],
            blindTicks: 17,
        });
        const boardGrid = Array.from({ length: 24 }, (_, y) => Array.from({ length: 10 }, (v, x) => makeCell(x, y)));
        const currentPiece = {
            shapeKey: 'T', type: 'T', x: 3, y: -1, rotation: 1,
        };
        const gameState = {
            boardGrid, lockedPieces: boardGrid.flat(), currentPiece, nextPieces: ['J', 'I'],
        };
        const players = new Map(ids.map((steamId) => [steamId, { gameState }]));
        const boards = captureResultBoards({ players });
        expect(boards.length).toBeLessThan(20 * 1024);
        boardGrid[23][3] = null;
        currentPiece.x = 8;
        const game = { players, lastMatchResults: { boards } };
        const stats = ids.map((steamId) => ({ steamId, score: 10000000000 })).reverse();
        const frame = resultBoardFrame(game, stats);
        expect(frame.players.map((p) => p.steamId)).toEqual(ids);
        for (const seat of frame.players) {
            const gs = seat.gameState;
            expect(gs.boardGrid[23][3]).toMatchObject({ color: '#cc2277', blind: 17 });
            expect(gs.boardGrid[23][4]).toMatchObject({ color: '#2266ff', blind: 17 });
            expect(gs.currentPiece).toMatchObject({
                type: 'T', rotation: 1, x: 3, y: -1,
            });
            expect(gs.nextPieces).toEqual(['J', 'I']);
            expect(gs.score).toBe(10000000000);
        }
        expect(resultBoardFrame(game, [...stats.slice(1), stats[1]])).toBeNull();
        expect(resultBoardFrame(game, stats.slice(1))).toBeNull();
        const queue = createVersusGarbageQueue();
        const row = { type: 'line', color: '#3388ff', attackId: 'a'.repeat(200) };
        queue.enqueue(Array(20).fill(row));
        for (const seat of players.values()) seat.garbageQueue = queue;
        game.lastMatchResults.boards = captureResultBoards(game);
        expect(game.lastMatchResults.boards.length).toBeLessThan(32 * 1024);
        expect(resultBoardFrame(game, stats).players[0].garbageQueue.entries[0].attackId).toBeUndefined();
    });

    it.each([undefined, '', 'not a board', 'U0JORQ==', 'a'.repeat(33000)])(
        'keeps the standings when an older or damaged result has no usable board (%#)',
        (boards) => {
            const { mode, update } = display({ network: { steamId: 'LOCAL' }, lastMatchResults: { boards } });
            mode._showFinalStandings([{ steamId: 'LOCAL', score: 310 }]);
            expect(mode._updateLocalStats).toHaveBeenCalledWith({ steamId: 'LOCAL', score: 310 });
            expect(update).not.toHaveBeenCalled();
        },
    );
});

describe('the opponent field across a restart or download', () => {
    let mode;
    const cells = (grid) => grid.flat().filter(Boolean).length;
    const hostTile = () => mode._opponentSlots.find((slot) => slot.steamId === 'H0');

    afterEach(() => {
        mode?._stopSpectatorRenderLoop();
        mode?.cleanupHandlers.forEach((cleanup) => cleanup());
        mode = null;
    });

    async function observe(spectator = false) {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: spectator ? ['W'] : [] });
        const { host, peers, wire } = session;
        await startSessionMatch(vi, session);
        const client = peers.at(-1);
        ({ mode } = display(client));
        mode.isInMatch = true;
        mode._registerNetworkHandlers();
        if (spectator) mode._startSpectatorRenderLoop();
        host.broadcastGameState();
        wire.drain();
        await advance(64);
        expect(cells(hostTile().grid)).toBe(0);
        return { client, host, wire };
    }

    it('clears the last spectator grid while the next round’s first live frame is delayed', async () => {
        const { host, wire, client } = await observe(true);
        const field = Object.assign(Object.create(OpponentWatchManager.prototype), {
            allPlayers: [{ id: 'H0' }],
            playerBoards: new Map(),
            _boardEffects: new Map(),
            setPlayers: vi.fn(),
            _updateSelectionList: vi.fn(),
        });
        mode.opponentWatchManager = field;
        dropAtColumn(host, 0);
        await advance(224);
        host.broadcastGameState();
        wire.drain();
        await advance(224);
        const watched = () => field._getPlayerById('H0');
        expect(cells(watched().grid)).toBe(4);

        const loss = vi.spyOn(host.network, 'broadcastSnapshot').mockImplementation(() => {});
        host.restartMatch();
        wire.drain();
        await advance(256);
        expect(client.roundGeneration).toBe(host.roundGeneration);
        expect(cells(client.players.get('H0').gameState.boardGrid)).toBe(0);
        expect(mode._latestSnapshotPlayers).toBeNull();
        expect(cells(watched().grid)).toBe(0);
        expect(watched().currentPiece).toBeFalsy();

        loss.mockRestore();
        host.broadcastGameState();
        wire.drain();
        await advance(224);
        expect(watched().currentPiece.type).toBe(host.getLocalPlayer().gameState.currentPiece.type);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('keeps new-generation frames out of the UI until the host releases the ready barrier', async () => {
        const { host, wire, client } = await observe();
        host._readyBarrierEnabled = true;
        const broadcast = host.network.broadcastToAll.bind(host.network);
        let release;
        vi.spyOn(host.network, 'broadcastToAll').mockImplementation((type, ...args) => {
            if (type !== MessageTypes.GAME_ROUND_START) return broadcast(type, ...args);
            release = () => broadcast(type, ...args);
            return true;
        });
        host.restartMatch();
        wire.drain();
        expect(client._pendingRoundStart).toBeTypeOf('function');
        host.getLocalPlayer().gameState.score = 123;
        host.broadcastGameState();
        wire.drain();
        expect(client.players.get('H0').gameState.score).toBe(0);
        expect(mode._latestSnapshotPlayers).toBeNull();
        expect(mode.snapshotInterpolator.getInterpolatedState('H0', Date.now())).toBeNull();

        release();
        wire.drain();
        host.broadcastGameState();
        wire.drain();
        expect(client._pendingRoundStart).toBeNull();
        expect(mode._latestSnapshotPlayers.find((p) => p.steamId === 'H0').score).toBe(123);
        expect(console.error).not.toHaveBeenCalled();
    });

    it.each([false, true])('draws a recovered lock without another live frame (spectator %s)', async (spectator) => {
        const { host, client, wire } = await observe(spectator);
        host.stopStateSyncLoop();
        dropAtColumn(host, 0);
        await advance(224);
        expect(cells(host.getLocalPlayer().gameState.boardGrid)).toBe(4);
        expect(cells(client.players.get('H0').gameState.boardGrid)).toBe(0);
        const { count } = mode.snapshotStats;
        if (spectator) host.queueResync(client.localPlayerId);
        else expect(client._requestResync()).toBe(true);
        wire.drain();
        await driveSessionRecovery(vi, wire, host, client, 400);
        expect(client.lastAppliedResyncFence?.snapshotSeq).toBeGreaterThan(0);
        expect(cells(client.players.get('H0').gameState.boardGrid)).toBe(4);
        expect(cells(hostTile().grid)).toBe(4);
        expect(mode.snapshotStats.count).toBe(count);
        expect(console.error).not.toHaveBeenCalled();
    });

    it.each(['host', 'epoch'])('compares recovery sequences only within the same %s', async (change) => {
        const { client } = await observe(true);
        const accepted = (snapshotSeq, score, isResync) => {
            const players = mode._latestSnapshotPlayers.map((p) => (p.steamId === 'P1' ? { ...p, score } : p));
            const { roundGeneration, migrationEpoch } = client;
            const state = {
                players, roundGeneration, snapshotSeq, migrationEpoch,
            };
            emitMultiplayerEvent(MULTIPLAYER_EVENTS.SNAPSHOT_APPLIED, { gameState: client, state, isResync });
        };
        const visible = () => mode._latestSnapshotPlayers.find((p) => p.steamId === 'P1').score;
        accepted(25, 100, false);
        accepted(20, 50, true);
        expect(visible()).toBe(100);
        if (change === 'host') client.network.hostSteamId = 'P1';
        else client.migrationEpoch += 1;
        accepted(20, 200, true);
        expect(visible()).toBe(200);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('keeps a newer live frame when a reliable transfer takes longer than its next delta', async () => {
        const { host, client, wire } = await observe();
        host.stopStateSyncLoop();
        expect(client._requestResync()).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        const held = wire.pending.splice(0);
        expect(held.length).toBeGreaterThan(0);
        host.sendInput('move', { direction: -1 });
        const { x } = host.getLocalPlayer().gameState.currentPiece;
        host.broadcastGameState();
        wire.drain();
        expect(client.players.get('H0').gameState.currentPiece.x).toBe(x);
        wire.pending.push(...held);
        wire.drain();
        await driveSessionRecovery(vi, wire, host, client, 400);
        expect(client.lastAppliedResyncFence?.snapshotSeq).toBeLessThan(host.snapshotSeq);
        client.renderAllPlayers(true);
        expect(hostTile().currentPiece.x).toBe(x);
        expect(console.error).not.toHaveBeenCalled();
    });
});
