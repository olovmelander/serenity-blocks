/**
 * Lobby Waiting Room
 *
 * Players wait here after joining a lobby before the match starts. Three columns:
 * the lobby (goal, settings, lobby ID, invites), the players (one card each with
 * their hue and host / you / ready state, and the one primary action — Start match
 * for the host, Ready for everyone else) and the room (activity and chat).
 * Leaving asks first, in-app. Escape leaves a text field first, then asks to leave.
 * Styles: public/styles/keystone-multiplayer.css (#lobby-waiting-room).
 */

import { onMultiplayerEvent, MULTIPLAYER_EVENTS } from '../events/multiplayer-events.js';
import { createPlayerCard } from './components/player-card.js';
import steamService from '../core/steam/steam-service.js';
import { MessageTypes } from '../core/network/message-types.js';
import { escapeHtml, sanitizeCssColor } from '../utils/dom-safety.js';
import {
    closeLayer, conditionLabel, confirmSheet, describeGoal, getTopLayerElement, mpIcon, openLayer,
} from './components/mp-sheet.js';
import { describeMatchLevelRule } from '../core/multiplayer/match-level-rule.js';
import { describeVersusGameType } from '../core/multiplayer/versus-rules.js';
import { listVersusAttackRules } from '../core/multiplayer/versus-attack-style.js';
import { lobbySharesItsId } from '../core/multiplayer/lobby-type.js';
import { CHAT_HISTORY_LIMIT, rememberChatMessage } from '../core/multiplayer/chat-history.js';
import { warnHostIfRelayUnreachable } from '../core/steam/relay-network.js';
import {
    appendChatMessage, chatIcon, chatModerationNote, createSteamProfileButton, isChatOn, isMuted,
    onChatModerationChange, renderChatLog, setPlayerMuted,
} from './chat-moderation.js';

const WELCOME = 'Welcome to the lobby.';
const SHARE_HINT = 'Share it so friends can join.';

/**
 * A seat's name wraps onto its second line (keystone-multiplayer.css clamps it at two) where a
 * name joins its words with _ . - rather than mid-word: a break chance after each joiner.
 * @param {HTMLElement|null|undefined} node the name element (player-card.js set its text)
 * @param {string} name
 */
export function breakNameAtJoins(node, name) {
    if (!node || !/[_.-]./.test(name) || typeof document === 'undefined') return;
    node.textContent = '';
    name.split(/(?<=[_.-])/).forEach((part, index) => {
        if (index) node.appendChild(document.createElement('wbr'));
        node.appendChild(document.createTextNode(part));
    });
}

export class LobbyWaitingRoom {
    constructor(ffaGameState, onMatchStart, onLeaveLobby = null) {
        this.gameState = ffaGameState;
        this.onMatchStart = onMatchStart;
        this.onLeaveLobby = onLeaveLobby;
        this.container = null;
        this.updateInterval = null;
        this.initialUpdateTimeout = null;
        this.isVisible = false;
        this.leaving = false;
        this.relayCheckedLobbyId = null; // the lobby whose host was checked for an unreachable relay network

        this.createUI();
    }

    /** Element by id inside the room (never another surface's duplicate id). */
    $(id) {
        return this.container?.querySelector?.(`#${id}`) || null;
    }

