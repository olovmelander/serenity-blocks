/**
 * CosmicSelect — a themed, accessible in-DOM dropdown / segmented control that
 * ENHANCES a native <select> rather than replacing it.
 *
 * Why: a native <select>'s open option list is rendered as a separate OS-level
 * popup window above the page, so the cosmic cursor (an in-page overlay with the
 * native pointer hidden via `cursor: none`) cannot paint over it and freezes.
 * Rendering the option list as ordinary in-page DOM lets the cosmic cursor work.
 *
 * The native <select> is kept in the DOM as the form source of truth (so
 * `new FormData(form)`, `change` listeners, `querySelectorAll('select')`, and
 * `.value`/`.disabled` all keep working unchanged) and is synced both ways.
 *
 * One list for every input (audit 2026-11-30, N1): the mouse, Enter / Space / Alt+Down
 * and a controller's A all open the same Keystone list, with one check on the chosen
 * option and one focus model (focus stays on the control, the highlighted option is its
 * active descendant). Both dropdown kinds expose the same API on `_cosmicSelect`
 * (`isOpen`, `open`, `close`, `move`, `pick`), which the controller drives
 * (gamepad-controller.js); `openSelectList()` opens a focused <select>'s list.
 *
 * Pattern: W3C ARIA APG Select-Only Combobox (dropdown) / radiogroup (segmented).
 */

import { csIcon } from './cosmic-icons.js';

let cosmicSelectUid = 0;
function nextId(prefix) {
    cosmicSelectUid += 1;
    return `${prefix}-${cosmicSelectUid}`;
}

/**
 * The enabled option `delta` steps from `from`, stopping at either end (a held D-pad
 * repeats, and a list that wrapped round under a held button lost the player's place).
 * Disabled options are stepped over. Returns `from` when nothing lies that way.
 * @param {{disabled?: boolean}[]} options
 * @param {number} from
 * @param {number} delta
 */
export function stepEnabledOption(options, from, delta) {
    const direction = Math.sign(delta) || 1;
    for (let index = from + direction; index >= 0 && index < options.length; index += direction) {
        if (!options[index].disabled) return index;
    }
    return from;
}

/** The first (direction 1) or last (-1) enabled option, or -1. */
function edgeEnabledOption(options, direction) {
    const start = direction > 0 ? -1 : options.length;
    const index = stepEnabledOption(options, start, direction);
    return index === start ? -1 : index;
}

function readOptions(select) {
    return Array.from(select.options).map((option) => ({
        value: option.value,
        label: option.textContent.trim(),
        disabled: option.disabled,
    }));
}

function resolveAccessibleName(select, explicitLabel) {
    if (explicitLabel) return explicitLabel;
    if (select.getAttribute('aria-label')) return select.getAttribute('aria-label');
    if (select.id) {
        const forLabel = select.ownerDocument.querySelector(`label[for="${select.id}"]`);
        if (forLabel) return forLabel.textContent.trim();
    }
    const wrapLabel = select.closest('.form-group, .cosmic-field')?.querySelector('label');
    return wrapLabel ? wrapLabel.textContent.trim() : (select.name || 'Select');
}

/**
 * Enhance a native <select> into a themed dropdown (combobox + listbox).
 * @returns {{refresh:Function, destroy:Function, element:HTMLElement}|null}
 */
function isEnhanceable(select) {
    return select
        && select.tagName === 'SELECT'
        && !select.multiple
        && select.dataset.cosmicEnhanced !== 'true'
        && select.dataset.cosmicSkip !== 'true';
}

/** Hide the native control while enhanced, preserving its original accessibility. */
function hideNativeSelect(select) {
    const original = ['aria-hidden', 'tabindex'].map((name) => [name, select.getAttribute(name)]);
    select.classList.add('cosmic-select__native');
    select.setAttribute('aria-hidden', 'true');
    select.setAttribute('tabindex', '-1');
    return () => {
        select.classList.remove('cosmic-select__native');
        original.forEach(([name, value]) => {
            if (value === null) select.removeAttribute(name);
            else select.setAttribute(name, value);
        });
    };
}

