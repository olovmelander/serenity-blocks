/**
 * Time spent breathing in the worlds outside a Sukha session (the Breathing tab's practice), kept
 * on this device: `serenity.breathPractice` = { v: 1, seconds, worlds: { <world id>: seconds } }.
 *
 * It counts toward opening worlds and sessions by practice (breath-collection.js), alongside the
 * Sukha practice log. A stretch is counted from when the guide starts on a world to when it stops,
 * changes world or the page is hidden; a stretch of a few seconds (a world glimpsed while
 * browsing) is not practice.
 */
import { resolveBreathWorldId } from './breath-catalogue.js';

export const BREATH_PRACTICE_KEY = 'serenity.breathPractice';
/** Shorter than this, a stretch in one world is browsing, not practice. */
export const MIN_STRETCH_SECONDS = 20;
/** A stretch never counts for more than this (a guide left running unattended). */
export const MAX_STRETCH_SECONDS = 30 * 60;

function defaultStorage() {
    try {
        return globalThis.window?.localStorage ?? globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

const emptyPractice = () => ({ v: 1, seconds: 0, worlds: {} });

function loadBreathPractice(storage, { forWrite = false } = {}) {
    try {
        const text = storage.getItem(BREATH_PRACTICE_KEY);
        if (text == null) return emptyPractice();
        const raw = JSON.parse(text);
        if (!raw?.worlds || typeof raw.worlds !== 'object' || Array.isArray(raw.worlds)
            || (raw.v !== undefined && raw.v !== 1)) return null;
        const worlds = Object.create(null);
        for (const [saved, seconds] of Object.entries(raw.worlds)) {
            // A partial history can still be displayed. Never write that
            // reduced view over entries a later repair could recover.
            if (forWrite && (!Number.isFinite(seconds) || seconds < 0)) return null;
            // A world renamed since the save adds its time to the new id.
            const id = resolveBreathWorldId(saved);
            if (typeof id === 'string' && Number.isFinite(seconds) && seconds > 0) {
                worlds[id] = (worlds[id] || 0) + Math.round(seconds);
            }
        }
        const seconds = Object.values(worlds).reduce((sum, value) => sum + value, 0);
        return { v: 1, seconds, worlds: { ...worlds } };
    } catch {
        return null;
    }
}

/** @returns {{v: 1, seconds: number, worlds: Object<string, number>}} */
export function readBreathPractice(storage = defaultStorage()) {
    return loadBreathPractice(storage) ?? emptyPractice();
}

function countedSeconds(seconds) {
    const counted = Math.min(MAX_STRETCH_SECONDS, Math.round(Number(seconds) || 0));
    return counted >= MIN_STRETCH_SECONDS ? counted : 0;
}

/** Re-read at write time so recovery also preserves practice recorded in another tab. */
function saveStretches(stretches, storage = defaultStorage()) {
    const practice = loadBreathPractice(storage, { forWrite: true });
    if (!practice) return false;
    for (const [worldId, counted] of stretches) {
        practice.worlds[worldId] = (practice.worlds[worldId] || 0) + counted;
        practice.seconds += counted;
    }
    try {
        storage.setItem(BREATH_PRACTICE_KEY, JSON.stringify(practice));
        return true;
    } catch {
        return false;
    }
}

/** Add a stretch of practice in one world. Returns whether it counted. */
export function addBreathPractice(worldId, seconds, storage = defaultStorage()) {
    const counted = countedSeconds(seconds);
    if (!worldId || !counted) return false;
    return saveStretches([[worldId, counted]], storage);
}

/**
 * Follow the breathing guide and record its stand-alone practice. A Sukha session drives the
 * guide too (`isExternallyControlled`): those minutes are the practice log's, not counted here.
 * @param {{guide: object, storage?: object, now?: () => number, onRecorded?: () => void,
 *   target?: EventTarget, doc?: Document}} options
 * @returns {{flush: () => void, stop: () => void}}
 */
export function trackStandalonePractice({
    guide, storage, now = () => Date.now(), onRecorded = null,
    target = globalThis.window, doc = globalThis.document,
} = {}) {
    let stretch = null;
    const pending = new Map();
    const breathing = () => Boolean(guide?.isActive) && !guide?.isExternallyControlled && !doc?.hidden;
    const finish = (nextWorld) => {
        if (stretch) {
            // Apply the minimum and cap to each visible stretch before combining retries.
            const seconds = countedSeconds((now() - stretch.since) / 1000);
            if (seconds) pending.set(stretch.world, (pending.get(stretch.world) || 0) + seconds);
        }
        stretch = nextWorld ? { world: nextWorld, since: now() } : null;
        if (pending.size && saveStretches(pending, storage)) {
            pending.clear();
            onRecorded?.();
        }
    };
    const currentWorld = () => (breathing() ? guide.currentTechnique : null);
    const sync = () => {
        const world = currentWorld();
        if (stretch && stretch.world === world) return;
        finish(world);
    };
    const onPageHide = () => finish(null);
    const events = ['breathingGuideChange', 'breathingTechniqueChange'];
    events.forEach((type) => target?.addEventListener?.(type, sync));
    target?.addEventListener?.('pagehide', onPageHide);
    doc?.addEventListener?.('visibilitychange', sync);
    sync();
    return {
        flush: () => finish(currentWorld()),
        stop: () => {
            events.forEach((type) => target?.removeEventListener?.(type, sync));
            target?.removeEventListener?.('pagehide', onPageHide);
            doc?.removeEventListener?.('visibilitychange', sync);
            finish(null);
        },
    };
}
