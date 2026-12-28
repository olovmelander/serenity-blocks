import { getEventListeners } from 'node:events';
import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { InGameChat } from '../../src/ui/ingame-chat.js';

let chat;
let input;
const press = (key) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key });
    document.dispatchEvent(event);
    return event;
};

beforeEach(() => {
    input = { getClientRects: vi.fn(() => [1]), focus: vi.fn(), blur: vi.fn() };
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
        getElementById: (id) => (id === 'chat-input' ? input : null),
        querySelector: () => null,
    }));
    chat = new InGameChat({});
});

afterEach(() => {
    chat.destroy();
    vi.unstubAllGlobals();
});

it('keeps chat layout reads off the gameplay key path', () => {
    for (let i = 0; i < 250; i++) {
        for (const key of ['ArrowLeft', 'ArrowDown', 'z', ' ']) press(key);
    }
    expect(input.getClientRects).not.toHaveBeenCalled();
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(input.focus).toHaveBeenCalledOnce();
    press('Escape');
    expect(input.blur).toHaveBeenCalledOnce();
});

it('owns only one keyboard listener across setup and complete teardown', () => {
    chat.setupEventListeners();
    chat.setupEventListeners();
    expect(getEventListeners(document, 'keydown')).toHaveLength(1);
    chat.destroy();
    expect(getEventListeners(document, 'keydown')).toHaveLength(0);
    press('Enter');
    expect(input.focus).not.toHaveBeenCalled();
});