export function enhanceSelect(select, { label = null } = {}) {
    if (!isEnhanceable(select)) return null;
    select.dataset.cosmicEnhanced = 'true';

    const doc = select.ownerDocument;
    const accessibleName = resolveAccessibleName(select, label);
    const listboxId = nextId('cosmic-listbox');

    const wrapper = doc.createElement('div');
    wrapper.className = 'cosmic-select';

    const trigger = doc.createElement('div');
    trigger.className = 'cosmic-select__trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', listboxId);
    trigger.setAttribute('aria-label', accessibleName);

    const valueEl = doc.createElement('span');
    valueEl.className = 'cosmic-select__value';
    // The set's chevron turned down (cosmic-icons.js); it turns up while the list is open.
    const chevron = doc.createElement('span');
    chevron.className = 'cosmic-select__chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML = csIcon('chevron', 16, 'cs-icon--down');
    trigger.append(valueEl, chevron);

    const listbox = doc.createElement('div');
    listbox.className = 'cosmic-select__listbox';
    listbox.id = listboxId;
    listbox.setAttribute('role', 'listbox');
    listbox.setAttribute('tabindex', '-1');
    listbox.setAttribute('aria-label', accessibleName);
    listbox.hidden = true;

    // Native select stays in the DOM (form source of truth) but visually hidden.
    const restoreNativeSelect = hideNativeSelect(select);
    select.parentNode.insertBefore(wrapper, select);
    wrapper.append(trigger, select, listbox);

    const state = {
        open: false, activeIndex: -1, options: [], optionEls: [], typeahead: '', typeaheadAt: 0,
    };

    const syncDisabled = () => {
        wrapper.classList.toggle('is-disabled', select.disabled);
        trigger.setAttribute('aria-disabled', select.disabled ? 'true' : 'false');
        trigger.setAttribute('tabindex', select.disabled ? '-1' : '0');
    };

    const renderValue = () => {
        const opt = state.options.find((o) => o.value === select.value);
        valueEl.textContent = opt ? opt.label : (state.options[0]?.label ?? '');
    };

    const buildOptions = () => {
        state.options = readOptions(select);
        listbox.textContent = '';
        state.optionEls = state.options.map((opt, index) => {
            const el = doc.createElement('div');
            el.className = 'cosmic-select__option';
            el.id = nextId('cosmic-option');
            el.setAttribute('role', 'option');
            el.dataset.value = opt.value;
            el.dataset.index = String(index);
            el.setAttribute('aria-selected', opt.value === select.value ? 'true' : 'false');
            if (opt.disabled) el.setAttribute('aria-disabled', 'true');
            el.textContent = opt.label;
            listbox.appendChild(el);
            return el;
        });
        renderValue();
        syncDisabled();
    };

    const setActive = (index) => {
        if (index < 0 || index >= state.optionEls.length) return;
        if (index === state.activeIndex) return;
        state.optionEls[state.activeIndex]?.classList.remove('is-active');
        state.activeIndex = index;
        const activeEl = state.optionEls[index];
        activeEl.classList.add('is-active');
        trigger.setAttribute('aria-activedescendant', activeEl.id);
        activeEl.scrollIntoView({ block: 'nearest' });
    };

    const commit = (value) => {
        if (select.value === value) return;
        select.value = value;
        state.optionEls.forEach((el) => {
            el.setAttribute('aria-selected', el.dataset.value === value ? 'true' : 'false');
        });
        renderValue();
        select.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const open = () => {
        if (state.open || select.disabled) return;
        state.open = true;
        listbox.hidden = false;
        wrapper.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        const selectedIndex = state.options.findIndex((o) => o.value === select.value);
        setActive(selectedIndex >= 0 ? selectedIndex : 0);
        doc.addEventListener('pointerdown', onOutsidePointer, true);
    };

    const close = ({ focusTrigger = false } = {}) => {
        if (!state.open) return;
        state.open = false;
        listbox.hidden = true;
        wrapper.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        state.optionEls[state.activeIndex]?.classList.remove('is-active');
        state.activeIndex = -1;
        doc.removeEventListener('pointerdown', onOutsidePointer, true);
        if (focusTrigger) trigger.focus();
    };

    const moveActive = (delta) => {
        setActive(stepEnabledOption(state.options, state.activeIndex, delta));
    };

    const commitActive = () => {
        const opt = state.options[state.activeIndex];
        if (opt && !opt.disabled) commit(opt.value);
        close({ focusTrigger: true });
    };

    function onOutsidePointer(event) {
        if (!wrapper.contains(event.target)) close();
    }

    const onTypeahead = (char) => {
        const now = Date.now();
        const expired = now - state.typeaheadAt > 600;
        state.typeahead = (expired ? '' : state.typeahead) + char.toLowerCase();
        state.typeaheadAt = now;
        const match = state.options.findIndex((o) => o.label.toLowerCase().startsWith(state.typeahead));
        if (match >= 0) setActive(match);
    };

    const onTriggerKeydown = (event) => {
        if (select.disabled) return;
        const { key } = event;
        if (!state.open) {
            // Enter, Space or Alt+Down open it. Plain arrows walk on through the menu
            // (keyboard-menu-navigation.js), as the D-pad does, instead of opening every
            // list on the way down a form.
            if (key === 'Enter' || key === ' ' || (event.altKey && (key === 'ArrowDown' || key === 'ArrowUp'))) {
                event.preventDefault();
                open();
            }
            return;
        }
        switch (key) {
        case 'ArrowDown':
            event.preventDefault();
            moveActive(1);
            break;
        case 'ArrowUp':
            event.preventDefault();
            moveActive(-1);
            break;
        case 'Home':
            event.preventDefault();
            setActive(edgeEnabledOption(state.options, 1));
            break;
        case 'End':
            event.preventDefault();
            setActive(edgeEnabledOption(state.options, -1));
            break;
        case 'Enter':
        case ' ':
            event.preventDefault();
            commitActive();
            break;
        case 'Escape':
            event.preventDefault();
            close({ focusTrigger: true });
            break;
        case 'Tab':
            close();
            break;
        default:
            if (key.length === 1) onTypeahead(key);
        }
    };

    trigger.addEventListener('click', () => (state.open ? close() : open()));
    trigger.addEventListener('keydown', onTriggerKeydown);
    listbox.addEventListener('pointerover', (event) => {
        const optionEl = event.target.closest('.cosmic-select__option');
        if (optionEl) setActive(Number(optionEl.dataset.index));
    });
    listbox.addEventListener('click', (event) => {
        const optionEl = event.target.closest('.cosmic-select__option');
        if (!optionEl || state.options[Number(optionEl.dataset.index)]?.disabled) return;
        commit(optionEl.dataset.value);
        close({ focusTrigger: true });
    });
    // Keep the trigger label in sync if code changes the native value/disabled.
    select.addEventListener('change', renderValue);

    buildOptions();

    const api = {
        element: wrapper,
        refresh: () => { close(); buildOptions(); },
        syncDisabled,
        isOpen: () => state.open,
        open,
        close: () => close({ focusTrigger: true }),
        move: moveActive,
        pick: commitActive,
        destroy: () => {
            close();
            select.removeEventListener('change', renderValue);
            restoreNativeSelect();
            delete select.dataset.cosmicEnhanced;
            delete trigger._cosmicSelect;
            wrapper.parentNode?.insertBefore(select, wrapper);
            wrapper.remove();
        },
    };
    select._cosmicSelect = api;
    // The trigger is what holds focus: the controller finds the list's API through it.
    trigger._cosmicSelect = api;
    return api;
}

