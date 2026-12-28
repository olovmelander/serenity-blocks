import { menuCoversGame } from './sheet-input.js';
import { appendChatMessage } from './chat-moderation.js';

export class InGameChat {
    constructor(gameState) {
        this.gameState = gameState;
        this.network = gameState.network;
        this.messages = [];
        this.isVisible = false;
        this._keydownHandler = null;

        this.setupEventListeners();

        // Restore history to the right panel chat
        if (this.gameState.chatHistory) {
            this.gameState.chatHistory.forEach((msg) => this.addMessage(msg));
        }
    }

    /**
     * Get the right panel chat input element
     */
    getRightPanelChatInput() {
        return document.getElementById('chat-input');
    }

    /**
     * Get the right panel chat messages container
     */
    getRightPanelMessages() {
        return document.querySelector('.online-chat .chat-messages');
    }

    setupEventListeners() {
        if (this._keydownHandler) return;
        // Focus right panel chat on Enter key
        this._keydownHandler = (e) => {
            if (e.repeat || e.isComposing || e.keyCode === 229) return;
            // Movement and drop keys must never force a chat layout measurement.
            if (e.key !== 'Enter' && !(e.key === 'Escape' && this.isVisible)) return;
            if (e.key === 'Enter' && e.defaultPrevented) return;
            const chatInput = this.getRightPanelChatInput();

            // Only handle if chat input exists and we're not already typing in an input
            if (!chatInput || chatInput.disabled || !chatInput.getClientRects?.().length) return;

            if (e.key === 'Escape') {
                chatInput.blur();
                this.isVisible = false;
                return;
            }

            const activeEl = document.activeElement;
            const isTypingInInput = activeEl && (
                activeEl.tagName === 'INPUT'
                || activeEl.tagName === 'TEXTAREA'
                || activeEl.isContentEditable
            );

            // A focused field, button or menu over the match keeps its Enter.
            if (isTypingInInput || menuCoversGame()
                || activeEl?.closest?.('button, a[href], [role="button"], select, summary')) return;
            e.preventDefault();
            chatInput.focus();
            this.isVisible = true;
        };

        document.addEventListener('keydown', this._keydownHandler);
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
     * Add a message to the right panel chat, if this player is shown it (chat-moderation.js:
     * chat on, author not muted).
     * @param {Object|string} msg - Message object with playerName/message/steamId, or string for system messages
     */
    addMessage(msg) {
        this.messages.push(msg);
        if (this.messages.length > 50) this.messages.shift();

        appendChatMessage(this.getRightPanelMessages(), msg, {
            localPlayerId: this.gameState?.localPlayerId,
            colorOf: (steamId) => this.getPlayerColor(steamId),
        });
    }

    /**
     * Cleanup event listeners
     */
    destroy() {
        this.isVisible = false;
        if (this._keydownHandler) {
            document.removeEventListener('keydown', this._keydownHandler);
            this._keydownHandler = null;
        }
    }
}
