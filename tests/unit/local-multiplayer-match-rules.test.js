/**
 * Local versus: the match is judged on match totals by the mode, at every death and while
 * the round runs, and its clocks stop with a pause.
 *
 * Before: MultiPlayerState judged a match on one round's counters at every death, so a 3-4
 * player frag goal could stop the loop with two players alive and no result; points, lines
 * and time were only checked when someone died and went to the round's survivor; a pause
 * taken during the countdown was undone at "Go"; Hot Potato counted the countdown and every
 * pause; every piece took the full lock bonus; the results card showed the last round's frags.
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { LocalMultiplayerMode, ROUND_OUTCOME_MS } from '../../src/core/game-modes/LocalMultiplayerMode.js';
import {
    configureLocalMultiplayerSimulationClock,
    startLocalMultiplayerModeLoop,
    stopLocalMultiplayerModeLoop,
} from '../../src/core/game-modes/local-multiplayer-loop.js';
import { MultiPlayerState } from '../../src/core/multi-player-state.js';
import { enqueueInputEdge } from '../../src/core/player-input-state.js';
import { prepareSingleLineClear } from './helpers/single-line-clear.js';

const moduleMocks = vi.hoisted(() => ({
    spawnPiece: vi.fn(),
    transitionCountdown: vi.fn(),
    showLocalMatchEnd: vi.fn(),
}));

vi.mock('phaser', () => ({
    default: { Game: vi.fn(), WEBGL: 'webgl', Scale: { FIT: 1, CENTER_BOTH: 1 } },
}));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/ui/cinematic-loading-overlay.js', () => ({
    dismissCinematicLoadingOverlay: vi.fn(() => Promise.resolve()),
    showCinematicLoadingOverlay: vi.fn(),
    waitForCinematicLoadingOverlayPresented: vi.fn(() => Promise.resolve()),
    transitionCinematicLoadingOverlayToCountdown: moduleMocks.transitionCountdown,
    setCinematicLoadingProgress: vi.fn(),
}));
vi.mock('../../src/ui/intro-animation.js', () => ({ introAnimation: { dismiss: vi.fn() } }));
vi.mock('../../src/ui/local-match-end-overlay.js', () => ({ showLocalMatchEnd: moduleMocks.showLocalMatchEnd }));
vi.mock('../../src/core/game.js', async () => ({
    ...await vi.importActual('../../src/core/game.js'),
    spawnPiece: moduleMocks.spawnPiece,
}));

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    moduleMocks.transitionCountdown.mockReset();
    moduleMocks.showLocalMatchEnd.mockReset();
});

/**
 * A survivor (round) match mid-round on the legacy (rAF) loop, with the result screens stubbed.
 * Free-for-all deaths and respawns: local-ffa-respawn.test.js.
 */
function matchMode(numPlayers, config) {
    const mode = Object.create(LocalMultiplayerMode.prototype);
    mode.isRunning = true;
    mode.isPaused = false;
    mode.matchConfig = {
        isInfinityLMS: false, numPlayers, gameType: 'survivor', ...config,
    };
    mode.multiplayerState = new MultiPlayerState(numPlayers);
    mode.multiplayerState.setMatchConfig(mode.matchConfig);
    mode.multiplayerState.reset();
    mode.matchStats = {};
    mode.matchStartTime = mode._wallNow();
    mode._localSimulationLoop = { fixedTickEnabled: false, transitionGeneration: 1 };
    mode._showPlayerDeathAnimation = vi.fn();
    mode._showVictoryAnimation = vi.fn();
    mode._showMatchEnd = vi.fn(() => Promise.resolve());
    mode._startNewRound = vi.fn(() => Promise.resolve());
    mode.handleRoundEnd = vi.fn(() => Promise.resolve());
    return mode;
}

