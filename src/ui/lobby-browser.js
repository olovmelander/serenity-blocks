/**
 * Lobby Browser UI — "Online versus" (Keystone sheet).
 *
 * Displays available multiplayer lobbies and allows players to:
 * - Browse available matches (players as a cell meter, condition and status in words)
 * - Create new matches (the one primary action)
 * - Join, drop into a game under way, or watch
 * - Join a friend's match by its lobby ID
 *
 * Escape, B and the head's Close return to the main menu (the foot's Back did the same and
 * went, 2026-11-30). A failed join keeps
 * the browser open with the reason inline (`showError`).
 * Styles: public/styles/keystone-multiplayer.css (#lobby-browser).
 */
import {
    closeLayer, conditionLabel, describeGoal, focusSoon, mpIcon, openLayer,
} from './components/mp-sheet.js';
import { escapeHtml } from '../utils/dom-safety.js';
import { compareMatchCompatibility } from '../core/network/match-compatibility.js';
import { describeVersusGameType, VERSUS_GAME_TYPES } from '../core/multiplayer/versus-rules.js';
import { describeVersusAttackStyle, VERSUS_ATTACK_STYLES } from '../core/multiplayer/versus-attack-style.js';

const MAX_METER_CELLS = 8;

/**
 * What kind of room a listed match is, from what its host published: "Free-for-all",
 * "Survivor · Blind". Standard attacks go unsaid. A room that published neither says nothing.
 * @param {{ gameType?: unknown, attackStyle?: unknown }} lobby
 */
export function describeLobbyKind(lobby) {
    const words = [];
    if (VERSUS_GAME_TYPES.includes(/** @type {any} */ (lobby.gameType))) words.push(describeVersusGameType(lobby));
    if (VERSUS_ATTACK_STYLES.includes(/** @type {any} */ (lobby.attackStyle)) && lobby.attackStyle !== 'standard') {
        words.push(describeVersusAttackStyle(lobby));
    }
    return words.join(' · ');
}

/**
 * When a player who drops into a match under way gets to play, by its game type.
 * @param {{ gameType?: unknown }} lobby
 */
function dropInPromise(lobby) {
    if (lobby.gameType === 'ffa') return ' — you play at a key press';
    if (lobby.gameType === 'survivor') return ' — you play from the next round';
    return '';
}

export class LobbyBrowser {
    constructor(steamNetworking, onJoinLobby, onCreateLobby, onCancel = null) {
        this.steam = steamNetworking;
        this.onJoinLobby = onJoinLobby;
        this.onCreateLobby = onCreateLobby;
        this.onCancel = onCancel;

        this.container = null;
        this.refreshInterval = null;
        this.refreshPromise = null;
        this.refreshGeneration = 0;
        this.visibilityGeneration = 0;
        this.isVisible = false;
        this.destroyed = false;
        this.lobbies = [];
        this.joining = false;

        this.createUI();
    }