/**
 * Enhance a native <select> into a horizontal segmented (radiogroup) control.
 * Best for 2-4 short, mutually-exclusive options (player count, mode, human/bot).
 */
export function enhanceSegmented(select, { label = null } = {}) {
    if (!isEnhanceable(select)) return null;
    select.dataset.cosmicEnhanced = 'true';

    const doc = select.ownerDocument;
    const accessibleName = resolveAccessibleName(select, label);

    const group = doc.createElement('div');
    group.className = 'cosmic-segmented';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', accessibleName);

    const restoreNativeSelect = hideNativeSelect(select);
    select.parentNode.insertBefore(group, select);
    group.appendChild(select);

    let segments = [];

    const renderChecked = () => {
        const options = Array.from(select.options);
        const checkedIndex = options.findIndex((option) => option.value === select.value && !option.disabled);
        const tabStop = checkedIndex < 0 ? options.findIndex((option) => !option.disabled) : checkedIndex;
        segments.forEach((seg, index) => {
            seg.disabled = Boolean(select.disabled || options[index]?.disabled);
            const checked = seg.dataset.value === select.value;
            seg.setAttribute('aria-checked', checked ? 'true' : 'false');
            seg.classList.toggle('is-checked', checked);
            seg.tabIndex = index === tabStop && !seg.disabled ? 0 : -1;
        });
        group.classList.toggle('is-disabled', select.disabled);
    };

    const commit = (value) => {
        const option = Array.from(select.options).find((entry) => entry.value === value);
        if (select.disabled || !option || option.disabled) return;
        if (select.value !== value) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        renderChecked();
    };

    const build = () => {
        segments.forEach((seg) => seg.remove());
        segments = readOptions(select).map((opt) => {
            const seg = doc.createElement('button');
            seg.type = 'button';
            seg.className = 'cosmic-segmented__seg';
            seg.setAttribute('role', 'radio');
            seg.dataset.value = opt.value;
            seg.textContent = opt.label;
            seg.disabled = opt.disabled;
            seg.addEventListener('click', () => commit(opt.value));
            group.appendChild(seg);
            return seg;
        });
        renderChecked();
    };

    // The segments sit in a row: left and right choose, up and down walk on through the
    // menu (they used to change the value, so walking a form changed Players 2 to 3).
    group.setAttribute('aria-orientation', 'horizontal');
    group.addEventListener('keydown', (event) => {
        if (select.disabled || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        renderChecked();
        const enabled = segments.filter((seg) => !seg.disabled);
        if (!enabled.length) return;
        event.preventDefault();
        const dir = event.key === 'ArrowRight' ? 1 : -1;
        const current = enabled.findIndex((seg) => seg.dataset.value === select.value);
        const first = dir > 0 ? 0 : enabled.length - 1;
        const next = current < 0
            ? first
            : (current + dir + enabled.length) % enabled.length;
        commit(enabled[next].dataset.value);
        enabled[next].focus();
    });

    select.addEventListener('change', renderChecked);
    build();

    const api = {
        element: group,
        refresh: () => build(),
        syncDisabled: renderChecked,
        destroy: () => {
            select.removeEventListener('change', renderChecked);
            restoreNativeSelect();
            delete select.dataset.cosmicEnhanced;
            group.parentNode?.insertBefore(select, group);
            group.remove();
        },
    };
    select._cosmicSelect = api;
    return api;
}

/** Keys that open a closed select's list (the native popup opened on these). */
function opensList(event) {
    const { key } = event;
    if (event.ctrlKey || event.metaKey) return false;
    if (event.altKey) return key === 'ArrowDown' || key === 'ArrowUp';
    return key === 'Enter' || key === ' ' || key === 'F4';
}

/**
 * NON-DESTRUCTIVE enhancement for game-wide use. Unlike `enhanceSelect`, this does
 * NOT wrap/replace the native <select> — its closed box keeps the host menu's exact
 * styling and layout. It suppresses the native OS popup and shows a themed listbox
 * PORTALED to <body> (position: fixed, so it is never clipped by a menu's overflow)
 * that the cosmic cursor can paint over. The mouse, Enter / Space / Alt+Down and a
 * controller's A (through `_cosmicSelect.open()`) all open it; while it is open the
 * select keeps focus and names the highlighted option as its active descendant:
 * ↑ ↓ Home End walk it, a letter jumps, Enter or Space picks (one `change`, only when
 * the value changes), Escape closes and leaves focus on the select. Closed, the arrows
 * walk on through the menu (keyboard-menu-navigation.js) and the native value is the
 * form's. This is safe to apply to every menu without breaking layouts.
 */
export function enhanceSelectOverlay(select) {
    if (!isEnhanceable(select)) return null;
    select.dataset.cosmicEnhanced = 'true';
    select.dataset.cosmicMode = 'overlay';

    const doc = select.ownerDocument;
    const listId = nextId('cosmic-listbox');
    let overlay = null;
    let open = false;
    let cleanupOpen = null;
    let positionFrame = 0;
    let positionStyles = {};
    let options = [];
    let optionEls = [];
    let activeIndex = -1;
    let typeahead = '';
    let typeaheadAt = 0;

    const closeOverlay = () => {
        if (!open) return;
        open = false;
        select.classList.remove('cosmic-open');
        ['aria-expanded', 'aria-controls', 'aria-activedescendant'].forEach((name) => select.removeAttribute?.(name));
        cleanupOpen?.();
        cleanupOpen = null;
        overlay?.remove();
        overlay = null;
        optionEls = [];
        activeIndex = -1;
    };

    const commit = (value) => {
        if (select.value !== value) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    };

    const setActive = (index) => {
        if (index < 0 || index >= optionEls.length || index === activeIndex) return;
        optionEls[activeIndex]?.classList.remove('is-active');
        activeIndex = index;
        const option = optionEls[index];
        option.classList.add('is-active');
        select.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView?.({ block: 'nearest' });
    };

    const move = (delta) => {
        if (open) setActive(stepEnabledOption(options, activeIndex, delta));
    };

    /** The highlighted option becomes the value; the list closes (focus never left the select). */
    const pick = (index = activeIndex) => {
        const option = options[index];
        if (option && !option.disabled) commit(option.value);
        closeOverlay();
    };

    const onTypeahead = (char) => {
        const now = Date.now();
        typeahead = (now - typeaheadAt > 600 ? '' : typeahead) + char.toLowerCase();
        typeaheadAt = now;
        const match = options.findIndex((option) => !option.disabled
            && option.label.toLowerCase().startsWith(typeahead));
        if (match >= 0) setActive(match);
    };

    const setPositionStyle = (property, value) => {
        // CSSOM rounds fractional pixels when serializing. Compare our owned
        // input strings so unchanged anchors do not keep rewriting style.
        if (positionStyles[property] === value) return;
        positionStyles[property] = value;
        overlay.style[property] = value;
    };

    const position = (rect = select.getBoundingClientRect()) => {
        if (!overlay) return;
        setPositionStyle('minWidth', `${rect.width}px`);
        setPositionStyle('left', `${rect.left}px`);
        const overlayHeight = overlay.offsetHeight;
        const spaceBelow = window.innerHeight - rect.bottom;
        const openUp = spaceBelow < overlayHeight + 8 && rect.top > spaceBelow;
        const top = openUp
            ? `${Math.max(4, rect.top - overlayHeight - 4)}px`
            : `${rect.bottom + 4}px`;
        setPositionStyle('top', top);
    };

    const schedulePosition = () => {
        if (positionFrame || !open) return;
        positionFrame = requestAnimationFrame(() => {
            positionFrame = 0;
            if (!open) return;
            const rect = select.getBoundingClientRect();
            if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
                closeOverlay();
                return;
            }
            position(rect);
        });
    };

    const openOverlay = () => {
        if (open || select.disabled) return false;
        open = true;
        select.classList.add('cosmic-open');
        overlay = doc.createElement('div');
        positionStyles = {};
        overlay.className = 'cosmic-select__listbox cosmic-select__overlay';
        overlay.id = listId;
        overlay.setAttribute('role', 'listbox');
        overlay.setAttribute('aria-label', resolveAccessibleName(select));

        const optionAt = (event) => {
            const option = event.target?.closest?.('.cosmic-select__option');
            return option ? Number(option.dataset.index) : -1;
        };
        overlay.addEventListener('pointerover', (event) => {
            const index = optionAt(event);
            if (index >= 0) setActive(index);
        });
        overlay.addEventListener('mousedown', (event) => {
            const index = optionAt(event);
            if (index < 0) return;
            event.preventDefault(); // keep focus on the select, avoid a blur race
            pick(index);
        });
        // A click without a mousedown (a controller pressing the highlighted option).
        overlay.addEventListener('click', (event) => {
            const index = optionAt(event);
            if (index >= 0) pick(index);
        });
        options = readOptions(select);
        optionEls = options.map((opt, index) => {
            const el = doc.createElement('div');
            el.className = 'cosmic-select__option';
            el.id = nextId('cosmic-option');
            el.setAttribute('role', 'option');
            el.dataset.value = opt.value;
            el.dataset.index = String(index);
            el.setAttribute('aria-selected', opt.value === select.value ? 'true' : 'false');
            if (opt.disabled) el.setAttribute('aria-disabled', 'true');
            el.textContent = opt.label;
            overlay.appendChild(el);
            return el;
        });

        doc.body.appendChild(overlay);
        select.setAttribute('aria-expanded', 'true');
        select.setAttribute('aria-controls', listId);
        position();
        const chosen = options.findIndex((opt) => opt.value === select.value && !opt.disabled);
        setActive(chosen >= 0 ? chosen : edgeEnabledOption(options, 1));

        const onOutside = (event) => {
            if (event.target !== select && !overlay.contains(event.target)) closeOverlay();
        };
        // Scrolling INSIDE the option list must scroll it, not dismiss it. Scrolling
        // an ancestor moves the anchor, so reposition the portaled list to follow the
        // select; only close if the select scrolls out of the viewport.
        const onScroll = (event) => {
            if (overlay && (event.target === overlay || overlay.contains(event.target))) return;
            schedulePosition();
        };
        const onResize = schedulePosition;
        doc.addEventListener('pointerdown', onOutside, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onResize);
        cleanupOpen = () => {
            if (positionFrame) cancelAnimationFrame(positionFrame);
            positionFrame = 0;
            doc.removeEventListener('pointerdown', onOutside, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onResize);
        };
        return true;
    };

    const onMouseDown = (event) => {
        event.preventDefault(); // suppress the native OS popup
        select.focus();
        if (open) closeOverlay();
        else openOverlay();
    };

    const onKeyDown = (event) => {
        if (select.disabled) return;
        if (!open) {
            // The keys that opened the native popup open this list instead (one list for
            // every input); preventing the keydown keeps the OS popup shut.
            if (!opensList(event)) return;
            event.preventDefault();
            // A held Enter that picked an option repeats: it must not open the list again.
            if (!event.repeat) openOverlay();
            return;
        }
        const { key } = event;
        if (key === 'Tab') {
            closeOverlay();
            return;
        }
        if (event.ctrlKey || event.metaKey) return;
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (event.altKey) pick();
            else move(key === 'ArrowDown' ? 1 : -1);
        } else if (key === 'Home' || key === 'End') {
            setActive(edgeEnabledOption(options, key === 'Home' ? 1 : -1));
        } else if (key === 'Enter' || key === ' ') {
            pick();
        } else if (key === 'Escape') {
            // Only the list closes: the sheet under it stays (sheet-input.js, mp-sheet.js and
            // Settings' own Escape stand aside for a key taken here or for `.cosmic-open`).
            closeOverlay();
            event.stopPropagation();
        } else if (key.length === 1 && !event.altKey) {
            onTypeahead(key);
        } else {
            return;
        }
        // The native select would change its value on these keys behind the list.
        event.preventDefault();
    };

    select.addEventListener('mousedown', onMouseDown);
    select.addEventListener('keydown', onKeyDown);
    select.addEventListener('blur', closeOverlay);

    const api = {
        element: select,
        refresh: closeOverlay,
        syncDisabled: () => {},
        isOpen: () => open,
        open: openOverlay,
        close: closeOverlay,
        move,
        pick: () => pick(),
        destroy: () => {
            closeOverlay();
            select.removeEventListener('mousedown', onMouseDown);
            select.removeEventListener('keydown', onKeyDown);
            select.removeEventListener('blur', closeOverlay);
            delete select.dataset.cosmicEnhanced;
            delete select.dataset.cosmicMode;
        },
    };
    select._cosmicSelect = api;
    return api;
}

