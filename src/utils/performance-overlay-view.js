/**
 * @fileoverview The performance overlay's DOM (Settings › Show FPS counter, F3): a quiet
 * Keystone plate of the monitor's numbers. The plate is built once; each update only writes
 * text and a status where they changed (textContent and a data attribute, no markup, no layout
 * reads), and draws the frame-time graph on its canvas. Styles: keystone-overlays.css
 * (`#performance-overlay.sb-perf`). The monitor (performance-monitor.js) owns the numbers.
 */

/** The pastel status tokens (keystone.css), with their values for the canvas. */
const STATUS_TOKENS = Object.freeze({
    good: ['--sb-success', '#a6f0c6'],
    warn: ['--sb-warning', '#f6d58a'],
    bad: ['--sb-danger', '#ff9cab'],
});

/**
 * The plate's sections and their rows. A row is a list of [label, key] pairs; a value with
 * no label sits alone. Optional sections and rows hide while they have nothing to say.
 */
const SECTIONS = [
    ['pace', [
        [['1% low', 'low1'], ['5% low', 'low5']],
        [['Frame', 'frame']],
    ]],
    ['setup', [
        [['Quality', 'quality']],
        [['Mode', 'mode']],
        [['GPU', 'renderer']],
        [['Desktop', 'desktop']],
        [['GPU status', 'gpuStatus']],
        [[null, 'gpuHealth']],
    ]],
    ['session', [
        [['Memory', 'memory'], [null, 'memoryShare']],
        [['Drops', 'drops'], ['Draws', 'draws'], ['Uptime', 'uptime']],
        [['Themes', 'themes'], ['Restores', 'restores']],
    ]],
    ['bisect', [
        [['Bisect', 'bisect']],
        [[null, 'bisectName']],
    ]],
    ['tail', [
        [['p50', 'p50'], ['p95', 'p95'], ['p99', 'p99']],
        [['Spikes over 33 ms', 'spikes'], ['last', 'spikeLast']],
    ]],
    ['counters', [
        [['Calls', 'calls'], ['Tris', 'tris']],
        [['Geoms', 'geoms'], ['Texs', 'texs'], ['Progs', 'progs']],
    ]],
    ['hot', [
        [[null, 'hot0']],
        [[null, 'hot1']],
        [[null, 'hot2']],
    ]],
];

const SECTION_TITLES = Object.freeze({
    tail: 'Frame time tail',
    counters: 'Renderer',
    hot: 'Hot sections',
});

/**
 * @param {Document} [doc]
 * @returns {{ element: HTMLElement, canvas: HTMLCanvasElement, update: (model: object) => void,
 *   colors: Record<string, string> }}
 */
