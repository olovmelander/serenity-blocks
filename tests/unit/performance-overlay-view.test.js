/**
 * The performance overlay (Settings › Show FPS counter, F3) is a Keystone plate built once: an
 * update writes text and a status, never markup, and only where a value changed (UI audit
 * 2026-11-30, pass 6: it was Courier green on black, rebuilt as an HTML string twice a second).
 */
import { describe, expect, it } from 'vitest';
import { createPerformanceOverlayView } from '../../src/utils/performance-overlay-view.js';

function fakeDocument() {
    const writes = [];
    const make = (tagName) => {
        const node = {
            tagName,
            children: [],
            dataset: {},
            hidden: false,
            title: '',
            className: '',
            id: '',
            _text: '',
            appendChild(child) { this.children.push(child); return child; },
            append(...nodes) { nodes.forEach((n) => this.children.push(n)); },
            get textContent() { return this._text; },
            set textContent(value) { this._text = value; writes.push(value); },
        };
        Object.defineProperty(node, 'innerHTML', {
            set() { throw new Error('the overlay never writes markup'); },
        });
        return node;
    };
    const doc = {
        createElement: make,
        documentElement: {},
        defaultView: { getComputedStyle: () => ({ getPropertyValue: (name) => (name === '--sb-danger' ? '#ff9cab' : '') }) },
    };
    return { doc, writes };
}

const all = (node) => [node, ...node.children.flatMap(all)];

function model(overrides = {}) {
    return {
        fps: 58.4,
        low1: 41,
        low5: 50,
        frameMs: 17.2,
        budgetMs: 16.67,
        statuses: {
            fps: 'good', low1: 'warn', frame: 'warn', memory: 'good',
        },
        quality: 'High',
        mode: 'collecting_with_overlay',
        renderer: 'RTX 5080',
        rendererTitle: 'ANGLE (NVIDIA, RTX 5080)',
        desktop: '',
        gpuStatus: '',
        gpuHealth: '',
        memory: { usedMb: 85, limitMb: 4192, percent: 2 },
        drops: 0,
        draws: 12,
        uptime: '3',
        themes: 1,
        restores: 0,
        bisect: null,
        tail: null,
        counters: null,
        hot: [],
        ...overrides,
    };
}

describe('performance overlay view', () => {
    it('builds one plate with its own id and class, no inline look', () => {
        const { doc } = fakeDocument();
        const view = createPerformanceOverlayView(doc);
        expect(view.element.id).toBe('performance-overlay');
        expect(view.element.className).toBe('sb-perf');
        expect(view.element.style).toBeUndefined();
        expect(view.canvas.width).toBe(240);
        expect(view.canvas.height).toBe(50);
        // The graph's colours are the status tokens, read once.
        expect(view.colors.bad).toBe('#ff9cab');
        expect(view.colors.good).toBe('#a6f0c6');
    });

    it('writes text and a status per value, and only what changed', () => {
        const { doc, writes } = fakeDocument();
        const view = createPerformanceOverlayView(doc);
        view.update(model());
        const nodes = all(view.element);
        const fps = nodes.find((n) => n.className === 'sb-perf__fps-value');
        expect(fps.textContent).toBe('58.4');
        expect(fps.dataset.status).toBe('good');
        const frame = nodes.find((n) => n.textContent === '17.2 / 16.7 ms');
        expect(frame.dataset.status).toBe('warn');
        const first = writes.length;
        view.update(model());
        expect(writes.length).toBe(first);
        view.update(model({
            fps: 31.2,
            statuses: {
                fps: 'bad', low1: 'warn', frame: 'warn', memory: 'good',
            },
        }));
        expect(writes.slice(first)).toEqual(['31.2']);
        expect(fps.dataset.status).toBe('bad');
    });

    it('hides what has nothing to say and shows it when it does', () => {
        const { doc } = fakeDocument();
        const view = createPerformanceOverlayView(doc);
        view.update(model());
        const section = (name) => all(view.element).find((n) => n.className === `sb-perf__section sb-perf__section--${name}`);
        expect(section('tail').hidden).toBe(true);
        expect(section('counters').hidden).toBe(true);
        expect(section('hot').hidden).toBe(true);
        view.update(model({
            tail: {
                p50: 5.6, p95: 7.5, p99: 8.3, spikes: 0, spikeLastMs: 0,
            },
            hot: [{
                name: 'theme', avg: 7, last: 6, status: 'warn',
            }],
        }));
        expect(section('tail').hidden).toBe(false);
        expect(section('hot').hidden).toBe(false);
        expect(all(view.element).some((n) => n.textContent === 'theme: 7.0 ms avg, 6.0 ms last')).toBe(true);
    });
});