    /**
 * Create the waiting room UI
 */
    createUI() {
        this.container = document.createElement('div');
        this.container.id = 'lobby-waiting-room';
        // Use the same grid layout class as the game
        this.container.className = 'online-game-area lobby-mode hidden';
        this.container.setAttribute('role', 'region');
        this.container.setAttribute('aria-labelledby', 'room-name');

        this.container.innerHTML = `
      <!-- LEFT PANEL: Lobby Info & Settings -->
      <div class="opponents-panel lobby-left-panel wr-panel">
        <div class="watch-controls wr-head">
            <div class="watch-controls-row wr-head__row">
                <p class="sb-eyebrow">Online lobby</p>
                <!-- The sheets' Close tile (keystone.css .sb-sheet__close) with its own word: Escape and B
                     leave too, after the in-app confirm. -->
                <button type="button" class="sb-btn sb-sheet__close wr-leave" id="leave-lobby-btn"><span>Leave</span><kbd class="sb-kbd" data-key aria-hidden="true">Esc</kbd><kbd class="sb-kbd" data-pad aria-hidden="true">B</kbd></button>
            </div>
            <div class="lobby-header-info">
                <h2 id="room-name" class="wr-title">Connecting…</h2>
            </div>
        </div>

        <div class="match-info-panel wr-scroll">
            <p class="lobby-objective sb-mp-note" id="lobby-objective"></p>
            <p class="sb-mp-help">A disconnect forfeits a duel. In a continuing match, rejoin within 10 seconds to reclaim your seat. Leaving as host closes this waiting room.</p>
            <h3 class="sb-mp-label">Match</h3>
            <dl class="match-info-grid wr-facts">
              <div class="info-item">
                <dt class="info-label">Players</dt>
                <dd class="info-value" id="max-players-value">–</dd>
              </div>
              <div class="info-item">
                <dt class="info-label">Game type</dt>
                <dd class="info-value" id="game-type-value">–</dd>
              </div>
              <div class="info-item">
                <dt class="info-label">Win condition</dt>
                <dd class="info-value" id="win-condition-value">–</dd>
              </div>
              <div class="info-item">
                <dt class="info-label">Target</dt>
                <dd class="info-value" id="win-target-value">–</dd>
              </div>
              <div class="info-item">
                <dt class="info-label">Level</dt>
                <dd class="info-value" id="level-rule-value">–</dd>
              </div>
              <div class="info-item info-item--wrap">
                <dt class="info-label">Attacks</dt>
                <dd class="info-value" id="attack-rules-value">–</dd>
              </div>
              <div class="info-item">
                <dt class="info-label">Host</dt>
                <dd class="info-value" id="host-name-value">–</dd>
              </div>
            </dl>
        </div>

        <div class="lobby-controls wr-invite">
             <div class="room-code-display">
                <div class="room-code-label" id="lobby-id-label">Lobby ID</div>
                <div class="room-code-row">
                   <span class="room-code-value" id="lobby-id-display" aria-labelledby="lobby-id-label">Connecting…</span>
                   <button type="button" class="lobby-copy-btn" id="copy-lobby-id" disabled
                           aria-label="Copy lobby ID">${mpIcon('copy', 16)}</button>
                </div>
                <p class="room-code-hint" id="lobby-id-hint" role="status">${SHARE_HINT}</p>
             </div>
             <p class="room-code-hint" id="invite-only-note" hidden>Invite only. Players join from a Steam invite.</p>
             <button type="button" class="sb-btn wr-invite__btn" id="invite-friends-btn">${mpIcon('invite', 16)}<span>Invite friends</span></button>
        </div>
      </div>

      <!-- CENTER PANEL: Player Grid -->
      <div class="main-board-panel lobby-center-panel wr-players">
        <div class="lobby-center-header">
             <h3 class="wr-players__title">Players <span class="player-count-badge" id="player-count-badge"><span id="player-count">0</span>/<span id="max-players-count">8</span></span></h3>
             <div class="ready-legend" aria-hidden="true">
                <span class="ready-indicator ready"></span>Ready
                <span class="ready-indicator not-ready"></span>Not ready
             </div>
        </div>

        <div class="lobby-ready-progress">
             <div class="sb-meter lobby-ready-meter" id="ready-progress-fill" role="img" aria-label="No players yet"></div>
             <span class="ready-progress-label" id="ready-progress-label">0 of 0 ready</span>
        </div>

        <div class="lobby-player-grid" id="player-list" role="list" aria-label="Players in this lobby"></div>

        <div class="lobby-center-footer">
             <p class="waiting-indicator" id="waiting-text" aria-live="polite">Waiting for players…</p>
             <div class="lobby-action-buttons">
                <button type="button" class="sb-btn sb-btn--primary btn-ready" id="ready-btn" aria-pressed="false" hidden>Ready</button>
                <button type="button" class="sb-btn sb-btn--primary btn-start" id="start-match-btn" hidden disabled>Start match</button>
             </div>
        </div>
      </div>

      <!-- RIGHT PANEL: Activity & Chat -->
      <div class="right-panel wr-room">
          <section class="online-kill-feed wr-panel" id="lobby-activity-log" aria-labelledby="lobby-activity-title">
             <h3 class="kill-feed-header sb-mp-label" id="lobby-activity-title">Activity</h3>
             <div class="kill-feed-list" id="activity-log-list" role="log" aria-live="polite"></div>
          </section>

          <section class="online-chat wr-panel" aria-labelledby="lobby-chat-title">
            <h3 class="sb-mp-label wr-chat__title" id="lobby-chat-title">Chat</h3>
            <div class="chat-messages" id="lobby-chat-messages" role="log" aria-live="polite">
              <div class="system-message">${WELCOME}</div>
            </div>
            <form class="chat-input-row" id="lobby-chat-form" novalidate>
                <input type="text" id="lobby-chat-input" class="sb-mp-input" placeholder="Say something" maxlength="100" autocomplete="off" aria-label="Chat message">
                <button type="submit" class="sb-btn wr-send" id="lobby-chat-send" aria-label="Send message">${mpIcon('send', 16)}</button>
            </form>
          </section>
      </div>
    `;

        document.body.appendChild(this.container);

        this.setupEventListeners();
    }

