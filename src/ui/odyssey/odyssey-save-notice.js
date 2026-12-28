import { showToast } from '../components/toast.js';

/**
 * Explain whether the original save was backed up or writes are paused to protect it.
 * @param {{ unreadableSaveKey?: string|null, unreadableSaveNoticed?: boolean,
 *   saveBlockedByReadError?: boolean }|null|undefined} state
 * @returns {boolean} whether the notice was shown
 */
export function noticeOdysseyUnreadableSave(state) {
    if (!state || state.unreadableSaveNoticed || (!state.unreadableSaveKey && !state.saveBlockedByReadError)) {
        return false;
    }
    state.unreadableSaveNoticed = true;
    return showToast({
        message: state.saveBlockedByReadError
            ? 'Your Odyssey save could not be read. Saving is paused to protect it. Restart the game to try again.'
            : 'Your Odyssey save could not be read, so the journey starts fresh. '
                + 'The old save was kept as a backup.',
        type: 'warning',
        timeoutMs: 10000,
    }) !== null;
}
