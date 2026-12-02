/**
 * One dropdown for every input (UI audit 2026-11-30, pass 2, N1). The mouse, Enter / Space /
 * Alt+Down and a controller's A open the same Keystone list (`.cosmic-select__overlay`): the
 * select keeps focus and names the highlighted option, ↑ ↓ Home End walk it (stopping at the
 * ends), Enter picks (one `change`, only when the value changes), Escape closes and leaves the
 * sheet open. Enter used to open the unstyled OS list, and the pad had its own slate list.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    enhanceSelect, enhanceSelectOverlay, getOpenSelectList, openSelectList, stepEnabledOption,
} from '../../src/ui/components/cosmic-select.js';

class FakeElement {
    constructor(tag, doc) {
        this.tagName = tag.toUpperCase();
        this.ownerDocument = doc;
        this.dataset = {};
        this.attributes = new Map();
        this.children = [];
        this.listeners = {};
        this.classes = new Set();
        this.style = {};
        this.offsetHeight = 120;
        this.parentNode = null;
        this.textContent = '';
        this.id = '';
        this.hidden = false;
        this.classList = {
            add: (...names) => names.forEach((name) => this.classes.add(name)),
            remove: (...names) => names.forEach((name) => this.classes.delete(name)),
            contains: (name) => this.classes.has(name),
            toggle: (name, on) => ((on ?? !this.classes.has(name)) ? this.classes.add(name) : this.classes.delete(name)),
        };
        this.focus = vi.fn(() => { doc.activeElement = this; });
    }

    set className(value) { this.classes = new Set(String(value).split(/\s+/).filter(Boolean)); }

    get className() { return [...this.classes].join(' '); }

    setAttribute(name, value) { this.attributes.set(name, String(value)); }

    getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }

    removeAttribute(name) { this.attributes.delete(name); }

    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }

    removeEventListener(type, listener) {
        this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry !== listener);
    }

    dispatchEvent(event) {
        (this.listeners[event.type] || []).slice().forEach((listener) => listener(event));
        return true;
    }

    appendChild(child) {
        child.remove();
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    append(...children) { children.forEach((child) => this.appendChild(child)); }

    insertBefore(child, before) {
        child.remove();
        child.parentNode = this;
        const at = this.children.indexOf(before);
        this.children.splice(at < 0 ? this.children.length : at, 0, child);
        return child;
    }

    remove() {
        if (!this.parentNode) return;
        this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
        this.parentNode = null;
    }

    contains(other) {
        for (let node = other; node; node = node.parentNode) if (node === this) return true;
        return false;
    }

    closest(selector) {
        const classes = selector.split(',').map((part) => part.trim()).filter((part) => part.startsWith('.'));
        for (let node = this; node; node = node.parentNode) {
            if (classes.some((part) => node.classes?.has(part.slice(1)))) return node;
        }
        return null;
    }

    scrollIntoView() {}

    getBoundingClientRect() { return { left: 100, top: 200, bottom: 240, width: 220 }; }
}

function makeDocument() {
    const doc = { activeElement: null, listeners: {} };
    doc.createElement = (tag) => new FakeElement(tag, doc);
    doc.addEventListener = (type, listener) => { (doc.listeners[type] ||= []).push(listener); };
    doc.removeEventListener = (type, listener) => {
        doc.listeners[type] = (doc.listeners[type] || []).filter((entry) => entry !== listener);
    };
    doc.querySelector = () => null;
    doc.body = new FakeElement('body', doc);
    doc.activeElement = doc.body;
    return doc;
}

function makeSelect(doc, options, value) {
    const host = doc.body.appendChild(new FakeElement('div', doc));
    const select = host.appendChild(new FakeElement('select', doc));
    select.setAttribute('aria-label', 'Graphics quality');
    select.options = options.map((option) => (typeof option === 'string'
        ? { value: option, textContent: option, disabled: false }
        : { textContent: option.value, disabled: false, ...option }));
    select.value = value ?? select.options[0].value;
    select.disabled = false;
    return select;
}

const keydown = (target, key, extra = {}) => {
    const event = {
        type: 'keydown',
        key,
        target,
        defaultPrevented: false,
        propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
        ...extra,
    };
    target.dispatchEvent(event);
    return event;
};

const overlayOf = (doc) => doc.body.children.find((child) => child.classes.has('cosmic-select__overlay')) || null;
const activeLabel = (doc) => overlayOf(doc)?.children.find((child) => child.classes.has('is-active'))?.textContent ?? null;

let doc;

beforeEach(() => {
    doc = makeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', { innerHeight: 900, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('a select\'s Keystone list on the keyboard', () => {
    it('opens on Enter, Space or Alt+Down instead of the OS list, on the chosen option', () => {
        for (const [key, extra] of [['Enter', {}], [' ', {}], ['ArrowDown', { altKey: true }]]) {
            doc = makeDocument();
            vi.stubGlobal('document', doc);
            const select = makeSelect(doc, ['Low', 'Medium', 'High'], 'Medium');
            enhanceSelectOverlay(select);
            select.focus();
            const event = keydown(select, key, extra);
            expect(event.defaultPrevented, key).toBe(true); // keeps the native popup shut
            expect(overlayOf(doc), key).not.toBeNull();
            expect(activeLabel(doc)).toBe('Medium');
            expect(select.getAttribute('aria-expanded')).toBe('true');
            expect(select.getAttribute('aria-controls')).toBe(overlayOf(doc).id);
            expect(select.getAttribute('aria-activedescendant')).toBe(
                overlayOf(doc).children.find((child) => child.classes.has('is-active')).id,
            );
            // The list is the accessible list now, not a pointer-only layer.
            expect(overlayOf(doc).getAttribute('aria-hidden')).toBeNull();
            expect(overlayOf(doc).getAttribute('role')).toBe('listbox');
        }
    });

    it('leaves closed arrows to the menu walk (they never change the value)', () => {
        const select = makeSelect(doc, ['Low', 'High']);
        enhanceSelectOverlay(select);
        const event = keydown(select, 'ArrowDown');
        expect(event.defaultPrevented).toBe(false);
        expect(overlayOf(doc)).toBeNull();
    });

    it('walks with the arrows past disabled options, stops at the ends, and jumps with Home and End', () => {
        const select = makeSelect(doc, ['Low', { value: 'Mid', disabled: true }, 'High', 'Ultra'], 'Low');
        enhanceSelectOverlay(select);
        keydown(select, 'Enter');
        keydown(select, 'ArrowDown');
        expect(activeLabel(doc)).toBe('High');
        keydown(select, 'ArrowDown');
        keydown(select, 'ArrowDown');
        expect(activeLabel(doc)).toBe('Ultra');
        keydown(select, 'Home');
        expect(activeLabel(doc)).toBe('Low');
        keydown(select, 'ArrowUp');
        expect(activeLabel(doc)).toBe('Low');
        keydown(select, 'End');
        expect(activeLabel(doc)).toBe('Ultra');
    });

    it('picks with Enter: one change, focus stays, the list closes', () => {
        const select = makeSelect(doc, ['Low', 'Medium', 'High'], 'Low');
        const changes = vi.fn();
        select.addEventListener('change', changes);
        enhanceSelectOverlay(select);
        select.focus();
        keydown(select, 'Enter');
        keydown(select, 'ArrowDown');
        const pick = keydown(select, 'Enter');
        expect(pick.defaultPrevented).toBe(true);
        expect(select.value).toBe('Medium');
        expect(changes).toHaveBeenCalledOnce();
        expect(overlayOf(doc)).toBeNull();
        expect(select.getAttribute('aria-expanded')).toBeNull();
        expect(doc.activeElement).toBe(select);
        // The held Enter repeats: it does not open the list again.
        keydown(select, 'Enter', { repeat: true });
        expect(overlayOf(doc)).toBeNull();
        // Picking the value it already has sends no change.
        keydown(select, 'Enter');
        keydown(select, 'Enter');
        expect(changes).toHaveBeenCalledOnce();
    });

    it('closes on Escape without choosing, and keeps the sheet under it open', () => {
        const select = makeSelect(doc, ['Low', 'High'], 'Low');
        const changes = vi.fn();
        select.addEventListener('change', changes);
        enhanceSelectOverlay(select);
        keydown(select, 'Enter');
        keydown(select, 'ArrowDown');
        const escape = keydown(select, 'Escape');
        expect(escape.defaultPrevented).toBe(true);
        expect(escape.propagationStopped).toBe(true);
        expect(overlayOf(doc)).toBeNull();
        expect(select.value).toBe('Low');
        expect(changes).not.toHaveBeenCalled();
    });

    it('jumps to an option by its first letters', () => {
        const select = makeSelect(doc, ['Low', 'Medium', 'High'], 'Low');
        enhanceSelectOverlay(select);
        keydown(select, 'Enter');
        keydown(select, 'h');
        expect(activeLabel(doc)).toBe('High');
    });
});

describe('the same list for the mouse and the controller', () => {
    it('opens on a mouse press and picks the option clicked (mouse unchanged)', () => {
        const select = makeSelect(doc, ['Low', 'High'], 'Low');
        enhanceSelectOverlay(select);
        select.dispatchEvent({ type: 'mousedown', preventDefault: vi.fn() });
        const high = overlayOf(doc).children[1];
        overlayOf(doc).dispatchEvent({ type: 'mousedown', target: high, preventDefault: vi.fn() });
        expect(select.value).toBe('High');
        expect(overlayOf(doc)).toBeNull();
    });

    it('gives a controller the API it drives: open, move, pick, close', () => {
        const select = makeSelect(doc, ['Low', 'Medium', 'High'], 'Low');
        enhanceSelectOverlay(select);
        select.focus();
        expect(getOpenSelectList(doc)).toBeNull();
        expect(openSelectList(select)).toBe(true);
        const list = getOpenSelectList(doc);
        expect(list).toBe(select._cosmicSelect);
        list.move(1);
        list.move(1);
        list.move(1);
        expect(activeLabel(doc)).toBe('High');
        list.close();
        expect(select.value).toBe('Low');
        expect(getOpenSelectList(doc)).toBeNull();
        openSelectList(select);
        list.move(1);
        list.pick();
        expect(select.value).toBe('Medium');
        // A pressed option (a click with no mousedown) picks it too.
        openSelectList(select);
        overlayOf(doc).dispatchEvent({ type: 'click', target: overlayOf(doc).children[2] });
        expect(select.value).toBe('High');
    });

    it('enhances a select it meets for the first time rather than opening the OS list', () => {
        const select = makeSelect(doc, ['Low', 'High']);
        select.showPicker = vi.fn();
        expect(openSelectList(select)).toBe(true);
        expect(select.showPicker).not.toHaveBeenCalled();
        expect(overlayOf(doc)).not.toBeNull();
    });

    it('gives the local setup\'s combobox the same API, found through its focused trigger', () => {
        const select = makeSelect(doc, ['Beginner', 'Apprentice', 'Master'], 'Apprentice');
        const api = enhanceSelect(select, { label: 'Handicap' });
        const trigger = api.element.children.find((child) => child.getAttribute('role') === 'combobox');
        expect(trigger._cosmicSelect).toBe(api);
        trigger.focus();
        api.open();
        expect(getOpenSelectList(doc)).toBe(api);
        api.move(1);
        api.move(1); // stops at the end (it wrapped round under a held D-pad)
        api.pick();
        expect(select.value).toBe('Master');
        expect(api.isOpen()).toBe(false);
    });
});

describe('stepEnabledOption', () => {
    it('steps over disabled options and stays put at the ends', () => {
        const options = [{}, { disabled: true }, {}, {}];
        expect(stepEnabledOption(options, 0, 1)).toBe(2);
        expect(stepEnabledOption(options, 2, -1)).toBe(0);
        expect(stepEnabledOption(options, 3, 1)).toBe(3);
        expect(stepEnabledOption(options, 0, -1)).toBe(0);
    });
});
