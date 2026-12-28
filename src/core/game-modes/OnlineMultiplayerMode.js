import { BaseGameMode } from './BaseGameMode.js';
import { BoardJuice } from '../../rendering/phaser/board-juice.js';
import {
    createOnlineBoard, disposeOnlineBoard, prepareOnlineRenderer, releaseOnlineRenderer, showSpectatorBoard,
} from '../../rendering/phaser/online-match-board.js';
import { ComboTracker, noteLockForCombo, announceCombo } from '../combo-tracker.js';
import { GAME_MODES } from '../constants.js';
import { SteamNetworking } from '../steam/steam-networking.js';
import steamService from '../steam/steam-service.js';
import { FFAGameStateP2P } from '../multiplayer/ffa-p2p-game-state.js';
import { readMatchLevelRule } from '../multiplayer/match-level-rule.js';
import { readVersusGameType } from '../multiplayer/versus-rules.js';
import { readVersusAttackStyle } from '../multiplayer/versus-attack-style.js';
import {
    clearDeathState, enterDeadSpectate, exitDeadSpectate, hideDropInWaitingBanner, reconcileDeathOverlay,
    showDeathAnimation, showDropInWaitingBanner,
} from '../../ui/online-knockout-screens.js';
import { returnFfaToLobby } from '../multiplayer/ffa-round-policy.js';
import { resultBoardFrame } from '../multiplayer/ffa/result-boards.js';
import { predatesRespawn } from '../multiplayer/ffa/respawn.js';
import { readMinAttackLines } from '../garbage.js';
import {
    LOBBY_TYPE_KEY, chatLobbyType, createdLobbyType, joinedLobbyType, lobbyOffersJoinToFriends,
} from '../multiplayer/lobby-type.js';
import { LobbyBrowser } from '../../ui/lobby-browser.js';
import { LobbyWaitingRoom } from '../../ui/lobby-waiting-room.js';
import { MatchConfigModal } from '../../ui/match-config-modal.js';
import { MatchResultsModal } from '../../ui/match-results-modal.js';
import { emitMultiplayerEvent, onMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../events/multiplayer-events.js';
import {
    emitLineClear, emitCombo, emitPieceLock, emitPerfectClear, emitHardDrop,
} from '../../events/gameplay-events.js';
import { OpponentWatchManager, wireSpectatorSpotlight } from '../../ui/opponent-watch-manager.js';
import { OnlineScoreboard } from '../../ui/online-scoreboard.js';
import { OnlineKillFeed } from '../../ui/online-kill-feed.js';
import { OnlineChat } from '../../ui/online-chat.js';
import { rememberChatMessage } from '../multiplayer/chat-history.js';
import { cancelLobbyEntry, openLobby } from '../multiplayer/lobby-entry.js';
import { setChatLobbyType } from '../../ui/chat-moderation.js';
import { ensureOnlinePlayNotice, hasSeenOnlinePlayNotice } from '../../ui/online-play-notice.js';
import { menuCoversGame } from '../../ui/sheet-input.js';
import { MultiplayerScoreboardOverlay } from '../../ui/multiplayer-scoreboard-overlay.js';
import { NEXT_QUEUE_SLOTS, updateNextQueue } from '../../ui/next-queue-ui.js';
import { OnlineVersusHud, VICTORY_BEAT_MS } from '../../ui/online-versus-hud.js';
import { announceNewHost, handleOnlineSessionExit, KNOWN_EXIT_REASONS } from '../../ui/online-session-exit.js';
import { settleMatchResult } from './online-departure-win.js';
import { createOnlineInputHooks } from './online-input-hooks.js';
import { recordOnlineMatchStats } from './online-steam-stats.js';
import { MessageTypes } from '../network/message-types.js';
import { SnapshotInterpolator } from '../network/snapshot-interpolation.js';
import { pingTimestampMs, sessionTimeMs } from '../network/session-time.js';
// Central registry reader (src/core/flags.js, Phase 0.6) — replaces the former
// local readOnlineNetFlag clone; identical URL → localStorage → default semantics.
import { readFlag as readOnlineNetFlag } from '../flags.js';
import { sanitizeCssColor } from '../../utils/dom-safety.js';
import {
    configureOnlineFixedInput,
    installOnlineFixedGamepadAdapter,
    installOnlineFixedKeyboardAdapter,
    latchOnlineFixedInputHandling,
    removeOnlineFixedGamepadAdapter,
    removeOnlineFixedKeyboardAdapter,
} from '../multiplayer/online-fixed-input.js';

// The reliable player list holds a disconnected seat through a blip.
// Board snapshots and render samples can omit presence or predate a return.
function opponentDisconnected(roster, player) {
    const seat = roster?.get?.(player.steamId ?? player.id);
    return (seat?.isDisconnected ?? player.isDisconnected) === true;
}

function createOpponentSlot() {
    return {
        id: null,
        steamId: null,
        name: null,
        color: null,
        isAlive: true,
        isDisconnected: false,
        frags: 0,
        garbageQueue: null,
        garbagePending: 0,
        grid: null,
        currentPiece: null,
        nextPieces: null,
    };
}

/**
 * OnlineMultiplayerMode - Online FFA multiplayer mode with lobby system
 *
 * Manages the complete online multiplayer flow:
 * 1. Initialize Steam networking
 * 2. Show lobby browser to browse/create/join lobbies
 * 3. Show waiting room for players to ready up
 * 4. Start the FFA match when all players are ready
 * 5. Handle match completion and return to lobby
 */
export class OnlineMultiplayerMode extends BaseGameMode {
    constructor(dependencies) {
        super(dependencies);

        // Networking
        this.steamNetworking = null;
        this.ffaGameState = null;

        // UI Components
        this.lobbyBrowser = null;
        this.lobbyWaitingRoom = null;
        this.matchConfigModal = null;
        this.matchResultsModal = null;

        // State
        this.currentLobbyId = null;
        this.lobbyType = null; // who can join the match we are in (multiplayer/lobby-type.js)
        this.isInMatch = false;

        // Game rendering
        this.mainPhaserGame = null;
        this.mainBoardScene = null;
        this.opponentWatchManager = null;
        this.scoreboard = null;
        this.scoreboardOverlay = null;
        this.killFeed = null;
        this.chat = null;
        this.gameLoopId = null;
        this.lastSyncTime = 0;
        this.matchPreparingUnsub = null;
        this.matchStartedUnsub = null;
        this.matchResultsUnsub = null;
        this.renderFrameUnsub = null;
        this.playerListRichPresenceUnsub = null;
        this._kickedUnsub = null; this._joinRejectedUnsub = null; this._handledSessionExit = null;
        this._matchStage = null;
        this._uiSetupComplete = false;
        this.networkHandlersRegistered = false;
        this.lastPlayerSignature = '';
        this.originalInputs = {};
        this._fixedTickKeyboardAdapter = null;
        this._fixedTickGamepadAdapter = null;
        this.playerColors = new Map();
        this.garbageFlashTimers = {};
        this.scoreboardToggleHandler = null;
        this.networkStats = null;
        this.snapshotStats = null;
        this.roundNumber = 1;
        // Spectator / spectate-after-death UI state (B5).
        this.isSpectator = false;
        this._deathShown = false;
        this._deadSpectating = false;
        this._preDeathMaxVisible = null;
        // The stage's chrome: layout, plate, match bar, round banner, victory crest.
        this.hud = null;
        this._victoryBeatTimer = null;

        // Cleanup handlers
        this.cleanupHandlers = [];

        // Snapshot Interpolation. The default path preserves the verified 90ms delay.
        // adaptiveInterp=1 maps snapshots onto the host sim timeline and raises only
        // cosmetic opponent-view delay, smoothing jitter without changing authority.
        this._adaptiveInterpEnabled = readOnlineNetFlag('adaptiveInterp', false);
        this.snapshotInterpolator = new SnapshotInterpolator({
            interpolationDelay: this._adaptiveInterpEnabled ? 120 : 90,
            adaptive: this._adaptiveInterpEnabled,
            minInterpolationDelay: this._adaptiveInterpEnabled ? 100 : 90,
            maxInterpolationDelay: 180,
            simTickMs: 1000 / 60,
            snapshotIntervalMs: 1000 / 30,
            maxBufferSize: this._adaptiveInterpEnabled ? 24 : 10,
        });

        // === PERFORMANCE OPTIMIZATIONS ===
        // RAF throttling for RENDER_FRAME events (batch multiple events per frame)
        this._renderFrameScheduled = false;
        this._pendingRenderDetail = null;
        this._renderFrameId = null;
        // Pre-allocated opponent slots (reused every frame, saves ~300 allocations/sec).
        // Sized 8 (the max roster): a PLAYER sees ≤7 opponents (one of 8 is local), but a
        // SPECTATOR has no local board and watches the FULL roster of up to 8 — so the
        // _processRenderFrame opponent loop must be able to feed all 8 boards a fresh piece.
        this._opponentSlots = Array.from({ length: 8 }, createOpponentSlot);
        this._activeOpponents = [];
        this._localPreview = null;

        // SPECTATOR render driver: a watch-only spectator never joins ffaGameState.players
        // and never runs the unified game loop, so it never emits RENDER_FRAME and
        // _processRenderFrame (the only path that feeds a live/interpolated currentPiece into
        // the watch boards) never runs — leaving the opponents' falling pieces frozen. This
        // RAF loop reproduces that path for a spectator, driven by the snapshot stream it
        // already receives. Null unless the local client is a spectator and a match is live.
        this._spectatorRenderId = null;
        this._latestSnapshotPlayers = null;
    }

    getModeId() {
        return GAME_MODES.ONLINE_MULTIPLAYER;
    }

    // Board setup and the countdown own this session before inputs go live.
    get hasActiveMatch() {
        return this.isInMatch || !!this._matchStage || this.ffaGameState?._matchStarting === true;
    }

    getDisplayName() {
        return 'Online Multiplayer (FFA)';
    }

    /** Prepare online UI while this activation still owns the mode. */
    async onActivate() {
        const activation = {};
        this._onlineActivation = activation;
        await super.onActivate();
        if (this._onlineActivation !== activation || !this.isActive) return;
        // Hide both single player and local multiplayer containers
        const singlePlayerContainer = document.getElementById('single-player-container');
        if (singlePlayerContainer) {
            singlePlayerContainer.style.display = 'none';
        }

        // Hide single player stats bar
        const statsBar = document.querySelector('.single-player-stats-bar');
        if (statsBar) {
            statsBar.style.display = 'none';
        }

        const multiplayerContainer = document.getElementById('multiplayer-container');
        if (multiplayerContainer) {
            multiplayerContainer.style.display = 'none';
        }

        try {
            await this.initializeSteamNetworking();
            if (this._onlineActivation !== activation || !this.isActive) return;
            // SB-02: re-arm the P2P poll on re-entry (instance is cached; deactivate stops it).
            this.steamNetworking.startP2PPolling();

            // Always create fresh lobby UI components
            if (this.lobbyBrowser) {
                this.lobbyBrowser.destroy();
            }
            if (this.matchConfigModal) {
                this.matchConfigModal.destroy();
            }

            // Initialize lobby UI components
            this.initializeLobbyUI();
            this._ensureMatchResultsModal();

            // First time here: what an online match shares, read before one can be joined.
            // Backing out returns to the menu. A test lobby without Steam connects to nobody.
            const understood = this.steamNetworking.mockMode === true || await ensureOnlinePlayNotice();
            if (this._onlineActivation !== activation || !this.isActive) return;
            if (!understood) {
                await this.handleLobbyBrowserCancelled();
                return;
            }
            await prepareOnlineRenderer(this);
            if (this._onlineActivation !== activation || !this.isActive) return;
            await this.showLobbyBrowser();
        } catch (error) {
            if (this._onlineActivation !== activation || !this.isActive) return;
            releaseOnlineRenderer(this);
            console.error('[OnlineMultiplayer] Failed to activate:', error);
            window.dispatchEvent(new CustomEvent('serenity:toast', {
                detail: { message: `Online play could not start. ${error.message}`, type: 'error' },
            }));
            throw error;
        }
    }

    /** Initialize one shared transport; failed attempts remain retryable. */
    async initializeSteamNetworking() {
        if (this.steamNetworking) return;
        if (!this._steamNetworkingInit) {
            const network = new SteamNetworking();
            this._steamNetworkingInit = (async () => {
                try {
                    if (!await network.init()) throw new Error('Failed to initialize Steam networking');
                    network.stopP2PPolling(); // Only the current activation may re-arm polling.
                    this.steamNetworking = network;
                } catch (error) {
                    network.shutdown();
                    throw error;
                } finally {
                    this._steamNetworkingInit = null;
                }
            })();
        }
        await this._steamNetworkingInit;
    }

    /**
     * Initialize lobby UI components
     */
    initializeLobbyUI() {
        if (!this.steamNetworking) {
            throw new Error('Steam networking must be initialized first');
        }

        // Create lobby browser with cancel callback
        this.lobbyBrowser = new LobbyBrowser(
            this.steamNetworking,
            (lobbyId, options) => this.handleJoinLobby(lobbyId, options),
            () => this.showMatchConfigModal(),
            () => this.handleLobbyBrowserCancelled(),
        );

        // Create match config modal (Back returns to the browser it replaced)
        this.matchConfigModal = new MatchConfigModal(
            (config) => this.handleCreateLobby(config),
            () => this.showLobbyBrowser(),
        );
    }

    /**
     * Initialize match results modal and listeners
     */
    _ensureMatchResultsModal() {
        if (!this.matchResultsModal) {
            this.matchResultsModal = new MatchResultsModal({
                onPlayAgain: () => this._handlePlayAgain(),
                onReturnToLobby: () => this._handleReturnToLobby(),
                onExit: () => this._handleExitToMenu(),
            });
        }

        if (!this.matchResultsUnsub) {
            this.matchResultsUnsub = onMultiplayerEvent(
                MULTIPLAYER_EVENTS.GAME_OVER,
                (detail) => this._handleMatchResults(detail),
            );
            this.cleanupHandlers.push(this.matchResultsUnsub);
            // A host change mid-match was silent: every player is told who hosts now.
            this.cleanupHandlers.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.HOST_MIGRATED, (detail) => {
                this._resetRenderFrames();
                announceNewHost(this, detail);
            }));
        }
    }

    /**
     * Show lobby browser
     */
    async showLobbyBrowser() {
        if (!this.lobbyBrowser) {
            throw new Error('Lobby browser not initialized');
        }
        // The public Steam search is independent of theme startup, Create and direct invites.
        await this.lobbyBrowser.show({ waitForRefresh: false });
    }

    /**
     * Called when lobby browser is cancelled
     */
    async handleLobbyBrowserCancelled() {
        return this._handleExitToMenu();
    }

    /**
     * Handle joining a lobby
     */
    async handleJoinLobby(lobbyId, options = {}) {
        // Nothing is joined (an invite included) before the online notice has been read.
        if (this.steamNetworking?.mockMode !== true && !hasSeenOnlinePlayNotice()) return;
        if (this.currentLobbyId || this.ffaGameState) this._releaseLobby();
        this.lobbyBrowser?.hide();
        this.matchConfigModal?.hide();
        const entry = openLobby(this, () => this.steamNetworking.joinLobby(lobbyId), lobbyId);
        try {
            await entry.ready;
            if (!entry.current()) return;
            const asSpectator = !!options.asSpectator;
            this.isSpectator = asSpectator;
            this._handledSessionExit = null;
            if (!this._kickedUnsub) {
                this._kickedUnsub = onMultiplayerEvent(
                    MULTIPLAYER_EVENTS.KICKED,
                    (detail) => this._handleKicked(detail),
                );
                this.cleanupHandlers.push(this._kickedUnsub);
            }
            if (!this._joinRejectedUnsub) {
                this._joinRejectedUnsub = onMultiplayerEvent(
                    MULTIPLAYER_EVENTS.JOIN_REJECTED,
                    (detail) => this._handleJoinRejected(detail),
                );
                this.cleanupHandlers.push(this._joinRejectedUnsub);
            }

            // Create FFA game state as peer (or spectator — no local board/input).
            this.ffaGameState = new FFAGameStateP2P(
                this.steamNetworking,
                this.steamNetworking.steamId,
                { asSpectator },
            );
            if (!asSpectator) {
                this._configureLocalInputHooks(this.ffaGameState);
            }

            // A host can start the countdown in its first reply. Subscribe before the
            // greeting, even when Steam has not returned the room's name or visibility.
            const game = this.ffaGameState;
            const listed = !this.steamNetworking.mockMode && this.lobbyBrowser?.lists(lobbyId);
            game.lobbyId = lobbyId;
            game.lobbyName = 'FFA Match';
            this.lobbyType = null;
            setChatLobbyType(chatLobbyType(null));
            this.showWaitingRoom();
            game.announceJoin();

            // Late data must not reopen a match, or publish a private replacement's ID.
            let name;
            let declared;
            try {
                [name, declared] = await Promise.all([
                    this.steamNetworking.getLobbyData(lobbyId, 'game_name'),
                    this.steamNetworking.getLobbyData(lobbyId, LOBBY_TYPE_KEY),
                ]);
            } catch (err) {
                if (this.ffaGameState !== game) return;
                console.warn('[OnlineMultiplayer] Failed to fetch lobby details:', err);
            }
            if (!entry.current() || this.ffaGameState !== game || this.currentLobbyId !== lobbyId) return;
            if (name) game.lobbyName = name;
            this.lobbyType = joinedLobbyType({ declared, listed });
            setChatLobbyType(chatLobbyType(this.lobbyType));
            this.lobbyWaitingRoom?.setLobbyType(this.lobbyType);
            if (this.lobbyWaitingRoom?.isVisible) this.lobbyWaitingRoom.updateMatchInfo();
            this._setLobbyRichPresence();
        } catch (error) {
            if (!entry.current()) return;
            console.error('[OnlineMultiplayer] Failed to join lobby:', error);
            this._releaseLobby();
            try {
                if (this.lobbyBrowser) await this.showLobbyBrowser();
            } catch (showErr) {
                console.warn('[OnlineMultiplayer] Failed to restore lobby browser:', showErr.message);
            }
            if (entry.current()) this.lobbyBrowser?.showError(`Could not join that match. ${error.message}`);
        }
    }

    /**
     * Join a lobby via Steam invite (bypasses lobby browser flow)
     */
    async joinLobbyFromInvite(lobbyId) {
        if (!lobbyId) return;
        await this.handleJoinLobby(lobbyId);
    }

    /**
     * Show match configuration modal
     */
    showMatchConfigModal() {
        if (!this.matchConfigModal) {
            console.error('[OnlineMultiplayer] Match config modal not initialized');
            return;
        }

        this.matchConfigModal.show();
    }

    /**
     * Handle creating a new lobby with custom configuration
     */
    async handleCreateLobby(config) {
        if (this.currentLobbyId || this.ffaGameState) this._releaseLobby();
        this._handledSessionExit = null; // an earlier session's exit must not swallow this one's
        const kind = { gameType: readVersusGameType(config), attackStyle: readVersusAttackStyle(config) };
        const entry = openLobby(this, () => this.steamNetworking.createLobby({ ...config, ...kind }));
        try {
            await entry.ready;
            if (!entry.current()) return;
            const lobbyId = this.currentLobbyId;
            this.isSpectator = false;

            // Create FFA game state as host
            this.ffaGameState = new FFAGameStateP2P(
                this.steamNetworking,
                this.steamNetworking.steamId,
            );
            this._configureLocalInputHooks(this.ffaGameState);

            // Set match configuration (the level rule: a fixed start level unless levelling up is on)
            this.ffaGameState.matchConfig = {
                gameType: readVersusGameType(config), // free-for-all unless survivor was chosen
                endCondition: config.endCondition,
                endConditionValue: config.endConditionValue,
                ...readMatchLevelRule(config),
                allowHandicap: true,
                boringRules: config.boringRules || false,
                garbageCancellation: config.garbageCancellation || 'disabled',
                attackStyle: config.attackStyle || 'standard',
                attackRules: config.attackRules || null,
                // Clears smaller than this send no normal rows (garbage.js readMinAttackLines).
                minAttackLines: readMinAttackLines(config.minAttackLines),
                hotPotato: config.hotPotato || false,
                maxPlayers: config.maxPlayers,
            };

            this.lobbyType = createdLobbyType(config.lobbyType);
            setChatLobbyType(chatLobbyType(this.lobbyType));

            // Update game state with lobby info
            if (this.ffaGameState) {
                this.ffaGameState.lobbyId = lobbyId;
                this.ffaGameState.lobbyName = config.gameName || 'FFA Match';
            }

            this._setLobbyRichPresence();

            // Hide the lobby browser (mirrors handleJoinLobby) — without this the HOST's
            // browser stays mounted behind the waiting room and then shows THROUGH over the
            // match once the waiting room hides ("host sees menus; joiner doesn't").
            if (this.lobbyBrowser) {
                this.lobbyBrowser.hide();
            }

            // Show waiting room
            this.showWaitingRoom();
        } catch (error) {
            if (!entry.current()) return;
            this._releaseLobby();
            console.error('[OnlineMultiplayer] Failed to create lobby:', error);
            throw error; // the create sheet stays open and shows the reason inline
        }
    }

    /**
     * Show waiting room
     */
    showWaitingRoom() {
        if (!this.ffaGameState) {
            throw new Error('Game state not initialized');
        }

        // A rematch keeps the same room. Drafts and activity belong to that
        // session, even if a different session reuses the same Steam lobby ID.
        if (this.lobbyWaitingRoom?.gameState !== this.ffaGameState) {
            this.lobbyWaitingRoom?.destroy();
            this.lobbyWaitingRoom = new LobbyWaitingRoom(
                this.ffaGameState,
                () => this.handleMatchStart(),
                () => this.handleLeaveLobby(),
            );
        }
        // An invite-only room shows no lobby ID to pass on.
        this.lobbyWaitingRoom.setLobbyType(this.lobbyType);

        // Show waiting room
        this.lobbyWaitingRoom.show();

        // Dispatch Rich Presence update for lobby status
        const playerCount = this.ffaGameState?.players?.size || 1;
        const maxPlayers = this.ffaGameState?.maxPlayers || 8;
        window.dispatchEvent(new CustomEvent('game:lobbyStatus', {
            detail: {
                playerCount,
                maxPlayers,
                lobbyId: this.ffaGameState.lobbyId,
                lobbyName: this.ffaGameState.lobbyName,
            },
        }));

        // Update Steam Rich Presence group size when lobby members change
        if (!this.playerListRichPresenceUnsub) {
            this.playerListRichPresenceUnsub = onMultiplayerEvent(
                MULTIPLAYER_EVENTS.PLAYER_LIST_CHANGED,
                () => this._setLobbyRichPresence(),
            );
            this.cleanupHandlers.push(this.playerListRichPresenceUnsub);
            this.cleanupHandlers.push(steamService.on('steam:reconnected', () => this._setLobbyRichPresence()));
        }

        // Listen for MATCH_PREPARING - set up UI before countdown starts
        if (!this.matchPreparingUnsub) {
            this.matchPreparingUnsub = onMultiplayerEvent(
                MULTIPLAYER_EVENTS.MATCH_PREPARING,
                (event) => {
                    if (!event?.gameState || event.gameState === this.ffaGameState) this._setupMatchUI();
                },
            );
            this.cleanupHandlers.push(this.matchPreparingUnsub);
            this.cleanupHandlers.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.RETURNED_TO_LOBBY, ({ gameState }) => {
                if (gameState === this.ffaGameState) this._returnToLobbyLocal();
            }));
        }

        // Listen for MATCH_STARTED - game actually starts after countdown
        if (!this.matchStartedUnsub) {
            this.matchStartedUnsub = onMultiplayerEvent(
                MULTIPLAYER_EVENTS.MATCH_STARTED,
                (event) => {
                    if (!event?.gameState || event.gameState === this.ffaGameState) this._activateMatch();
                },
            );
            this.cleanupHandlers.push(this.matchStartedUnsub);
        }
    }

    /**
     * Handle leaving lobby
     */
    handleLeaveLobby() {
        cancelLobbyEntry(this);
        this._releaseLobby();
        this.showLobbyBrowser();
    }

    _releaseLobby() {
        this._clearResultsAutoAdvance();
        if (this.matchResultsModal?.isVisible) this.matchResultsModal.hide();
        this.lobbyWaitingRoom?.destroy();
        this.lobbyWaitingRoom = null;
        if (this.currentLobbyId) this.steamNetworking?.leaveLobby();
        this.currentLobbyId = null;
        this._clearLobbyRichPresence();
        this.ffaGameState?.cleanup();
        this.ffaGameState = null;
    }

    /** A countdown or live join owns its board and every continuation of its setup. */
    _setupMatchUI() {
        const previous = this._matchStage;
        const game = this.ffaGameState;
        const round = game?.roundGeneration;
        if (previous && previous.game === game && previous.round === round
            && !this._victoryBeatTimer && !this._ownConnectionCheck) return previous.ready;
        if (previous || this.isInMatch || this._victoryBeatTimer || this._ownConnectionCheck) {
            this._cleanupGameRendering();
            this.isInMatch = false;
        }
        const stage = { game, round };
        this._matchStage = stage;
        stage.ready = this._prepareMatchUI(stage).catch(async (error) => {
            if (this._matchStage !== stage) return false;
            console.error('[OnlineMultiplayer] Unable to prepare the match', error);
            await handleOnlineSessionExit(this, { reason: 'board_unavailable' });
            return false;
        });
        return stage.ready;
    }

    async _prepareMatchUI(stage) {
        this._clearResultsAutoAdvance();
        this._localPreview = null;
        this.matchResultsModal?.hide();

        // Hide waiting room
        if (this.lobbyWaitingRoom) {
            this.lobbyWaitingRoom.hide();
        }

        // Clear any death overlays from previous match
        this._clearDeathState();
        this.roundNumber = 1;
        this._standingsFinal = false;
        // A new match lays its stage out afresh (window, roster, colour, bar, endings).
        this.hud = this.hud || new OnlineVersusHud(document);
        this.hud.reset();
        this.hud.setPlayerName(this.steamNetworking?.playerName
            || this.ffaGameState?.getLocalPlayer?.()?.name || 'You');

        // Hide other containers
        this._hideOtherContainers();

        // Show online multiplayer container
        const container = document.getElementById('online-multiplayer-container');
        if (container) {
            container.style.display = 'grid';
        }

        // Create main board (Phaser) for local player — a SPECTATOR has no board, so show
        // a placeholder in the main-board slot instead of a Phaser game with no gameState.
        if (this.ffaGameState?.isSpectator) {
            this._showSpectatorMainBoardPlaceholder();
        } else {
            await this._createMainBoard(stage);
            if (this._matchStage !== stage) return false;
        }

        // Create opponent watch manager (spectators watch the FULL roster here)
        this._createOpponentBoards();

        // Initialize right panel (scoreboard, kill feed, chat)
        this._initializeRightPanel();

        // Register network handlers for state sync
        this._registerNetworkHandlers();

        // Set up input handlers (but game won't respond until isInMatch = true)
        this._setupInputHandlers();
        this._setupScoreboardOverlayHotkey();

        // A drop-in's match went live during the await on the board: no countdown waits on this.
        this._uiSetupComplete = !this.isInMatch;
        return true;
    }

    /**
     * Activate match - called AFTER countdown completes
     * Enables gameplay inputs and marks match as active
     */
    _activateMatch() {
        console.log('[OnlineMultiplayer] Activating match (countdown complete)...');

        if (this.isInMatch) {
            console.log('[OnlineMultiplayer] Match already active, skipping');
            return;
        }

        // Mark match as active - enables input handling
        this.isInMatch = true;
        this.snapshotInterpolator?.reset?.(); // the last lobby's boards are not this match's
        const fixedClock = this.ffaGameState?.matchConfig?.simulationClock === 'fixed60-v1';
        this.snapshotInterpolator?.setAdaptive?.(this._adaptiveInterpEnabled && fixedClock, 90);
        this._suspendThemeForMatch();
        this._registerNetworkHandlers();
        // A spectator never controls a board, so don't wire the gameplay input globals
        // (window.move/rotate/… would read a non-existent local player). FFAGameStateP2P
        // .sendInput also hard-returns for spectators as the authoritative backstop.
        if (!this.ffaGameState?.isSpectator) {
            this._hookInputs();
        }
        this._setupVisibilityHandler();

        // Reset UI setup flag for next match
        this._uiSetupComplete = false;

        this._matchActiveSince = sessionTimeMs(); // local time in play for online-steam-stats.js
        // Dispatch Rich Presence update for match start
        const playerCount = this.ffaGameState?.players?.size || 1;
        window.dispatchEvent(new CustomEvent('game:matchPosition', {
            detail: { position: 1, playerCount },
        }));

        // Drop-in mid-match: we joined as a dead/waiting roster member, so show the full-
        // roster watch view immediately (reusing the spectate-after-death view). The next
        // round restart revives us (shared seed) and _clearDeathState → _exitDeadSpectate
        // returns us to normal play. In a free-for-all a key brings us in (ffa/respawn.js).
        const localPlayer = this.ffaGameState?.getLocalPlayer?.();
        if (!this.ffaGameState?.isSpectator && localPlayer && localPlayer.isAlive === false) {
            console.log('[OnlineMultiplayer] Joined mid-match as waiting — spectating until next round');
            this._enterDeadSpectate();
        }

        // A watch-only spectator has no game loop to emit RENDER_FRAME, so drive the watch
        // boards from the snapshot stream itself (otherwise the falling pieces freeze). Only
        // a true spectator needs this — a dead/eliminated PLAYER still runs the loop.
        if (this.ffaGameState?.isSpectator) {
            this._startSpectatorRenderLoop();
        }

        console.log('[OnlineMultiplayer] ✅ Match started! Game is now active.');
    }

    /**
     * Legacy method - kept for compatibility
     * @deprecated Use _setupMatchUI() and _activateMatch() instead
     */
    async handleMatchStart() {
        const ready = this._setupMatchUI();
        if (await ready && this._matchStage?.ready === ready) this._activateMatch();
    }

    _handleMatchResults(detail) {
        if (!detail || detail.isGameOver !== true) {
            return;
        }

        // A win because everyone else left is first checked against this computer's own
        // connection (online-departure-win.js); every other result is recorded and shown at once.
        settleMatchResult(this, detail);
    }

    /** A finished match: its stats to the record book, then the victory beat and the results. */
    _recordAndShowResults(detail) {
        recordOnlineMatchStats(this, detail);
        if ((this.matchResultsModal && this.matchResultsModal.isVisible) || this._victoryBeatTimer) {
            return;
        }

        // The match won: the boards hold on the last move, a crest rises over the winner's
        // well, then the results (local versus' victory beat).
        this._showFinalStandings(detail.finalStats);
        this._showVictory(detail);
        this._victoryBeatTimer = setTimeout(() => {
            this._victoryBeatTimer = null;
            this._presentMatchResults(detail);
        }, this.hud?.victoryBeatMs() ?? VICTORY_BEAT_MS);
    }

    /** The crest over the winner's well, and their board's celebration. */
    _showVictory(detail) {
        const winnerId = detail?.winner?.steamId || null;
        if (!winnerId) return;
        const color = this._getPlayerColor(winnerId);
        const isYou = winnerId === this.steamNetworking?.steamId;
        const well = isYou
            ? document.querySelector('#online-player-card .player-board-wrapper')
            : this.opponentWatchManager?.getBoardFrame?.(winnerId);
        this.hud?.showVictory(well || null, {
            name: detail.winnerName || detail.winner?.name, color, isYou,
        });
        if (isYou) this.mainBoardScene?.sharedEffects?.playVictory?.({ color });
        else this.opponentWatchManager?.celebrateOpponent?.(winnerId, color);
    }

    /** After the victory beat: the results over a torn-down match. */
    _presentMatchResults(detail) {
        if (this.matchResultsModal && this.matchResultsModal.isVisible) return;
        this._cleanupGameRendering();
        this.isInMatch = false;

        const AUTO_RETURN_MS = 45000;
        if (this.matchResultsModal) {
            this.matchResultsModal.show(detail, {
                isHost: this.steamNetworking?.isHost,
                localPlayerId: this.steamNetworking?.steamId,
                gameState: this.ffaGameState, // Pass gameState for chat history access
                autoReturnMs: AUTO_RETURN_MS, // all clients show a "returning in N s" countdown
            });
        }

        // A4d host-idle auto-advance: if the HOST never picks Play Again / Return, send
        // everyone back to the lobby after the deadline so an idle/rage-quit host can't
        // freeze the results screen for all players. Auto-RETURN (not auto-rematch) — we
        // don't force unwilling players into another game. Host-authoritative: the host's
        // timer fires _handleReturnToLobby, which broadcasts RETURN_TO_LOBBY so peers follow.
        this._clearResultsAutoAdvance();
        if (this.steamNetworking?.isHost) {
            this._resultsAutoAdvanceTimer = setTimeout(() => {
                this._resultsAutoAdvanceTimer = null;
                console.log('[OnlineMultiplayer] Results auto-advance — host idle, returning everyone to lobby');
                this._handleReturnToLobby();
            }, AUTO_RETURN_MS);
        }
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_RELEASED, { mode: this });
    }

    /** Cancel the results-screen host-idle auto-advance timer (host only sets it). */
    _clearResultsAutoAdvance() {
        if (this._resultsAutoAdvanceTimer) {
            clearTimeout(this._resultsAutoAdvanceTimer);
            this._resultsAutoAdvanceTimer = null;
        }
    }

    /** Create the network-stats object if missing (it's nulled on match cleanup). */
    _ensureNetworkStats() {
        if (!this.networkStats) {
            this.networkStats = {
                rttMs: this.steamNetworking?.isHost ? 0 : null,
                lossPct: 0,
                snapshotRate: null,
                route: this.steamNetworking?.mockMode ? 'Mock' : 'Steam',
            };
        }
        return this.networkStats;
    }

    /**
     * Play again (host only)
     */
    _handlePlayAgain() {
        if (!this.ffaGameState || !this.steamNetworking?.isHost) {
            return;
        }

        this._clearResultsAutoAdvance(); // host chose rematch — cancel the idle timer

        this.matchResultsModal?.hide();

        this.ffaGameState.restartFullGame();
    }

    /**
     * Return to lobby waiting room. When the HOST invokes this (button or auto-advance),
     * it broadcasts RETURN_TO_LOBBY so peers leave the results screen too — otherwise a
     * host returning to the lobby would strand peers on their results modal forever.
     */
    _handleReturnToLobby() {
        this._clearResultsAutoAdvance();
        if (this.steamNetworking?.isHost) {
            this.steamNetworking.broadcastToAll?.(MessageTypes.RETURN_TO_LOBBY, {
                roundGeneration: this.ffaGameState?.roundGeneration,
            });
        }
        this._returnToLobbyLocal();
    }

    /** The local half of returning to the lobby (no broadcast) — also run on a peer that
     * received RETURN_TO_LOBBY from the host. */
    _returnToLobbyLocal() {
        this._clearResultsAutoAdvance();
        this.matchResultsModal?.hide();

        this._cleanupGameRendering();
        this.isInMatch = false;

        if (this.ffaGameState) returnFfaToLobby(this.ffaGameState);

        this.showWaitingRoom();
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_RELEASED, { mode: this });
    }

    /**
     * Exit to main menu
     */
    async _handleExitToMenu() {
        this._clearResultsAutoAdvance();
        this.matchResultsModal?.hide();

        await this.onDeactivate();

        const { introAnimation } = await import('../../ui/intro-animation.js');
        if (this._onlineActivation) return;
        if (introAnimation && this.deps.soundManager) {
            introAnimation.showBackgroundOnly(this.deps.soundManager);
        }

        if (this.deps.modalManager) {
            this.deps.modalManager.show('start');
        }
    }

    _handleKicked(detail = {}) {
        const reason = KNOWN_EXIT_REASONS.includes(detail.reason) ? detail.reason : 'kicked';
        return handleOnlineSessionExit(this, { ...detail, reason });
    }

    _handleJoinRejected(detail = {}) {
        return handleOnlineSessionExit(this, detail);
    }

    /**
     * Hide other game containers
     */
    _hideOtherContainers() {
        const containers = [
            'single-player-container',
            'multiplayer-container',
            'odyssey-container',
        ];
        containers.forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        // Also hide stats bars
        const statsBar = document.querySelector('.single-player-stats-bar');
        if (statsBar) statsBar.style.display = 'none';
    }

    _showSpectatorMainBoardPlaceholder() {
        showSpectatorBoard(this);
    }

    _createMainBoard(stage) {
        return createOnlineBoard(this, stage);
    }

    /**
     * Create opponent watch manager for mini-boards
     */
    _createOpponentBoards() {
        const watchGrid = document.getElementById('watch-grid');
        if (!watchGrid) {
            console.warn('[OnlineMultiplayer] Watch grid not found');
            return;
        }

        this.opponentWatchManager = new OpponentWatchManager(watchGrid);
        this.opponentWatchManager.setLocalPlayer(this.steamNetworking.steamId);
        this.opponentWatchManager.setFreeForAll(this._isFreeForAll()); // a waiting player's tile says when they play
        // A spectator has no board of its own, so show the WHOLE roster (not just 4
        // opponents-besides-me). Its localPlayerId isn't in the roster, so setPlayers'
        // local-filter is a no-op. setMaxVisible also widens the CSS grid (full-roster
        // class) so >4 boards aren't clipped off-screen.
        if (this.ffaGameState?.isSpectator) {
            this.opponentWatchManager.setMaxVisible(8);
            // Main-board spotlight DOM wiring (canvas frame, name/frags header,
            // card tint) lives with the watch manager — see wireSpectatorSpotlight.
            wireSpectatorSpotlight(this.opponentWatchManager, {
                getPlayerColor: (id) => this._getPlayerColor(id),
            });
        }

        // Set initial players from game state
        if (this.ffaGameState && this.ffaGameState.players) {
            const rawPlayers = Array.from(this.ffaGameState.players.values());
            this._syncPlayerColors(rawPlayers);
            const players = rawPlayers.map((p) => ({
                id: p.steamId,
                name: p.name,
                isAlive: p.isAlive !== false,
                frags: p.frags || 0,
                grid: p.gameState?.boardGrid || p.gameState?.grid,
                currentPiece: p.gameState?.currentPiece,
            }));
            this.opponentWatchManager.setPlayers(players);
        }

        // Auto-watch button handler
        const autoWatchBtn = document.getElementById('auto-watch-btn');
        if (autoWatchBtn) {
            autoWatchBtn.onclick = () => this.opponentWatchManager.toggleAutoWatch();
        }

        console.log('[OnlineMultiplayer] Opponent watch manager created');
    }

    /**
     * Initialize right panel components
     */
    _initializeRightPanel() {
        // Scoreboard
        const scoreboardContainer = document.getElementById('online-scoreboard');
        if (scoreboardContainer) {
            this.scoreboard = new OnlineScoreboard(scoreboardContainer);
            this.scoreboard.setLocalPlayer(this.steamNetworking.steamId);

            if (this.ffaGameState?.matchConfig) {
                this.scoreboard.setGoal(
                    this.ffaGameState.matchConfig.endCondition,
                    this.ffaGameState.matchConfig.endConditionValue,
                );
            }
        }

        if (!this.scoreboardOverlay) {
            this.scoreboardOverlay = new MultiplayerScoreboardOverlay();
            this.scoreboardOverlay.setLocalPlayer(this.steamNetworking.steamId);
            if (this.ffaGameState?.matchConfig) {
                this.scoreboardOverlay.setGoal(
                    this.ffaGameState.matchConfig.endCondition,
                    this.ffaGameState.matchConfig.endConditionValue,
                );
            }
        }

        // Kill feed
        const killFeedContainer = document.getElementById('online-kill-feed');
        if (killFeedContainer) {
            this.killFeed = new OnlineKillFeed(killFeedContainer);
        }

        // Chat
        const chatContainer = document.querySelector('.online-chat');
        if (chatContainer) {
            // What this player is shown (chat on, nobody muted) is ui/chat-moderation.js's.
            const localPlayerId = this.ffaGameState?.localPlayerId;
            const colorOf = (steamId) => this._getPlayerColor(steamId);
            this.chat = new OnlineChat(chatContainer, (text) => this._sendChatMessage(text), {
                localPlayerId, colorOf,
            });
            this.chat.restoreMatch(this.ffaGameState?.chatHistory || []);
        }

        console.log('[OnlineMultiplayer] Right panel initialized');
    }

    /**
     * Register network handlers for state sync
     */
    _registerNetworkHandlers() {
        if (!this.steamNetworking) return;
        // Listeners belong to the room, counters to the current match. Rematches
        // reuse the listeners after _cleanupGameRendering retired both counters.
        this._ensureNetworkStats();
        if (!this.snapshotStats) {
            this.snapshotStats = {
                count: 0,
                drops: 0,
                lastAt: null,
                avgInterval: null,
            };
        }

        if (this.networkHandlersRegistered) return;
        this.renderFrameUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.RENDER_FRAME,
            (detail) => this._handleRenderFrame(detail),
        );
        this.cleanupHandlers.push(this.renderFrameUnsub);

        const fragHandler = (msg) => {
            this.scoreboard?.highlightPlayer?.(msg.data.killer);
        };

        const deathHandler = (msg) => {
            const { player, killer } = msg.data;
            if (player && player === this.steamNetworking?.steamId) {
                // The host already publishes its own top-out. A guest learns of theirs from
                // this reliable death notice; the common listener presents the feed and well.
                emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, {
                    ...msg.data,
                    steamId: player,
                    killerId: killer || null,
                    isSelfKill: !killer || killer === player,
                    isLocal: true,
                });
            } else {
                this._handlePlayerDeath(msg.data);
            }
        };

        const garbageHandler = (msg) => {
            emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_SENT, {
                ...msg.data,
                isLocal: Boolean(msg.data.from && msg.data.from === this.steamNetworking?.steamId),
            });
            if (msg.data.from && msg.data.from === this.steamNetworking?.steamId) {
                this._flashGarbageIndicator('outgoing', 400);
            }
        };

        // Chat as the game state took it: capped, rate-limited, its author bound to the
        // sender (multiplayer/ffa/chat-relay.js). The raw wire message let a peer name
        // itself anyone on the host's screen.
        const chatHandler = (detail) => this.chat?.addMessage(detail);
        const chatUnsub = onMultiplayerEvent(MULTIPLAYER_EVENTS.CHAT_MESSAGE, chatHandler);
        // The hot potato (host echo and GAME_POTATO_UPDATE): its holder and rows on the match bar.
        const potatoUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.HOT_POTATO_UPDATED,
            ({ state } = {}) => this.hud?.updateHotPotato(this._describeHotPotato(state)),
        );

        this.steamNetworking.on(MessageTypes.GAME_PLAYER_FRAG, fragHandler);
        this.steamNetworking.on(MessageTypes.GAME_PLAYER_DIED, deathHandler);
        this.steamNetworking.on(MessageTypes.GAME_GARBAGE_SENT, garbageHandler);

        this.cleanupHandlers.push(() => {
            this.steamNetworking.off(MessageTypes.GAME_PLAYER_FRAG, fragHandler);
            this.steamNetworking.off(MessageTypes.GAME_PLAYER_DIED, deathHandler);
            this.steamNetworking.off(MessageTypes.GAME_GARBAGE_SENT, garbageHandler);
            chatUnsub();
            potatoUnsub();
            this.hud?.updateHotPotato('');
        });

        // The game owns acceptance (round start, download, host epoch). A raw transport
        // listener could paint rejected frames and never saw successful recoveries.
        const snapshotHandler = ({ gameState, state, isResync }) => {
            if (!this.isInMatch || this.steamNetworking?.isHost || !this.snapshotStats
                || gameState !== this.ffaGameState || gameState.lastMatchResults) return;
            const round = gameState.roundGeneration;
            if (Number.isInteger(round) && Number.isInteger(state.roundGeneration)
                && state.roundGeneration !== round) return;
            if (isResync) {
                // A live delta can overtake the transfer on a separate channel.
                const prior = this._snapshotStamp;
                if (prior && prior.hostId === this.steamNetworking.hostSteamId
                    && prior.migrationEpoch === state.migrationEpoch
                    && prior.roundGeneration === round && prior.snapshotSeq >= state.snapshotSeq) return;
                this.snapshotInterpolator.reset();
                this._handleStateUpdate(state);
                return;
            }
            const now = sessionTimeMs();
            const expectedInterval = 1000 / (this.ffaGameState?.STATE_SYNC_RATE || 30);

            if (this.snapshotStats.lastAt != null) {
                const delta = now - this.snapshotStats.lastAt;
                if (delta > expectedInterval * 1.5) {
                    this.snapshotStats.drops += 1;
                }
                this.snapshotStats.avgInterval = this.snapshotStats.avgInterval
                    ? (this.snapshotStats.avgInterval * 0.8 + delta * 0.2)
                    : delta;
            }

            this.snapshotStats.lastAt = now;
            this.snapshotStats.count += 1;

            if (this.snapshotStats.avgInterval) {
                this.networkStats.snapshotRate = 1000 / this.snapshotStats.avgInterval;
            }
            // Not the round trip: a snapshot's age reads two machines' clocks. The pong
            // handler below measures it (audit N13).
            this.networkStats.lossPct = this.snapshotStats.count > 0
                ? (this.snapshotStats.drops / this.snapshotStats.count) * 100
                : 0;

            this._handleStateUpdate(state);
        };

        // The session pulse pings the host each second and the host answers
        // (multiplayer/ffa/presence.js); the round trip lands here.
        const pongHandler = (msg) => {
            if (!this.isInMatch || this.steamNetworking?.isHost || !this.networkStats) return;
            const sentAt = msg?.data?.sentAt;
            const now = pingTimestampMs();
            if (Number.isSafeInteger(sentAt) && sentAt >= 0 && sentAt <= now) this.networkStats.rttMs = now - sentAt;
        };

        this.cleanupHandlers.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.SNAPSHOT_APPLIED, snapshotHandler));
        this.steamNetworking.on(MessageTypes.NET_PONG, pongHandler);

        this.cleanupHandlers.push(() => this.steamNetworking.off(MessageTypes.NET_PONG, pongHandler));

        // Register visual effect handlers for local player actions
        this._registerEffectHandlers();

        this.networkHandlersRegistered = true;
        console.log('[OnlineMultiplayer] Network handlers registered');
    }

    /**
     * Register visual effect handlers for the main player board
     * Effects only trigger for local player's actions
     */
    _registerEffectHandlers() {
        const localSteamId = this.steamNetworking?.steamId;
        // Consecutive-clear bookkeeping for the light's tint only. The combo the board
        // counts out loud is the cascade's depth (the COMBO event), as in every other
        // mode: the chained waves of one piece.
        this._comboTracker = this._comboTracker || new ComboTracker();
        this._comboTracker.reset();

        // Line clear effect handler
        this.lineClearEffectUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.LINE_CLEAR,
            (detail) => {
                // Only trigger effects for local player
                if (detail.steamId !== localSteamId) return;
                if (!this.mainBoardScene) return;

                // Advance the consecutive-clear tint before the flash reads it (no popup:
                // the popup counts cascade waves, from the COMBO event).
                announceCombo(this._comboTracker, this.mainBoardScene, { popupEnabled: false });

                // Emit event for theme integration
                emitLineClear({
                    lineCount: detail.rows?.length || 0,
                    clearedRows: detail.rows || [],
                });

                // Trigger flash effect on cleared rows (lineClearEffects is
                // enforced inside SharedEffects).
                if (this.mainBoardScene.triggerLineClearFlash && detail.rows) {
                    this.mainBoardScene.triggerLineClearFlash(detail.rows);
                }

                // Play sound
                this.deps.soundManager?.sfxPlayer?.playLineClear?.();
            },
        );
        this.cleanupHandlers.push(this.lineClearEffectUnsub);

        // Line clear impact effect handler (camera shake + particles)
        this.lineClearImpactUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.LINE_CLEAR_IMPACT,
            (detail) => {
                if (detail.steamId !== localSteamId) return;
                if (!this.mainBoardScene) return;

                const lineCount = detail.linesCleared || 0;
                const cascadeCount = detail.cascadeCount || 1;

                // Trigger impact effect (camera shake + particles)
                if (this.mainBoardScene.playLineClearImpact) {
                    this.mainBoardScene.playLineClearImpact(lineCount, cascadeCount);
                }

                // Trigger background pulse effect
                if (this.mainBoardScene.triggerBackgroundPulse) {
                    this.mainBoardScene.triggerBackgroundPulse(lineCount);
                }
            },
        );
        this.cleanupHandlers.push(this.lineClearImpactUnsub);

        // Combo effect handler
        this.comboEffectUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.COMBO,
            (detail) => {
                if (detail.steamId !== localSteamId) return;
                if (!this.mainBoardScene) return;

                const comboCount = detail.comboCount || 0;

                // Emit event for theme integration. The payload is cascade DEPTH;
                // themes have keyed off it since launch, so it stays unchanged.
                emitCombo({ comboCount });

                // The wave's count, as in local versus and single player (the popup
                // gates on comboPopupEffect inside SharedEffects).
                this.mainBoardScene.showComboPopup?.(comboCount);
                if (this.mainBoardScene.sharedEffects?.showCascadeWave) {
                    this.mainBoardScene.sharedEffects.showCascadeWave(comboCount);
                }
            },
        );
        this.cleanupHandlers.push(this.comboEffectUnsub);

        // Phase 1+2: OPPONENT clear handler — staged flash (+ combo) on the OPPONENT's
        // mini-board. Separate from LINE_CLEAR above (which the local board owns), so the
        // two never double-fire. The watcher draws on its own overlay canvas; it never
        // touches the opponent grid, so it cannot fight the snapshot interpolator.
        this.opponentClearUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.OPPONENT_CLEAR,
            (detail) => {
                if (!this.opponentWatchManager || detail.steamId === localSteamId) return;
                const lineCount = detail.linesCleared || (detail.rows?.length || 0);
                const cascadeCount = detail.cascadeCount || 1;
                let color = '#ffffff';
                if (lineCount >= 4) color = '#f59e0b';
                else if (lineCount === 3) color = '#fbbf24';
                // The wave's count first, so its light takes the chain's tone.
                if (cascadeCount >= 2) {
                    this.opponentWatchManager.triggerOpponentCombo?.(detail.steamId, cascadeCount, color);
                }
                this.opponentWatchManager.triggerOpponentClear?.(detail.steamId, {
                    rows: detail.rows || [],
                    lineCount,
                    color,
                    cascadeCount,
                    clean: detail.clean === true,
                });
            },
        );
        this.cleanupHandlers.push(this.opponentClearUnsub);

        // Piece lock effect handler
        this.pieceLockEffectUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.PIECE_LOCK,
            (detail) => {
                if (detail.steamId !== localSteamId) {
                    const color = this._getPlayerColor(detail.steamId);
                    this.opponentWatchManager?.triggerOpponentPieceLock?.(detail.steamId, color);
                    return;
                }
                if (!this.mainBoardScene) return;

                const { piece } = detail;

                // Emit event for theme integration
                emitPieceLock({ piece });

                // Ungated bookkeeping: a lock that clears nothing breaks the chain.
                noteLockForCombo(this._comboTracker, this.mainBoardScene);

                // Create piece lock ripple effect (pieceLockRipple is enforced
                // inside SharedEffects).
                if (piece && this.mainBoardScene.createPieceLockRipple) {
                    this.mainBoardScene.createPieceLockRipple(piece);
                }
            },
        );
        this.cleanupHandlers.push(this.pieceLockEffectUnsub);

        // Hard drop effect handler
        this.hardDropEffectUnsub = onMultiplayerEvent(
            'game:hard_drop',
            (detail) => {
                if (detail.steamId !== localSteamId) {
                    const color = this._getPlayerColor(detail.steamId);
                    this.opponentWatchManager?.triggerOpponentHardDrop?.(detail.steamId, detail.dropData, color);
                    return;
                }
                if (!this.mainBoardScene) return;

                const { dropData } = detail;
                emitHardDrop(dropData);

                this.deps.soundManager?.sfxPlayer.playDrop();

                if (dropData && this.mainBoardScene.sharedEffects?.playHardDropEffect) {
                    this.mainBoardScene.sharedEffects.playHardDropEffect(dropData);
                }
            },
        );
        this.cleanupHandlers.push(this.hardDropEffectUnsub);

        // Player topped out / death effect handler
        this.playerToppedOutUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT,
            (detail) => {
                // Record completion in kill feed
                this._handlePlayerDeath(detail);

                if (detail.steamId && detail.steamId !== localSteamId && !detail.isLocal) {
                    this.opponentWatchManager?.setOpponentDeadState?.(detail.steamId, true);
                }
            },
        );
        this.cleanupHandlers.push(this.playerToppedOutUnsub);

        this.garbageInsertedUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.GARBAGE_INSERTED,
            (detail) => {
                if (!detail.isLocal) {
                    const targetId = detail.steamId ?? detail.playerId;
                    if (targetId) {
                        this.opponentWatchManager?.triggerOpponentGarbage?.(targetId, '#f87171');
                    }
                    return;
                }
                this._flashGarbageIndicator('flash', 500);
                // The HUD indicator alone left the playfield silent about the one
                // thing that just shoved the whole stack upward.
                this.mainBoardScene?.sharedEffects?.playGarbageArrival?.(
                    detail.rows ?? detail.lineCount ?? detail.count ?? 1,
                );
            },
        );
        this.cleanupHandlers.push(this.garbageInsertedUnsub);

        this.perfectClearUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.PERFECT_CLEAR,
            (detail) => {
                if (detail.steamId !== localSteamId) {
                    this.opponentWatchManager?.triggerOpponentPerfectClear?.(detail.steamId, detail.depth, '#ffffff');
                    return;
                }

                emitPerfectClear({
                    depth: detail.depth,
                    perfectClearBonus: detail.perfectClearBonus,
                    source: 'online',
                });
                this.deps.soundManager?.sfxPlayer?.playPerfectClear?.();
                this.mainBoardScene?.sharedEffects?.playPerfectClear?.(detail.depth);
            },
        );
        this.cleanupHandlers.push(this.perfectClearUnsub);

        this.garbageCounteredUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.GARBAGE_COUNTERED,
            (detail) => {
                if (!detail.isLocal) return;
                this._flashGarbageIndicator('countered', 600);
                if (typeof detail.remainingGarbage === 'number') {
                    this._updateGarbageMeter(detail.remainingGarbage);
                }
            },
        );
        this.cleanupHandlers.push(this.garbageCounteredUnsub);

        // The host publishes an attack directly; each peer publishes its received copy.
        this.garbageSentLocalUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.GARBAGE_SENT,
            (detail) => {
                if (!this.killFeed) return;
                const targetLabel = detail.targetCount === 1
                    ? '1 player'
                    : `${detail.targetCount || 0} players`;
                this.killFeed.addGarbageSent({
                    sender: detail.fromName,
                    senderId: detail.from,
                    attacksSent: detail.attacksSent,
                    target: targetLabel,
                    lines: detail.totalLines || 0,
                    senderColor: this._getPlayerColor(detail.from),
                });
            },
        );
        this.cleanupHandlers.push(this.garbageSentLocalUnsub);

        // Round restart - clear death overlay and reset board state
        this.roundRestartUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.ROUND_RESTART,
            () => {
                console.log('[OnlineMultiplayer] Round restarting - clearing death state');
                this._resetRenderFrames();
                this._clearDeathState();
                this.opponentWatchManager?.clearOpponentEffectStates?.();
                this._standingsFinal = false;
                // Watchers have no game loop to replace the last painted stack while
                // waiting for the new round's first live packet. The roster just reset.
                const game = this.ffaGameState;
                if (this.isInMatch && game?.isSpectator && game.gamePhase === 'waiting') {
                    this._processRenderFrame({ players: [...game.players.values()] });
                }
                this.roundNumber += 1;
                // Battle Log is transactional/append-only across the WHOLE match: keep
                // prior rounds' rows (host AND peers see the full history) and just drop in
                // a divider so the new round is visually delimited instead of wiping the log.
                this.killFeed?.addRoundMarker(this.roundNumber);
                this.hud?.announceRoundStart(this.roundNumber, this.ffaGameState?.matchConfig);
            },
        );
        this.cleanupHandlers.push(this.roundRestartUnsub);

        // The round is over (host and peers alike): who took it, for the host's beat.
        this.roundOverUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.ROUND_OVER,
            (detail) => this._onRoundOver(detail),
        );
        this.cleanupHandlers.push(this.roundOverUnsub);

        // Free-for-all: a player is back in play (ffa/respawn.js). Yours: the Out card goes
        // and the board is yours again. An opponent's: their tile comes back, from the fresh
        // board rather than frames of the old one still in the interpolator.
        this.playerRespawnedUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.PLAYER_RESPAWNED,
            (detail) => {
                if (!detail?.steamId) return;
                if (detail.steamId === localSteamId) {
                    this._clearDeathState();
                    return;
                }
                this.snapshotInterpolator?.reset?.(detail.steamId);
                this.opponentWatchManager?.reviveOpponent?.(detail.steamId);
            },
        );
        this.cleanupHandlers.push(this.playerRespawnedUnsub);

        console.log('[OnlineMultiplayer] Visual effect handlers registered');
    }

    get _holdingFinalBoards() {
        return this._standingsFinal && !!this.ffaGameState?.lastMatchResults;
    }

    // Both the snapshot and render paths can refresh the same standings.
    // Keep them on one 4 Hz schedule, including when a clock starts at zero.
    _takeStandingsUpdate(now) {
        if (this._standingsFinal || now - (this._lastScoreboardUpdate ?? -Infinity) <= 250) return false;
        this._lastScoreboardUpdate = now;
        return true;
    }

    /**
     * Handle state update from host
     */
    _handleStateUpdate(state) {
        if (this._holdingFinalBoards || !state || !state.players) return;
        const receivedAt = sessionTimeMs();

        // A frame built before a player's free-for-all respawn still shows them out; the game
        // state skips it for them (ffa/respawn.js), and so do the boards drawn from it here.
        const roster = this.ffaGameState?.players;
        const normalizedPlayers = state.players
            .filter((player) => !predatesRespawn(roster?.get?.(player.steamId), state))
            .map((player) => ({
                ...player,
                id: player.id ?? player.steamId,
                isDisconnected: opponentDisconnected(roster, player),
            }));

        // SPECTATOR render driver reads the freshest snapshot each animation frame (a
        // spectator has no game loop / RENDER_FRAME, so this is its only data source). The
        // interpolator below smooths it; this is just the latest authoritative roster+state.
        // A stale seat must stay out of interpolation, but removing it from
        // the spectator roster would rebuild the field and move the spotlight.
        this._latestSnapshotPlayers = this.ffaGameState?.isSpectator ? state.players : normalizedPlayers;
        this._snapshotStamp = {
            hostId: this.steamNetworking.hostSteamId,
            migrationEpoch: state.migrationEpoch,
            roundGeneration: state.roundGeneration,
            snapshotSeq: state.snapshotSeq,
        };

        // Feed snapshot to interpolator
        this.snapshotInterpolator.addSnapshot({
            ...state,
            players: normalizedPlayers,
            receivedAt,
            timestamp: receivedAt, // Ensure we use arrival time if server time is drifted
        }, { receivedAt });
        this._updateInterpolationNetworkStats(normalizedPlayers);

        // Update local board if we have state for this player
        const myState = normalizedPlayers.find((p) => p.id === this.steamNetworking.steamId);
        if (myState && this.mainBoardScene) {
            // Sync board scene with network state
            if (this.mainBoardScene.syncFromNetworkState) {
                this.mainBoardScene.syncFromNetworkState(myState);
            }

            // The garbage meter is the render frame's alone: snapshots carry no
            // pendingGarbage, so a write here emptied it 30 times a second (audit P3).

            // Update stats display
            this._updateLocalStats(myState);

            // Liveness as the game state took it: in a free-for-all only the host's respawn
            // brings us back, never a frame that overtook it (ffa/respawn.js).
            const freeForAll = this._isFreeForAll();
            const me = freeForAll ? this.ffaGameState?.getLocalPlayer?.() : null;
            const isAlive = me ? me.isAlive : myState.isAlive;
            const awaitingSpawn = me ? me.awaitingSpawn === true : myState.awaitingSpawn === true;

            // Tear down the ELIMINATED overlay the moment we're revived (round reset).
            // Strict === true: a missing/undefined isAlive must never clear it early.
            this._reconcileDeathOverlay(isAlive === true);

            // Drop-in mid-match joiner observed as dead/waiting with NO elimination animation
            // (a fresh joiner doesn't get _showDeathAnimation): enter the full-roster watch
            // view from the snapshot — robust to the join-time race where isAlive flips to
            // false only after _activateMatch ran. Idempotent (eliminated players enter via
            // _showDeathAnimation); revived/exit is handled by _clearDeathState on round restart.
            // In a free-for-all only the drop-in watches: a knock-out keeps its own board, and
            // its Out card comes with the death message, which names who did it.
            if (!this.ffaGameState?.isSpectator && isAlive === false
                && !this._deadSpectating && !this._deathShown
                && (!freeForAll || awaitingSpawn)) {
                this._enterDeadSpectate();
            }
        }

        // Update opponent boards
        if (this.opponentWatchManager) {
            // Draw the grid, falling piece and previews from one sample.
            // A raw snapshot here can show the next lock before the board
            // catches up, even between two consecutive render frames.
            const opponents = normalizedPlayers
                .filter((p) => p.id !== this.steamNetworking.steamId)
                .map(({
                    currentPiece, grid, blind, nextPieces, ...meta
                }) => meta);
            this.opponentWatchManager.updateFromState(opponents, { garbage: false });
        }

        if (this._takeStandingsUpdate(receivedAt)) {
            const scoreboardPlayers = normalizedPlayers.map((p) => ({
                id: p.id,
                name: p.name,
                frags: p.frags || 0,
                score: p.score || 0,
                lines: p.lines || 0,
                isAlive: p.isAlive !== false,
                awaitingSpawn: p.awaitingSpawn === true,
                color: p.color || this._getPlayerColor(p.id) || (p.steamId && this._getPlayerColor(p.steamId)),
            }));
            if (this.scoreboard) {
                this.scoreboard.updatePlayers(scoreboardPlayers);
            }
            this._updateMatchBar(normalizedPlayers);
            if (this.scoreboardOverlay) {
                this.scoreboardOverlay.updatePlayers(scoreboardPlayers);
            }
        }
    }

    /**
     * Start the spectator render driver (watch-only spectators only). A spectator
     * runs no game loop, so it never emits RENDER_FRAME — without this the
     * opponents' falling pieces freeze (the 30Hz _handleStateUpdate grid strips
     * currentPiece to avoid fighting the interpolated piece on host/peer). This
     * rAF loop rebuilds a render-frame from the latest snapshot (in the
     * gameState-nested shape _processRenderFrame expects) and calls
     * _processRenderFrame directly: same interpolation, roster setPlayers, garbage
     * meters and scoreboard as a player — just rAF-driven. Idempotent (guards on
     * _spectatorRenderId, like OpponentWatchManager.startAnimationLoop).
     */
    _startSpectatorRenderLoop() {
        if (this._spectatorRenderId) return;
        const tick = () => {
            // Re-arm first so a throw in _processRenderFrame can't kill the loop permanently.
            this._spectatorRenderId = requestAnimationFrame(tick);
            const snap = this._latestSnapshotPlayers;
            if (!snap || !snap.length) return; // no snapshot yet → nothing to render

            // Flat snapshot player → the nested gameState shape _processRenderFrame reads.
            // _processRenderFrame applies the snapshotInterpolator (already fed by
            // _handleStateUpdate) on top, and its signature check drives setPlayers so
            // mid-watch roster joins/leaves are reflected automatically.
            const players = new Array(snap.length);
            for (let i = 0; i < snap.length; i++) {
                const p = snap[i];
                // The reliable respawn can arrive either before this packet
                // or between receiving it and drawing the next frame.
                const seat = this.ffaGameState?.players?.get(p.steamId);
                if (predatesRespawn(seat, this._snapshotStamp)) {
                    players[i] = seat;
                    continue;
                }
                players[i] = {
                    steamId: p.id ?? p.steamId,
                    name: p.name,
                    color: p.color,
                    isAlive: p.isAlive,
                    awaitingSpawn: p.awaitingSpawn === true,
                    isDisconnected: p.isDisconnected,
                    frags: p.frags || 0,
                    nextPieces: p.nextPieces,
                    // Snapshots carry garbagePending (count) + garbageEntries (for coloured
                    // segments), not a live GarbageQueue. Shim the interface the watch meter
                    // reads so the spectator's garbage meters work like a player's.
                    garbageQueue: {
                        getTotalLines: () => p.garbagePending || 0,
                        entries: p.garbageEntries || [],
                    },
                    gameState: {
                        score: p.score || 0,
                        lines: p.lines || 0,
                        boardGrid: p.grid,
                        currentPiece: p.currentPiece,
                        nextPieces: p.nextPieces,
                        blind: p.blind,
                    },
                };
            }
            this._processRenderFrame({ players, playerCount: players.length });
        };
        this._spectatorRenderId = requestAnimationFrame(tick);
        this.opponentWatchManager?.scheduleAfterRenderDriver?.(tick);
        console.log('[OnlineMultiplayer] 👁 Spectator render loop started');
    }

    /** Stop the spectator render driver (no-op if not running). */
    _stopSpectatorRenderLoop() {
        if (this._spectatorRenderId) {
            cancelAnimationFrame(this._spectatorRenderId);
            this._spectatorRenderId = null;
        }
    }

    /**
     * Handle render frames from the authoritative game state.
     * Loop-frame emits (detail.fromLoopFrame, review §2.2) process synchronously —
     * the unified loop fires exactly once per rAF, so re-deferring settled into a
     * 2-frame cycle (half-rate MP rendering). The sync path nulls the pending
     * detail AFTER processing so an already-scheduled rAF callback (guarded on
     * _pendingRenderDetail) no-ops; out-of-frame emits stay rAF-batched.
     */
    _handleRenderFrame(detail) {
        if (!detail || !detail.players) return;
        if (detail.fromLoopFrame === true) {
            this.opponentWatchManager?.scheduleAfterRenderDriver?.(this.ffaGameState?.unifiedLoop?.runGeneration);
            this._processRenderFrame(detail);
            this._pendingRenderDetail = null;
            return;
        }
        this._pendingRenderDetail = detail;
        if (!this._renderFrameScheduled) {
            this._renderFrameScheduled = true;
            this._renderFrameId = requestAnimationFrame(() => {
                this._renderFrameId = null;
                this._renderFrameScheduled = false;
                if (this._pendingRenderDetail) {
                    this._processRenderFrame(this._pendingRenderDetail);
                    this._pendingRenderDetail = null;
                }
            });
        }
    }

    // A snapshot stream belongs to one authority in one round. The cached
    // mode and even the same Steam ids can outlive that stream.
    _resetRenderFrames() {
        if (this._renderFrameId != null) cancelAnimationFrame(this._renderFrameId);
        this._renderFrameId = null;
        this._renderFrameScheduled = false;
        this._pendingRenderDetail = null;
        this._latestSnapshotPlayers = null;
        this._snapshotStamp = null;
        this.snapshotInterpolator?.reset?.();
        this._setOpponentCount(0);
        this._localPreview = null;
        this.lastPlayerSignature = '';
    }

    _setOpponentCount(count) {
        const previous = this._activeOpponents?.length ?? 0;
        if (count === previous) return;
        for (let i = count; i < previous; i++) {
            this._opponentSlots[i] = createOpponentSlot();
        }
        // The slots are filled in place, even when two seats trade places.
        // Only a change in count needs a new view of the active prefix.
        this._activeOpponents = this._opponentSlots.slice(0, count);
    }

    /**
     * Process render frame (actual work, called once per RAF)
     */
    _processRenderFrame(detail) {
        if (!detail?.players || (this._holdingFinalBoards && !detail.isResult)) return;

        const localId = this.steamNetworking?.steamId;
        const { players } = detail;
        // PERF: Use playerCount from pre-allocated payload if available
        const playerCount = detail.playerCount ?? players.length;

        // The same account can watch, join or move in the roster. Search the
        // live prefix (at most eight seats) rather than reusing a stale index.
        let localPlayer = null;
        for (let i = 0; i < playerCount; i++) {
            if (players[i]?.steamId === localId) {
                localPlayer = players[i];
                break;
            }
        }

        this._syncPlayerColors(players, playerCount);

        if (localPlayer && this.mainBoardScene) {
            if (this.mainBoardScene.syncFromGameState) {
                this.mainBoardScene.syncFromGameState(localPlayer.gameState);
            } else {
                this.mainBoardScene.gameState = localPlayer.gameState;
            }

            // A fresh stage must clear the old queue even if the new bag
            // starts empty. After that only changes in visible slots matter.
            const nextPieces = localPlayer.gameState?.nextPieces ?? [];
            const shown = this._localPreview;
            if (!shown || shown.length !== Math.min(nextPieces.length, NEXT_QUEUE_SLOTS)
                || shown.some((key, index) => key !== nextPieces[index])) {
                updateNextQueue(nextPieces, 'online-next-queue-container');
                this._localPreview = nextPieces.slice(0, NEXT_QUEUE_SLOTS);
            }

            // Update local stats + garbage
            this._updateLocalStats({
                frags: localPlayer.frags || 0,
                deaths: localPlayer.deaths || 0,
                score: localPlayer.gameState?.score || 0,
                lines: localPlayer.gameState?.lines || 0,
            });
            this._updateGarbageMeter(localPlayer.garbageQueue);

            // Safe revival check (=== true): never clears on a missing isAlive field.
            this._reconcileDeathOverlay(localPlayer.isAlive === true);
        }

        // Update Opponent Boards with INTERPOLATION
        // PERF: Reuse pre-allocated opponent slots instead of filter().map()
        const renderTime = sessionTimeMs();
        if (this.opponentWatchManager && players) {
            const isHost = this.ffaGameState?.isHost || this.steamNetworking?.isHost;
            let opponentIdx = 0;

            for (let i = 0; i < playerCount && opponentIdx < this._opponentSlots.length; i++) {
                const p = players[i];
                if (!p || p.steamId === localId) continue;

                const slot = this._opponentSlots[opponentIdx];
                const gs = p.gameState || {};

                // Assign to pre-allocated slot (no new object creation)
                slot.id = p.steamId;
                slot.steamId = p.steamId;
                slot.name = p.name;
                slot.color = p.color;
                slot.isAlive = p.isAlive;
                slot.isDisconnected = opponentDisconnected(this.ffaGameState?.players, p);
                slot.awaitingSpawn = p.awaitingSpawn === true;
                slot.frags = p.frags;
                slot.garbageQueue = p.garbageQueue;
                slot.garbagePending = p.garbageQueue?.getTotalLines?.() || 0;
                slot.grid = gs.boardGrid || gs.grid;
                slot.currentPiece = gs.currentPiece;
                slot.nextPieces = gs.nextPieces ?? p.nextPieces;
                slot.blind = gs.blind;

                // Apply interpolation if available
                const interpolated = !isHost && this.snapshotInterpolator.getInterpolatedState(p.steamId, renderTime);
                if (interpolated) {
                    // A clear has an explicit null piece. Mixing the next spawn
                    // or its blind mask into that sample shows the wrong cells.
                    slot.currentPiece = interpolated.currentPiece;
                    slot.blind = interpolated.blind;
                    slot.grid = interpolated.grid || interpolated.gameState?.boardGrid || slot.grid;
                    slot.nextPieces = interpolated.nextPieces ?? slot.nextPieces;
                }

                opponentIdx++;
            }

            this._setOpponentCount(opponentIdx);
            if (opponentIdx > 0) {
                this.opponentWatchManager.updateFromState(this._activeOpponents);
            }
        }

        // The stage: your board, the field and the rail sized for the window and the
        // roster (online-versus-layout.js); your colour on your station.
        this.hud?.layout(
            this._activeOpponents?.length ?? Math.max(0, playerCount - (localPlayer ? 1 : 0)),
            this.opponentWatchManager,
        );
        if (localPlayer) this.hud?.setColor(localPlayer.color || this._getPlayerColor(localId));

        // PERF: Build signature without creating new array
        let signature = '';
        for (let i = 0; i < playerCount; i++) {
            if (players[i]?.steamId) {
                signature += (i > 0 ? '|' : '') + players[i].steamId;
            }
        }

        if (signature !== this.lastPlayerSignature) {
            // Set players on opponentWatchManager, ensuring it gets all players (including local for metadata)
            // Note: setPlayers is only called when players join/leave, so map() here is acceptable
            const watchPlayers = [];
            let opponentIdx = 0;
            for (let i = 0; i < playerCount; i++) {
                const p = players[i];
                if (!p) continue;
                // setPlayers paints immediately. Give it the same sample the
                // frame just sent to updateFromState, including a null piece.
                const slot = p.steamId !== localId ? this._activeOpponents?.[opponentIdx++] : null;
                watchPlayers.push({
                    id: p.steamId,
                    name: p.name,
                    frags: p.frags || 0,
                    isAlive: p.isAlive !== false,
                    awaitingSpawn: p.awaitingSpawn === true,
                    isDisconnected: slot?.isDisconnected ?? p.isDisconnected,
                    grid: slot ? slot.grid : p.gameState?.boardGrid || p.gameState?.grid,
                    currentPiece: slot ? slot.currentPiece : p.gameState?.currentPiece,
                    blind: slot ? slot.blind : p.gameState?.blind,
                    nextPieces: slot ? slot.nextPieces : p.nextPieces || p.gameState?.nextPieces,
                    garbageQueue: p.garbageQueue,
                    garbagePending: p.garbageQueue?.getTotalLines?.() || 0,
                    color: p.color || this._getPlayerColor(p.steamId),
                });
            }
            const ids = new Set(watchPlayers.map((player) => player.id));
            this.snapshotInterpolator?.retainPlayers?.(ids);
            this.playerColors.forEach((_, id) => {
                if (!ids.has(id)) this.playerColors.delete(id);
            });
            // A drop-in's first roster can arrive before the match UI built the field.
            if (this.opponentWatchManager) {
                this.opponentWatchManager.setPlayers(watchPlayers);
                this.lastPlayerSignature = signature;
            }
        }

        if (this._takeStandingsUpdate(renderTime)) {
            const scoreboardPlayers = [];
            for (let i = 0; i < playerCount; i++) {
                const p = players[i];
                if (!p) continue;
                scoreboardPlayers.push({
                    id: p.steamId,
                    name: p.name,
                    frags: p.frags || 0,
                    score: p.gameState?.score || 0,
                    lines: p.gameState?.lines || 0,
                    isAlive: p.isAlive !== false,
                    awaitingSpawn: p.awaitingSpawn === true,
                    color: p.color || this._getPlayerColor(p.steamId),
                });
            }
            if (this.scoreboard) {
                this.scoreboard.updatePlayers(scoreboardPlayers);
            }
            this._updateMatchBar(players, playerCount);
            if (this.scoreboardOverlay) {
                this.scoreboardOverlay.updatePlayers(scoreboardPlayers);
            }
        }
    }

    /** Whether this match is a free-for-all: a knocked-out player plays again at a key. */
    _isFreeForAll() {
        return readVersusGameType(this.ffaGameState?.matchConfig) === 'ffa';
    }

    /**
     * Handle player death event
     */
    _handlePlayerDeath(data) {
        const killerId = data.killer || data.killerId || null;
        const victimId = data.victimId || data.steamId || data.player || null;
        const isSelfKill = data.isSelfKill ?? (!killerId || killerId === victimId);
        const resolvedKillerName = data.killerName
            || this._getPlayerName(killerId)
            || (killerId ? String(killerId) : null);
        const killerName = isSelfKill ? null : resolvedKillerName;
        const victimName = data.victimName
            || data.playerName
            || this._getPlayerName(victimId)
            || (victimId ? String(victimId) : 'Unknown');
        const killerColor = this._getPlayerColor(killerId);
        const victimColor = this._getPlayerColor(victimId);

        if (this.killFeed) {
            this.killFeed.addKill({
                killer: killerName,
                victim: victimName || 'Unknown',
                victimId,
                deaths: data.deaths ?? this.ffaGameState?.players?.get?.(victimId)?.deaths,
                linesCleared: data.linesCleared,
                killerColor,
                victimColor,
                isSelfKill,
                // A leaver is knocked out (multiplayer/ffa/presence.js); the roster says so first.
                departed: data.departed === true
                    || this.ffaGameState?.players?.get?.(victimId)?.isDisconnected === true,
                // Stable, node-independent identity: a victim dies once per round, and
                // roundNumber is in lock-step on host + peer. So the host's local
                // PLAYER_TOPPED_OUT and the peer's network game:player:died produce the
                // SAME eventId → both nodes show one identical row (no clock-skewed dedup).
                // A free-for-all is one long round: its respawn count names the life.
                eventId: victimId ? this._deathEventId(victimId) : undefined,
            });
        }

        // If local player died, show death animation
        const localSteamId = this.steamNetworking?.steamId;
        if (victimId === localSteamId) {
            console.log('[OnlineMultiplayer] You died!');
            this._showDeathAnimation(killerName);
        } else if (victimId) {
            // From the death itself: the host stops syncing the moment a round ends, so a
            // round's last knock-out never arrives as a snapshot.
            this.opponentWatchManager?.knockOutOpponent?.(victimId, killerName);
        }
    }

    /**
     * One death's kill-feed identity, the same on every client: the round, and in a
     * free-for-all the life it ended (each client has applied the same respawns by then:
     * the respawn and the death message travel the host's one reliable lane, in order).
     * @param {string} victimId
     */
    _deathEventId(victimId) {
        const life = Number(this.ffaGameState?.players?.get?.(victimId)?._respawnSeq) || 0;
        return life > 0 ? `death:${victimId}:${this.roundNumber}:${life}` : `death:${victimId}:${this.roundNumber}`;
    }

    /**
     * The round is over: the banner says who took it while the host's beat holds
     * (ffa-round-policy.js); your board celebrates if it was you.
     * @param {{ winner?: { steamId?: string|null, name?: string } }} detail
     */
    _onRoundOver(detail) {
        this._showFinalStandings(detail?.finalStats);
        const winner = detail?.winner;
        const winnerId = winner?.steamId || null;
        const color = winnerId ? this._getPlayerColor(winnerId) : null;
        const isYou = Boolean(winnerId) && winnerId === this.steamNetworking?.steamId;
        this.hud?.announceRound(this.roundNumber, winnerId ? {
            name: winner?.name || this._getPlayerName(winnerId), color, isYou,
        } : null);
        if (isYou) this.mainBoardScene?.sharedEffects?.playRoundWin?.({ color });
    }

    // Knock-out and drop-in screens (ui/online-knockout-screens.js).
    _showDeathAnimation(killerName = null) {
        return showDeathAnimation(this, killerName);
    }

    _clearDeathState() {
        return clearDeathState(this);
    }

    _enterDeadSpectate() {
        return enterDeadSpectate(this);
    }

    _exitDeadSpectate() {
        return exitDeadSpectate(this);
    }

    _showDropInWaitingBanner() {
        return showDropInWaitingBanner(this);
    }

    _hideDropInWaitingBanner() {
        return hideDropInWaitingBanner();
    }

    _reconcileDeathOverlay(isAlive) {
        return reconcileDeathOverlay(this, isAlive);
    }

    /**
     * Update the garbage meter display
     * PERF: Caches DOM elements and only updates when values change
     */
    _updateGarbageMeter(queueOrAmount) {
        // PERF: Initialize garbage meter element cache on first call
        if (!this._garbageElements || this._garbageElements.bar?.isConnected === false) {
            const bar = document.getElementById('online-garbage-bar');
            this._garbageElements = {
                bar,
                fill: bar?.querySelector('.garbage-fill'),
                segments: bar?.querySelector('.garbage-segments'),
                value: document.getElementById('online-garbage-value'),
            };
        }

        const isQueue = queueOrAmount && typeof queueOrAmount.getTotalLines === 'function';
        const amount = isQueue ? queueOrAmount.getTotalLines() : Number(queueOrAmount || 0);

        const shown = this._garbageElements;
        const {
            bar, fill, segments, value: valueEl,
        } = shown;

        // One line can replace another without changing the total. Compare
        // the same ordered inputs that define a segment, including roster
        // colors. Retain only scalar values, never the mutable queue entries.
        const amountChanged = amount !== shown.amount;
        if (segments && (isQueue || amountChanged)) {
            shown.inputs ??= [];
            const { inputs } = shown;
            let index = 0;
            let changed = amountChanged;
            if (isQueue && amount > 0) {
                for (const entry of queueOrAmount.entries) {
                    if (entry.type !== 'line') continue;
                    const { attackerId } = entry;
                    const color = entry.color || this._getPlayerColor(attackerId);
                    if (attackerId !== inputs[index] || color !== inputs[index + 1]) {
                        inputs[index] = attackerId;
                        inputs[index + 1] = color;
                        changed = true;
                    }
                    index += 2;
                }
            }
            if (index !== inputs.length) {
                inputs.length = index;
                changed = true;
            }
            if (changed) this._renderGarbageSegments(segments, isQueue ? queueOrAmount : null, amount);
        }
        if (!amountChanged) return;
        shown.amount = amount;

        if (fill) {
            const percentage = Math.min(100, (amount / 20) * 100);
            fill.style.height = `${percentage}%`;
        }

        if (bar) {
            bar.classList.toggle('pending', amount > 0);
            bar.classList.toggle('warning', amount >= 8);
        }

        if (valueEl) {
            valueEl.textContent = amount;
        }
    }

    _updateInterpolationNetworkStats(players = []) {
        if (!this.networkStats || !this.snapshotInterpolator || !this._adaptiveInterpEnabled) return;
        const localId = this.steamNetworking?.steamId;
        const opponent = players.find((p) => p && p.id !== localId && p.steamId !== localId);
        if (!opponent) {
            this.networkStats.interpDelayMs = null;
            this.networkStats.interpJitterMs = null;
            this.networkStats.interpBuffer = null;
            return;
        }

        const stats = this.snapshotInterpolator.getStats(opponent.steamId || opponent.id);
        this.networkStats.interpDelayMs = stats.interpolationDelay;
        this.networkStats.interpJitterMs = stats.jitterMs;
        this.networkStats.interpBuffer = stats.bufferSize;
    }

    _renderGarbageSegments(container, garbageQueue, totalLines) {
        container.innerHTML = '';
        if (!garbageQueue || totalLines <= 0) return;

        const lineEntries = garbageQueue.entries.filter((entry) => entry.type === 'line');
        if (lineEntries.length === 0) return;

        const segments = [];
        lineEntries.forEach((entry) => {
            // Peer-supplied; only a hex colour may reach `background` (peerColor).
            const color = sanitizeCssColor(entry.color || this._getPlayerColor(entry.attackerId), '#808080');
            const last = segments[segments.length - 1];
            if (last && last.attackerId === entry.attackerId && last.color === color) {
                last.lines += 1;
            } else {
                segments.push({ attackerId: entry.attackerId, color, lines: 1 });
            }
        });

        const maxLines = 20;
        const scale = totalLines > maxLines ? maxLines / totalLines : 1;

        segments.forEach((segment) => {
            const height = ((segment.lines * scale) / maxLines) * 100;
            const div = document.createElement('div');
            div.className = 'garbage-segment';
            div.style.height = `${height}%`;
            div.style.background = segment.color;
            container.appendChild(div);
        });
    }

    _syncPlayerColors(players, playerCount = null) {
        if (!players) return;
        // PERF: Use playerCount if provided (for pre-allocated payloads)
        const count = playerCount ?? players.length;
        for (let i = 0; i < count; i++) {
            const player = players[i];
            if (player?.steamId && player.color) {
                this.playerColors.set(player.steamId, player.color);
            }
        }
    }

    _getPlayerColor(steamId) {
        if (!steamId) return null;
        if (this.playerColors.has(steamId)) {
            return this.playerColors.get(steamId);
        }
        const stringId = String(steamId);
        if (this.playerColors.has(stringId)) {
            return this.playerColors.get(stringId);
        }
        const player = this.ffaGameState?.players?.get(steamId)
            || this.ffaGameState?.players?.get(stringId);
        return player?.color || null;
    }

    _getPlayerName(steamId) {
        if (!steamId) return null;
        const stringId = String(steamId);
        const player = this.ffaGameState?.players?.get(steamId)
            || this.ffaGameState?.players?.get(stringId);
        return player?.name || null;
    }

    _flashGarbageIndicator(className, durationMs = 600) {
        const bar = document.getElementById('online-garbage-bar');
        if (!bar) return;

        if (this.garbageFlashTimers[className]) {
            clearTimeout(this.garbageFlashTimers[className]);
        }

        bar.classList.add(className);
        this.garbageFlashTimers[className] = setTimeout(() => {
            bar.classList.remove(className);
            delete this.garbageFlashTimers[className];
        }, durationMs);
    }

    /**
     * The hot potato as the match bar shows it: who holds it and its rows sent of its target
     * ('' when the match plays without it).
     * @param {{ enabled?: boolean, holder?: string|null, sent?: number, target?: number }|null|undefined} state
     * @returns {string}
     */
    _describeHotPotato(state) {
        if (!state?.enabled) return '';
        if (!state.holder) return 'Hot potato: passing';
        const holder = state.holder === this.ffaGameState?.localPlayerId
            ? 'You'
            : (this.ffaGameState?.players?.get(state.holder)?.name || 'Someone');
        return `Hot potato: ${holder} ${state.sent || 0} / ${state.target || 0} rows`;
    }

    /** The match bar: the goal, the round, and who is still in (online-versus-hud.js). */
    _updateMatchBar(players, count = players?.length || 0) {
        this.hud?.updateMatchBar(players, count, this.ffaGameState?.matchConfig, this.roundNumber);
    }

    /** Your plate and the line under your board (online-versus-hud.js). */
    _updateLocalStats(state) {
        const config = this.ffaGameState?.matchConfig;
        this.hud?.updateStats(state, config?.endCondition, config?.endConditionValue);
    }

    /**
     * The round's last word on the rail, the bar and your plate. Every loop stops as a
     * round ends, so its last knock-out and frag reach the stage only in the host's final
     * stats; they hold until the next round starts.
     * @param {Array<object>} [finalStats]
     */
    _showFinalStandings(finalStats) {
        if (!Array.isArray(finalStats) || finalStats.length === 0) return;
        this._standingsFinal = true;
        // Stop the spectator and queued frame paths from repainting the
        // previous snapshot over the winning move during the victory beat.
        this._latestSnapshotPlayers = null;
        this._pendingRenderDetail = null;
        this.killFeed?.reconcileRound?.(finalStats);
        // A knock-out can arrive while the deciding frame awaits confirmation.
        // Only explicit liveness overrides it, even without the optional boards.
        for (const seat of finalStats) {
            if (seat.isAlive !== true || seat.awaitingSpawn) continue;
            if (seat.steamId === this.steamNetworking?.steamId) this._reconcileDeathOverlay(true);
            else this.opponentWatchManager?.reviveOpponent?.(seat.steamId);
        }
        const frame = resultBoardFrame(this.ffaGameState, finalStats);
        if (frame) {
            this.snapshotInterpolator.reset();
            this._processRenderFrame(frame);
        }
        const players = finalStats.map((s) => ({
            ...s,
            id: s.steamId,
            isAlive: s.isAlive !== false,
            color: s.color || this._getPlayerColor(s.steamId),
        }));
        this.scoreboard?.updatePlayers(players);
        this.scoreboardOverlay?.updatePlayers(players);
        this._updateMatchBar(players);
        const you = finalStats.find((s) => s.steamId === this.steamNetworking?.steamId);
        if (you) this._updateLocalStats(you);
    }

    /**
     * Set up input handlers
     */
    _setupInputHandlers() {
        console.log('[OnlineMultiplayer] Input handlers set up');
    }

    _configureLocalInputHooks(gameState) {
        configureOnlineFixedInput(this, gameState);
    }

    _setupScoreboardOverlayHotkey() {
        if (this.scoreboardToggleHandler) return;

        this.scoreboardToggleHandler = (event) => {
            if (event.key !== 'Tab') return;
            if (event.repeat || !this.isInMatch || this._isTextInputFocused() || menuCoversGame()) return;
            event.preventDefault();
            this.scoreboardOverlay?.toggle();
        };

        window.addEventListener('keydown', this.scoreboardToggleHandler);
        this.cleanupHandlers.push(() => {
            window.removeEventListener('keydown', this.scoreboardToggleHandler);
            this.scoreboardToggleHandler = null;
        });
    }

    _isTextInputFocused() {
        const active = document.activeElement;
        if (!active) return false;
        const tag = active.tagName?.toLowerCase();
        return tag === 'input' || tag === 'textarea' || active.isContentEditable;
    }

    /**
     * Hook into global input functions so keyboard controls work
     */
    _hookInputs() {
        latchOnlineFixedInputHandling(this);
        installOnlineFixedKeyboardAdapter(this);
        installOnlineFixedGamepadAdapter(this);
        if (this.originalInputs.move) {
            return;
        }

        this.originalInputs = {
            move: window.move,
            rotate: window.rotate,
            hardDrop: window.hardDrop,
            softDrop: window.softDrop,
        };

        // Initialize BoardJuice for reactive board motion
        this._initBoardJuice();

        const hooks = createOnlineInputHooks({
            send: (type, data) => this.ffaGameState?.sendInput(type, data),
            gameState: () => this.ffaGameState?.getLocalPlayer?.()?.gameState || this.mainBoardScene?.gameState,
            juice: () => this.boardJuice,
            // Out of a free-for-all match, a key asks to play again (ffa/respawn.js).
            respawn: () => this.ffaGameState?.pressToRespawn?.() === true,
        });
        Object.assign(window, hooks);
    }

    /**
     * Initialize BoardJuice for reactive board motion
     * @private
     */
    _initBoardJuice() {
        if (this.boardJuice) {
            this.boardJuice.destroy();
            this.boardJuice = null;
        }

        // Online mode: target the main board container
        const mainBoard = document.getElementById('online-main-board');
        const boardSection = mainBoard?.closest('.player-board-section') || mainBoard;
        if (boardSection) {
            this.boardJuice = new BoardJuice(boardSection);
        }
    }

    /**
     * Restore original global input hooks
     */
    _restoreInputs() {
        removeOnlineFixedKeyboardAdapter(this);
        removeOnlineFixedGamepadAdapter(this);
        Object.keys(this.originalInputs).forEach((fnName) => {
            window[fnName] = this.originalInputs[fnName];
        });
        this.originalInputs = {};
    }

    /**
     * Send a chat message via network
     */
    _sendChatMessage(text) {
        if (!this.ffaGameState || !this.ffaGameState.network || !text) return;

        const localColor = this._getPlayerColor(this.ffaGameState.localPlayerId);
        const payload = {
            playerName: this.ffaGameState.network.playerName,
            message: text,
            steamId: this.ffaGameState.localPlayerId,
            timestamp: Date.now(),
            color: localColor,
        };

        // Also add to local chat immediately
        if (this.chat) {
            this.chat.addMessage({
                author: 'You',
                text,
                steamId: this.ffaGameState.localPlayerId,
                color: localColor,
            });
        }

        rememberChatMessage(this.ffaGameState.chatHistory, payload);

        // Deliver: the host fans out to all peers; a peer sends to the host, which
        // rebroadcasts. (broadcastToAll hard-guards non-hosts, so peers MUST relay
        // via the host or their message is silently dropped on real Steam.)
        const { network } = this.ffaGameState;
        if (network.isHost) {
            network.broadcastToAll(MessageTypes.GAME_CHAT, payload);
        } else if (network.hostSteamId) {
            network.sendP2PMessage(network.hostSteamId, MessageTypes.GAME_CHAT, payload);
        }
    }

    /**
     * Phase 3: Handle hidden-tab behavior for online multiplayer.
     * Pauses local visual/input work when tab is hidden but keeps
     * the network game loop alive so snapshots continue flowing.
     */
    _setupVisibilityHandler() {
        if (this._visibilityHandler) return;

        this._visibilityHandler = () => {
            if (!this.isInMatch) return;

            if (document.hidden) {
                // Pause local input to prevent ghost key repeats
                this.ffaGameState?.localInputHooks?.reset?.();
                this.deps.inputController.keyMap = {};
                console.log('[OnlineMultiplayer] Tab hidden - local input paused, network loop continues');
            } else {
                // Reset input timing on return to prevent burst moves
                this.ffaGameState?.localInputHooks?.reset?.();
                this.deps.inputController.keyMap = {};
                console.log('[OnlineMultiplayer] Tab visible - local input resumed');
            }
        };

        document.addEventListener('visibilitychange', this._visibilityHandler);
        this.cleanupHandlers.push(() => {
            if (this._visibilityHandler) {
                document.removeEventListener('visibilitychange', this._visibilityHandler);
                this._visibilityHandler = null;
            }
        });
    }

    /**
     * GPU-contention relief, NOW DEFAULT OFF (opt-IN): originally this paused the animated
     * WebGPU/Three.js ambient theme during an online match (A5), because a mid-range peer
     * (RTX 3070) logged sustained frame drops + a 0.5 render-scale that made the peer's
     * RAF-coupled prediction choppy. Since then the peer feel was fixed structurally
     * (PEER-OWNS-BOARD), so the theme no longer needs to be frozen — and freezing it left
     * the background visibly static during online play (single-player keeps it animating).
     * So the theme now KEEPS ANIMATING online exactly like single-player. Low-end machines
     * can still restore the relief by OPTING IN with localStorage 'serenity.mpSuspendTheme'='1'.
     * ALWAYS resumed in _cleanupGameRendering (no-op when not suspended).
     */
    _suspendThemeForMatch() {
        try {
            const optedIn = typeof localStorage !== 'undefined'
                && localStorage.getItem('serenity.mpSuspendTheme') === '1';
            if (optedIn && !this._themeSuspendedForMatch && window.themeManager?.suspendThemes) {
                window.themeManager.suspendThemes();
                this._themeSuspendedForMatch = true;
                console.log('[OnlineMultiplayer] Heavy theme suspended for match (serenity.mpSuspendTheme=1)');
            }
        } catch (err) {
            // Never let theme control break the match.
            console.warn('[OnlineMultiplayer] suspendThemeForMatch failed:', err?.message);
        }
    }

    _resumeThemeAfterMatch() {
        try {
            if (this._themeSuspendedForMatch && window.themeManager?.resumeThemes) {
                this._themeSuspendedForMatch = false;
                window.themeManager.resumeThemes();
                console.log('[OnlineMultiplayer] Theme resumed after match');
            }
        } catch (err) {
            console.warn('[OnlineMultiplayer] resumeThemeAfterMatch failed:', err?.message);
        }
    }

    /**
     * Clean up game rendering
     */
    _cleanupGameRendering() {
        clearTimeout(this._victoryBeatTimer);
        this._victoryBeatTimer = null;
        this._clearResultsAutoAdvance();
        this._ownConnectionCheck = null;
        this._resumeThemeAfterMatch();
        this.hud?.reset();

        // Stop game loop
        if (this.gameLoopId) {
            cancelAnimationFrame(this.gameLoopId);
            this.gameLoopId = null;
        }

        // Stop the spectator render driver BEFORE the opponentWatchManager is destroyed
        // below, so no queued frame calls _processRenderFrame on a torn-down manager.
        this._stopSpectatorRenderLoop();
        this._resetRenderFrames();
        this._garbageElements = null;
        this.playerColors.clear();

        disposeOnlineBoard(this);

        // Clean up BoardJuice
        if (this.boardJuice) {
            this.boardJuice.destroy();
            this.boardJuice = null;
        }

        // Destroy UI components
        if (this.opponentWatchManager) {
            this.opponentWatchManager.destroy();
            this.opponentWatchManager = null;
        }
        if (this.scoreboard) {
            this.scoreboard.destroy();
            this.scoreboard = null;
        }
        if (this.scoreboardOverlay) {
            this.scoreboardOverlay.destroy();
            this.scoreboardOverlay = null;
        }
        if (this.killFeed) {
            this.killFeed.destroy();
            this.killFeed = null;
        }
        if (this.chat) {
            this.chat.destroy();
            this.chat = null;
        }

        this._restoreInputs();

        // Hide container
        const container = document.getElementById('online-multiplayer-container');
        if (container) {
            container.style.display = 'none';
        }

        Object.keys(this.garbageFlashTimers).forEach((key) => {
            clearTimeout(this.garbageFlashTimers[key]);
        });
        this.garbageFlashTimers = {};
        this.networkStats = null;
        this.snapshotStats = null;
        this._uiSetupComplete = false;
    }

    /**
     * Called when user clicks "Start Game" (or joins lobby)
     */
    async onStart() {
        if (!this.lobbyBrowser) return;
        // The list is already open during a cold start. A choice made there
        // takes precedence over the invitation that opened online play.
        const startup = { selected: false };
        startup.ready = new Promise((resolve) => { startup.release = resolve; });
        this._lobbyStartup = startup;
        await super.onStart();
    }

    /** Called by GameModeManager once the theme and audio are ready. */
    async onRuntimeReady(options) {
        const startup = this._lobbyStartup;
        if (!startup) return;
        this._lobbyStartup = null;
        startup.release();
        if (options?.lobbyId && !startup.selected) await this.handleJoinLobby(options.lobbyId);
    }

    /**
     * Called when game is paused
     */
    onPause() {
        super.onPause();

        // In competitive online multiplayer, pausing is typically not allowed
        // Players can leave, but the match continues for others
    }

    /**
     * Called when game is resumed
     */
    onResume() {
        super.onResume();
    }

    /**
     * Called when game ends
     */
    async onStop() {
        cancelLobbyEntry(this);
        const stopping = super.onStop();

        console.log('[OnlineMultiplayer] Stopping online game...');

        if (this._matchStage || this.isInMatch || this._victoryBeatTimer || this._resultsAutoAdvanceTimer) {
            // Clean up match rendering
            this._cleanupGameRendering();
            this.isInMatch = false;

            // Match results are handled via MatchResultsModal listener
        }

        this.matchResultsModal?.hide();

        await stopping;
    }

    /** Retire pending activation work before cleaning up the online mode. */
    async onDeactivate() {
        this._onlineActivation = null;
        cancelLobbyEntry(this);
        if (this._matchStage) disposeOnlineBoard(this);
        releaseOnlineRenderer(this);
        await super.onDeactivate();

        // Clean up game rendering first, always: the stage goes up before the countdown, while
        // isInMatch is still false, and a player can leave from there.
        this._cleanupGameRendering();
        this.isInMatch = false;

        this._releaseLobby();

        // SB-02: no 60Hz IPC poll outside Online MP (lobby already left above; re-armed in onActivate).
        this.steamNetworking?.stopP2PPolling();

        // Hide and cleanup lobby UI
        if (this.lobbyBrowser) {
            this.lobbyBrowser.hide();
        }

        // Clean up event listeners
        this._cleanupEventListeners(this.cleanupHandlers);
        this.cleanupHandlers = [];
        this.lastSyncTime = 0;
        this._localPreview = null;
        this.matchPreparingUnsub = null;
        this.matchStartedUnsub = null;
        this.matchResultsUnsub = null;
        this.renderFrameUnsub = null;
        this.playerListRichPresenceUnsub = null;
        this._kickedUnsub = null;
        this._joinRejectedUnsub = null;
        this._ownConnectionCheck = null;
        this.networkHandlersRegistered = false;
        this.lastPlayerSignature = '';

        if (this.matchResultsModal) {
            this.matchResultsModal.destroy();
            this.matchResultsModal = null;
        }
    }

    /**
     * Update Steam Rich Presence for lobby joins (enables "Join Game"). Only a public or
     * friends match is offered to friends: a private one, or one whose type is not known, sets
     * no `connect` key and no group (the group is the lobby ID), so a private one is joined by
     * invite (multiplayer/lobby-type.js).
     */
    async _setLobbyRichPresence() {
        if (!this.currentLobbyId) {
            return;
        }
        if (!lobbyOffersJoinToFriends(this.lobbyType)) {
            this._clearLobbyRichPresence(true);
            return;
        }

        const playerCount = this.ffaGameState?.players?.size || 1;

        await Promise.all([
            steamService.setRichPresenceKey('connect', `+connect_lobby ${this.currentLobbyId}`),
            steamService.setRichPresenceKey('steam_player_group', String(this.currentLobbyId)),
            steamService.setRichPresenceKey('steam_player_group_size', String(playerCount)),
        ]);
    }

    /**
     * Clear lobby-specific Rich Presence keys. Called on every way out of a lobby, so it also
     * forgets the match's type (chat goes back to its setting alone) unless `stillInLobby`.
     */
    _clearLobbyRichPresence(stillInLobby = false) {
        if (!stillInLobby) {
            this.lobbyType = null;
            setChatLobbyType(null);
        }
        steamService.clearRichPresenceKey('connect');
        steamService.clearRichPresenceKey('steam_player_group');
        steamService.clearRichPresenceKey('steam_player_group_size');
    }

    /**
     * Get current state
     */
    getState() {
        return {
            ...super.getState(),
            isConnected: this.steamNetworking?.initialized || false,
            lobbyId: this.currentLobbyId,
            playerCount: this.ffaGameState?.players?.size || 0,
            isInMatch: this.isInMatch,
        };
    }
}
