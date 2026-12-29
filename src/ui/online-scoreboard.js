/**
 * OnlineScoreboard - Right-panel scoreboard for online multiplayer
 *
 * - Ranks players by the number that decides the match (scoreboard-metrics.js) and
 *   shows it first, with the second number beside it when the column has room.
 * - Names get the row's free width; a name too long for it ends in an ellipsis and
 *   reads in full on hover. Your row carries a "You" tag that never hides your name's
 *   start. Every row shows its status: Alive, Out or Waiting.
 * - Shows the goal/win condition and updates in real time from network state.
 *
 * Column widths respond to the info column's width: public/styles/keystone-multiplayer.css
 * (`#online-scoreboard`).
 */
import { escapeHtml, sanitizeCssColor } from '../utils/dom-safety.js';
import {
    METRIC_LABELS,
    compareStandings,
    goalText,
    metricIcon,
    metricValue,
    playerStatus,
    primaryMetric,
    secondaryMetric,
    sortStandings,
} from './scoreboard-metrics.js';

export class OnlineScoreboard {
    constructor(container) {
        this.container = container;
        this.listContainer = null;
        this.goalContainer = null;
        this.headerContainer = null;
        this.players = [];
        this._rows = null;
        this.localPlayerId = null;
        this.goalText = '';
        this.sortBy = 'frags'; // 'frags', 'score', 'lines'

        this._initializeDOM();
    }

    /** The second number each row shows beside the deciding one. */
    get secondaryBy() {
        return secondaryMetric(this.sortBy);
    }

    /**
     * Initialize DOM references
     */
    _initializeDOM() {
        if (!this.container) return;

        this.listContainer = this.container.querySelector('#scoreboard-list')
            || this.container.querySelector('.scoreboard-list');
        this.goalContainer = this.container.querySelector('#scoreboard-goal')
            || this.container.querySelector('.scoreboard-goal');

        // Inject column header if not present
        this.headerContainer = this.container.querySelector('.scoreboard-columns-header');
        if (!this.headerContainer) {
            const header = document.createElement('div');
            header.className = 'scoreboard-columns-header';
            // Insert after scoreboard-header
            const titleHeader = this.container.querySelector('.scoreboard-header');
            if (titleHeader) {
                titleHeader.after(header);
            } else if (this.listContainer) {
                this.listContainer.before(header);
            }
            this.headerContainer = header;
        }
        this._renderHeader();
    }

    /** Column heads: the metric columns carry the stat bar's icons, named for every reader. */
    _renderHeader() {
        // The columns keep room for the deciding number's usual size (keystone-multiplayer.css).
        if (this.container?.dataset) this.container.dataset.primary = this.sortBy;
        if (!this.headerContainer) return;
        const metricHead = (column, metric) => {
            const label = METRIC_LABELS[metric];
            return `<span class="${column}" data-metric="${metric}" title="${label}" aria-label="${label}">`
                + `${metricIcon(metric)}</span>`;
        };
        this.headerContainer.innerHTML = `<span class="col-rank">#</span><span class="col-name">Player</span>${
            metricHead('col-primary', this.sortBy)}${metricHead('col-secondary', this.secondaryBy)
        }<span class="col-status">Status</span>`;
    }

    /**
     * Set the local player ID for highlighting
     */
    setLocalPlayer(playerId) {
        this.localPlayerId = playerId;
    }

    /**
     * Set the goal/win condition display
     * @param {string} endCondition - 'frags', 'time', 'points', 'lines'
     * @param {number} value - Target value
     */
    setGoal(endCondition, value) {
        this.goalText = goalText(endCondition, value);
        const sortBy = primaryMetric(endCondition);
        if (sortBy !== this.sortBy) {
            this.sortBy = sortBy;
            sortStandings(this.players, (a, b) => compareStandings(a, b, this.sortBy));
            this._renderHeader();
            this.render();
        }

        if (this.goalContainer) {
            this.goalContainer.textContent = this.goalText;
        }
    }

    /**
     * Update the player list from network state
     * @param {Array} players - Array of player objects { id, name, frags, score, lines, isAlive }
     */
    updatePlayers(players) {
        if (!players || !Array.isArray(players)) return;

        this.players = sortStandings([...players], (a, b) => compareStandings(a, b, this.sortBy));

        this.render();
    }