describe('legacy top-outs in one animation frame', () => {
    it.each([
        [false, false], [false, true], [true, false], [true, true],
    ])('resolves a double KO once (Infinity %s, teams %s)', async (isInfinityLMS, isTeamMode) => {
        vi.useFakeTimers();
        const mode = matchMode(2, {
            isInfinityLMS,
            isTeamMode,
            playerTeams: [0, 1],
            endCondition: isInfinityLMS ? 'infinity-lms' : 'frags',
            endConditionValue: 7,
        });
        const reports = [1, 0, 1].map((index) => mode._handleGameOver(index));
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await Promise.all(reports);
        expect(mode.multiplayerState.deaths).toEqual([1, 1]);
        expect(mode._showPlayerDeathAnimation).toHaveBeenCalledTimes(2);
        expect(mode._showVictoryAnimation).not.toHaveBeenCalled();
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
        if (isInfinityLMS) {
            expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('draw');
            expect(mode._startNewRound).not.toHaveBeenCalled();
        } else {
            expect(mode._showMatchEnd).not.toHaveBeenCalled();
            expect(mode._startNewRound).toHaveBeenCalledOnce();
        }
    });

    it('keeps two survivors playing while a non-terminal Last Standing clear settles', async () => {
        const mode = matchMode(3, { isInfinityLMS: true, endCondition: 'infinity-lms' });
        const state = mode.multiplayerState;
        let settle;
        state.players[1].isProcessingPhysics = true;
        state.players[1].latestPhysicsPromise = new Promise((resolve) => { settle = resolve; });
        const result = mode._handleGameOver(0);
        await Promise.resolve();
        expect(state.isPaused).toBe(false);
        expect(mode._showPlayerDeathAnimation).toHaveBeenCalledOnce();
        settle();
        await result;
        expect(mode._showMatchEnd).not.toHaveBeenCalled();
    });

    it('judges a tied frag goal after both kills have been counted', async () => {
        vi.useFakeTimers();
        const mode = matchMode(2, { endCondition: 'frags', endConditionValue: 1 });
        mode.multiplayerState.lastAttackerIds = [1, 0];
        const reports = [mode._handleGameOver(0), mode._handleGameOver(1)];
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await Promise.all(reports);
        expect(mode.multiplayerState.frags).toEqual([1, 1]);
        expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('draw');
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
    });

    it.each([false, true])('holds a survivor through pause and late callbacks (Infinity %s)', async (isInfinityLMS) => {
        vi.useFakeTimers();
        const mode = matchMode(2, { isInfinityLMS, endCondition: 'never' });
        const outcome = mode._handleGameOver(0);
        await vi.advanceTimersByTimeAsync(50);
        expect(mode.multiplayerState.isPaused).toBe(true);
        mode.onPause();
        mode.onResume();
        expect(mode.multiplayerState.isPaused).toBe(true);
        const late = mode._handleGameOver(1);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await Promise.all([outcome, late]);
        expect(mode.multiplayerState.deaths).toEqual([1, 0]);
        expect(mode._showVictoryAnimation).toHaveBeenCalledExactlyOnceWith(1);
        if (isInfinityLMS) expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('player2');
        else expect(mode.handleRoundEnd).toHaveBeenCalledExactlyOnceWith('player2', true);
    });

    it('discards a pending decision on a different round', async () => {
        vi.useFakeTimers();
        const mode = matchMode(2, { endCondition: 'never' });
        const outcome = mode._handleGameOver(0);
        mode._localSimulationLoop.transitionGeneration += 1;
        mode.multiplayerState.reset();
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await outcome;
        expect(mode._showVictoryAnimation).not.toHaveBeenCalled();
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
        expect(mode.multiplayerState.deaths).toEqual([0, 0]);
    });
});

describe('a frag goal counts kills, not rounds', () => {
    it('ends a four-player match the moment a kill reaches the goal, with two still alive', async () => {
        vi.useFakeTimers();
        const mode = matchMode(4, { endCondition: 'frags', endConditionValue: 1 });
        mode.multiplayerState.lastAttackerIds[2] = 0;

        const outcome = mode._handleGameOver(2);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await outcome;

        // The state no longer stops the loop on a round's counters...
        expect(mode.multiplayerState.isGameOver).toBe(false);
        // ...the mode ends the match, and the result is shown.
        expect(mode._showMatchEnd).toHaveBeenCalledWith('player1');
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
    });

    it('counts frags from earlier rounds', async () => {
        vi.useFakeTimers();
        const mode = matchMode(3, { endCondition: 'frags', endConditionValue: 3 });
        mode.matchStats.player2 = { frags: 2 };
        mode.multiplayerState.lastAttackerIds[0] = 1;

        const outcome = mode._handleGameOver(0);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await outcome;

        expect(mode._showMatchEnd).toHaveBeenCalledWith('player2');
    });

    it('lets the round go on while no one has reached the goal', async () => {
        vi.useFakeTimers();
        const mode = matchMode(4, { endCondition: 'frags', endConditionValue: 7 });
        mode.multiplayerState.lastAttackerIds[3] = 1;

        await mode._handleGameOver(3);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);

        expect(mode._showMatchEnd).not.toHaveBeenCalled();
        expect(mode.multiplayerState.isPaused).toBe(false);
    });
});

