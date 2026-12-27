// @ts-check

import { localMoveOutcome } from '../multiplayer/local-move-outcome.js';

export { localMoveOutcome };

/**
 * The online versus input hooks behind window.move / rotate / softDrop / hardDrop.
 *
 * Auto-repeat (DAS/ARR and a held soft drop) keeps repeating until an action returns
 * false. These hooks used to return nothing, so at an instant repeat rate a held key
 * sent its whole repeat budget every frame (about 600 moves a second). The host's rate
 * limit then threw inputs away, its own and its peers', and the boards came apart. A move
 * or soft drop that changes nothing is skipped. Send a grounded gravity lock
 * once, and stop repeating for this frame when waiting for a new piece.
 *
 * Out of a free-for-all match, any of these keys asks to play again instead (`respawn`
 * says whether it took the key: ffa/respawn.js), and nothing repeats.
 * @param {{
 *   send: (type: string, data: Record<string, unknown>) => void|boolean,
 *   gameState: () => Record<string, any>|null|undefined,
 *   juice: () => Record<string, any>|null|undefined,
 *   respawn?: () => boolean,
 * }} options
 */
export function createOnlineInputHooks({
    send, gameState, juice, respawn = () => false,
}) {
    const inHitStop = () => gameState()?.hitStopRemaining > 0;
    /** @param {string} type @param {Record<string, unknown>} data @param {number} dx @param {number} dy */
    const step = (type, data, dx, dy) => {
        if (respawn() || inHitStop()) return false;
        const outcome = localMoveOutcome(gameState(), dx, dy);
        if (outcome === 'blocked') return false;
        if (send(type, data) === false) return false;
        return outcome === 'move';
    };
    return {
        /** @param {number} dir */
        move: (dir) => {
            const moved = step('move', { direction: dir }, dir, 0);
            if (moved) {
                juice()?.nudge?.(dir * 1.5, 0);
                juice()?.tilt?.(dir * 0.4);
            }
            return moved;
        },
        /** @param {string} dir */
        rotate: (dir) => {
            if (respawn() || inHitStop()) return;
            if (send('rotate', { direction: dir }) === false) return;
            juice()?.tilt?.(dir === 'left' ? -0.3 : 0.3);
        },
        softDrop: () => step('drop', { type: 'soft' }, 0, 1),
        hardDrop: () => {
            if (respawn() || inHitStop()) return;
            if (send('drop', { type: 'hard' }) === false) return;
            juice()?.dip?.(3);
            juice()?.bounce?.();
        },
    };
}
