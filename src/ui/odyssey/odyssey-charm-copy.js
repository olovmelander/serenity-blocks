/**
 * The charm bag as the map and the sheets say it (docs/ODYSSEY_CHARMS_AUDIT_2026-10.md §5.6):
 * the map header's count, the line a clear leaves on the ceremony, the road's mercy on the
 * failure sheet, the orb panel's read-only line, and how a charm is used on the device in hand.
 * Copy only, in the game's calm voice with each rule said plainly; the rules live in
 * core/odyssey/odyssey-charm-bag.js.
 */
import {
    ODYSSEY_CHARMS, ODYSSEY_PITY_FALLS, describeOdysseyCharms, odysseyCharmById, odysseyCharmHelps,
} from '../../core/odyssey/odyssey-charm-bag.js';
import { createOdysseyCharmIconNode } from './odyssey-charm-icon-stage.js';
import { odysseyCharmPadLabels } from './odyssey-charm-input.js';

/** How the map header says an empty bag, and how a charm is found. */
const EMPTY_HEADER = Object.freeze({
    text: 'No charms yet',
    title: 'Clearing an orb leaves you a charm to use during an orb.',
});

const sentence = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');
/** A charm with its count as the reward, the bag and the HUD all say it: "Tide", "Hearth ×2". */
const counted = (entry) => (entry.count > 1 ? `${entry.name} ×${entry.count}` : entry.name);

/** How a charm is used, in words for any device: "Press 1 or tap it". */
export function describeOdysseyCharmPrompt(charm) {
    return charm ? `Press ${charm.key} or tap it` : '';
}

/**
 * How a charm is used on the device in hand: "Press 1" with keys (the controller's own button
 * while a controller is the input, where one is known) and "Tap it" on a touch screen
 * (keystone.css .sb-when-keys and .sb-when-touch). The same prompt on the reward, the road's
 * gift and the HUD.
 * @param {{ id?: string, key: string } | null} charm
 * @param {{ padLabel?: string, doc?: Document }} [options] the pad's button for it, when not the
 *   one the HUD's tiles last wore
 * @returns {HTMLElement | null}
 */
export function createOdysseyCharmPrompt(charm, {
    padLabel = odysseyCharmPadLabels()[charm?.id] || '', doc = globalThis.document,
} = {}) {
    if (!charm || typeof doc?.createElement !== 'function') return null;
    const node = (tag, className, text = '') => {
        const made = doc.createElement(tag);
        made.className = className;
        if (text) made.textContent = text;
        return made;
    };
    const prompt = node('span', 'charm-prompt');
    const keys = node('span', 'sb-when-keys', 'Press ');
    const key = node('kbd', 'sb-kbd', charm.key);
    keys.appendChild(key);
    if (padLabel) {
        if (key.dataset) key.dataset.key = '';
        const pad = node('kbd', 'sb-kbd', padLabel);
        if (pad.dataset) pad.dataset.pad = '';
        keys.appendChild(pad);
    }
    prompt.appendChild(keys);
    prompt.appendChild(node('span', 'sb-when-touch', 'Tap it'));
    return prompt;
}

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
        title: held.map((entry) => `${counted(entry)} · ${entry.line}`).join('\n'),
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
            item.appendChild(icon);
            // A count from two up, as on the reward and the HUD's tile; one charm is its icon.
            if (entry.count > 1) item.appendChild(part('charm-count', `×${entry.count}`));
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
 * The ceremony's line for what the clear left: "Found: Tide · Hearth" in the bag's order (the
 * order of their keys and of the HUD's tiles), a repeat counted as the bag counts it
 * ("Hearth ×2"). A charm the journey had never held comes with its lesson: its name, its key
 * and what it does, said once, at the moment it appears. Null when the clear left nothing.
 * `ids` holds each charm once (one icon each).
 * @param {{ charmsFound?: string[], charmsNew?: string[] } | null} results
 * @returns {{ text: string, ids: string[], words: string[],
 *   lessons: { id: string, name: string, key: string, rule: string }[] } | null}
 */
export function describeOdysseyCharmsFound(results) {
    const found = describeOdysseyCharms(results?.charmsFound);
    if (!found.length) return null;
    const kinds = ODYSSEY_CHARMS
        .map((charm) => ({ charm, count: found.filter((entry) => entry.id === charm.id).length }))
        .filter((kind) => kind.count > 0);
    const names = kinds.map(({ charm, count }) => counted({ name: charm.name, count }));
    const text = `Found: ${names.join(' · ')}`;
    const fresh = new Set(results?.charmsNew || []);
    const lessons = kinds.filter(({ charm }) => fresh.has(charm.id)).map(({ charm }) => ({
        id: charm.id, name: charm.name, key: charm.key, rule: sentence(charm.line),
    }));
    return {
        text,
        lessons,
        ids: kinds.map(({ charm }) => charm.id),
        // Everything the line and its lessons say, for the ceremony's reading time.
        words: [text, ...lessons.map((lesson) => (
            `${lesson.name}. ${lesson.rule} ${describeOdysseyCharmPrompt(lesson)} during an orb.`
        ))],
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
 * The orb panel's read-only line: the charms held that do something on this orb, and why a
 * charm held does nothing here (Long Breath needs a time limit).
 * @param {readonly { id: string, name: string, count: number }[]} entries the bag
 * @param {object} level the authored orb
 */
export function describeOdysseyPanelCharms(entries, level) {
    const held = (entries || []).filter((entry) => entry.count > 0);
    const helping = held.filter((entry) => odysseyCharmHelps(level, entry.id));
    const waiting = held.filter((entry) => odysseyCharmById(entry.id) && !odysseyCharmHelps(level, entry.id));
    const lines = [];
    if (helping.length) {
        const names = helping.map(counted);
        lines.push(`Charms that help here: ${names.join(', ')}.`);
    }
    if (waiting.length) {
        const names = waiting.map((entry) => entry.name).join(', ');
        lines.push(`${names} ${waiting.length === 1 ? 'waits' : 'wait'}: this orb has no time limit.`);
    }
    return lines.length ? lines.join(' ') : null;
}
