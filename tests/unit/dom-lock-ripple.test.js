import { afterEach, expect, it, vi } from 'vitest';
import { createPieceLockRipple } from '../../src/rendering/draw.js';

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function render(y) {
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => ({ style: {}, classList: { add: vi.fn() } }) });
    const children = new Set();
    const container = {
        appendChild(el) { children.add(el); el.parentNode = this; },
        removeChild(el) { children.delete(el); el.parentNode = null; },
    };
    createPieceLockRipple(
        { x: 2, y, shape: [[1, 1], [1, 1]] },
        [{ x: 2, y: 12, shape: [[1]], shapeKey: 'T' }],
        container,
    );
    return children;
}

it('keeps every unique vertex, including the shared centre, and removes all lock effects', () => {
    const effects = render(10);
    const ripples = [...effects].filter((el) => el.className === 'lock-ripple');
    expect(ripples).toHaveLength(9);
    expect(new Set(ripples.map(({ style }) => [style.left, style.top].join(','))).size).toBe(9);
    expect(ripples.map(({ style }) => style.animationDelay)).toEqual(ripples.map((_, i) => `${i * 30}ms`));
    vi.advanceTimersByTime(639);
    expect(effects.size).toBe(1);
    vi.advanceTimersByTime(1);
    expect(effects.size).toBe(0);
});

it('uses the occupied board row for merge contacts at a fractional vertical position', () => {
    const effects = render(10.75);
    expect(effects.size).toBe(10);
    const glows = [...effects].filter((el) => el.className === 'merge-glow');
    expect(glows).toHaveLength(1);
    expect(glows[0].classList.add).toHaveBeenCalledWith('bottom');
});
