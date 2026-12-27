/**
 * The bootstrap error box shows the message as text and offers a restart (audit
 * 2026-10-13: BOOT-02). It used to put the message into innerHTML and point players at
 * a browser console that release builds do not have.
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { WebGLRenderer } from '../../src/rendering/renderer.js';
import { showStartupErrorBox } from '../../src/ui/startup-error-box.js';

function fakeElement(tagName) {
    const listeners = {};
    return {
        tagName,
        style: {},
        attributes: {},
        children: [],
        textContent: '',
        setAttribute(name, value) { this.attributes[name] = value; },
        append(...nodes) { this.children.push(...nodes); },
        appendChild(node) { this.children.push(node); },
        addEventListener(type, listener) { listeners[type] = listener; },
        click() { listeners.click?.(); },
        focus: vi.fn(),
    };
}

afterEach(() => vi.unstubAllGlobals());

describe('showStartupErrorBox', () => {
    it('shows the message as text with a focused Restart that reloads', () => {
        const body = fakeElement('body');
        const reload = vi.fn();
        vi.stubGlobal('document', { body, createElement: fakeElement });
        vi.stubGlobal('window', { location: { reload } });

        const box = showStartupErrorBox(new Error('<img src=x onerror=alert(1)>'));

        expect(body.children).toEqual([box]);
        expect(box.attributes.role).toBe('alert');
        // The startup shell's failure panel: a plain sentence, Restart, the error folded away.
        expect(box.className).toBe('startup-failure startup-failure--late sb-panel');
        const [title, lead, restart, details] = box.children;
        expect(title.textContent).toBe('Serenity Blocks could not start');
        expect(lead.textContent).toMatch(/^Something went wrong while the game was starting\./);
        const [summary, message] = details.children;
        expect(details.tagName).toBe('details');
        expect(summary.textContent).toBe('Show details');
        expect(message.textContent).toBe('<img src=x onerror=alert(1)>');
        expect(box).not.toHaveProperty('innerHTML');
        expect(box.style).toEqual({});
        expect(restart.textContent).toBe('Restart');
        expect(restart.className).toBe('sb-btn sb-btn--primary startup-failure__restart');
        expect(restart.focus).toHaveBeenCalledOnce();
        restart.click();
        expect(reload).toHaveBeenCalledOnce();
    });

    it('stops startup before using a missing background context', () => {
        const getContext = vi.fn(() => null);
        expect(() => new WebGLRenderer({ getContext })).toThrow(/Cannot create WebGL context/);
        expect(getContext.mock.calls.map(([kind]) => kind)).toEqual(['webgl', 'experimental-webgl']);
    });

    it('explains unavailable graphics before the details and keeps Restart accessible', () => {
        vi.stubGlobal('document', { body: fakeElement('body'), createElement: fakeElement });
        const error = new Error('Cannot create WebGL context, aborting.');
        const [, lead, restart, details] = showStartupErrorBox(error).children;
        expect(lead.textContent).toContain('WebGL');
        expect(lead.textContent).toContain('graphics acceleration');
        expect(details.children[1].textContent).toBe(error.message);
        expect(restart.focus).toHaveBeenCalledOnce();
    });

    it('names a thrown non-Error value', () => {
        vi.stubGlobal('document', { body: fakeElement('body'), createElement: fakeElement });
        vi.stubGlobal('window', { location: { reload: vi.fn() } });
        expect(showStartupErrorBox('init timed out').children[3].children[1].textContent).toBe('init timed out');
    });
});
