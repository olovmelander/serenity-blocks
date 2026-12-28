/**
 * @fileoverview VictoryConditionEvaluator - Evaluates victory/failure conditions for Odyssey Mode
 *
 * Tracks gameplay metrics and evaluates whether victory/failure/bonus conditions are met.
 * Extracted from inline OdysseyMode logic to enable reuse and testing.
 */

/**
 * VictoryConditionEvaluator - Tracks metrics and evaluates level conditions
 */
export class VictoryConditionEvaluator {
    constructor() {
        this.reset();
    }

    /**
     * Reset all tracked metrics
     */
    reset() {
        // Long Breath lengthens a deadline orb during the attempt; measured from the authored limit.
        this.timeLimitBonus = 0;
        this.trackedMetrics = {
            lines: 0,
            score: 0,
            time: 0,
            cascades: 0,
            maxCascadeDepth: 0,
            combos: 0,
            maxCombo: 0,
            quads: 0,
            singles: 0,
            doubles: 0,
            triples: 0,
            height: 0,
            piecesPlaced: 0,
            frags: 0,
            deaths: 0,
            opponentFrags: 0,
            // Rubble rows still on the board and rows dug out since the start (the "rubble" goal).
            rubbleLeft: 0,
            rubbleCleared: 0,
        };
    }

    /**
     * Get current metrics snapshot
     * @returns {Object}
     */
    getMetrics() {
        return { ...this.trackedMetrics };
    }

    // =============================
    // Metric Updates
    // =============================

    /**
     * Track a line clear event
     * @param {number} lineCount - Number of lines cleared
     */
    onLineClear(lineCount) {
        this.trackedMetrics.lines += lineCount;

        switch (lineCount) {
        case 1:
            this.trackedMetrics.singles++;
            break;
        case 2:
            this.trackedMetrics.doubles++;
            break;
        case 3:
            this.trackedMetrics.triples++;
            break;
        case 4:
            this.trackedMetrics.quads++;
            break;
        default:
            // Larger cascade waves count toward total lines only.
            break;
        }
    }

    /**
     * Track a cascade event
     * @param {number} cascadeDepth - Depth of the cascade chain
     * @param {boolean} isNewSequence - True if this is the start of a new cascade sequence
     */
    onCascade(cascadeDepth, isNewSequence = true) {
        // Only count cascade sequences (one per piece that triggers cascades)
        // not individual waves within a chain
        if (isNewSequence) {
            this.trackedMetrics.cascades++;
        }
        // Always track max depth for bonus objectives
        this.trackedMetrics.maxCascadeDepth = Math.max(
            this.trackedMetrics.maxCascadeDepth,
            cascadeDepth,
        );
    }

    /**
     * Track a combo event
     * @param {number} comboCount - Current combo count
     */
    onCombo(comboCount) {
        this.trackedMetrics.combos++;
        this.trackedMetrics.maxCombo = Math.max(
            this.trackedMetrics.maxCombo,
            comboCount,
        );
    }

    /**
     * Update elapsed time
     * @param {number} elapsed - Time in seconds
     */
    updateTime(elapsed) {
        this.trackedMetrics.time = elapsed;
    }

    /** The deadline in seconds: the authored limit plus any seconds a charm added during the attempt. */
    timeLimitFor(failure) {
        return (Number(failure?.value) || 0) + (this.timeLimitBonus || 0);
    }

    /** Lengthen the deadline by whole seconds (Long Breath). @returns {number} the bonus so far */
    extendTimeLimit(seconds) {
        this.timeLimitBonus = (this.timeLimitBonus || 0) + Math.max(0, Number(seconds) || 0);
        return this.timeLimitBonus;
    }

    /**
     * Update current score
     * @param {number} score
     */
    updateScore(score) {
        this.trackedMetrics.score = score;
    }