/**
 * Open a focused <select>'s Keystone list (Enter or A on it): enhanced now if it was not
 * yet. Falls back to the native picker only for a select that cannot be enhanced.
 * @param {HTMLSelectElement} select
 * @returns {boolean} whether a list opened
 */
export function openSelectList(select) {
    if (!select || select.disabled) return false;
    const api = select._cosmicSelect || enhanceSelectOverlay(select);
    if (typeof api?.open === 'function') {
        if (!api.isOpen?.()) api.open();
        return true;
    }
    try {
        select.showPicker?.();
        return true;
    } catch {
        return false;
    }
}

/**
 * The open list of the focused dropdown (a select's Keystone list, or an enhanced
 * combobox's), as its API, or null.
 * @param {Document} [doc]
 */
export function getOpenSelectList(doc = globalThis.document) {
    const api = doc?.activeElement?._cosmicSelect;
    return api?.isOpen?.() ? api : null;
}

/**
 * Enhance every enhanceable <select> at or under `root` (the node itself plus
 * descendants) with the NON-DESTRUCTIVE overlay (safe for any menu — no layout
 * change). Skips multi-selects, `[data-cosmic-skip]`, and already-enhanced selects
 * (e.g. the local-MP modal's purpose-built destructive CosmicSelects).
 */
