/**
 * The countdown's light, shared by local versus' cover (cinematic-loading-overlay.js) and the
 * online match countdown (ffa-p2p-game-state.js showCountdown): the logo's spectrum walks down
 * the count (lavender for 5 to 3, aqua for 2, mint for 1 and 0) and lands on coral for GO, the
 * colour of every primary action; a line before the count (ROUND OVER) is gold.
 *
 * Since 2026-12-01 the count is a meter (Keystone rule 2: meters are rows of cells): one cell per
 * number of the real count and a GO cell, 5 4 3 2 1 GO or 3 2 1 GO. Each count the next cell
 * locks in, carrying its numeral in its hue; the cells before it stay lit, quieter; GO lights in
 * coral. Screen readers hear the count alone (the cells are hidden from them). The CSS draws the
 * cells from --cd-rgb and data-state (keystone-overlays.css), and locks the new one in with a
 * transform and opacity. The gold line before the count stays a line of type on the tile of light.
 */

export const COUNTDOWN_HUES = Object.freeze({
    high: { color: '#b8a4ff', rgb: '184, 164, 255' },
    two: { color: '#9ee8ed', rgb: '158, 232, 237' },
    one: { color: '#c5f1cf', rgb: '197, 241, 207' },
    go: { color: '#ffac88', rgb: '255, 172, 136' },
    gold: { color: '#f3d28d', rgb: '243, 210, 141' },
});

/**
 * @param {number|string} value a count, 'GO', or any other text (a line before the count)
 * @returns {keyof typeof COUNTDOWN_HUES}
 */
export function countdownHueKey(value) {
    if (value === 'GO') return 'go';
    if (typeof value !== 'number') return 'gold';
    if (value >= 3) return 'high';
    return value === 2 ? 'two' : 'one';
}

/** The numeral's glow in a hue. */
export function countdownGlow(rgb) {
    return `0 0 26px rgba(${rgb}, 0.5), 0 0 64px rgba(${rgb}, 0.26)`;
}

/**
 * The meter's cells while a count shows: one per number from `from` down to 1, then GO. The cell
 * of the count on screen is current, those before it past (lit, quieter), those after it to come.
 * A 0 (the online count's last number) leaves every number past and GO still to come.
 * @param {number} from the count's first number
 * @param {number|'GO'} value the count on screen
 * @returns {Array<{ label: string, hue: keyof typeof COUNTDOWN_HUES, state: 'past'|'current'|'next' }>}
 */
export function countdownCells(from, value) {
    const top = Math.max(0, Math.floor(Number(from) || 0));
    const go = value === 'GO';
    const cells = [];
    for (let n = top; n >= 1; n -= 1) {
        let state = 'next';
        if (go || n > value) state = 'past';
        else if (n === value) state = 'current';
        cells.push({ label: String(n), hue: countdownHueKey(n), state });
    }
    cells.push({ label: 'GO', hue: 'go', state: go ? 'current' : 'next' });
    return cells;
}

/**
 * Where a count's meter starts, from the start already drawn and the count before: a number no
 * lower than the one before (or the first after GO, a gold line or nothing) opens a new count.
 * @param {{ from: number|null, last: number|string|null }} drawn
 * @param {number|'GO'} value
 * @returns {number} the meter's first number (0 for a GO with no count before it)
 */
export function countdownMeterStart(drawn, value) {
    const { from = null, last = null } = drawn || {};
    const counting = typeof last === 'number' && Number.isFinite(from);
    if (value === 'GO') return counting ? from : 0;
    return counting && value < last ? from : value;
}

/**
 * Draw a count as the meter inside `host`: the count for screen readers, the cells for the eye.
 * Replaces the host's children; the host is marked `data-meter` for the CSS. Hosts without a DOM
 * (unit tests' plain objects) are left as they are.
 * @param {HTMLElement} host
 * @param {number|'GO'} value
 * @param {number} from the count's first number
 */
export function drawCountdownMeter(host, value, from) {
    const doc = host?.ownerDocument;
    if (!doc || typeof host.replaceChildren !== 'function') return;
    const spoken = doc.createElement('span');
    spoken.className = 'sb-sr-only';
    spoken.textContent = String(value);
    const meter = doc.createElement('span');
    meter.className = 'sb-count-meter';
    meter.setAttribute('aria-hidden', 'true');
    const cells = countdownCells(from, value);
    meter.style.setProperty('--cd-n', String(cells.length));
    cells.forEach((cell) => {
        const tile = doc.createElement('i');
        tile.className = cell.hue === 'go' ? 'sb-count-cell sb-count-cell--go' : 'sb-count-cell';
        tile.dataset.state = cell.state;
        tile.style.setProperty('--cd-rgb', COUNTDOWN_HUES[cell.hue].rgb);
        if (cell.state === 'current') tile.textContent = cell.label;
        meter.appendChild(tile);
    });
    host.replaceChildren(spoken, meter);
    host.dataset.meter = String(cells.length);
}

const ONLINE_SIZES = Object.freeze({
    go: 'clamp(88px, 11vw, 128px)',
    gold: 'clamp(44px, 6.4vw, 80px)',
});

/**
 * Paint the online countdown element for one count: its colour, glow, ring and size, and for a
 * count or GO the meter (its length read from the counts it has shown: showCountdown says only
 * the number on screen).
 * @param {HTMLElement} element
 * @param {number|string} value
 * @returns {keyof typeof COUNTDOWN_HUES}
 */
export function paintCountdown(element, value) {
    const key = countdownHueKey(value);
    const { color, rgb } = COUNTDOWN_HUES[key];
    element.style.color = color;
    element.style.textShadow = countdownGlow(rgb);
    element.style.setProperty?.('--cd-rgb', rgb);
    element.style.fontSize = ONLINE_SIZES[key] || 'clamp(108px, 14vw, 156px)';
    const data = element.dataset;
    if (!data) return key;
    if (key === 'gold') {
        delete data.meter;
        delete data.cdFrom;
        delete data.cdLast;
        return key;
    }
    let last = null;
    if (data.cdLast !== undefined) last = data.cdLast === 'GO' ? 'GO' : Number(data.cdLast);
    const from = countdownMeterStart({ from: data.cdFrom === undefined ? null : Number(data.cdFrom), last }, value);
    data.cdFrom = String(from);
    data.cdLast = String(value);
    drawCountdownMeter(element, value, from);
    return key;
}