    /** Update cumulative match counters after a completed duel death batch. */
    updateDuel({ frags, deaths, opponentFrags } = {}) {
        for (const [key, value] of Object.entries({ frags, deaths, opponentFrags })) {
            if (Number.isInteger(value) && value >= 0) this.trackedMetrics[key] = value;
        }
    }

    /**
     * Update height metric (for a possible future 'height' victory level — the type is a
     * supported-but-unused capability: the difficulty model derives targets for it and it is in
     * LevelRegistry validTypes, so this stays wired. Fully removing it is a "delete or author"
     * design decision, not a dead-code deletion.)
     * @param {number} height - Current build height
     */
    updateHeight(height) {
        this.trackedMetrics.height = Math.max(this.trackedMetrics.height, height);
    }

    /**
     * Rubble rows left on the board, against the rows the attempt started with.
     * @param {number} left - rows still holding rubble
     * @param {number} start - rubble rows at the start of the attempt
     */
    updateRubble(left, start) {
        const rowsLeft = Math.max(0, Number(left) || 0);
        this.trackedMetrics.rubbleLeft = rowsLeft;
        this.trackedMetrics.rubbleCleared = Math.max(0, (Number(start) || 0) - rowsLeft);
    }

    /**
     * Track a piece placed
     */
    onPiecePlaced() {
        this.trackedMetrics.piecesPlaced++;
    }

    // =============================
    // Victory Evaluation
    // =============================

    /**
     * Evaluate if the primary victory condition is met
     * @param {Object} gameState - Current game state
     * @param {Object} victoryConfig - Victory configuration from level
     * @returns {boolean}
     */
    evaluate(gameState, victoryConfig) {
        const condition = victoryConfig.primary;
        const { failure } = victoryConfig;
        // A goal reached exactly at the deadline wins the tie. A later physics
        // callback cannot revive an already-expired attempt.
        if (failure?.type === 'time' && this.trackedMetrics.time > this.timeLimitFor(failure)) return false;
        if (failure?.type === 'opponent-frags'
            && this.trackedMetrics.opponentFrags >= failure.value) return false;

        switch (condition.type) {
        case 'lines':
            return this.trackedMetrics.lines >= condition.target;

        case 'score':
            return (gameState?.score ?? this.trackedMetrics.score) >= condition.target;

        case 'time':
            return this.trackedMetrics.time >= condition.target;

        case 'cascade':
            return this.trackedMetrics.cascades >= condition.target;

        case 'height':
            return this.trackedMetrics.height >= condition.target;

        case 'combo':
            return this.trackedMetrics.maxCombo >= condition.target;

        case 'quads':
            return this.trackedMetrics.quads >= condition.target;

        case 'rubble': {
            // Dig out N rubble rows, never more than the attempt started with.
            const { rubbleCleared, rubbleLeft } = this.trackedMetrics;
            const goal = Math.min(condition.target, rubbleCleared + rubbleLeft);
            return goal > 0 && rubbleCleared >= goal;
        }

        case 'frags':
            return this.trackedMetrics.frags >= condition.target;

        case 'custom':
            if (typeof condition.evaluator === 'function') {
                return condition.evaluator(this.trackedMetrics, gameState);
            }
            console.warn('[VictoryEvaluator] Custom condition missing evaluator function');
            return false;

        default:
            console.warn(`[VictoryEvaluator] Unknown victory condition: ${condition.type}`);
            return false;
        }
    }

    /**
     * Evaluate if a failure condition is met
     * @param {Object} gameState - Current game state
     * @param {Object} victoryConfig - Victory configuration from level
     * @returns {boolean}
     */
    evaluateFailure(gameState, victoryConfig) {
        const { failure } = victoryConfig;

        switch (failure.type) {
        case 'top-out':
            return gameState?.isGameOver ?? false;

        case 'time':
            return Boolean(gameState?.isGameOver) || this.trackedMetrics.time >= this.timeLimitFor(failure);

        case 'opponent-frags':
            // Individual top-outs restart a duel round; the match ends at the frag target.
            return this.trackedMetrics.opponentFrags >= failure.value;

        case 'none':
            return false;

        default:
            return false;
        }
    }