export function createPerformanceOverlayView(doc = document, { graphWidth = 240, graphHeight = 50 } = {}) {
    const make = (tag, className, text = '') => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    };

    const element = make('div', 'sb-perf');
    element.id = 'performance-overlay';
    const head = make('div', 'sb-perf__head');
    head.appendChild(make('span', 'sb-perf__title', 'Performance'));
    const key = make('kbd', 'sb-kbd', 'F3');
    key.title = 'F3 shows and hides this';
    head.appendChild(key);
    element.appendChild(head);

    const fields = new Map();
    const rows = new Map();
    const sections = new Map();

    // The frame rate, large.
    const fps = make('div', 'sb-perf__fps');
    const fpsValue = make('span', 'sb-perf__fps-value', '0');
    fps.append(fpsValue, make('span', 'sb-perf__fps-unit', 'fps'));
    fields.set('fps', fpsValue);
    element.appendChild(fps);

    SECTIONS.forEach(([name, sectionRows]) => {
        const section = make('section', `sb-perf__section sb-perf__section--${name}`);
        if (SECTION_TITLES[name]) section.appendChild(make('h3', 'sb-perf__section-title', SECTION_TITLES[name]));
        sectionRows.forEach((pairs) => {
            const row = make('div', 'sb-perf__row');
            pairs.forEach(([label, field]) => {
                const pair = make('span', 'sb-perf__pair');
                if (label) pair.appendChild(make('span', 'sb-perf__label', label));
                const value = make('span', 'sb-perf__value');
                pair.appendChild(value);
                row.appendChild(pair);
                fields.set(field, value);
                rows.set(field, row);
            });
            section.appendChild(row);
        });
        sections.set(name, section);
        element.appendChild(section);
    });

    const graph = make('figure', 'sb-perf__graph');
    graph.appendChild(make('figcaption', 'sb-perf__section-title', 'Frame time, last 60 frames'));
    const canvas = make('canvas', 'sb-perf__canvas');
    canvas.width = graphWidth;
    canvas.height = graphHeight;
    graph.appendChild(canvas);
    element.appendChild(graph);

    const last = new Map();
    /** Writes a value and its status only when they changed. */
    const set = (field, text, status = '') => {
        const node = fields.get(field);
        if (!node) return;
        const value = text == null ? '' : String(text);
        const previous = last.get(field);
        if (previous?.value !== value) node.textContent = value;
        if (previous?.status !== status) {
            if (status) node.dataset.status = status;
            else delete node.dataset.status;
        }
        last.set(field, { value, status });
    };
    const show = (node, visible) => {
        if (node && node.hidden === visible) node.hidden = !visible;
    };

    /**
     * @param {object} model what the monitor measured: { fps, low1, low5, frameMs, budgetMs,
     *   statuses, quality, mode, renderer, rendererTitle, desktop, desktopTitle, gpuStatus,
     *   gpuStatusTitle, gpuHealth, memory, drops, draws, uptime, themes, restores, bisect,
     *   tail, counters, hot }
     */
    const update = (model) => {
        const s = model.statuses || {};
        set('fps', model.fps.toFixed(1), s.fps);
        set('low1', model.low1.toFixed(0), s.low1);
        set('low5', model.low5.toFixed(0));
        set('frame', `${model.frameMs.toFixed(1)} / ${model.budgetMs.toFixed(1)} ms`, s.frame);

        set('quality', model.quality);
        set('mode', model.mode);
        set('renderer', model.renderer || '');
        show(rows.get('renderer'), Boolean(model.renderer));
        set('desktop', model.desktop || '');
        show(rows.get('desktop'), Boolean(model.desktop));
        set('gpuStatus', model.gpuStatus || '');
        show(rows.get('gpuStatus'), Boolean(model.gpuStatus));
        set('gpuHealth', model.gpuHealth || '', model.gpuHealth ? 'warn' : '');
        show(rows.get('gpuHealth'), Boolean(model.gpuHealth));
        const titled = [['renderer', model.rendererTitle], ['desktop', model.desktopTitle], ['gpuStatus', model.gpuStatusTitle]];
        titled.forEach(([field, title]) => {
            const node = fields.get(field);
            if (node && node.title !== (title || '')) node.title = title || '';
        });

        const { memory } = model;
        show(rows.get('memory'), Boolean(memory));
        if (memory) {
            set('memory', `${memory.usedMb.toFixed(0)} MB`, s.memory);
            set('memoryShare', memory.limitMb
                ? `${memory.percent.toFixed(0)}% of ${memory.limitMb.toFixed(0)} MB` : 'Limit unknown');
        }
        set('drops', model.drops, model.drops > 0 ? 'warn' : '');
        set('draws', model.draws);
        set('uptime', `${model.uptime} s`);
        set('themes', model.themes);
        set('restores', model.restores);

        show(sections.get('bisect'), Boolean(model.bisect));
        if (model.bisect) {
            set('bisect', model.bisect.progress, 'warn');
            set('bisectName', model.bisect.name);
        }

        const { tail } = model;
        show(sections.get('tail'), Boolean(tail));
        if (tail) {
            set('p50', `${tail.p50.toFixed(1)} ms`, s.p50);
            set('p95', `${tail.p95.toFixed(1)} ms`, s.p95);
            set('p99', `${tail.p99.toFixed(1)} ms`, s.p99);
            show(rows.get('spikes'), Boolean(tail.spikes));
            if (tail.spikes) {
                set('spikes', tail.spikes, 'warn');
                set('spikeLast', `${tail.spikeLastMs.toFixed(0)} ms`, 'warn');
            }
        }

        const { counters } = model;
        show(sections.get('counters'), Boolean(counters));
        if (counters) {
            set('calls', counters.calls.toFixed(0), s.calls);
            set('tris', `${(counters.triangles / 1000).toFixed(0)}k`, s.tris);
            set('geoms', counters.geometries);
            set('texs', counters.textures);
            set('progs', counters.programs, s.progs);
        }

        const hot = model.hot || [];
        show(sections.get('hot'), hot.length > 0);
        for (let i = 0; i < 3; i += 1) {
            const entry = hot[i];
            show(rows.get(`hot${i}`), Boolean(entry));
            if (entry) {
                set(`hot${i}`, `${entry.name}: ${entry.avg.toFixed(1)} ms avg, ${entry.last.toFixed(1)} ms last`, entry.status);
            }
        }
    };

    // The status colours for the graph, read once from the tokens.
    const colors = {};
    let rootStyle = null;
    try {
        rootStyle = doc.defaultView?.getComputedStyle?.(doc.documentElement) || null;
    } catch {
        rootStyle = null;
    }
    Object.entries(STATUS_TOKENS).forEach(([status, [token, fallback]]) => {
        colors[status] = rootStyle?.getPropertyValue(token)?.trim() || fallback;
    });

    return {
        element, canvas, update, colors,
    };
}