    /**
 * Setup event listeners
 */
    setupEventListeners() {
    // Leave button
        const leaveBtn = this.container.querySelector('#leave-lobby-btn');
        leaveBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent global click handler from triggering
            this.leaveLobby();
        });

        // Ready button
        const readyBtn = this.container.querySelector('#ready-btn');
        readyBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent global click handler from triggering
            this.toggleReady();
        });

        // Copy Lobby ID
        this.$('copy-lobby-id')?.addEventListener('click', (e) => {
            e.stopPropagation();
            return this.copyLobbyId();
        });

        // Start button
        const startBtn = this.container.querySelector('#start-match-btn');
        startBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent global click handler from triggering single-player start
            this.startMatch();
        });

        // Invite friends button
        const inviteBtn = this.container.querySelector('#invite-friends-btn');
        if (inviteBtn) {
            inviteBtn.addEventListener('click', async (e) => {
                e.stopPropagation();

                // Check if Steam is available
                if (!steamService.isOnline) {
                    this.addChatMessage('Invites need Steam, which is not running.');
                    return;
                }

                const lobbyId = this.gameState?.network?.currentLobbyId || null;
                if (!lobbyId) {
                    this.addChatMessage('There is no lobby to invite to yet.');
                    return;
                }

                const opened = await steamService.openLobbyInviteDialog(lobbyId);
                if (!opened) {
                    console.warn('[LobbyWaitingRoom] Unable to open Steam invite dialog');
                    this.addChatMessage('The Steam invite window did not open. Try Shift+Tab for the Steam overlay.');
                }
            });
        }

        // Chat integration
        // Listen for incoming messages
        this.chatHandler = (detail) => {
            this.addChatMessage({
                playerName: detail.playerName,
                message: detail.message,
                steamId: detail.steamId,
                color: detail.color,
            });
        };

        // Chat input
        const chatInput = this.container.querySelector('#lobby-chat-input');
        const chatForm = this.container.querySelector('#lobby-chat-form');

        const sendChat = () => {
            const text = chatInput.value.trim();
            if (text && this.isVisible && this.gameState && isChatOn()) {
                const localPlayer = this.gameState.getLocalPlayer?.() || this.gameState.players?.get(this.gameState.localPlayerId);
                const playerColor = localPlayer?.color || '#a78bfa';
                const msgData = {
                    message: text,
                    playerName: this.gameState.network.playerName,
                    steamId: this.gameState.localPlayerId,
                    color: playerColor,
                    timestamp: Date.now(),
                };
                if (this.gameState.network.isHost) {
                    this.gameState.network.broadcastToAll(MessageTypes.GAME_CHAT, msgData);
                } else if (this.gameState.network.hostSteamId) {
                    this.gameState.network.sendP2PMessage(
                        this.gameState.network.hostSteamId,
                        MessageTypes.GAME_CHAT,
                        msgData,
                    );
                }

                // Add to local history/UI
                rememberChatMessage(this.gameState.chatHistory, msgData);
                this.addChatMessage({ ...msgData, playerName: 'You' });
                chatInput.value = '';
            }
        };

        chatForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            e.stopPropagation();
            sendChat();
        });
        // Keys typed here are chat, not gameplay (Escape is handled by the room first).
        if (chatInput) chatInput.addEventListener('keydown', (e) => e.stopPropagation());
    }

    /**
 * Show the waiting room
 */
    show() {
        if (!this.container) {
            console.error('❌ Waiting room container not created');
            return;
        }
        if (this.isVisible) return;
        this.isVisible = true;
        this.leaving = false;
        this.visibility = new AbortController();
        if (this.chatHandler) {
            this.chatUnsub = onMultiplayerEvent(MULTIPLAYER_EVENTS.CHAT_MESSAGE, this.chatHandler);
        }

        if (!this.gameState) {
            console.warn('⚠️ No game state set for waiting room');
        }

        console.log('📋 Showing waiting room...');
        // A returning room can have a different host. Refresh actions before
        // exposing them, even if a busy renderer delays the first timer.
        // Leave the first batch of avatar work until after the join greeting.
        if (this.gameState?.players && this.gameState?.network) {
            this.updateUI({ refreshPlayers: Boolean(this._lastPlayerListSig) });
        }
        this.container.classList.remove('hidden');
        openLayer(this.container, () => this.leaveLobby(), { fieldsFirst: true });
        this.warnHostIfRelayUnreachable();

        // After the join greeting, before the previous sheet's focus fallback
        // picks the first button (Leave). Respect a chat field or new dialog.
        const { signal } = this.visibility;
        queueMicrotask(() => {
            if (signal.aborted || getTopLayerElement() !== this.container) return;
            if (this.container.contains(document.activeElement)
                || document.getElementById?.('settings-modal')?.classList.contains('visible')) return;
            const primary = [this.$('start-match-btn'), this.$('ready-btn')]
                .find((button) => button && !button.hidden && !button.disabled);
            // The action can be below the fold on a short or previously scrolled room.
            primary?.focus();
        });

        // Pick up initial replies and render history.
        this.initialUpdateTimeout = setTimeout(() => {
            this.initialUpdateTimeout = null;
            if (!this.isVisible || !this.container) return;
            this.updateUI();

            // Load chat history (re-render so a reopened room never duplicates it).
            this.renderChat();
        }, 50);

        // Update every second
        this.updateInterval = setInterval(() => this.updateUI(), 1000);

        // Listen for player list changes and update immediately
        this.playerListChangeHandler = () => {
            console.log('🔄 Player list changed, updating UI...');
            this._logRosterChanges();
            this.updateUI();
        };
        this.playerListChangeUnsub = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.PLAYER_LIST_CHANGED,
            this.playerListChangeHandler,
        );

        // A mute, an unmute or chat turned off redraws the cards' mute buttons and the chat.
        this.chatModerationUnsub?.();
        this.chatModerationUnsub = onChatModerationChange((change) => {
            this._lastPlayerListSig = null;
            this.updatePlayerList();
            this.renderChat();
            const note = chatModerationNote(change);
            if (note) this.addChatMessage(note);
        });

        console.log('✅ Waiting room visible');
    }

    /**
     * A host whose computer cannot reach Steam's relay network is listed, but no join can
     * arrive, so the room would just stay empty. Say so, once for each lobby, and go on hosting
     * (core/steam/relay-network.js, ADR-0023).
     */
    warnHostIfRelayUnreachable() {
        const network = this.gameState?.network;
        const lobbyId = network?.currentLobbyId;
        if (!this.gameState?.isHost || !lobbyId || this.relayCheckedLobbyId === lobbyId) return;
        this.relayCheckedLobbyId = lobbyId;
        warnHostIfRelayUnreachable(network, {
            hosting: () => this.isVisible && this.gameState?.isHost === true
                && this.gameState.network?.currentLobbyId === lobbyId,
            notify: (message) => window.dispatchEvent(new CustomEvent('serenity:toast', {
                detail: { message, type: 'warning' },
            })),
        }).catch(() => {});
    }

    /**
 * Hide the waiting room
 */
    hide() {
        this.isVisible = false;
        this.resetCopyFeedback();
        this.visibility?.abort();
        this.chatUnsub?.();
        this.chatUnsub = null;
        this.container?.classList.add('hidden');
        if (this.container) closeLayer(this.container);

        if (this.initialUpdateTimeout) {
            clearTimeout(this.initialUpdateTimeout);
            this.initialUpdateTimeout = null;
        }

        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }

        // Remove event listener
        if (this.playerListChangeUnsub) {
            this.playerListChangeUnsub();
            this.playerListChangeUnsub = null;
            this.playerListChangeHandler = null;
        }
        this.chatModerationUnsub?.();
        this.chatModerationUnsub = null;
    }

    /**
 * Update UI with current game state
 */
    updateUI({ refreshPlayers = true } = {}) {
        if (!this.gameState) {
            console.warn('⚠️ updateUI called but no gameState');
            return;
        }

        try {
            this.updateControls();
            this.updateMatchInfo();
            if (refreshPlayers) this.updatePlayerList();
        } catch (err) {
            console.error('❌ Error updating waiting room UI:', err);
        }
    }

    /**
     * Who can join this room (core/multiplayer/lobby-type.js). A public or friends room shows
     * its lobby ID to pass on; an invite-only room shows the Invite button and no ID.
     * @param {unknown} type
     */
    setLobbyType(type) {
        const code = this.container?.querySelector('.room-code-display');
        if (code) code.hidden = !lobbySharesItsId(type);
        if (code?.hidden) this.resetCopyFeedback();
        const note = this.$('invite-only-note');
        if (note) note.hidden = type !== 'private';
    }

    resetCopyFeedback() {
        if (!this.copyAttempt) return;
        clearTimeout(this.copyAttempt.timer);
        this.copyAttempt = null;
        const button = this.$('copy-lobby-id');
        button.classList.remove('copied');
        button.setAttribute('aria-label', 'Copy lobby ID');
        button.innerHTML = mpIcon('copy', 16);
        this.setText('lobby-id-hint', SHARE_HINT);
    }

    async copyLobbyId() {
        const id = String(this.gameState?.lobbyId || '');
        if (!this.isVisible || !id || this.$('lobby-id-display')?.textContent !== id
            || this.container.querySelector('.room-code-display')?.hidden) return;

        // A permission prompt can outlive the room or a newer click.
        this.resetCopyFeedback();
        const attempt = { id, timer: null };
        this.copyAttempt = attempt;
        try {
            await navigator.clipboard.writeText(id);
        } catch {
            if (this.copyAttempt === attempt) this.setText('lobby-id-hint', 'Select the ID above to copy it.');
            return;
        }
        if (this.copyAttempt !== attempt) return;
        const button = this.$('copy-lobby-id');
        button.classList.add('copied');
        button.setAttribute('aria-label', 'Lobby ID copied');
        button.innerHTML = mpIcon('check', 16);
        this.setText('lobby-id-hint', 'Lobby ID copied.');
        attempt.timer = setTimeout(() => this.resetCopyFeedback(), 1400);
    }

    /** Write text only when it changed (the room refreshes every second). */
    setText(id, text) {
        const el = this.$(id);
        const value = String(text ?? '');
        if (el && el.textContent !== value) el.textContent = value;
        return el;
    }

    /**
 * Update match info panel
 */
    updateMatchInfo() {
        const config = this.gameState.matchConfig;

        // Max players
        this.setText('max-players-value', `Up to ${config.maxPlayers}`);
        this.setText('max-players-count', config.maxPlayers);

        // Game type: free-for-all (play again at a key) or survivor (rounds)
        this.setText('game-type-value', describeVersusGameType(config));

        // Win condition
        this.setText('win-condition-value', this.getConditionText(config.endCondition));

        // Room Name & ID
        if (this.gameState.lobbyName) this.setText('room-name', this.gameState.lobbyName);
        const id = String(this.gameState.lobbyId || '');
        if (this.copyAttempt && this.copyAttempt.id !== id) this.resetCopyFeedback();
        this.setText('lobby-id-display', id || 'Connecting…');
        const copy = this.$('copy-lobby-id');
        const connecting = !id;
        if (copy && copy.disabled !== connecting) copy.disabled = connecting;

        // Target value
        let targetText = config.endConditionValue;
        if (config.endCondition === 'points') {
            targetText = `${config.endConditionValue * 1000} points`;
        } else if (config.endCondition === 'time') {
            targetText = `${config.endConditionValue} min`;
        } else if (config.endCondition === 'never') {
            targetText = 'None';
        } else if (config.endCondition === 'frags' || config.endCondition === 'lines') {
            targetText = `${config.endConditionValue} ${config.endCondition}`;
        }
        this.setText('win-target-value', targetText);

        // The level rule: a fixed level unless the host turned levelling up on.
        this.setText('level-rule-value', describeMatchLevelRule(config));

        // The attack rules, which only the host chose: a guest reads them here, not in play.
        // One rule to a line (the value's style keeps the line breaks).
        this.setText('attack-rules-value', listVersusAttackRules(config)
            .map((rule) => rule[0].toUpperCase() + rule.slice(1)).join('\n'));

        // Objective summary callout
        this.setText('lobby-objective', config.endCondition === 'never'
            ? 'Endless — the host ends the match'
            : describeGoal(config.endCondition, config.endConditionValue));

        // Host name
        const hostPlayer = Array.from(this.gameState.players.values())
            .find((p) => p.steamId === this.gameState.network.hostSteamId);
        this.setText('host-name-value', hostPlayer ? hostPlayer.name : 'Unknown');
    }

    /**
 * Get condition text
 */
    getConditionText(condition) {
        return conditionLabel(condition);
    }

    /**
 * Update player list
 */
    updatePlayerList() {
        const listEl = this.$('player-list');
        if (!listEl) return;
        const players = Array.from(this.gameState.players.values());

        // Dirty-check: updateUI() calls this every 1000ms AND it fires on every
        // PLAYER_LIST_CHANGED. Without this it re-logged per-player, re-batched avatars,
        // and rebuilt innerHTML once a second even when nothing changed — the console
        // "📊 [LOBBY] Updating player list" flood. Skip all of it when the roster is
        // visually identical (covers name/ready/color/host/local/count changes).
        const hostId = this.gameState.network?.hostSteamId;
        const localId = this.gameState.localPlayerId;
        const roster = players
            .map((p) => `${p.steamId}:${p.name}:${p.isReady ? 1 : 0}:${p.color}:${p.steamId === hostId ? 1 : 0}:${isMuted(p.steamId) ? 1 : 0}`)
            .sort()
            .join('|');
        const sig = `${players.length}@${localId || ''}@${this.gameState.matchConfig?.maxPlayers || ''}|${roster}`;
        if (sig === this._lastPlayerListSig) return;
        this._lastPlayerListSig = sig;

        console.log(`📊 [LOBBY] Updating player list: ${players.length} players`);

        // Update count
        this.setText('player-count', players.length);

        // Each card requests its avatar through the shared Steam queue.
        // Clear and rebuild player cards with real avatars (keep focus on a kick or mute
        // button that survives the rebuild).
        const focusedKey = listEl.contains(document.activeElement)
            ? document.activeElement.dataset.focusKey : null;
        const keepFocus = (button) => {
            if (focusedKey && focusedKey === button.dataset.focusKey) queueMicrotask(() => button.focus({ preventScroll: true }));
        };
        listEl.innerHTML = '';
        // A seat rises in once, when its player arrives; a rebuild keeps the others still.
        const seated = this._seatedIds || new Set();
        this._seatedIds = new Set(players.map((p) => p.steamId));

        players.forEach((player) => {
            const isHost = player.steamId === this.gameState.network.hostSteamId;
            const isLocal = player.steamId === this.gameState.localPlayerId;
            const isReady = player.isReady || isHost;
            const playerColor = sanitizeCssColor(player.color, '#808080');

            const muted = !isLocal && isMuted(player.steamId);
            const cardEl = document.createElement('div');
            cardEl.className = `lobby-player-card ${isReady ? 'ready' : 'not-ready'} ${isLocal ? 'local' : ''} ${isHost ? 'host' : ''} ${muted ? 'muted' : ''} ${seated.has(player.steamId) ? '' : 'is-new'}`.replace(/\s+/g, ' ').trim();
            cardEl.style.setProperty('--player-color', playerColor);
            cardEl.setAttribute('role', 'listitem');

            // Player hue along the top edge
            const colorStrip = document.createElement('div');
            colorStrip.className = 'player-color-strip';
            colorStrip.setAttribute('aria-hidden', 'true');
            cardEl.appendChild(colorStrip);

            // Avatar + name, with a non-empty fallback so a card is never nameless.
            const displayName = player.name || (isLocal ? 'You' : 'Player');
            const playerCard = createPlayerCard({
                steamId: player.steamId,
                name: displayName,
                color: playerColor,
                size: 'medium',
                showName: true,
                vertical: true,
            });
            if (playerCard) {
                breakNameAtJoins(playerCard.querySelector?.('.mp-avatar-card__name'), displayName);
                cardEl.appendChild(playerCard);
            }

            // Role: host / you / player
            const statusEl = document.createElement('div');
            statusEl.className = 'player-status';
            const roles = [isHost ? 'Host' : '', isLocal ? 'You' : '', muted ? 'Muted' : ''].filter(Boolean);
            statusEl.innerHTML = `${isHost ? mpIcon('crown', 13) : ''}<span>${roles.join(' · ') || 'Player'}</span>`;
            cardEl.appendChild(statusEl);

            // Ready state in words
            const badgeEl = document.createElement('div');
            badgeEl.className = 'player-ready-badge';
            badgeEl.textContent = isReady ? 'Ready' : 'Not ready';
            cardEl.appendChild(badgeEl);

            // Host admin: remove any OTHER player (host-only, never self/host).
            if (this.gameState.isHost && !isHost && !isLocal && this.gameState.kickPlayer) {
                const kickBtn = document.createElement('button');
                kickBtn.type = 'button';
                kickBtn.className = 'player-kick-btn';
                kickBtn.dataset.steamId = player.steamId;
                kickBtn.dataset.focusKey = `kick:${player.steamId}`;
                kickBtn.setAttribute('aria-label', `Remove ${displayName} from the lobby`);
                kickBtn.innerHTML = mpIcon('remove', 16);
                kickBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    const { signal } = this.visibility;
                    const confirmed = await confirmSheet({
                        signal,
                        eyebrow: 'Host',
                        title: `Remove ${displayName}?`,
                        message: 'They leave this lobby now.',
                        confirmLabel: 'Remove',
                        cancelLabel: 'Keep',
                    });
                    if (confirmed && !signal.aborted && this.gameState.isHost) {
                        this.gameState.kickPlayer(player.steamId);
                    }
                });
                cardEl.appendChild(kickBtn);
                keepFocus(kickBtn);
            }

            // Anyone else's chat can be muted, on this computer only (chat-moderation.js).
            if (!isLocal && player.steamId) {
                const muteBtn = document.createElement('button');
                muteBtn.type = 'button';
                muteBtn.className = 'player-mute-btn';
                muteBtn.dataset.steamId = player.steamId;
                muteBtn.dataset.focusKey = `mute:${player.steamId}`;
                muteBtn.setAttribute('aria-pressed', String(muted));
                muteBtn.setAttribute('aria-label', `Mute ${displayName}'s chat`);
                muteBtn.title = muted ? `Unmute ${displayName}` : `Mute ${displayName}`;
                muteBtn.innerHTML = chatIcon(muted ? 'mute' : 'volume', 16);
                muteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    setPlayerMuted(player.steamId, displayName, !muted);
                });
                cardEl.appendChild(muteBtn);
                keepFocus(muteBtn);

                // Beside it: their Steam profile, where Steam's own block and report tools are.
                const profileBtn = createSteamProfileButton(player.steamId, displayName, {
                    className: 'player-profile-btn', size: 16,
                });
                if (profileBtn) {
                    profileBtn.dataset.focusKey = `profile:${player.steamId}`;
                    cardEl.appendChild(profileBtn);
                    keepFocus(profileBtn);
                }
            }

            listEl.appendChild(cardEl);
        });

        // Empty seats up to max capacity, so the grid always reads as N/max; the grid lays the
        // seats out by their count (keystone-multiplayer.css).
        const maxPlayers = Math.min(8, parseInt(this.gameState.matchConfig?.maxPlayers, 10) || players.length || 8);
        listEl.dataset.seats = String(Math.max(maxPlayers, players.length));
        for (let i = players.length; i < maxPlayers; i++) {
            const slot = document.createElement('div');
            slot.className = 'lobby-player-card empty-slot';
            slot.setAttribute('role', 'listitem');
            slot.innerHTML = `<div class="empty-slot-icon" aria-hidden="true">${mpIcon('plus', 18)}</div><div class="empty-slot-label">Open seat</div>`;
            listEl.appendChild(slot);
        }
    }

    /**
 * Update control buttons
 */
    updateControls() {
        const { isHost } = this.gameState;
        const players = Array.from(this.gameState.players.values());
        const hostId = this.gameState.network.hostSteamId;
        const readyCount = players.filter((p) => p.isReady || p.steamId === hostId).length;
        const minPlayers = 2; // Minimum 2 players to start

        // Ready meter: one cell per player, filled when ready (ready first).
        const total = players.length;
        const meter = this.$('ready-progress-fill');
        if (meter) {
            const cells = '<i class="is-filled"></i>'.repeat(readyCount) + '<i></i>'.repeat(total - readyCount);
            if (meter.innerHTML !== cells) meter.innerHTML = cells;
            meter.classList.toggle('all-ready', total > 0 && readyCount === total);
            const label = `${readyCount} of ${total} players ready`;
            if (meter.getAttribute('aria-label') !== label) meter.setAttribute('aria-label', label);
        }
        const watching = this.gameState.getSpectatorCount ? this.gameState.getSpectatorCount() : 0;
        this.setText('ready-progress-label', `${readyCount} of ${total} ready${watching > 0 ? ` · ${watching} watching` : ''}`);

        const readyBtn = this.$('ready-btn');
        const startBtn = this.$('start-match-btn');
        const waitingText = this.$('waiting-text');
        if (!readyBtn || !startBtn || !waitingText) return;

        const hideReady = Boolean(isHost || this.gameState.isSpectator);
        if (readyBtn.hidden !== hideReady) readyBtn.hidden = hideReady;
        if (startBtn.hidden !== !isHost) startBtn.hidden = !isHost;

        let showReady = false;
        if (isHost) {
            // The host can START as soon as there are >=2 players — readiness
            // is a courtesy signal, not a hard gate. One AFK/unready peer no longer blocks the
            // whole lobby; unready peers still receive the seed and start with everyone.
            const notReady = players.length - readyCount;
            const disabled = total < minPlayers;
            if (startBtn.disabled !== disabled) startBtn.disabled = disabled;

            if (players.length < minPlayers) {
                const missing = minPlayers - players.length;
                this.setText('waiting-text', `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}`);
            } else if (notReady === 0) {
                this.setText('waiting-text', 'Everyone is ready.');
                showReady = true;
            } else {
                this.setText('waiting-text', `${notReady} ${notReady === 1 ? 'player is' : 'players are'} not ready — you can start anyway.`);
            }
        } else if (this.gameState.isSpectator) {
            // Watching: not in the roster, so there is nothing to ready.
            this.setText('waiting-text', 'You are watching. The match starts when the host is ready.');
        } else {
            const localPlayer = this.gameState.getLocalPlayer();
            const ready = Boolean(localPlayer && localPlayer.isReady);
            if (readyBtn.textContent !== (ready ? 'Not ready' : 'Ready')) readyBtn.textContent = ready ? 'Not ready' : 'Ready';
            if (readyBtn.getAttribute('aria-pressed') !== String(ready)) {
                readyBtn.setAttribute('aria-pressed', String(ready));
            }
            readyBtn.classList.toggle('ready', ready);
            // Ready is the primary action until it is done; then undoing it is quiet.
            readyBtn.classList.toggle('sb-btn--primary', !ready);
            this.setText('waiting-text', ready ? 'You are ready. Waiting for the host to start.' : 'Press Ready when you are set.');
            showReady = ready;
        }
        const status = showReady ? 'waiting-indicator ready' : 'waiting-indicator';
        if (waitingText.className !== status) waitingText.className = status;
    }

    /**
 * Toggle ready state
 */
    toggleReady() {
        if (!this.isVisible || this.gameState.isHost || this.gameState.isSpectator) return;
        const localPlayer = this.gameState.getLocalPlayer();
        if (!localPlayer) return;

        const newReadyState = !localPlayer.isReady;
        this.gameState.setReady(newReadyState);

        // Add chat message
        this.addChatMessage(`You are ${newReadyState ? 'ready' : 'not ready'}.`);

        // Update UI immediately
        this.updateUI();
        this._logRosterChanges();
    }

    /**
 * Start the match (host only)
 */
    startMatch() {
        if (!this.isVisible) return;
        if (!this.gameState.isHost) {
            console.warn('Only host can start match');
            return;
        }

        const players = Array.from(this.gameState.players.values());
        const readyCount = players.filter((p) => p.isReady || p.steamId === this.gameState.network.hostSteamId).length;

        if (players.length < 2) {
            // The button is disabled below two players; say why if it is reached anyway.
            this.setText('waiting-text', 'A match needs at least two players.');
            return;
        }

        // No all-ready gate: the host may start with >=2 players even if some haven't readied
        // (a drop-in feel). Unready peers still get LOBBY_GAME_START + the seed.
        if (readyCount < players.length) {
            console.log(`🚀 Host starting with ${players.length - readyCount} player(s) not ready`);
        }

        console.log('🚀 Host starting match!');

        // Start the match - this will trigger countdown
        this.gameState.startMatch();

        // Hide waiting room
        this.hide();

    // Note: Don't call onMatchStart callback here!
    // The callback will be triggered by MATCH_STARTED event after countdown completes
    // This ensures host follows the same flow as peers (countdown -> setup UI)
    }

    /**
 * Leave the lobby (asks first, in-app)
 */
    async leaveLobby() {
        if (this.leaving || !this.isVisible) return;
        const { signal } = this.visibility;
        this.leaving = true;
        const confirmed = await confirmSheet({
            signal,
            eyebrow: 'Online versus',
            title: 'Leave this lobby?',
            message: this.gameState?.isHost
                ? 'You are the host. You will return to the match list.'
                : 'You will return to the match list.',
            confirmLabel: 'Leave',
            cancelLabel: 'Stay',
        });
        if (signal.aborted) return;
        this.leaving = false;
        if (!confirmed || !this.isVisible) return;

        console.log('👋 Leaving lobby');

        // Cleanup
        if (this.gameState) {
            this.gameState.cleanup();
        }

        // Hide waiting room
        this.hide();

        // Call callback to return to lobby browser
        if (this.onLeaveLobby) {
            this.onLeaveLobby();
        }
    }

    /**
   * Get a player's color from the game state
   * @param {string} steamId - The player's Steam ID
   * @returns {string|null} The player's color hex code or null
   */
    getPlayerColor(steamId) {
        if (!steamId || !this.gameState?.players) return null;
        const player = this.gameState.players.get(steamId);
        return player?.color || null;
    }

    /**
   * Add a chat line, if this player is shown it (chat-moderation.js).
   * @param {Object|string} message - { playerName, message, steamId, color }, or a string for the
   *   game's own line (invites, mutes)
   */
    addChatMessage(message) {
        if (!this.container) return;
        const chatEl = this.container.querySelector('#lobby-chat-messages');
        appendChatMessage(chatEl, message, this.chatLogOptions());
    }

    /** Draw the whole chat from the game state's history (chat-moderation.js filters it). */
    renderChat() {
        const chatEl = this.container?.querySelector('#lobby-chat-messages');
        if (!chatEl) return;
        renderChatLog(chatEl, [WELCOME, ...(this.gameState?.chatHistory || [])], this.chatLogOptions());
    }

    chatLogOptions() {
        return {
            keepWelcome: true,
            localPlayerId: this.gameState?.localPlayerId,
            colorOf: (steamId) => this.getPlayerColor(steamId),
        };
    }

    /**
 * Append an entry to the lobby Activity Log.
 */
    addActivityLogEntry(text, type = 'info') {
        if (!this.container) return;
        const listEl = this.container.querySelector('#activity-log-list');
        if (!listEl) return;
        const entry = document.createElement('div');
        entry.className = `activity-log-entry activity-${type}`;
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        entry.innerHTML = `<span class="activity-dot" aria-hidden="true"></span><span class="activity-text">${this.escapeHtml(text)}</span><span class="activity-time">${time}</span>`;
        listEl.appendChild(entry);
        if (listEl.childElementCount > CHAT_HISTORY_LIMIT) listEl.firstElementChild.remove();
        listEl.scrollTop = listEl.scrollHeight;
    }

    /**
 * Diff the roster against the last snapshot and log join / leave / ready changes.
 */
    _logRosterChanges() {
        if (!this.gameState) return;
        const hostId = this.gameState.network?.hostSteamId;
        const next = new Map();
        Array.from(this.gameState.players.values()).forEach((p) => {
            next.set(p.steamId, { name: p.name, ready: !!(p.isReady || p.steamId === hostId) });
        });

        // First sync: seed the snapshot, then log everyone ALREADY present so a client that
        // joins an existing lobby sees the full roster (host + others) instead of an empty
        // Activity Log. This makes the log consistent for EVERYONE — not just whoever was
        // watching from the moment the lobby opened.
        if (!this._activitySnapshot) {
            this._activitySnapshot = next;
            this.addActivityLogEntry('Lobby open — waiting for players', 'info');
            next.forEach((info) => this.addActivityLogEntry(`${info.name} joined`, 'join'));
            return;
        }

        next.forEach((info, id) => {
            const prev = this._activitySnapshot.get(id);
            if (!prev) {
                this.addActivityLogEntry(`${info.name} joined`, 'join');
            } else if (prev.ready !== info.ready) {
                this.addActivityLogEntry(`${info.name} ${info.ready ? 'is ready' : 'is not ready'}`, info.ready ? 'ready' : 'unready');
            }
        });
        this._activitySnapshot.forEach((info, id) => {
            if (!next.has(id)) this.addActivityLogEntry(`${info.name} left`, 'leave');
        });
        this._activitySnapshot = next;
    }

    /**
 * Escape HTML
 */
    escapeHtml(text) {
        return escapeHtml(text);
    }

    /**
 * Destroy the waiting room
 */
    destroy() {
        this.hide();
        this.container?.remove();
        this.container = null;
    }
}