describe('points, lines and time end a match mid-round, to the leader', () => {
    it('points: the highest match score wins, not the player who crossed the line', async () => {
        vi.useFakeTimers();
        const mode = matchMode(3, { endCondition: 'points', endConditionValue: 1 });
        mode.matchStats.player1 = { score: 500 };
        mode.multiplayerState.players[0].score = 900; // 1,400 over the match
        mode.multiplayerState.players[2].score = 1200; // crossed 1,000 this round

        mode._checkMatchEndMidRound();
        expect(mode.multiplayerState.isPaused).toBe(true);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);

        expect(mode._showMatchEnd).toHaveBeenCalledWith('player1');
    });

    it('lines: the goal met without anyone dying', async () => {
        vi.useFakeTimers();
        const mode = matchMode(2, { endCondition: 'lines', endConditionValue: 40 });
        mode.multiplayerState.players[1].lines = 40;

        mode._checkMatchEndMidRound();
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);

        expect(mode._showMatchEnd).toHaveBeenCalledWith('player2');
    });

    it.each([-3600000, 0, 3600000])('times one minute of play through a %i ms wall correction', (jump) => {
        vi.useFakeTimers();
        const mode = matchMode(2, { endCondition: 'time', endConditionValue: 1 });
        mode.multiplayerState.players[1].score = 750;
        vi.advanceTimersByTime(45000);
        vi.setSystemTime(Date.now() + jump);
        expect(mode._matchElapsedMs()).toBe(45000);
        expect(mode._resolveMatchEnd()).toBeNull();
        mode.onPause();
        vi.advanceTimersByTime(35000);
        vi.setSystemTime(Date.now() - jump);
        mode.onResume();
        vi.advanceTimersByTime(14999);
        expect(mode._resolveMatchEnd()).toBeNull();
        vi.advanceTimersByTime(1);
        expect(mode._resolveMatchEnd()).toBe('player2');
    });

    it('time: the clock runs out with nobody dying, and a tie is a draw', async () => {
        vi.useFakeTimers();
        const mode = matchMode(2, { endCondition: 'time', endConditionValue: 3 });
        mode.matchStartTime = mode._wallNow() - 3 * 60000;
        mode.multiplayerState.players[0].score = 700;
        mode.multiplayerState.players[1].score = 700;

        mode._checkMatchEndMidRound();
        mode._checkMatchEndMidRound(); // a second check while it ends changes nothing
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);

        expect(mode._showMatchEnd).toHaveBeenCalledOnce();
        expect(mode._showMatchEnd).toHaveBeenCalledWith('draw');
    });

    it('does nothing while the game is paused or before the goal', () => {
        const mode = matchMode(2, { endCondition: 'lines', endConditionValue: 40 });
        mode.multiplayerState.players[1].lines = 39;
        mode._checkMatchEndMidRound();
        mode.multiplayerState.players[1].lines = 40;
        mode.isPaused = true;
        mode._checkMatchEndMidRound();
        expect(mode.multiplayerState.isPaused).toBe(false);
        expect(mode._matchEnding).toBeFalsy();
    });

    it('a team race sums its players', () => {
        const mode = matchMode(4, {
            endCondition: 'points', endConditionValue: 2, isTeamMode: true, playerTeams: [0, 0, 1, 1],
        });
        mode._getResolvedTeamId = (index) => mode.matchConfig.playerTeams[index];
        mode.multiplayerState.players[0].score = 1100;
        mode.multiplayerState.players[1].score = 1000;
        mode.multiplayerState.players[2].score = 1500;
        expect(mode._resolveMatchEnd()).toEqual({ type: 'team', teamId: 0 });
    });
});

