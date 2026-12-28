// @ts-check

/** Shared across lobby, match and results, including the sender's local echo. */
export const CHAT_HISTORY_LIMIT = 100;

/**
 * @template T
 * @param {T[] | undefined} history
 * @param {T} message
 */
export function rememberChatMessage(history, message) {
    if (!history) return;
    history.push(message);
    if (history.length > CHAT_HISTORY_LIMIT) history.splice(0, history.length - CHAT_HISTORY_LIMIT);
}