export function enhanceAllSelects(root) {
    if (!root) return [];
    if (root.tagName === 'SELECT') return isEnhanceable(root) ? [enhanceSelectOverlay(root)] : [];
    const selects = [];
    if (root.childElementCount !== 0 && typeof root.querySelectorAll === 'function') {
        selects.push(...root.querySelectorAll('select'));
    }
    return selects.filter(isEnhanceable).map((select) => enhanceSelectOverlay(select));
}

let cosmicSelectObserver = null;

/**
 * Install game-wide CosmicSelect: enhance every existing <select>, then watch the
 * DOM and enhance any <select> added later (modals, lobby, hub, etc.) so the cosmic
 * cursor works over EVERY dropdown — current and future — with no per-screen work.
 * Idempotent. Returns the observer (or null when unsupported).
 */
export function installCosmicSelects({ root = document, observe = true } = {}) {
    if (typeof document === 'undefined') return null;
    enhanceAllSelects(root === document ? document.body || document : root);

    if (observe && typeof MutationObserver === 'function' && !cosmicSelectObserver && document.body) {
        cosmicSelectObserver = new MutationObserver((mutations) => {
            const addedRoots = new Set();
            const changedSelects = new Set();
            mutations.forEach((mutation) => {
                // Enhance any <select> added later (modals, lobby, hub, …).
                mutation.addedNodes.forEach((node) => {
                    if (node.nodeType === 1 && node.tagName !== 'OPTION' && node.tagName !== 'OPTGROUP') {
                        addedRoots.add(node);
                    }
                });
                // If an already-enhanced select's <option>s changed (dynamically
                // populated dropdowns), refresh its themed view to match.
                const { target } = mutation;
                const select = target?.tagName === 'SELECT'
                    ? target
                    : target?.closest?.('option, optgroup')?.closest('select');
                if (select?.dataset.cosmicEnhanced === 'true') changedSelects.add(select);
            });
            addedRoots.forEach((node) => {
                let parent = node.parentElement;
                while (parent && !addedRoots.has(parent)) parent = parent.parentElement;
                if (!parent) enhanceAllSelects(node);
            });
            // One native option update can produce many mutation records. Rebuild
            // the themed view once per select, after the complete batch settles.
            changedSelects.forEach((select) => {
                if (select.isConnected !== false) {
                    select._cosmicSelect?.refresh();
                }
            });
        });
        cosmicSelectObserver.observe(document.body, { childList: true, subtree: true });
    }
    return cosmicSelectObserver;
}

export function uninstallCosmicSelects() {
    cosmicSelectObserver?.disconnect();
    cosmicSelectObserver = null;
}
