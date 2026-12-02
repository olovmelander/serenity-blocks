// @ts-check
/**
 * @fileoverview The breathing guide on a controller outside Serenity Mode (UI audit 2026-11-30).
 *
 * The Hub's Breathing and Sukha tabs start a practice or a session over any mode (the main menu,
 * a game paused under the Hub), but only Serenity Mode routed the pad to the guide (its own
 * bindings: X, B, ◀ ▶; gamepad-controller.js `processSerenityModeInput`). Elsewhere a pad player
 * had no way to end a practice, and on the main menu the D-pad walked the mode list hidden behind
 * the guide. While the guide is up and no sheet or Hub covers it, it owns the pad:
 *
 * - B ends a practice; in a session it asks first, then ends (`backAction`, Escape's twin). The
 *   guide's End button and the Hub's "During a practice" keycaps say B.
 * - A answers a session: breathe in during an open hold, else pause, or carry on when asked
 *   about ending (`primaryAction`).
 * - ◀ ▶ (D-pad or left stick) change a practice's world, as ← → do.
 * - Start opens Settings and View the Hub, as in play.
 *
 * Nothing else reaches the menu or the paused game beneath. A button held as the guide takes the
 * pad (the A that pressed Begin) waits for its release, and so does one held as it lets go (the
 * B that ended it does not also hard-drop when the game resumes).
 */

const BUTTON = Object.freeze({
    A: 0, B: 1, START: 9, D_LEFT: 14, D_RIGHT: 15,
});
const LEFT_STICK_X = 0;

/**
 * @param {any} controller the GamepadController (claims, Settings, the Hub button, latches)
 * @param {{ getGuide?: () => any }} [options]
 */
export function createBreathingGuidePadControls(controller, {
    getGuide = () => /** @type {any} */ (globalThis.window)?.breathingIndicator,
} = {}) {
    /** @type {Array<Record<string, boolean>>} what each pad held at its last poll here */
    const held = [{}, {}, {}, {}];
    /** @type {number[]} the poll each pad was last owned in (a gap means another owner had it) */
    const ownedAt = [-1, -1, -1, -1];

    /** @param {Gamepad} gamepad */
    const read = (gamepad) => {
        const down = (/** @type {number} */ index) => Boolean(gamepad.buttons[index]?.pressed);
        return {
            back: down(BUTTON.B),
            primary: down(BUTTON.A),
            left: down(BUTTON.D_LEFT) || controller.isAxisNegative(gamepad, LEFT_STICK_X),
            right: down(BUTTON.D_RIGHT) || controller.isAxisPositive(gamepad, LEFT_STICK_X),
            start: down(BUTTON.START),
        };
    };

    return {
        /**
         * @param {Gamepad} gamepad
         * @param {number} slot
         * @returns {boolean} true when the guide owned this poll
         */
        process(gamepad, slot) {
            const guide = getGuide();
            if (!guide?.isActive || controller.serenityShortcutsLive?.()) return false;
            const now = read(gamepad);
            const previous = held[slot] || {};
            const fresh = ownedAt[slot] !== controller.pollCount - 1;
            ownedAt[slot] = controller.pollCount;
            held[slot] = now;
            const edge = (/** @type {keyof typeof now} */ key, /** @type {string} */ action) => !fresh
                && now[key] && !previous[key] && controller.claimMenuAction(slot, action);

            if (edge('back', 'back')) guide.backAction?.();
            else if (edge('primary', 'select')) guide.primaryAction?.();
            if (edge('left', 'left')) guide.cycleTechnique?.(-1);
            if (edge('right', 'right')) guide.cycleTechnique?.(1);

            // Start: Settings over the guide (Escape ends a practice on the keyboard, as B does).
            if (controller.waitingForStartRelease[slot]) {
                if (!now.start) controller.waitingForStartRelease[slot] = false;
            } else if (edge('start', 'start')) {
                controller.toggleSettings(slot);
            }
            // View: the Hub, over the guide (a View already held as the guide took the pad waits).
            if (fresh) {
                controller.previousStates[slot].serenityToggleHub = Boolean(
                    gamepad.buttons[controller.getMenuHubButton()]?.pressed,
                );
            }
            controller.processMenuHubButton(gamepad, slot, null);

            // Whatever is held now waits for its release in whichever owner comes next.
            controller.latchAllHeld(gamepad, slot);
            return true;
        },
    };
}