    /**
   * Create the lobby browser UI
   */
    createUI() {
        this.container = document.createElement('div');
        this.container.id = 'lobby-browser';
        this.container.className = 'lobby-browser sb-mp-screen hidden';

        this.container.innerHTML = `
      <div class="lobby-browser-overlay" aria-hidden="true"></div>
      <div class="sb-mp-sheet lobby-browser-modal" role="dialog" aria-modal="true"
           aria-labelledby="lobby-browser-title" aria-describedby="lobby-browser-lede">
        <div class="sb-mp-sheet__panel">
          <header class="lobby-browser-header sb-mp-sheet__header sb-sheet__head">
            <div class="sb-mp-sheet__heading sb-sheet__titles">
              <p class="sb-eyebrow">Stack · Online versus</p>
              <h2 class="sb-mp-sheet__title sb-sheet__title" id="lobby-browser-title">Online versus</h2>
              <p class="sb-mp-sheet__lede" id="lobby-browser-lede">Join an open match, drop into one under way, or create your own.</p>
            </div>
            <button type="button" class="sb-btn sb-sheet__close sb-mp-close" id="close-lobby-browser" aria-label="Close and return to the menu"><span>Close</span><kbd class="sb-kbd" data-key aria-hidden="true">Esc</kbd><kbd class="sb-kbd" data-pad aria-hidden="true">B</kbd></button>
          </header>

          <!-- The matches first; joining a friend by ID is the way in when the list can't
               show their match (Steam filters it by region), under the list. -->
          <div class="lobby-browser-controls sb-mp-toolbar">
            <h3 class="lobby-browser-controls__title" id="lobby-list-title">Open matches</h3>
            <button type="button" class="sb-btn sb-btn--quiet lobby-refresh" id="refresh-lobbies-btn">${mpIcon('refresh', 16)}<span>Refresh</span></button>
          </div>

          <p id="lobby-refresh-error" class="sb-mp-alert" role="alert" hidden>
            Could not refresh matches. Check Steam and try again.
          </p>
          <div class="lobby-list-container sb-mp-sheet__body">
            <div class="lobby-list-header" aria-hidden="true">
              <span class="col-name">Match</span>
              <span class="col-players">Players</span>
              <span class="col-condition">Win condition</span>
              <span class="col-status">Status</span>
              <span class="col-action"></span>
            </div>
            <div class="lobby-list" id="lobby-list" role="list" aria-labelledby="lobby-list-title">
              ${this.emptyStateHtml(true)}
            </div>
          </div>

          <form class="lobby-join-by-id" id="join-by-id-form" novalidate>
            <label class="sb-mp-field__label" for="join-by-id-input">Join by lobby ID</label>
            <div class="lobby-join-by-id__row">
              <input type="text" id="join-by-id-input" class="sb-mp-input"
                placeholder="Paste a friend's lobby ID"
                maxlength="32" inputmode="numeric" autocomplete="off" spellcheck="false"
                aria-describedby="join-by-id-hint join-by-id-error" />
              <button type="submit" class="sb-btn lobby-join-by-id__btn" id="join-by-id-btn">${mpIcon('join', 16)}<span>Join</span></button>
            </div>
            <p class="join-by-id-hint sb-mp-help" id="join-by-id-hint">The host of a public or friends match sees the ID in their waiting room. Steam invites and Join game work too.</p>
            <p class="join-by-id-error sb-mp-alert" id="join-by-id-error" role="alert" hidden></p>
          </form>

          <footer class="lobby-browser-footer sb-mp-sheet__footer">
            <ul class="sb-hints sb-mp-sheet__hints" aria-hidden="true">
              <li><kbd class="sb-kbd" data-key>Esc</kbd><kbd class="sb-kbd" data-pad>B</kbd>Close</li>
              <li><kbd class="sb-kbd" data-key>Tab</kbd>Move</li>
            </ul>
            <p class="lobby-count sb-mp-count" aria-live="polite"><span id="lobby-count">0</span> <span class="lobby-count__label">matches listed</span></p>
            <div class="sb-mp-sheet__actions">
              <button type="button" class="sb-btn sb-btn--primary" id="create-match-btn">${mpIcon('plus', 16)}<span>Create match</span></button>
            </div>
          </footer>
        </div>
      </div>
    `;

        // Add to DOM
        document.body.appendChild(this.container);

        // Setup event listeners
        this.setupEventListeners();
    }

    emptyStateHtml(searching = false) {
        const title = searching ? 'Finding matches…' : 'No open matches right now';
        return `
        <div class="lobby-list-empty" role="listitem">
          <span class="lobby-list-empty__icon" aria-hidden="true">${mpIcon('search', 26)}</span>
          <p class="lobby-list-empty__title">${title}</p>
          <p class="text-muted">Create a match or join a friend with their lobby ID.</p>
        </div>`;
    }

