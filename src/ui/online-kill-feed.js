/**
 * OnlineKillFeed - Battle log component for online multiplayer
 *
 * Shows recent kills/deaths and combat events in chronological order
 */
import { escapeHtml, sanitizeCssColor } from '../utils/dom-safety.js';

/** ` style="color: …"` for a real hex colour; nothing for anything else a peer sends. */
function colorStyle(color) {
    const safe = sanitizeCssColor(color, null);
    return safe ? ` style="color: ${safe};"` : '';
}

/** A count from the network, as a number. */
const count = (value) => Number(value) || 0;

export class OnlineKillFeed {
    constructor(container, options = {}) {
        this.container = container;
        this.listContainer = null;
        // The Battle Log is a TRANSACTIONAL, append-only record of the whole match:
        // every entry stays for the entire match (no per-entry TTL) and we keep a
        // generous history instead of a 12-row transient HUD that silently empties out.
        // (Callers can opt back into the old ephemeral feed by passing maxItems/itemTTL.)
        this.maxItems = options.maxItems ?? 200;
        this.itemTTL = options.itemTTL ?? Infinity; // Infinity = never auto-expire
        this.items = [];
        this.expireTimer = null;

        this._initializeDOM();
    }

    /**
     * Initialize DOM references
     */
    _initializeDOM() {
        if (!this.container) return;

        this.listContainer = this.container.querySelector('#kill-feed-list')
            || this.container.querySelector('.kill-feed-list');
    }

    /**
     * Returns true if `key` was seen within the last 3s (used to collapse the same
     * combat event arriving from multiple sources into a single row).
     */
    _isDuplicate(key) {
        if (!key) return false;
        const now = Date.now();
        if (!this._recentKeys) this._recentKeys = new Map();
        // Cheap prune so the map can't grow unbounded.
        if (this._recentKeys.size > 64) {
            for (const [k, t] of this._recentKeys) {
                if (now - t > 5000) this._recentKeys.delete(k);
            }
        }
        const last = this._recentKeys.get(key);
        this._recentKeys.set(key, now);
        return last != null && now - last < 3000;
    }

    /**
     * Add a kill event to the feed
     * @param {Object} event - { killer: string, victim: string, linesCleared?: number }
     */
    addKill(event) {
        // Dedup: the same death can reach the feed from both a local event and the
        // host's network broadcast (or a fragile double-record). Prefer a stable
        // eventId (identical on host + peer) over the victim-name fallback so the two
        // nodes can't diverge based on local-emit vs network-arrival timing.
        if (this._isDuplicate(event.eventId || `kill:${event.victim}`)) return;

        const isSelfKill = typeof event.isSelfKill === 'boolean'
            ? event.isSelfKill
            : !event.killer;
        const item = {
            type: 'kill',
            killer: event.killer,
            victim: event.victim,
            victimId: event.victimId,
            deaths: event.deaths,
            linesCleared: event.linesCleared,
            killerColor: event.killerColor,
            victimColor: event.victimColor,
            isSelfKill,
            departed: event.departed === true,
            timestamp: Date.now(),
            expiresAt: Date.now() + this.itemTTL,
        };

        this.items.unshift(item);

        // Verifiedt to max items
        if (this.items.length > this.maxItems) {
            this.items.pop();
        }

        this._show(item);
        this._scheduleExpire();
    }

    /**
     * Add a garbage send event
     * @param {Object} event - { sender: string, target: string, lines: number }
     */
    addGarbageSent(event) {
        const item = {
            type: 'garbage',
            sender: event.sender,
            senderId: event.senderId,
            attacksSent: event.attacksSent,
            target: event.target,
            lines: event.lines,
            senderColor: event.senderColor,
            targetColor: event.targetColor,
            timestamp: Date.now(),
            expiresAt: Date.now() + this.itemTTL,
        };

        this.items.unshift(item);

        if (this.items.length > this.maxItems) {
            this.items.pop();
        }

        this._show(item);
        this._scheduleExpire();
    }

