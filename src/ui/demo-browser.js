/**
 * @fileoverview Replays sheet (#demo-browser-modal): the saved replays, newest first,
 * each with Play, Export and Delete. A Keystone sheet (public/styles/keystone-modals.css);
 * it sits outside ModalManager, so it announces itself with the same modalShown /
 * modalHidden events, which give it focus handling and Escape (src/ui/sheet-input.js).
 */
import { eventBus, EVENTS } from '../events/event-bus.js';
import { introAnimation } from './intro-animation.js';
import { csIcon } from './components/cosmic-icons.js';

const STATUS_CLEAR_MS = 4500;
const DELETE_CONFIRM_MS = 4000;
/** The main menu's Single Player card (index.html): the way on from an empty sheet. */
const PLAY_CARD_ID = 'single-player-card-btn';

const MODE_NAMES = {
    'single-player': 'Single Player',
    single: 'Single Player',
    infinity: 'Infinity',
};

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Helper function to format time
function formatTime(ms) {
    if (!ms || Number.isNaN(Number(ms))) return '00:00';
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function formatWhen(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return { text: '', iso: '' };
    const day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return { text: `${day} · ${time}`, iso: date.toISOString() };
}

function modeName(gameMode) {
    if (!gameMode) return 'Single Player';
    if (MODE_NAMES[gameMode]) return MODE_NAMES[gameMode];
    return String(gameMode).replace(/[-_]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

/** Show a status line when the browser has one (shared helpers call this unbound). */
function notify(browser, message, tone) {
    if (typeof browser?.setStatus === 'function') browser.setStatus(message, tone);
}

function replayStat(label, value, modifier = '') {
    return `<div class="stat${modifier ? ` ${modifier}` : ''}"><dt class="stat-label">${label}</dt>`
        + `<dd class="stat-value">${value}</dd></div>`;
}

function formatCount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString() : '0';
}

export class DemoBrowser {
    constructor(demoManager, gameModeManager) {
        this.demoManager = demoManager;
        this.gameModeManager = gameModeManager;
        this.modal = document.getElementById('demo-browser-modal');
        this.listContainer = document.getElementById('demo-list');
        this.importInput = document.getElementById('import-demo-input');
        this.statusEl = document.getElementById('demo-browser-status');
        this.refreshGeneration = 0;
        this.statusTimer = 0;
        this.pendingDelete = null;
        this.listeners = new AbortController();

        this.setupEventListeners();
    }

    setupEventListeners() {
        const { signal } = this.listeners;
        // Close button
        const closeBtn = document.getElementById('close-demo-browser');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                this.hide();
                // Return to main menu (intro + start modal)
                eventBus.emit(EVENTS.EXIT_TO_MAIN_MENU);
            }, { signal });
        }

        // Import button
        const importBtn = document.getElementById('import-demo-btn');
        if (importBtn && this.importInput) {
            importBtn.addEventListener('click', () => this.importInput.click(), { signal });
            this.importInput.addEventListener('change', (e) => this.handleFileImport(e), { signal });
        }
    }

    destroy() {
        if (this.listeners.signal.aborted) return;
        this.listeners.abort();
        this.hide();
        if (this.listContainer) this.listContainer.innerHTML = '';
    }

    isOpen() {
        return Boolean(this.modal?.classList.contains('visible'));
    }

    announce(type) {
        if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
        window.dispatchEvent(new CustomEvent(type, { detail: { modalName: 'demoBrowser' } }));
    }

    show() {
        if (!this.modal || this.listeners?.signal.aborted) return;
        const wasOpen = this.isOpen();
        const { visit } = this;
        this.modal.classList.add('visible');
        this.setStatus('');
        const listed = this.refreshList();
        if (wasOpen) return;
        // Announce once the list is in, so focus lands on the newest replay.
        Promise.resolve(listed).finally(() => {
            if (this.visit === visit && this.isOpen()) this.announce('modalShown');
        });
    }

    hide() {
        // A refresh replaces the cards. Closing also retires the pending
        // focus and notifications for this entire visit to the sheet.
        this.visit = Symbol('replay browser visit');
        this.refreshGeneration += 1;
        clearTimeout(this.statusTimer);
        this.clearPendingDelete();
        if (!this.modal) return;
        const wasOpen = this.isOpen();
        this.modal.classList.remove('visible');
        if (wasOpen) this.announce('modalHidden');
    }

    /** A short message under the header (copied, imported, failed) instead of alert(). */
    setStatus(message, tone = 'info') {
        if (!this.statusEl || this.listeners?.signal.aborted) return;
        clearTimeout(this.statusTimer);
        this.statusEl.textContent = message || '';
        this.statusEl.dataset.tone = tone;
        if (message) {
            this.statusTimer = setTimeout(() => {
                if (this.statusEl) this.statusEl.textContent = '';
            }, STATUS_CLEAR_MS);
        }
    }

    async refreshList() {
        if (!this.listContainer || !this.modal?.classList.contains('visible')) return;
        const generation = ++this.refreshGeneration;
        this.clearPendingDelete();

        this.listContainer.innerHTML = '<p class="loading-spinner" role="status">Loading replays…</p>';

        try {
            const demos = await this.demoManager.listDemos({ includeReplayData: false });
            if (generation !== this.refreshGeneration) return;

            if (demos.length === 0) {
                this.renderEmpty();
                return;
            }

            // Sort by date descending
            demos.sort((a, b) => b.timestamp - a.timestamp);

            this.listContainer.innerHTML = '';

            const fragment = document.createDocumentFragment();
            demos.forEach((demo) => {
                const card = this.createDemoCard(demo);
                fragment.appendChild(card);
            });
            this.listContainer.appendChild(fragment);
        } catch (err) {
            if (generation !== this.refreshGeneration) return;
            console.error('Failed to load demos:', err);
            this.listContainer.innerHTML = '<p class="error-state">'
                + 'Replays could not be loaded. Close this and try again.</p>';
        }
    }

    /**
     * No replays yet: what fills the sheet and, from the main menu, the one way on (a game
     * of Single Player, which is what saves one).
     */
    renderEmpty() {
        const startModal = typeof document !== 'undefined' ? document.getElementById?.('start-modal') : null;
        const canStart = Boolean(startModal?.classList?.contains('visible'));
        this.listContainer.innerHTML = `
            <div class="sb-empty demo-empty">
                <span class="sb-empty__icon" aria-hidden="true">${csIcon('play', 26)}</span>
                <p class="sb-empty__title">No replays yet</p>
                <p class="sb-empty__text">Finish a Single Player game and it is saved here to watch again.
                    A replay file someone shared with you comes in through Import file.</p>
                ${canStart ? `<button type="button" class="sb-btn sb-btn--primary demo-empty__play"
                    data-play-card="${PLAY_CARD_ID}">Play Single Player</button>` : ''}
            </div>`;
        const play = canStart ? this.listContainer.querySelector?.('.demo-empty__play') : null;
        play?.addEventListener?.('click', () => {
            this.hide();
            document.getElementById(PLAY_CARD_ID)?.click();
        });
    }

    createDemoCard(demo) {
        const card = document.createElement('article');
        card.className = 'demo-card';

        const when = formatWhen(demo.timestamp);
        const meta = demo.metadata || {};
        const score = formatCount(meta.score ?? meta.finalScore);
        const lines = meta.lines ?? meta.linesCleared;
        const duration = meta.duration ? formatTime(meta.duration) : '—';
        const subject = `replay: ${score} points${when.text ? `, ${when.text}` : ''}`;

        card.innerHTML = `
            <div class="demo-info">
                <div class="demo-header">
                    <span class="demo-mode">${escapeHtml(modeName(demo.gameMode))}</span>
                    <time class="demo-date"${when.iso ? ` datetime="${when.iso}"` : ''}>${escapeHtml(when.text)}</time>
                </div>
                <dl class="demo-stats">
                    ${replayStat('Score', score, 'stat--score')}
                    ${replayStat('Level', formatCount(meta.level || 1))}
                    ${lines != null ? replayStat('Lines', formatCount(lines)) : ''}
                    ${replayStat('Time', duration)}
                </dl>
            </div>
            <div class="demo-actions">
                <button type="button" class="demo-action btn-play" aria-label="Play ${escapeHtml(subject)}">
                    ${csIcon('play', 18)}<span class="demo-action__label" aria-hidden="true">Play</span>
                </button>
                <button type="button" class="demo-action btn-export" aria-label="Export ${escapeHtml(subject)} as a file">
                    ${csIcon('export-file', 18)}<span class="demo-action__label" aria-hidden="true">Export</span>
                </button>
                <button type="button" class="demo-action btn-delete" aria-label="Delete ${escapeHtml(subject)}">
                    ${csIcon('trash', 18)}<span class="demo-action__label" aria-hidden="true">Delete</span>
                </button>
            </div>
        `;

        // Add listeners
        card.querySelector('.btn-play').addEventListener('click', () => this.playDemo(demo.id));
        card.querySelector('.btn-export').addEventListener('click', () => this.exportDemo(demo));

        // Delete asks twice, in place: the first press arms it, the second deletes.
        const deleteBtn = card.querySelector('.btn-delete');
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.pendingDelete?.button === deleteBtn) {
                this.clearPendingDelete();
                this.deleteDemo(demo.id);
                return;
            }
            this.armDelete(deleteBtn, subject);
        });
        deleteBtn.addEventListener('blur', () => {
            if (this.pendingDelete?.button === deleteBtn) this.clearPendingDelete();
        });

        return card;
    }

    armDelete(button, subject) {
        this.clearPendingDelete();
        const label = button.querySelector('.demo-action__label');
        button.classList.add('is-confirming');
        if (label) label.textContent = 'Confirm delete';
        button.setAttribute('aria-label', `Press again to delete this ${subject}`);
        this.pendingDelete = {
            button,
            subject,
            timer: setTimeout(() => this.clearPendingDelete(), DELETE_CONFIRM_MS),
        };
    }

    clearPendingDelete() {
        const pending = this.pendingDelete;
        if (!pending) return;
        this.pendingDelete = null;
        clearTimeout(pending.timer);
        pending.button.classList.remove('is-confirming');
        const label = pending.button.querySelector('.demo-action__label');
        if (label) label.textContent = 'Delete';
        pending.button.setAttribute('aria-label', `Delete ${pending.subject}`);
    }

    async playDemo(id) {
        // Closing the sheet or choosing a different replay retires this pending read.
        let generation = ++this.refreshGeneration;
        try {
            const demo = await this.demoManager.loadDemo(id);
            if (generation !== this.refreshGeneration || !this.isOpen()) return;
            if (!demo) throw new Error('Demo not found');

            this.hide();
            generation = this.refreshGeneration;

            // Close all other modals (e.g. Start Modal)
            if (this.gameModeManager.deps && this.gameModeManager.deps.modalManager) {
                this.gameModeManager.deps.modalManager.hideAll();
            }

            if (introAnimation) {
                introAnimation.dismiss();
            }

            // Switch to single player mode and start playback
            // We assume SinglePlayerMode handles 'demo' option in onStart
            await this.gameModeManager.activateMode('single');
            if (generation !== this.refreshGeneration || !this.gameModeManager.isModeActive('single')) return;
            await this.gameModeManager.startCurrentMode({ demo });
        } catch (err) {
            console.error('Failed to play demo:', err);
            if (generation === this.refreshGeneration) notify(this, 'This replay could not be played.', 'error');
        }
    }

    /** A replay as a file, to send to someone: Import file opens it on their device. */
    async exportDemo(demo) {
        const { visit } = this;
        try {
            // If full demo data isn't in the list item, load it
            const fullDemo = demo.inputs ? demo : await this.demoManager.loadDemo(demo.id);
            if (visit !== this.visit) return;
            const blob = new Blob([this.demoManager.exportToJSON(fullDemo)], { type: 'application/json' });
            const link = document.createElement('a');
            const url = URL.createObjectURL(blob);
            try {
                link.href = url;
                link.download = `serenity-replay-${fullDemo.metadata?.score ?? 0}-${fullDemo.timestamp ?? 0}.json`;
                document.body.appendChild(link);
                link.click();
            } finally {
                link.remove();
                URL.revokeObjectURL(url);
            }
            notify(this, 'Replay file ready. Import file opens it on another device.', 'success');
        } catch (err) {
            if (visit !== this.visit) return;
            console.error('Failed to export demo:', err);
            notify(this, 'The replay file could not be made.', 'error');
        }
    }

    async deleteDemo(id) {
        const { visit } = this;
        const hadFocus = typeof document !== 'undefined' && Boolean(this.modal?.contains?.(document.activeElement));
        try {
            await this.demoManager.deleteDemo(id);
            if (visit !== this.visit) return;
            await this.refreshList();
            if (visit !== this.visit) return;
            notify(this, 'Replay deleted.', 'success');
            // The pressed button is gone; keep focus inside the sheet.
            if (hadFocus && this.isOpen()) {
                (this.listContainer?.querySelector('.btn-play') || document.getElementById('import-demo-btn'))
                    ?.focus({ preventScroll: true });
            }
        } catch (err) {
            if (visit !== this.visit) return;
            console.error('Failed to delete demo:', err);
            notify(this, 'The replay could not be deleted.', 'error');
        }
    }

    async handleFileImport(event) {
        const file = event.target.files[0];
        if (!file) return;

        const { visit } = this;
        // Reset before the read so its completion cannot clear a newer selection.
        event.target.value = '';
        let demo;
        try {
            const text = await file.text();
            if (this.listeners?.signal.aborted) return;
            demo = await this.demoManager.importFromJSON(text);
        } catch (err) {
            console.error('Replay read failed:', err);
        }
        if (this.listeners?.signal.aborted) return;
        if (!demo) {
            if (visit !== this.visit) return;
            notify(this, 'Choose a replay JSON file exported from Serenity Blocks.', 'error');
            return;
        }

        try {
            await this.demoManager.saveDemo(demo);
            if (visit !== this.visit) return;
            await this.refreshList();
            if (visit !== this.visit) return;
            notify(this, 'Replay imported.', 'success');
        } catch (err) {
            if (visit !== this.visit) return;
            console.error('Replay save failed:', err);
            notify(this, 'This replay could not be saved on this device. Try importing it again.', 'error');
        }
    }
}
