/** Shared words for the dock, guide, Hub, tray and controls card. No cached bindings. */
import { DEFAULT_SETTINGS } from '../../core/constants.js';
import { getInputMode } from '../keystone/input-mode.js';
import { describeKey } from '../settings.js';

export function serenityPrompts(deps, input = getInputMode()) {
    const settings = deps.settingsManager?.get?.() || {};
    const keys = { ...DEFAULT_SETTINGS.serenityKeyBindings, ...settings.serenityKeyBindings };
    const pad = deps.gamepadController;
    const bindings = { ...DEFAULT_SETTINGS.serenityGamepadBindings, ...settings.serenityGamepadBindings };
    const controller = input === 'gamepad';
    const touch = input === 'pointer' && window.matchMedia?.('(pointer: coarse)').matches;
    const key = (action) => describeKey(keys[action]).text;
    const button = (action) => pad?.padButtonLabel?.(bindings[action]) || '';
    const cap = (action) => {
        if (touch) return '';
        return controller ? button(action) : key(action);
    };
    return {
        keys, key, button, cap, controller, touch,
    };
}

/** A controller keeps its shortcuts until the stick enters the dock. Inside, it walks the tiles. */
export function controlSections({
    key, button, controller, touch,
}) {
    const choose = controller ? button('confirmSelection') : 'Enter';
    const back = controller ? button('closeHub') : 'Esc';
    const step = controller ? [button('navigateLeft'), button('navigateRight')] : [key('previousTheme'), key('nextTheme')];
    const watch = controller ? [
        [['L stick', choose], 'Open Effects from the dock'],
        [[button('toggleBreathing')], 'Start or end the guide'],
        [step, 'Change theme'],
        [[button('randomTheme')], 'Random theme'],
        [[choose], 'Touch the world'],
        [[button('toggleHub')], 'Serenity Hub · Drift and Rest'],
        [[button('previousTrack'), button('nextTrack')], 'Change song'],
        [[button('volumeDown'), button('volumeUp')], 'Music volume'],
        [[button('toggleFullscreen')], 'Full screen'],
        [[button('openSettings')], 'Pause · Settings and main menu'],
    ] : [
        [[key('toggleBreathing')], 'Start or end the guide'],
        [[key('toggleEffects')], 'Show or hide Effects'],
        [step, 'Change theme'],
        [[key('randomTheme')], 'Random theme'],
        [[key('toggleDrift')], 'Drift on or off'],
        [[key('toggleHub')], 'Serenity Hub · Drift and Rest'],
        [[key('previousTrack'), key('nextTrack')], 'Change song'],
        [[key('volumeDown'), key('volumeUp')], 'Music volume'],
        [[key('toggleMute')], 'Mute music'],
        [[key('toggleFullscreen')], 'Full screen'],
        [['Tab'], 'Reach the dock and Settings'],
        [[key('exitToMenu')], 'Back to the main menu'],
    ];
    const world = controller ? [button('previousBreathingTechnique'), button('nextBreathingTechnique')]
        : [key('cycleBreathingTechnique')];
    return [
        [touch ? 'With a keyboard' : 'While you watch', watch],
        ['Breathing', [
            [step, 'Change breathing world'],
            [world, controller ? 'Choose a world before starting' : 'Next breathing world'],
            [controller ? [choose] : ['Tab', choose], 'Switch where you breathe'],
            [[back], 'End the guide'],
        ]],
        ['Effects and the Hub', [
            [[controller ? 'L stick' : 'Tab', choose], 'Move and choose'],
            [[back], 'Close or stop Play all'],
            [controller ? ['LB', 'RB'] : ['Q', 'E'], 'Switch Hub tabs'],
            [controller ? ['R stick'] : ['Shift', 'Tab'], controller ? 'Scroll' : 'Move back'],
        ]],
    ];
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
}

/** One modal owner above the Hub, the guide and the tray. Read at your own pace. */
export class SerenityControls {
    constructor(mode) {
        this.mode = mode;
        // A quick second press may land while the previous card is fading out.
        document.querySelector('#gamepad-hints-overlay:not([open])')?.remove();
        this.root = element('dialog', 'gamepad-hints serenity-hub');
        this.root.id = 'gamepad-hints-overlay';
        this.root.setAttribute('aria-label', 'Serenity controls');
        this.root.dataset.blocksSettings = '';
        this.closeButton = element('button', 'hint-close sb-btn sb-sheet__close');
        this.closeButton.type = 'button';
        this.content = element('div', 'hint-content');
        this.root.append(this.closeButton, this.content);
        document.body.appendChild(this.root);
        this.render();
        this.root.showModal();
        this.root.classList.add('visible');
        this.abort = new AbortController();
        const { signal } = this.abort;
        this.root.addEventListener('click', () => this.close(), { signal });
        this.root.addEventListener('cancel', (event) => {
            event.preventDefault();
            this.close();
        }, { signal });
        window.addEventListener('sb:inputmode', () => this.render(), { signal });
        window.addEventListener('keydown', (event) => {
            event.stopImmediatePropagation();
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' '
                || this.mode._getSerenityActionForKey?.(event) === 'toggleControlHints') {
                event.preventDefault();
                if (!event.repeat) this.close();
            }
            if (event.key === 'Tab') {
                event.preventDefault();
                this.closeButton.focus();
            }
        }, { capture: true, signal });
    }

    render() {
        const prompts = serenityPrompts(this.mode.deps);
        const {
            touch, controller, cap, button,
        } = prompts;
        this.closeButton.replaceChildren('Close');
        if (!touch) this.closeButton.append(element('kbd', 'sb-kbd', controller ? button('closeHub') : 'Esc'));
        const header = element('header', 'hint-head');
        const label = controller ? 'Controller' : 'Keyboard';
        header.append(
            element('p', 'sb-eyebrow', touch ? 'Touch and keyboard' : label),
            element('h2', 'hint-heading', 'Serenity controls'),
        );
        if (touch) {
            header.append(element(
                'p',
                'hint-touch',
                'Tap to show the dock. Swipe to change themes. Tap Breathe for the guide or Effects to try a reaction.',
            ));
        }
        this.content.replaceChildren(header);
        for (const [title, rows] of controlSections(prompts)) {
            const section = element('section', 'hint-section');
            const list = element('ul', 'hint-grid');
            for (const [caps, words] of rows) {
                const item = element('li', 'hint-item');
                const keys = element('span', 'hint-keys');
                for (const text of caps) keys.append(element('kbd', 'sb-kbd hint-button', text));
                item.append(keys, element('span', 'hint-label', words));
                list.append(item);
            }
            section.append(element('h3', 'hint-title', title), list);
            this.content.append(section);
        }
        const footer = element('p', 'hint-footer', 'Settings › Controls › Serenity');
        if (!touch) footer.append('   ·   ', element('kbd', 'sb-kbd', cap('toggleControlHints')), ' Controls');
        this.content.append(footer);
    }

    close() {
        if (this.abort.signal.aborted) return;
        this.abort.abort();
        this.root.classList.remove('visible');
        this.root.close();
        this.root.inert = true;
        this.root.removeAttribute('data-blocks-settings');
        // Release input and restore focus immediately, then finish the visual exit.
        const closed = this.root;
        Promise.allSettled(closed.getAnimations().map((animation) => animation.finished))
            .then(() => closed.remove());
        this.mode.ui?.bar?.announce();
    }
}
