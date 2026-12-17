/**
 * The charm bag as the map and the sheets say it (docs/ODYSSEY_CHARMS_AUDIT_2026-10.md §5.6):
 * the map header's count, the line a clear leaves on the ceremony, the road's mercy on the
 * failure sheet, the orb panel's read-only line and the first arrival's note. Copy only, in
 * the game's calm voice with each rule said plainly; the rules live in
 * core/odyssey/odyssey-charm-bag.js.
 */
import {
    ODYSSEY_PITY_FALLS, describeOdysseyCharms, odysseyCharmById, odysseyCharmHelps,
} from '../../core/odyssey/odyssey-charm-bag.js';
import { createOdysseyCharmIconNode } from './odyssey-charm-icon-stage.js';

/** The first arrival's word on charms. */
export const ODYSSEY_CHARM_ARRIVAL_NOTE = 'Clearing an orb leaves you a charm. Press 1–4 during an orb to use one; '
    + 'it is spent when used.';

/** How the map header says an empty bag, and how a charm is found. */
const EMPTY_HEADER = Object.freeze({
    text: 'No charms yet',
    title: 'Clearing an orb leaves you a charm. Press 1–4 during an orb to use one.',
});

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/**
 * The map header's charm line in words ("5 charms"), with every charm held named in the tooltip.
 * The charm mark is the set's `charm` glyph (cosmic-icons.js), drawn by the surfaces, never a
 * character in the words.
 * @param {readonly { id: string, name: string, line: string, count: number }[]} entries the bag, held charms only
 */
export function describeOdysseyCharmHeader(entries) {
    const held = (entries || []).filter((entry) => entry.count > 0);
    const total = held.reduce((sum, entry) => sum + entry.count, 0);
    if (!total) return { ...EMPTY_HEADER };
    return {
        text: `${total} ${total === 1 ? 'charm' : 'charms'}`,
        title: held.map((entry) => `${entry.name} ×${entry.count} · ${entry.line}`).join('\n'),
    };
}

/**
 * Write the header chip into the map's overlay: "Charms" in small capitals, then each charm held
 * as its live icon with its count, or "None yet"; the line in words where no icon node can be
 * made (no document). The chip is a button that opens the charm guide, so its name says the bag
 * in words (the icons are hidden from readers).
 */
export function renderOdysseyCharmHeader(
    entries,
    node = globalThis.document?.getElementById?.('odyssey-header-charms'),
) {
    if (!node) return;
    const { text, title } = describeOdysseyCharmHeader(entries);
    const held = (entries || []).filter((entry) => entry.count > 0);
    node.title = title;
    const total = held.reduce((sum, entry) => sum + entry.count, 0);
    if (node.dataset) node.dataset.count = String(total);
    const named = held.map((entry) => `${entry.count} ${entry.name}`).join(', ');
    node.setAttribute?.('aria-label', `Charms: ${named || 'none yet'}`);
    const doc = globalThis.document;
    if (typeof node.replaceChildren === 'function' && doc?.createElement) {
        const part = (className, words) => {
            const span = doc.createElement('span');
            span.className = className;
            span.textContent = words;
            return span;
        };
        const parts = [];
        held.forEach((entry) => {
            const icon = createOdysseyCharmIconNode(entry.id);
            if (!icon) return;
            const item = part('odyssey-map-charms__item', '');
            item.append(icon, part('charm-count', `×${entry.count}`));
            parts.push(item);
        });
        if (parts.length || !held.length) {
            if (node.dataset) node.dataset.empty = parts.length ? 'false' : 'true';
            node.replaceChildren(
                // A narrow header shows the count beside this word: "1 Charm", never "1 Charms".
                part('odyssey-map-charms__label', total === 1 ? 'Charm' : 'Charms'),
                ...(parts.length ? parts : [part('odyssey-map-charms__none', 'None yet')]),
            );
            return;
        }
    }
    node.textContent = text;
}

/**
 * The ceremony's line for what the clear left: "Found: Tide · Hearth", a repeat counted as the
 * bag counts it ("Hearth ×2"), and, for the first charms of the journey, the key for each.
 * Null when the clear left nothing. `ids` holds each charm once (one icon each).
 * @param {{ charmsFound?: string[], charmsFirstFound?: boolean } | null} results
 * @returns {{ text: string, hint: string | null, ids: string[], words: string[] } | null}
 */
export function describeOdysseyCharmsFound(results) {
    const found = describeOdysseyCharms(results?.charmsFound);
    if (!found.length) return null;
    const kinds = [];
    found.forEach((charm) => {
        const kind = kinds.find((entry) => entry.charm.id === charm.id);
        if (kind) kind.count += 1;
        else kinds.push({ charm, count: 1 });
    });
    const names = kinds.map(({ charm, count }) => (count > 1 ? `${charm.name} ×${count}` : charm.name));
    const text = `Found: ${names.join(' · ')}`;
    const keys = kinds.map(({ charm }) => charm.key).sort();
    const hint = results?.charmsFirstFound
        ? `Press ${keys.join(' or ')} during an orb to use ${found.length > 1 ? 'one' : 'it'}.`
        : null;
    return {
        text, hint, ids: kinds.map(({ charm }) => charm.id), words: hint ? [text, hint] : [text],
    };
}

/** The failure sheet's note after the third fall in a row on one orb. Null for an unknown charm. */
export function describeOdysseyCharmPity(charmId) {
    const charm = odysseyCharmById(charmId);
    if (!charm) return null;
    const falls = NUMBER_WORDS[ODYSSEY_PITY_FALLS] || String(ODYSSEY_PITY_FALLS);
    return `After ${falls} falls here, the road leaves you ${charm.name}. ${charm.press}`;
}

/**
 * The orb panel's one read-only line: the charms held that do something on this orb.
 * @param {readonly { id: string, name: string, count: number }[]} entries the bag
 * @param {object} level the authored orb
 */
export function describeOdysseyPanelCharms(entries, level) {
    const helping = (entries || []).filter((entry) => entry.count > 0 && odysseyCharmHelps(level, entry.id));
    if (!helping.length) return null;
    const names = helping.map((entry) => (entry.count > 1 ? `${entry.name} ×${entry.count}` : entry.name));
    return `Charms that help here: ${names.join(', ')}.`;
}