    // Keep the row and its live kill highlight with the player. The feed may
    // mutate a player in place, so compare against the values last displayed.
    _updateRows(primary, secondary) {
        const rows = this._rows;
        const list = this.listContainer;
        if (!rows || this._renderedPrimary !== primary || rows.size !== this.players.length
            || list.children?.length !== rows.size) return false;

        // Validate the entire roster before moving anything. New identities,
        // duplicates and changes to the nameplate go through the escaped markup.
        const seen = new Set();
        for (const player of this.players) {
            const view = rows.get(player.id);
            if (!view || seen.has(player.id) || view.row.parentElement !== list
                || view.name !== player.name || view.color !== player.color
                || view.isLocal !== (player.id === this.localPlayerId)) return false;
            seen.add(player.id);
        }

        this.players.forEach((player, index) => {
            const view = rows.get(player.id);
            const { row } = view;
            const next = list.children[index];
            if (next !== row) list.insertBefore(row, next);
            const rank = String(index + 1);
            if (row.dataset.rank !== rank) {
                row.dataset.rank = rank;
                row.querySelector('.col-rank').textContent = rank;
            }
            if (view.primary !== (player[primary] || 0)) {
                row.querySelector('.col-primary').textContent = metricValue(player, primary);
                view.primary = player[primary] || 0;
            }
            if (view.secondary !== (player[secondary] || 0)) {
                row.querySelector('.col-secondary').textContent = metricValue(player, secondary);
                view.secondary = player[secondary] || 0;
            }
            const { label, isDead, isWaiting } = playerStatus(player);
            if (view.label !== label) {
                row.classList.toggle('dead', isDead);
                row.classList.toggle('waiting', isWaiting);
                row.querySelector('.col-status').textContent = label;
                view.label = label;
            }
        });
        return true;
    }

    /**
     * Render the scoreboard
     */
    render() {
        if (!this.listContainer) return;

        const primary = this.sortBy;
        const secondary = this.secondaryBy;
        if (this._updateRows(primary, secondary)) return;

        const rows = new Map();
        const html = this.players.map((player, index) => {
            const isLocal = player.id === this.localPlayerId;
            const { label, isDead, isWaiting } = playerStatus(player);
            rows.set(player.id, {
                name: player.name,
                color: player.color,
                isLocal,
                label,
                primary: player[primary] || 0,
                secondary: player[secondary] || 0,
            });

            const classes = ['scoreboard-row'];
            if (isLocal) classes.push('local-player');
            if (isDead) classes.push('dead');
            if (isWaiting) classes.push('waiting');

            const colorStyle = `--player-row-color: ${sanitizeCssColor(player.color, '#a0aec0')}`;
            const name = escapeHtml(player.name || '');
            const you = isLocal ? '<span class="col-name__you">You</span>' : '';

            return `
                <div class="${classes.join(' ')}" data-player-id="${escapeHtml(player.id)}"
                    data-rank="${index + 1}" style="${colorStyle}">
                    <span class="col-rank">${index + 1}</span>
                    <span class="col-name" title="${name}"><span class="col-name__text">${name}</span>${you}</span>
                    <span class="col-primary" data-metric="${primary}">${metricValue(player, primary)}</span>
                    <span class="col-secondary" data-metric="${secondary}">${metricValue(player, secondary)}</span>
                    <span class="col-status">${label}</span>
                </div>
            `;
        }).join('');

        this.listContainer.innerHTML = html;
        this._renderedPrimary = primary;
        this._rows = null;
        const { children } = this.listContainer;
        if (children?.length === rows.size) {
            this.players.forEach((player, index) => { rows.get(player.id).row = children[index]; });
            this._rows = rows;
        }
    }

    /**
     * Highlight a player temporarily (e.g., when they get a kill)
     */
    highlightPlayer(playerId) {
        if (!this.listContainer) return;

        const row = this.listContainer.querySelector(`[data-player-id="${playerId}"]`);
        if (row) {
            row.classList.add('highlight');
            setTimeout(() => row.classList.remove('highlight'), 500);
        }
    }

    /**
     * Clean up
     */
    destroy() {
        this.players = [];
        this._rows = null;
        if (this.listContainer) {
            this.listContainer.innerHTML = '';
        }
    }
}
