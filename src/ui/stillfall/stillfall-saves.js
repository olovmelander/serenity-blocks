// @ts-check

import { eventBus } from '../../events/event-bus.js';
import { mergeStillfallSolves, readStillfallSolves } from '../../core/progression/stillfall-storage.js';
import { stillfallProgress } from '../../core/stillfall/stillfall-progress.js';

let restored = false;

// The menu needs progress before the puzzle UI is loaded. A later HUD
// installation must not overwrite progress merged in the meantime.
export function restoreStillfallProgress() {
    if (restored) return;
    stillfallProgress.restore(readSolvedStillfall());
    restored = true;
}

// A solve can outlive the HUD panel while the device is out of space.
/** @type {Set<string> | null} */
let pendingSolves = null;

/** @returns {string[]} the puzzles solved on this device */
export function readSolvedStillfall() {
    const saved = readStillfallSolves() ?? [];
    return pendingSolves ? [...new Set([...saved, ...pendingSolves])] : saved;
}

function retryWhenHidden() {
    if (document.hidden) writeSolved();
}

export function hasPendingSolves() {
    return pendingSolves !== null;
}

export function writeSolved() {
    const live = stillfallProgress.solvedIds();
    const ids = pendingSolves ? [...live, ...pendingSolves] : live;
    const result = mergeStillfallSolves(ids);
    if (!result) {
        if (!pendingSolves) {
            document.addEventListener('visibilitychange', retryWhenHidden);
            globalThis.window?.addEventListener?.('pagehide', writeSolved);
        }
        pendingSolves = new Set(ids);
        return;
    }
    if (pendingSolves) {
        pendingSolves = null;
        document.removeEventListener?.('visibilitychange', retryWhenHidden);
        globalThis.window?.removeEventListener?.('pagehide', writeSolved);
    }
    stillfallProgress.restore(result.ids);
    if (result.changed) eventBus.emit('stillfall:solved');
}
