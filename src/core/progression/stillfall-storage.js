const SOLVED_KEY = 'serenity.stillfall.solved';
// Solves saved before the mode changed its name in October 2026.
const LEGACY_KEY = 'serenity.faultLines.solved';

/** null means unreadable. Only a genuinely empty slot can start a new list. */
export function readStillfallSolves() {
    try {
        const current = localStorage.getItem(SOLVED_KEY);
        const raw = current ?? localStorage.getItem(LEGACY_KEY);
        if (raw === null) return [];
        const ids = JSON.parse(raw);
        if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return null;
        if (current === null) {
            try {
                localStorage.setItem(SOLVED_KEY, raw);
                localStorage.removeItem(LEGACY_KEY);
            } catch { /* Quota can block migration. The old solves still count. */ }
        }
        return ids;
    } catch {
        return null;
    }
}

/** Re-read at save time. Another tab or a cloud download may have added solves. */
export function mergeStillfallSolves(ids) {
    const saved = readStillfallSolves();
    if (saved === null) return null;
    const merged = [...new Set([...saved, ...ids])];
    const changed = merged.length !== saved.length || merged.some((id, i) => id !== saved[i]);
    if (changed) {
        try {
            localStorage.setItem(SOLVED_KEY, JSON.stringify(merged));
        } catch {
            return null;
        }
    }
    return { ids: merged, changed };
}