    /**
     * Evaluate bonus objectives
     * @param {Object[]} bonuses - Array of bonus objectives from level config
     * @param {Object} [gameState] - Final board state, including any top-out
     * @returns {boolean[]} - Array of boolean results for each bonus
     */
    evaluateBonuses(bonuses, gameState) {
        if (!bonuses || bonuses.length === 0) return [];

        return bonuses.map((bonus) => {
            switch (bonus.type) {
            case 'no-singles':
                return this.trackedMetrics.singles === 0;

            case 'time':
                return this.trackedMetrics.time <= bonus.target;

            case 'max-cascade-depth':
                return this.trackedMetrics.maxCascadeDepth >= bonus.target;

            case 'quad-count':
                return this.trackedMetrics.quads >= bonus.target;

            case 'cascade':
                return this.trackedMetrics.cascades >= bonus.target;

            case 'combo':
                return this.trackedMetrics.maxCombo >= bonus.target;

            case 'no-top-out':
                return !gameState?.isGameOver && this.trackedMetrics.deaths === 0;

            case 'pieces':
                return this.trackedMetrics.piecesPlaced <= bonus.target;

            default:
                console.warn(`[VictoryEvaluator] Unknown bonus type: ${bonus.type}`);
                return false;
            }
        });
    }

    /**
     * Calculate star rating based on level results
     * @param {Object} starConfig - Star thresholds from level config
     * @param {Object} gameState - Current game state
     * @param {boolean[]} [bonusResults] - Results for the level's bonus objectives
     * @returns {number} 0-3 stars
     */
    calculateStars(starConfig, gameState, bonusResults = []) {
        let earnedStars = 0;
        const bonusCount = bonusResults.filter((earned) => earned === true).length;

        if (this._meetsCondition(starConfig.one, gameState, bonusCount)) earnedStars = 1;
        if (this._meetsCondition(starConfig.two, gameState, bonusCount)) earnedStars = 2;
        if (this._meetsCondition(starConfig.three, gameState, bonusCount)) earnedStars = 3;

        return earnedStars;
    }

    /**
     * Check if results meet a star condition
     * @private
     */
    _meetsCondition(condition, gameState, bonusCount) {
        if (!condition) return false;

        for (const [key, target] of Object.entries(condition)) {
            if (key === 'bonuses') {
                if (bonusCount < target) return false;
                continue;
            }

            // Star tiers key their combo requirement as `combo`, but the tracked metric is
            // `maxCombo` (the peak combo reached during the level) — the SAME mapping the primary
            // victory path (evaluate: case 'combo') and the bonus path (evaluateBonuses: case
            // 'combo') already apply. Without this alias `trackedMetrics.combo` is undefined and
            // GameState exposes no `.combo` either, so the value collapses to 0 → every combo-gated
            // star tier (~30 across the campaign) is mathematically unearnable.
            let metricKey = key;
            if (key === 'combo') metricKey = 'maxCombo';
            else if (key === 'maxDeaths') metricKey = 'deaths';
            // A survival star counts the seconds survived: at least that long (`time` is a finish-within bound).
            else if (key === 'survived') metricKey = 'time';

            // Get value from metrics or gameState
            let value = this.trackedMetrics[metricKey];
            const gameStateValue = gameState?.[metricKey];
            if (
                gameState
                && (value === undefined || (key === 'score' && gameStateValue !== undefined))
            ) {
                value = gameStateValue;
            }
            if (value === undefined) {
                value = 0;
            }

            // Time and permitted deaths are upper bounds.
            if (key === 'time' || key === 'maxDeaths') {
                if (value > target) return false;
            } else if (value < target) return false;
        }

        return true;
    }
}

export default VictoryConditionEvaluator;