    /**
   * Setup event listeners
   */
    setupEventListeners() {
        this.container.querySelector('#close-lobby-browser').addEventListener('click', () => this.cancel());
        this.container.querySelector('.lobby-browser-overlay').addEventListener('click', () => this.cancel());
        this.container.querySelector('#create-match-btn').addEventListener('click', () => this.showCreateMatchModal());
        this.container.querySelector('#refresh-lobbies-btn').addEventListener('click', () => this.refresh());

        // Join-by-ID (room code) — the reliable cross-machine path that does not
        // depend on the public lobby list (which Steam region-filters and caps).
        const joinIdForm = this.container.querySelector('#join-by-id-form');
        const joinIdInput = this.container.querySelector('#join-by-id-input');
        joinIdForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.joinById();
        });
        if (joinIdInput) {
            joinIdInput.addEventListener('keydown', (e) => {
                // Keep keystrokes out of the global game hotkey handlers (Escape still
                // reaches the browser's back handler, which runs first).
                e.stopPropagation();
            });
            joinIdInput.addEventListener('input', () => this.clearJoinError());
        }

        // One delegated handler for every row action (rows re-render).
        this.container.querySelector('#lobby-list')?.addEventListener('click', (e) => {
            const button = e.target.closest?.('button[data-lobby-id]');
            if (!button || button.disabled) return;
            const { lobbyId } = button.dataset;
            this.joinLobby(lobbyId, { asSpectator: button.classList.contains('btn-watch') });
        });
    }

    /**
   * Join a lobby from the pasted Lobby ID (room code). Steam lobby IDs are
   * numeric, so we strip everything else to tolerate stray spaces/quotes.
   */
    joinById() {
        const input = this.container.querySelector('#join-by-id-input');
        const raw = (input?.value || '').trim();
        const id = raw.replace(/\D/g, '');

        if (!id) {
            this.showJoinError('Enter a lobby ID — it is a number.');
            input?.focus();
            return;
        }

        this.clearJoinError();
        // Reuse the same join path as the lobby list.
        this.joinLobby(id);
    }

    showJoinError(message) {
        const el = this.container?.querySelector('#join-by-id-error');
        if (!el) return;
        el.textContent = message;
        el.hidden = false;
        this.container.querySelector('#join-by-id-input')?.setAttribute?.('aria-invalid', 'true');
    }

    clearJoinError() {
        const el = this.container?.querySelector('#join-by-id-error');
        if (!el || el.hidden !== false) return; // nothing showing
        el.hidden = true;
        el.textContent = '';
        this.container.querySelector('#join-by-id-input')?.removeAttribute?.('aria-invalid');
    }

    /** A join or watch that failed: the browser stays open and says why. */
    showError(message) {
        this.showJoinError(message);
    }

    // Keep the last good list usable during outages. Avoid repeating a screen reader
    // alert every five seconds or displacing an unrelated Join by ID message.
    setRefreshFailed(failed) {
        const notice = this.container?.querySelector('#lobby-refresh-error');
        const hidden = !failed;
        if (notice && notice.hidden !== hidden) notice.hidden = hidden;
    }

    /**
   * Show the lobby browser
   */
    async show({ waitForRefresh = true } = {}) {
        if (this.destroyed) return;
        if (!this.isVisible) {
            this.isVisible = true;
            this.visibilityGeneration += 1;
            this.container.querySelector('#lobby-list').setAttribute('aria-busy', 'true');
            this.container.classList.remove('hidden');
            this.clearJoinError();
            this.setRefreshFailed(false);
            openLayer(this.container, () => this.cancel());
            focusSoon(() => this.container?.querySelector('#create-match-btn'));
        }
        const listing = this.refresh();
        if (waitForRefresh) await listing;
    }

    /**
   * Hide the lobby browser
   */
    hide() {
        this.isVisible = false;
        this.visibilityGeneration += 1;
        this.container?.classList.add('hidden');
        if (this.container) closeLayer(this.container);

        // Stop auto-refresh
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }
    }

    /**
   * Cancel the lobby browser (hide and trigger cancel callback)
   */
    async cancel() {
        this.hide();

        if (this.onCancel) {
            console.log('[LobbyBrowser] Triggering cancel callback');
            await this.onCancel();
            console.log('[LobbyBrowser] Cancel callback completed');
        }
    }

    /**
   * Refresh lobby list
   */
    refresh() {
        if (this.destroyed) return Promise.resolve();
        const generation = this.visibilityGeneration;
        if (this.refreshPromise) {
            if (this.refreshGeneration === generation) return this.refreshPromise;
            // Reopening waits for the retired request before fetching fresh data;
            // repeated refresh clicks never overlap Steam requests.
            return this.refreshPromise.then(() => {
                if (!this.destroyed && generation === this.visibilityGeneration) return this.refresh();
                return undefined;
            });
        }
        this.refreshGeneration = generation;
        this.refreshPromise = Promise.resolve()
            .then(() => this.steam.getLobbies())
            .then((lobbies) => {
                if (this.destroyed || generation !== this.visibilityGeneration) return;
                this.lobbies = lobbies;
                this.renderLobbies();
                const countEl = this.container.querySelector('#lobby-count');
                const count = String(this.lobbies.length);
                if (countEl.textContent !== count) countEl.textContent = count;
                const labelEl = this.container.querySelector('.lobby-count__label');
                const label = this.lobbies.length === 1 ? 'match listed' : 'matches listed';
                if (labelEl && labelEl.textContent !== label) labelEl.textContent = label;
                this.setRefreshFailed(false);
            })
            .catch((err) => {
                if (this.isVisible && !this.destroyed && generation === this.visibilityGeneration) {
                    this.setRefreshFailed(true);
                }
                console.error('Failed to refresh lobbies:', err);
            })
            .finally(() => {
                this.refreshPromise = null;
                // Only the first reply for the current visit can arm the poll. A player may
                // already have followed an invite or opened Create while Steam was searching.
                if (!this.isVisible || this.destroyed || generation !== this.visibilityGeneration) return;
                if (this.refreshInterval === null) {
                    this.container.querySelector('#lobby-list').removeAttribute('aria-busy');
                    this.refreshInterval = setInterval(() => this.refresh(), 5000);
                }
            });
        return this.refreshPromise;
    }

    /**
   * Render lobby list
   */
    renderLobbies() {
        const listEl = this.container.querySelector('#lobby-list');
        const signature = JSON.stringify(this.lobbies.map((lobby) => [
            lobby.id, lobby.name, lobby.hostName, this.getMaxPlayers(lobby),
            this.getPlayerCount(lobby), this.getLobbyStatus(lobby), lobby.endCondition || 'frags',
            lobby.endConditionValue ?? null, lobby.gameType ?? null, lobby.attackStyle ?? null,
            lobby.compatibility ?? null,
        ]));
        if (signature === this.lastLobbyRenderSignature) return;
        this.lastLobbyRenderSignature = signature;

        // Follow the same room and action through a refresh, including a change in scroll position.
        // If it vanished, a pending key or pad press must never join a different room.
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        const focused = active && listEl.contains(active)
            ? { id: active.dataset?.lobbyId, watch: active.classList?.contains('btn-watch') }
            : null;

        if (this.lobbies.length === 0) {
            listEl.innerHTML = this.emptyStateHtml();
        } else {
            listEl.innerHTML = this.lobbies.map((lobby) => this.lobbyRowHtml(lobby)).join('');
        }
        if (focused) {
            const rows = Array.from(listEl.querySelectorAll('button:not([disabled])'));
            const again = rows.find((button) => button.dataset.lobbyId === focused.id
                && button.classList.contains('btn-watch') === focused.watch);
            (again || this.container.querySelector('#refresh-lobbies-btn'))?.focus();
        }
    }

    lobbyRowHtml(lobby) {
        const max = this.getMaxPlayers(lobby);
        const current = this.getPlayerCount(lobby);
        const status = this.getLobbyStatus(lobby);
        const condition = lobby.endCondition || 'frags';
        const joinable = this.canJoinLobby(lobby);
        // An IN-PROGRESS game with a free slot can be DROPPED INTO: you join as a waiting
        // player and spawn at the next round (same shared seed). Reuses the .btn-join path.
        const canDropIn = status === 'playing' && current < max;
        const id = this.escapeHtml(lobby.id);
        const name = this.escapeHtml(lobby.name || 'Unnamed match');
        // A room on another version of the game cannot be played or watched from this one:
        // say which side has to update instead of offering a join that would be refused.
        const build = this.getLobbyBuild(lobby);
        let actionBtn;
        if (build !== 'same') {
            const [label, reason] = build === 'newer'
                ? ['Update to join', `${name} runs a newer version of Serenity Blocks. Update the game to join.`]
                : ['Older version', `${name} is hosted on an older version of Serenity Blocks. Ask the host to update.`];
            actionBtn = `<button type="button" class="sb-btn lobby-action btn-disabled btn-other-version" disabled aria-label="${reason}" title="${reason}">${label}</button>`;
        } else if (joinable) {
            actionBtn = `<button type="button" class="sb-btn lobby-action btn-join" data-lobby-id="${id}" aria-label="Join ${name}">${mpIcon('join', 16)}<span>Join</span></button>`;
        } else if (canDropIn) {
            actionBtn = `<button type="button" class="sb-btn lobby-action btn-join btn-dropin" data-lobby-id="${id}" aria-label="Drop in to ${name}${dropInPromise(lobby)}">${mpIcon('dropin', 16)}<span>Drop in</span></button>`;
        } else {
            const disabledLabel = status === 'finished' ? 'Finished' : 'Full';
            actionBtn = `<button type="button" class="sb-btn lobby-action btn-disabled" disabled>${disabledLabel}</button>`;
        }

        const cells = Math.min(max, MAX_METER_CELLS);
        const filled = Math.round((Math.min(current, max) / max) * cells);
        const meter = Array.from({ length: cells }, (_, i) => (i < filled ? '<i class="is-filled"></i>' : '<i></i>')).join('');
        const goal = lobby.endConditionValue ? describeGoal(condition, lobby.endConditionValue) : conditionLabel(condition);
        // Under the name: what kind of room it is, then who hosts it.
        const about = [
            describeLobbyKind(lobby),
            lobby.hostName ? `Hosted by ${lobby.hostName}` : '',
        ].filter(Boolean).join(' · ');
        const watchBtn = build === 'same'
            ? `<button type="button" class="sb-btn sb-btn--quiet lobby-action btn-watch" data-lobby-id="${id}" aria-label="Watch ${name}">${mpIcon('watch', 16)}<span>Watch</span></button>`
            : '';

        return `
      <div class="lobby-item status-${this.escapeHtml(status)}" data-lobby-id="${id}" role="listitem">
        <span class="col-name">
          <strong>${name}</strong>
          ${about ? `<span class="lobby-host">${this.escapeHtml(about)}</span>` : ''}
        </span>
        <span class="col-players">
          <span class="sb-meter lobby-capacity" role="img" aria-label="${current} of ${max} players">${meter}</span>
          <span class="player-count">${current}/${max}</span>
        </span>
        <span class="col-condition">${this.escapeHtml(goal)}</span>
        <span class="col-status">
          <span class="sb-chip status-badge status-${this.escapeHtml(status)}">${this.getStatusText(status)}</span>
        </span>
        <span class="col-action">
          ${actionBtn}
          ${watchBtn}
        </span>
      </div>
    `;
    }

    /**
   * Resolve the current player count from whichever field the source provides.
   * Mock lobbies expose `players`; live game state uses `playerCount`.
   */
    getPlayerCount(lobby) {
        // Steam's counts are BigInt (steamworks.js); the list does arithmetic and JSON on them.
        return Number(lobby.players ?? lobby.playerCount ?? lobby.currentPlayers ?? 0) || 0;
    }

    /** A lobby's seats (Steam's limit is a BigInt, or null for none). */
    getMaxPlayers(lobby) {
        return Number(lobby.maxPlayers) || 8;
    }

    /**
     * How the room's build stands against this one, from the number its host published
     * (core/network/match-compatibility.js): 'same', 'older' or 'newer'.
     */
    getLobbyBuild(lobby) {
        return compareMatchCompatibility(lobby.compatibility);
    }

    /**
   * Steam can report a fresh member count alongside older room metadata.
   * Respect a closed room and keep the phase visible even when all seats fill.
   */
    getLobbyStatus(lobby) {
        const { status } = lobby;
        if (status === 'playing' || status === 'finished' || status === 'full') return status;
        if (this.getPlayerCount(lobby) >= this.getMaxPlayers(lobby)) return 'full';
        return status === 'waiting' ? 'waiting' : 'open';
    }

    /**
   * Check if player can join lobby
   */
    canJoinLobby(lobby) {
        if (this.getLobbyBuild(lobby) !== 'same') return false;
        const status = this.getLobbyStatus(lobby);
        return status === 'open' || status === 'waiting';
    }

    /**
   * Get status text
   */
    getStatusText(status) {
        const statusMap = {
            open: 'Open',
            waiting: 'Open',
            full: 'Full',
            playing: 'In progress',
            finished: 'Finished',
        };
        return statusMap[status] || 'Open';
    }

    /** Whether a match is in the public list as last fetched: such a match is public. */
    lists(lobbyId) {
        return this.lobbies.some((lobby) => String(lobby.id) === String(lobbyId));
    }

    /**
   * Join a lobby. When the join fails the browser stays open with the reason inline.
   */
    async joinLobby(lobbyId, options = {}) {
        if (this.joining) return;
        this.joining = true;
        const asSpectator = !!options.asSpectator;
        this.clearJoinError();
        try {
            console.log(`🚀 ${asSpectator ? 'Watching' : 'Joining'} lobby: ${lobbyId}`);

            if (this.onJoinLobby) await this.onJoinLobby(lobbyId, { asSpectator });
            // The mode hides the browser to join; when a join fails it shows the browser
            // again with the reason (showError) — then the browser must stay.
            if (this.isVisible) return;

            this.hide();
        } catch (err) {
            console.error('Failed to join lobby:', err);
            if (!this.destroyed && !this.isVisible) await this.show();
            this.showError(`Could not ${asSpectator ? 'watch' : 'join'} that match. ${err?.message || ''}`.trim());
        } finally {
            this.joining = false;
        }
    }

    /**
   * Show create match modal
   */
    showCreateMatchModal() {
        // The create sheet replaces the browser; its Back returns here.
        this.hide();

        // Show match config modal
        if (this.onCreateLobby) {
            this.onCreateLobby();
        }
    }

    /**
   * Escape for text and attributes alike: a lobby's name, host and id are any lobby
   * owner's to choose, and they land in attributes (quotes included).
   */
    escapeHtml(text) {
        return escapeHtml(text ?? '');
    }

    /**
   * Destroy the lobby browser
   */
    destroy() {
        this.hide();
        this.destroyed = true;
        this.container?.remove();
        this.container = null;
    }
}