    /**
     * Add a garbage cancellation event (Phase 3.5)
     * @param {Object} event - { player: string, linesCancelled: number, playerColor?: string }
     */
    addGarbageCancelled(event) {
        const item = {
            type: 'cancel',
            player: event.player,
            linesCancelled: event.linesCancelled,
            playerColor: event.playerColor,
            timestamp: Date.now(),
            expiresAt: Date.now() + this.itemTTL,
        };

        this.items.unshift(item);

        if (this.items.length > this.maxItems) {
            this.items.pop();
        }

        this._show(item);
        this._scheduleExpire();
    }

    /**
     * Add a combo event
     */
    addCombo(event) {
        this._addItem({
            type: 'combo',
            player: event.player,
            count: event.count,
            playerColor: event.playerColor,
        });
    }

    /**
     * Add a system event (join/leave/disconnect)
     */
    addSystemEvent(type, event) {
        this._addItem({
            type, // 'join', 'leave', 'disconnect'
            player: event.player,
            playerColor: event.playerColor,
        });
    }

    /**
     * Add a round divider so the transactional (cross-round) log stays readable:
     * prior rounds' rows are kept, just separated by a "— Round N —" marker.
     */
    addRoundMarker(roundNumber) {
        this._addItem({ type: 'round', roundNumber });
    }

    // While the winning move awaits confirmation, play and its notices can
    // continue. Retract only rows provably beyond this round's official totals.
    reconcileRound(finalStats) {
        const totals = new Map(finalStats.map((row) => [row.steamId, row]));
        const beyond = (ordinal, total) => Number.isSafeInteger(ordinal)
            && Number.isSafeInteger(total) && total >= 0 && ordinal > total;
        const divider = this.items.findIndex((row) => row.type === 'round');
        const kept = this.items.filter((row, i) => {
            if (divider >= 0 && i >= divider) return true;
            if (row.type === 'kill') return !beyond(row.deaths, totals.get(row.victimId)?.deaths);
            if (row.type === 'garbage') return !beyond(row.attacksSent, totals.get(row.senderId)?.attacksSent);
            return true;
        });
        if (kept.length === this.items.length) return;
        this.items = kept;
        this.render();
    }

    _addItem(itemData) {
        const item = {
            ...itemData,
            timestamp: Date.now(),
            expiresAt: Date.now() + this.itemTTL,
        };

        this.items.unshift(item);
        if (this.items.length > this.maxItems) this.items.pop();

        this._show(item);
        this._scheduleExpire();
    }

    /**
     * Render the kill feed
     */
    render() {
        if (!this.listContainer) return;

        const now = Date.now();
        this.items = this.items.filter((item) => item.expiresAt > now);

        this.listContainer.innerHTML = this.items.map((item) => this._itemHtml(item, now)).join('');
    }

    /**
     * Show a new row. The match log never expires rows, so the row goes in on its own:
     * rebuilding up to 200 rows per event cost 3-7 ms late in a match (audit P5). An
     * ephemeral feed re-renders, since its rows change as they age.
     * @param {object} item
     */
    _show(item) {
        const list = this.listContainer;
        if (!list) return;
        if (Number.isFinite(this.itemTTL) || typeof list.insertAdjacentHTML !== 'function') {
            this.render();
            return;
        }
        // Trimmed, so no whitespace nodes pile up beside the rows trimmed off the end.
        list.insertAdjacentHTML('afterbegin', this._itemHtml(item, Date.now()).trim());
        while (list.childElementCount > this.items.length) list.lastElementChild?.remove();
    }