describe('a pause stops the match', () => {
    it.each(['loading', 'countdown'])('a pause during %s holds both clocks through Go', async (stage) => {
        let resolveStage;
        const wait = vi.fn(() => new Promise((resolve) => { resolveStage = resolve; }));
        if (stage === 'countdown') moduleMocks.transitionCountdown.mockImplementation(wait);
        vi.stubGlobal('document', { getElementById: vi.fn(() => null) });
        const mode = new LocalMultiplayerMode({
            modalManager: { hideAll: vi.fn() },
            soundManager: { sfxPlayer: { playDrop: vi.fn(), playMove: vi.fn() } },
            themeManager: stage === 'loading' ? { resumeThemes: wait } : {},
        });
        let now = 100000;
        mode._wallNow = () => now;
        mode.isActive = true;
        mode.configuredForStart = true;
        mode.matchConfig = {
            numPlayers: 2, hotPotato: true, endCondition: 'time', endConditionValue: 1,
        };
        mode.boardScenes = [{ setPresentationPaused: vi.fn() }];
        mode.roundStartTime = 123; // the previous match's last round
        for (const name of [
            '_activatePhaserMultiplayerUI', '_clearDeathAnimations', '_destroyMinimaps',
            '_hideMultiplayerBoardsForCountdown', '_revealMultiplayerBoardsForCountdown',
            '_setupInputWrappers', '_setupLocalBots', '_startGameLoop', '_syncBoardScenes',
            '_updateMultiplayerStats',
        ]) mode[name] = vi.fn();
        mode._waitForMatchStartLoadingOverlayMinVisible = vi.fn(() => Promise.resolve());

        const started = mode.onStart({ seed: 0 });
        await vi.waitFor(() => expect(wait).toHaveBeenCalledOnce());
        mode.onPause(); // Settings opened or the window lost focus before play.
        now += 5000;
        resolveStage();
        await started;

        expect(mode._startGameLoop).toHaveBeenCalledOnce();
        expect(mode.multiplayerState.isPaused).toBe(true);
        expect(mode.boardScenes[0].setPresentationPaused).toHaveBeenLastCalledWith(true);
        expect(mode.roundStartTime).toBe(now);
        expect(mode.matchStartTime).toBe(mode.roundStartTime);
        // The potato's hand-off clock runs on game time in the loop: nobody holds it at "Go".
        const potato = mode.multiplayerState.hotPotato;
        expect(potato.enabled).toBe(true);
        expect(potato.holder).toBeNull();
        expect(potato.waitMs).toBe(2000);

        now += 61000;
        mode.onResume();
        expect(mode.multiplayerState.isPaused).toBe(false);
        expect(mode._resolveMatchEnd()).toBeNull();
        expect(mode.matchStartTime).toBe(now);
        expect(mode.roundStartTime).toBe(now);
    });

    it('moves the match clock and the round clock on by the pause; the Hot Potato waits on game time', () => {
        vi.useFakeTimers();
        vi.advanceTimersByTime(100000);
        const mode = matchMode(2, { endCondition: 'time', endConditionValue: 3, hotPotato: true });
        mode.matchStartTime = 40000;
        mode.roundStartTime = 90000;
        mode.multiplayerState.updateHotPotato(1500); // 1.5 s of play
        const { waitMs } = mode.multiplayerState.hotPotato;

        mode.onPause();
        vi.advanceTimersByTime(30000); // 30 s in Settings
        mode.onResume();

        expect(mode.matchStartTime).toBe(70000);
        expect(mode.roundStartTime).toBe(120000);
        expect(mode.multiplayerState.hotPotato.waitMs).toBe(waitMs); // a pause never counts
        expect(mode.multiplayerState.hotPotato.holder).toBeNull();
    });

    it.each([false, true])('a paused round outcome cannot expire the match clock (teams %s)', async (teams) => {
        vi.useFakeTimers();
        vi.advanceTimersByTime(100000);
        const mode = matchMode(teams ? 3 : 2, {
            endCondition: 'time', endConditionValue: 1, isTeamMode: teams, playerTeams: [0, 1, 0],
        });
        mode.matchStartTime = 41000; // one second of play left
        mode.roundWins = { player1: 0, player2: 0, player3: 0 };
        mode.teamRoundWins = {};
        mode.handleRoundEnd = LocalMultiplayerMode.prototype.handleRoundEnd;
        mode._startNewRound = LocalMultiplayerMode.prototype._startNewRound;
        mode._startGameLoop = vi.fn();
        mode._setupLocalBots = vi.fn();
        mode.boardScenes = [];
        mode.playerNextCanvases = new Map();
        mode.deps = { soundManager: { sfxPlayer: {} } };
        const bar = {};
        vi.stubGlobal('document', {
            getElementById: (id) => (id === 'lv-match-bar' ? bar : null),
            querySelectorAll: () => [],
        });
        mode._initStandingsHUD();
        const outcome = mode._handleGameOver(1);
        await vi.advanceTimersByTimeAsync(0);
        mode.onPause();
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await outcome;

        expect(mode._showMatchEnd).not.toHaveBeenCalled();
        expect(mode._startGameLoop).toHaveBeenCalledOnce();
        expect(mode.multiplayerState.isPaused).toBe(true);
        expect(mode.matchStats.player1.duration).toBe(59000);
        expect(bar.innerHTML).toContain('Time left 0:01');
        mode.onResume();
        expect(mode._resolveMatchEnd()).toBeNull();
        await vi.advanceTimersByTimeAsync(1000);
        expect(mode._resolveMatchEnd()).toBe('draw');
    });

    it('a round that began during the pause is timed from the resume', () => {
        vi.useFakeTimers();
        vi.advanceTimersByTime(100000);
        const mode = matchMode(2, { endCondition: 'frags', endConditionValue: 7 });
        mode.matchStartTime = 10000;
        mode.onPause();
        mode.roundStartTime = 105000; // the next round began behind the pause sheet
        vi.advanceTimersByTime(30000);
        mode.onResume();

        expect(mode.roundStartTime).toBe(130000);
        expect(mode.matchStartTime).toBe(40000);
    });
});

// Exercise the actual clock and outcome delay with the renderer detached.
function playMatch({ fixed = true, endCondition = 'points', playerTeams } = {}) {
    vi.useFakeTimers();
    const seats = playerTeams?.length ?? 2;
    const mode = matchMode(seats, {
        endCondition,
        endConditionValue: 1,
        isTeamMode: Boolean(playerTeams),
        playerTeams,
        playerSlots: Array.from({ length: seats }, (_, slot) => ({
            kind: fixed && slot === 1 ? 'bot' : 'human', slot,
        })),
    });
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('window', { location: { search: '' } });
    vi.stubGlobal('document', { getElementById: () => null });
    const controller = () => ({
        setFixedTickInputAdapter(adapter) { this.fixedTickInputAdapter = adapter; },
        clearFixedTickInput: vi.fn(),
    });
    const frameRateController = {
        startHybridLoop(updateCallback, renderCallback) {
            Object.assign(this, { updateCallback, renderCallback, isRunning: true });
        },
        stopHybridLoop() { this.isRunning = false; },
    };
    mode.deps = {
        frameRateController,
        inputController: controller(),
        gamepadController: controller(),
        getMultiplayerPhysicsCallbacks: () => ({ spawnPiece: vi.fn() }),
    };
    mode._localSimulationLoop = null;
    mode._syncBoardScenes = vi.fn();
    mode._updateStandingsHUD = vi.fn();
    mode.multiplayerState.isPaused = false;
    mode.multiplayerState.lastTime = 1000;
    configureLocalMultiplayerSimulationClock(mode);
    startLocalMultiplayerModeLoop(mode);
    expect(mode._localSimulationLoop.fixedTickEnabled).toBe(fixed);
    return {
        mode,
        players: mode.multiplayerState.players,
        update: frameRateController.updateCallback,
        render: frameRateController.renderCallback,
        frame: (ms) => frames.at(-1)(1000 + ms),
    };
}

