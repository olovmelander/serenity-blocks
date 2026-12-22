import { WORLD_SCENES } from './world-lines.js';

/**
 * The Hub shares one horizon. Only the player choosing Use changes the live renderer.
 * These are clean stills from Serenity mode, separate from the round inventory icons.
 */
export const landscape = (id) => (id && /^[a-z0-9-]+$/.test(id) ? `./assets/hub-worlds/${id}.jpg` : '');

export const HUB_CREST = `<svg class="hub-crest" viewBox="0 0 52 46" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 19a21.8 21.8 0 0 1 14-14M33 5a21.8 21.8 0 0 1 14 14M26 32C15 32 9 23 10 13c8 2 14 6 16 19Zm0 0c11 0 17-9 16-19-8 2-14 6-16 19Z"/>
    <path d="M26 10c-7 9-6 14 0 21 6-7 7-12 0-21ZM2 24c3 9 12 13 24 11 12 2 21-2 24-11l-9 3m-30 0-9-3M15 40q11-3 22 0m-16 3h10"/>
    <path fill="#ffcc89" stroke="none" d="M26 0q1 5 5 5-4 0-5 5-1-5-5-5 4 0 5-5"/>
</svg>`;

export const TAB_WAKE = `<svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true" class="hub-wake">
    <path d="M0 6Q25 6 36 4T60 6T84 8T120 6M16 6Q37 11 60 6T104 6" fill="none" stroke="currentColor"/>
    <path d="M60 0Q61 5 66 6 61 7 60 12 59 7 54 6 59 5 60 0" fill="#ffe2a6"/>
</svg>`;

// Two layers, no queue. A late decode can never replace the latest choice.
export class HubScenery {
    constructor(panel) {
        this.panel = panel;
        this.sources = new Map();
        this.layers = panel.querySelectorAll('.hub-scenery i');
        this.index = 0;
        this.visible = null;
        this.pending = null;
    }

    remember(tab, src) {
        this.sources.set(tab, src);
        if (this.panel.dataset.tab === tab && this.panel.classList.contains('open')) this.show(tab);
    }

    show(tab) {
        const src = this.sources.get(tab);
        if (!src) {
            this.stop();
            this.visible = null;
            this.layers.forEach((layer) => layer.classList.remove('is-lit'));
            return;
        }
        if (this.visible === src) {
            this.stop();
            return;
        }
        if (src === this.pending?.src || typeof Image === 'undefined') return;
        const request = { src };
        this.pending = request;
        const cover = new Image();
        cover.src = src;
        cover.decode().then(() => {
            if (this.pending !== request || this.sources.get(this.panel.dataset.tab) !== src) return;
            this.pending = null;
            this.visible = src;
            const layer = this.layers[this.index];
            const next = this.layers[1 - this.index];
            next.style.backgroundImage = `url("${src}")`;
            next.toggleAttribute('data-forest', src.endsWith('/forest.jpg'));
            const id = /\/hub-worlds\/([a-z0-9-]+)\.jpg$/.exec(src)?.[1];
            next.style.backgroundPosition = WORLD_SCENES[id]?.position || 'center';
            next.classList.add('is-lit');
            layer.classList.remove('is-lit');
            this.index = 1 - this.index;
        }).catch(() => {
            if (this.pending !== request) return;
            this.pending = null;
            this.visible = null;
            this.layers.forEach((layer) => layer.classList.remove('is-lit'));
        });
    }

    stop() {
        this.pending = null;
    }
}

// One mark for each collectible world. Light travels over the ridge as the collection grows.
export function ridge(total, count) {
    const y = (t) => 21 - Math.sin(t * Math.PI) * (8 * Math.sin(t * 11) + 6 * Math.cos(t * 25) + 3);
    return Array.from({ length: total }, (_, i) => {
        const height = y(i / Math.max(1, total - 1));
        return `<i style="--lift:${height.toFixed(1)}px"${i < count ? ' class="is-filled"' : ''}></i>`;
    }).join('');
}