    /**
     * One row's markup.
     * @param {object} item
     * @param {number} now
     */
    _itemHtml(item, now) {
        const expiringSoon = item.expiresAt - now <= 1000;
        const classes = ['kill-feed-item'];
        if (expiringSoon) classes.push('expiring');

        if (item.type === 'kill') {
            const victimStyle = colorStyle(item.victimColor);
            if (item.isSelfKill) {
                return `
                <div class="${classes.join(' ')} self-kill">
                    <span class="kf-icon kf-icon--skull" aria-hidden="true"></span>
                    <span class="victim"${victimStyle}>${this._escapeHtml(item.victim)}</span>
                    <span class="kill-note">${item.departed ? 'left' : 'topped out'}</span>
                </div>
            `;
            }

            const killerLabel = item.killer || 'Unknown';
            const killerStyle = colorStyle(item.killerColor);

            return `
                <div class="${classes.join(' ')}">
                    <span class="killer"${killerStyle}>${this._escapeHtml(killerLabel)}</span>
                    <span class="kf-icon kf-icon--swords" aria-hidden="true"></span><span class="sb-sr-only">eliminated</span>
                    <span class="victim"${victimStyle}>${this._escapeHtml(item.victim)}</span>
                </div>
            `;
        }

        if (item.type === 'cancel') {
            // Phase 3.5: Garbage cancellation event
            const playerStyle = colorStyle(item.playerColor);
            return `
                <div class="${classes.join(' ')} cancel-event">
                    <span class="kf-icon kf-icon--shield cancel-icon" aria-hidden="true"></span>
                    <span class="player"${playerStyle}>${this._escapeHtml(item.player)}</span>
                    <span class="cancel-note">cancelled ${count(item.linesCancelled)} line${count(item.linesCancelled) !== 1 ? 's' : ''}</span>
                </div>
            `;
        }

        if (item.type === 'round') {
            return `
                <div class="${classes.join(' ')} round-divider">
                    <span class="round-note">Round ${this._escapeHtml(String(item.roundNumber ?? ''))}</span>
                </div>
            `;
        }

        if (item.type === 'combo') {
            const playerStyle = colorStyle(item.playerColor);
            return `
                <div class="${classes.join(' ')} combo-event">
                    <span class="kf-icon kf-icon--flame combo-icon" aria-hidden="true"></span>
                    <span class="player"${playerStyle}>${this._escapeHtml(item.player)}</span>
                    <span class="combo-note">${count(item.count)}× combo</span>
                </div>
            `;
        }

        if (item.type === 'join' || item.type === 'leave' || item.type === 'disconnect') {
            const playerStyle = colorStyle(item.playerColor);
            let icon = 'join';
            let action = 'joined';

            if (item.type === 'leave') {
                icon = 'leave';
                action = 'left';
            } else if (item.type === 'disconnect') {
                icon = 'plug';
                action = 'lost connection to';
            }

            return `
                <div class="${classes.join(' ')} system-event">
                    <span class="kf-icon kf-icon--${icon} system-icon" aria-hidden="true"></span>
                    <span class="player"${playerStyle}>${this._escapeHtml(item.player)}</span>
                    <span class="system-note">${action} the match</span>
                </div>
            `;
        }

        const senderStyle = colorStyle(item.senderColor);
        const targetStyle = colorStyle(item.targetColor);
        return `
                <div class="${classes.join(' ')}">
                    <span class="killer"${senderStyle}>${this._escapeHtml(item.sender)}</span>
                    → ${count(item.lines)} lines →
                    <span class="victim"${targetStyle}>${this._escapeHtml(item.target)}</span>
                </div>
            `;
    }

    _scheduleExpire() {
        if (this.expireTimer) {
            clearTimeout(this.expireTimer);
        }

        // Transactional mode (itemTTL = Infinity): entries never expire, so there's
        // nothing to schedule — the log persists for the whole match.
        if (!Number.isFinite(this.itemTTL)) {
            this.expireTimer = null;
            return;
        }

        if (this.items.length === 0) {
            this.expireTimer = null;
            return;
        }

        const now = Date.now();
        let nextTick = Infinity;

        this.items.forEach((item) => {
            if (!item || !item.expiresAt) return;
            if (item.expiresAt <= now) return;

            const expiringAt = item.expiresAt - 1000;
            if (expiringAt > now) {
                nextTick = Math.min(nextTick, expiringAt);
            }
            nextTick = Math.min(nextTick, item.expiresAt);
        });

        if (!Number.isFinite(nextTick)) {
            this.expireTimer = null;
            return;
        }

        const delay = Math.max(0, nextTick - now);

        this.expireTimer = setTimeout(() => {
            this.expireTimer = null;
            this.render();
            this._scheduleExpire();
        }, delay);
    }

    /**
     * Escape HTML
     */
    _escapeHtml(text) {
        return escapeHtml(text || 'Unknown');
    }

    /**
     * Clear the feed
     */
    clear() {
        this.items = [];
        this._recentKeys?.clear();
        if (this.expireTimer) {
            clearTimeout(this.expireTimer);
            this.expireTimer = null;
        }
        if (this.listContainer) {
            this.listContainer.innerHTML = '';
        }
    }

    /**
     * Clean up
     */
    destroy() {
        this.clear();
    }
}