describe('local hot potato plates', () => {
    function plates(hotPotato) {
        const mode = matchMode(4, { isTeamMode: true, playerTeams: [0, 1, 0, 1], hotPotato });
        const cards = Array.from({ length: 4 }, () => ({
            classList: { toggle: vi.fn(), remove: vi.fn() },
            setAttribute: vi.fn(),
            removeAttribute: vi.fn(),
        }));
        const lookup = vi.fn((id) => cards[Number(/^player-(\d)-card$/.exec(id)?.[1]) - 1] ?? null);
        vi.stubGlobal('document', { getElementById: lookup, querySelectorAll: () => [] });
        mode.deps = {};
        mode._updateStandingsHUD = vi.fn();
        mode._initStandingsHUD();
        mode._updateMultiplayerStats();
        lookup.mockClear();
        return {
            mode, cards, lookup, potato: mode.multiplayerState.hotPotato,
        };
    }

    it('does no plate work between changes, including in an ordinary match', () => {
        const { mode, lookup } = plates(false);
        for (let frame = 0; frame < 400; frame++) mode._updateMultiplayerStats(frame);
        expect(lookup).not.toHaveBeenCalled();
    });

    it('shows handoffs and row changes immediately and skips eliminated teammates', () => {
        const {
            mode, cards, lookup, potato,
        } = plates(true);
        Object.assign(potato, { holder: '0', sent: 0, target: 3 });
        mode._updateMultiplayerStats(1);
        expect(cards[0].setAttribute).toHaveBeenLastCalledWith('data-potato-progress', '0 / 3 rows');
        expect(cards[2].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', true);
        mode.multiplayerState._eliminatePlayer(2);
        potato.sent = 1;
        mode._updateMultiplayerStats(1);
        expect(cards[0].setAttribute).toHaveBeenLastCalledWith('data-potato-progress', '1 / 3 rows');
        expect(cards[2].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', false);
        potato.holder = '1';
        mode._updateMultiplayerStats(1);
        expect(cards[0].removeAttribute).toHaveBeenLastCalledWith('data-potato-progress');
        expect(cards[1].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', true);
        lookup.mockClear();
        mode._updateMultiplayerStats(1);
        expect(lookup).not.toHaveBeenCalled();
        potato.enabled = false;
        mode._updateMultiplayerStats(1);
        expect(cards[1].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', false);
    });

    it('clears the last holder on remount and teardown', () => {
        const { mode, cards, potato } = plates(true);
        Object.assign(potato, { holder: '0', sent: 1, target: 2 });
        mode._updateMultiplayerStats(1);
        mode.versusHud.mount();
        expect(cards[0].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', false);
        mode._updateMultiplayerStats(2);
        expect(cards[0].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', true);
        mode.versusHud.destroy();
        expect(cards[0].classList.toggle).toHaveBeenLastCalledWith('hot-potato-holder', false);
        expect(cards[0].removeAttribute).toHaveBeenLastCalledWith('data-potato-progress');
    });
});

describe('local standings and minimaps have independent refresh rates', () => {
    it.each([30, 60, 120, 400])('refreshes text six times per second at %i Hz', (hz) => {
        const { mode } = playMatch();
        mode.matchConfig.isInfinityLMS = true;
        const update = vi.fn();
        mode.boardScenes = [{ cameraSettings: { currentTopRow: 2, visibleRows: 20 } }];
        mode.playerMinimaps = [{ update }];
        for (let frame = 0; frame < hz * 2; frame++) {
            const elapsed = (frame * 1000) / hz;
            mode._wallNow = () => 1000 + elapsed;
            // A 30 Hz renderer may only ever see odd ticks. Faster renderers repeat ticks.
            mode._updateMultiplayerStats(Math.floor((elapsed * 60) / 1000 + 1e-6) + 1);
        }
        expect(mode._updateStandingsHUD).toHaveBeenCalledTimes(12);
        expect(update).toHaveBeenCalledTimes(2 * hz);
        stopLocalMultiplayerModeLoop(mode);
    });

    it('updates immediately on a reset, a result and a backwards time sample', () => {
        const { mode } = playMatch();
        mode._wallNow = () => 1000;
        mode._updateMultiplayerStats();
        mode._updateMultiplayerStats(0);
        mode._updateMultiplayerStats(0);
        expect(mode._updateStandingsHUD).toHaveBeenCalledOnce();
        mode._updateMultiplayerStats();
        expect(mode._updateStandingsHUD).toHaveBeenCalledTimes(2);
        mode.multiplayerState.isPaused = true;
        mode._updateMultiplayerStats(1);
        expect(mode._updateStandingsHUD).toHaveBeenCalledTimes(3);
        mode._wallNow = () => 100;
        mode._updateMultiplayerStats(1);
        expect(mode._updateStandingsHUD).toHaveBeenCalledTimes(4);
        stopLocalMultiplayerModeLoop(mode);
    });
});

describe('match goals are decided after all seats play, independently of rendering', () => {
    it('holds the first 1K score when only odd simulation ticks render at 30 Hz', async () => {
        const { fillBag, spawnPiece } = await vi.importActual('../../src/core/game.js');
        const {
            mode, players, update, render,
        } = playMatch();
        players.forEach((player, index) => {
            player.score = index ? 980 : 960;
            player.randomGenerator = () => 0.25;
            fillBag(player.nextPieces, player.randomGenerator);
            spawnPiece(player);
            enqueueInputEdge(player.playerInput, {
                tick: index ? 7 : 3, subframe: 0, action: 'hardDrop', phase: 'down',
            });
        });
        for (let tick = 1; tick <= 20; tick++) {
            update(1000 + tick * (1000 / 60), 1000 / 60);
            if (tick % 2 === 1) render();
        }
        expect(players.map((player) => player.score)).toEqual([1008, 980]);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('player1');
        stopLocalMultiplayerModeLoop(mode);
    });

    it.each(['points', 'lines'])('stops a catch-up at the tick reaching %s', async (endCondition) => {
        const { mode, players, update } = playMatch({ endCondition });
        const turns = [0, 0];
        mode.botManager = {
            isBotPlayer: () => true,
            advanceFixedInput(index) {
                turns[index] += 1;
                if (turns[index] === 2 + index) {
                    players[index].score = 1000 + index;
                    players[index].lines = 1 + index;
                }
            },
        };
        update(1084, 84);
        expect(turns).toEqual([2, 2]);
        expect(mode.multiplayerState.isPaused).toBe(true);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('player1');
        stopLocalMultiplayerModeLoop(mode);
    });

    it('counts simultaneous points from both teams before deciding a tie', async () => {
        const { mode, players, update } = playMatch({ playerTeams: [0, 1, 0, 1] });
        mode.botManager = {
            isBotPlayer: () => true,
            advanceFixedInput(index) { players[index].score += 500; },
        };
        update(1017, 17);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('draw');
        stopLocalMultiplayerModeLoop(mode);
    });

    it.each(['points', 'time'])('holds the %s winner between legacy HUD refreshes', async (endCondition) => {
        const { mode, players, frame } = playMatch({ fixed: false, endCondition });
        mode.matchStartTime -= 59925;
        players[0].score = 1000;
        vi.advanceTimersByTime(100);
        frame(100);
        expect(mode.multiplayerState.isPaused).toBe(true);
        players[1].score = 1200;
        frame(134);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(mode._showMatchEnd).toHaveBeenCalledExactlyOnceWith('player1');
        stopLocalMultiplayerModeLoop(mode);
    });

    it('drops the pending result when the round retires', async () => {
        const { mode, players, update } = playMatch();
        players[1].score = 1000;
        update(1017, 17);
        expect(mode.multiplayerState.isPaused).toBe(true);
        stopLocalMultiplayerModeLoop(mode);
        mode.multiplayerState.reset();
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(mode._showMatchEnd).not.toHaveBeenCalled();
    });
});

describe('the legacy loop advances each player\'s sim clock (the lock bonus)', () => {
    it('counts frame time for living, unpaused players only', () => {
        const frames = [];
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => { frames.push(callback); return frames.length; }));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        vi.stubGlobal('window', {});
        const mode = matchMode(3, { endCondition: 'frags', endConditionValue: 7 });
        mode.deps = { soundManager: { sfxPlayer: { playDrop: vi.fn() } } };
        mode._updateMultiplayerStats = vi.fn();
        mode._syncBoardScenes = vi.fn();
        mode.multiplayerState.players.forEach((player) => { player.currentPiece = null; });
        mode.multiplayerState.players[1].isAlive = false;
        mode.multiplayerState.playerPaused[2] = true;
        mode.multiplayerState.lastTime = 1000;

        startLocalMultiplayerModeLoop(mode);
        frames.at(-1)(1016);
        frames.at(-1)(1048);

        expect(mode.multiplayerState.players.map((player) => player.simTimeMs)).toEqual([48, 0, 0]);
    });
});

describe('the results card', () => {
    it.each([
        [false, false], [false, true], [true, false],
    ])('freezes the scores on the winning step (fixed %s, cascadeV2 %s)', async (fixed, cascadeV2) => {
        const { hardDrop, spawnPiece } = await vi.importActual('../../src/core/game.js');
        const { mode, players } = playMatch({ fixed });
        mode.boardScenes = [];
        mode.isActive = true;
        mode._startGeneration = 1;
        mode._showMatchEnd = LocalMultiplayerMode.prototype._showMatchEnd;
        mode._playVictoryBeat = vi.fn(() => Promise.resolve(true));
        window.location.search = cascadeV2 ? '?cascadeV2=1' : '';

        // Player 2 has scored the line, but the well has yet to settle for its clean bonus.
        moduleMocks.spawnPiece.mockImplementationOnce(spawnPiece);
        prepareSingleLineClear(players[1]);
        const effect = vi.fn();
        hardDrop(players[1], null, {
            draw: effect, onPerfectClear: effect, onGarbageReady: effect, spawnPiece: effect,
        });
        const pending = players[1].latestPhysicsPromise;
        expect(players[1].isProcessingPhysics).toBe(true);
        effect.mockClear();
        players[0].score = 950;
        players[0].nextPieces = ['O'];
        spawnPiece(players[0]);
        hardDrop(players[0], null, {});
        const scores = players.map((player) => player.score);
        expect(scores).toEqual([1000, 325]);
        mode.matchStartTime = mode._wallNow() - 15000;
        mode._checkMatchEndMidRound();
        await vi.runAllTimersAsync();

        await pending;
        const result = moduleMocks.showLocalMatchEnd.mock.calls[0][0];
        expect(result.title).toBe('Player 1 wins');
        expect(effect).not.toHaveBeenCalled();
        expect(result.players.map((player) => player.score)).toEqual(scores);
        expect(players.map((player) => player.score)).toEqual(scores);
        if (!fixed) expect(mode.lastMatchResultClock.matchMs).toBe(15000);
    });

    it.each([false, true])('quitting during a clear stops further effects (fixed %s)', async (fixed) => {
        const { hardDrop, spawnPiece } = await vi.importActual('../../src/core/game.js');
        const { mode, players } = playMatch({ fixed });
        const [player] = players;
        moduleMocks.spawnPiece.mockImplementationOnce(spawnPiece);
        prepareSingleLineClear(player);
        const effect = vi.fn();
        hardDrop(player, null, { draw: effect, onPerfectClear: effect, onGarbageReady: effect });
        expect(player.isProcessingPhysics).toBe(true);
        expect(player.score).toBe(325);
        effect.mockClear();

        const stopping = mode.onStop();
        await vi.runAllTimersAsync();
        await stopping;
        expect(player.isProcessingPhysics).toBe(false);
        expect(player.score).toBe(325);
        expect(effect).not.toHaveBeenCalled();
    });

    function createBotMatch() {
        vi.stubGlobal('window', { location: { search: '?fixedTick=0' } });
        vi.stubGlobal('document', { getElementById: () => null });
        const mode = new LocalMultiplayerMode({
            modalManager: { hideAll: vi.fn() },
            soundManager: { sfxPlayer: {} },
        });
        mode.isActive = true;
        mode.configuredForStart = true;
        mode.matchConfig = { numPlayers: 2, playerSlots: [{ kind: 'human' }, { kind: 'bot' }] };
        mode.boardScenes = [{ setPresentationPaused: vi.fn() }, { setPresentationPaused: vi.fn() }];
        for (const name of [
            '_activatePhaserMultiplayerUI', '_hideMultiplayerBoardsForCountdown',
            '_setupInputWrappers', '_startGameLoop', '_syncBoardScenes', '_updateMultiplayerStats',
        ]) mode[name] = vi.fn();
        return mode;
    }

    it('unfreezes both boards on Play Again after a pause during the final result', async () => {
        vi.useFakeTimers();
        const mode = createBotMatch();
        await mode.onStart({ seed: 1 });
        const ending = mode._endMatchMidRound('draw');
        mode.onPause();
        mode.boardScenes.forEach((scene) => expect(scene.setPresentationPaused).toHaveBeenLastCalledWith(true));
        await vi.runAllTimersAsync();
        await ending;

        await moduleMocks.showLocalMatchEnd.mock.calls[0][0].onPlayAgain();
        expect(mode._startGameLoop).toHaveBeenCalledTimes(2);
        expect(mode.multiplayerState.isPaused).toBe(false);
        mode.boardScenes.forEach((scene) => expect(scene.setPresentationPaused).toHaveBeenLastCalledWith(false));
        await mode.onStop();
    });

    it('returns to setup when Play Again cannot start a second loop', async () => {
        const mode = createBotMatch();
        mode.configModal = { show: vi.fn(), showError: vi.fn() };
        mode._removeInputWrappers = vi.fn();
        await mode.onStart({ seed: 1 });
        await mode._showMatchEnd('draw');
        mode._startGameLoop.mockImplementationOnce(() => { throw new Error('rematch failed'); });
        const start = vi.spyOn(mode, 'onStart');
        const rematch = moduleMocks.showLocalMatchEnd.mock.calls[0][0].onPlayAgain();
        await expect(start.mock.results[0].value).rejects.toThrow('rematch failed');
        await rematch;
        expect(mode._startGameLoop).toHaveBeenCalledTimes(2);

        expect(mode.isRunning).toBe(false);
        expect(mode.configuredForStart).toBe(false);
        expect(mode.botManager).toBeNull();
        expect(mode._removeInputWrappers).toHaveBeenCalledOnce();
        expect(mode.configModal.show).toHaveBeenCalledOnce();
        expect(mode.configModal.showError).toHaveBeenCalledWith('The match could not start. rematch failed');
    });

    it('can start a new bot match while the last result drains a board', async () => {
        vi.useFakeTimers();
        const { hardDrop, spawnPiece } = await vi.importActual('../../src/core/game.js');
        const mode = createBotMatch();
        await mode.onStart({ seed: 1 });
        const first = mode.multiplayerState.players[0];
        moduleMocks.spawnPiece.mockImplementationOnce(spawnPiece);
        prepareSingleLineClear(first);
        const effect = vi.fn();
        hardDrop(first, null, { draw: effect, onPerfectClear: effect, onGarbageReady: effect });
        effect.mockClear();
        const settled = vi.fn();
        const result = mode._showMatchEnd('draw').then(settled);
        await mode.onStart({ seed: 2 });
        expect(settled).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
        await result;

        expect(effect).not.toHaveBeenCalled();
        expect(mode.isRunning).toBe(true);
        expect(mode._isBotPlayer(1)).toBe(true);
        expect(mode.botManager.multiplayerState).toBe(mode.multiplayerState);
        expect(mode.lastMatchResultClock).toBeNull();
        expect(moduleMocks.showLocalMatchEnd).not.toHaveBeenCalled();
        await mode.onStop();
    });

    it('adds only recorded piece and clear counts without mutating earlier rounds', async () => {
        const mode = matchMode(2, { endCondition: 'lines', endConditionValue: 4 });
        const previous = { pieceCounts: { T: 2, L: 3 }, lineClearCounts: { 1: 1 } };
        mode.matchStats.player1 = previous;
        const player = mode.multiplayerState.players[0];
        player.pieceCounts = Object.assign(Object.create({ S: 99 }), { T: 3, O: 1 });
        player.lineClearCounts = Object.assign(Object.create({ 4: 99 }), { 1: 1, 2: 1 });
        mode._showMatchEnd = LocalMultiplayerMode.prototype._showMatchEnd;
        mode._playVictoryBeat = vi.fn(() => Promise.resolve(true));
        mode.onStop = vi.fn(() => Promise.resolve());
        mode._getPlayerColorScheme = vi.fn(() => ({ primary: '#fff' }));
        mode._startGeneration = 1;

        await mode._showMatchEnd('player1');

        const { players } = moduleMocks.showLocalMatchEnd.mock.calls[0][0];
        expect(players[0].pieces).toEqual({ T: 5, L: 3, O: 1 });
        expect(players[0].clears).toEqual({ 1: 2, 2: 1 });
        expect(previous).toEqual({ pieceCounts: { T: 2, L: 3 }, lineClearCounts: { 1: 1 } });
    });

    it('shows the frags of the whole match', async () => {
        const mode = matchMode(2, { endCondition: 'frags', endConditionValue: 3 });
        mode.matchStats.player1 = { frags: 2, score: 0, lines: 0 };
        mode.multiplayerState.frags[0] = 1;
        mode._showMatchEnd = LocalMultiplayerMode.prototype._showMatchEnd;
        mode._playVictoryBeat = vi.fn(() => Promise.resolve(true));
        mode.onStop = vi.fn(() => Promise.resolve());
        mode._getPlayerColorScheme = vi.fn(() => ({ primary: '#fff' }));
        mode._startGeneration = 1;

        await mode._showMatchEnd('player1');

        const { players } = moduleMocks.showLocalMatchEnd.mock.calls[0][0];
        expect(players[0].frags).toBe(3);
    });
});

describe('local-match-rules.js', () => {
    it('judges each rule by its own measure and leaves round-win rules alone', async () => {
        const { resolveLocalMatchEnd } = await import('../../src/core/game-modes/local-match-rules.js');
        const standings = [
            {
                result: 'player1', frags: 2, score: 4000, lines: 10,
            },
            {
                result: 'player2', frags: 1, score: 5200, lines: 12,
            },
        ];
        expect(resolveLocalMatchEnd({ endCondition: 'frags', endConditionValue: 2 }, standings, 0)).toBe('player1');
        expect(resolveLocalMatchEnd({ endCondition: 'points', endConditionValue: 5 }, standings, 0)).toBe('player2');
        expect(resolveLocalMatchEnd({ endCondition: 'lines', endConditionValue: 13 }, standings, 0)).toBeNull();
        expect(resolveLocalMatchEnd({ endCondition: 'time', endConditionValue: 2 }, standings, 119999)).toBeNull();
        expect(resolveLocalMatchEnd({ endCondition: 'time', endConditionValue: 2 }, standings, 120000)).toBe('player2');
        expect(resolveLocalMatchEnd({ endCondition: 'never', endConditionValue: 1 }, standings, 1e9)).toBeNull();
        expect(resolveLocalMatchEnd({ endCondition: 'frags', endConditionValue: 1 }, [], 0)).toBeNull();
    });

    it('moves a clock on only by the part of a pause after it started', async () => {
        const { resumeClock } = await import('../../src/core/game-modes/local-match-rules.js');
        expect(resumeClock(1000, 500, 5000)).toBe(1500);
        expect(resumeClock(4800, 500, 5000)).toBe(5000);
        expect(resumeClock(6000, 500, 5000)).toBe(6000);
    });
});
