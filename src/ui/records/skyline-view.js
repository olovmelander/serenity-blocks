/**
 * @fileoverview Draws the skyline (skyline-model.js) into the Records sheet's tab bar. The
 * six lots are static `role="tab"` buttons in index.html (`#hs-tabs`); this fills each with
 * its cells, value, unit and accessible name. Styles: keystone-modals.css (`.sk`).
 *
 * The cells are decoration (`aria-hidden`); the lot's name says what they show. Values are
 * written as text, never markup (audit SCORE-17).
 */
import { SKYLINE_COLUMNS } from './skyline-model.js';

const CELL_STATES = new Set(['on', 'best', 'last', 'off']);

/** A lot's value this long takes the smaller numerals, so it stays inside its lot. */
const LONG_VALUE = 9;

/**
 * A lot's columns as markup. `--i` is the column's place along the whole skyline, which
 * sets its turn in the rise when the sheet opens.
 * @param {{ columns: string[][] }} lot
 * @param {number} [lotIndex]
 */
export function skylineCellsHtml(lot, lotIndex = 0) {
    return lot.columns.map((cells, x) => {
        const drawn = cells.map((state) => `<i class="is-${CELL_STATES.has(state) ? state : 'off'}"></i>`).join('');
        return `<span class="sk__col" style="--i:${lotIndex * SKYLINE_COLUMNS + x}">${drawn}</span>`;
    }).join('');
}

/**
 * @param {Element | null | undefined} tabList `#hs-tabs`
 * @param {ReturnType<typeof import('./skyline-model.js').buildSkyline>} skyline
 */
export function paintSkyline(tabList, skyline) {
    if (!tabList?.querySelector) return;
    tabList.dataset.rows = String(skyline.rows);
    skyline.lots.forEach((lot, index) => {
        const tab = tabList.querySelector(`.hs-tab[data-mode="${lot.id}"]`);
        if (!tab) return;
        tab.setAttribute('aria-label', lot.label);
        tab.classList.toggle('sk__lot--spaced', lot.spaced);
        tab.style.setProperty('--sk-cols', String(lot.columns.length));
        const cells = tab.querySelector('.sk__cells');
        const value = tab.querySelector('.sk__value');
        const unit = tab.querySelector('.sk__unit');
        if (cells) cells.innerHTML = skylineCellsHtml(lot, index);
        if (value) {
            value.textContent = lot.value;
            value.classList.toggle('sk__value--long', lot.value.length >= LONG_VALUE);
        }
        if (unit) unit.textContent = lot.unit;
    });
}
