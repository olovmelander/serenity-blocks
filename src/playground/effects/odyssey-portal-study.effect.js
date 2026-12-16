// The Odyssey gate in isolation. ?orb=9&way=in|out&t=0.46. Time is in seconds.
// Drive the real frame descriptions. No level, state machine or loading work is started.
import { LEVEL_CONFIGS } from '../../core/odyssey/data/levels.js';
import { resolveOdysseyPassage } from '../../ui/odyssey/odyssey-passage-look.js';
import { createPortalGate, drawPortalGate } from '../../rendering/transitions/portal-gate.js';
import { JourneyEntryTransition } from '../../rendering/transitions/JourneyEntryTransition.js';
import { JourneyReturnTransition } from '../../rendering/transitions/JourneyReturnTransition.js';

export const meta = {
    id: 'odyssey-portal-study',
    title: 'Odyssey • Portal glass',
    description: 'Glass, passage and reveal. Choose orb=1…60, way=in or out, flash=0…1.',
};

export function create({ params, renderer }) {
    const returning = params.get('way') === 'out';
    const level = LEVEL_CONFIGS.find((item) => item.id === Number(params.get('orb'))) ?? LEVEL_CONFIGS[8];
    const palette = resolveOdysseyPassage(level, { returning, salt: 22 });
    const gate = createPortalGate({ palette, look: palette.look, qualityPreset: params.get('quality') || 'High' });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.style.cssText = 'pointer-events:none;position:fixed;inset:0;width:100%;height:100%;z-index:1';
    renderer.domElement.after(canvas);
    const anchor = {
        onScreen: true, x: 0.5, y: 0.51, radius: 0.137,
    };
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const transition = returning ? JourneyReturnTransition : JourneyEntryTransition;
    return {
        update(time) {
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
            const t = time % 2.4;
            const arrival = t - 1.5;
            const run = {
                canvasSize: { width, height },
                anchor,
                departureAnchor: { x: 0.5, y: 0.5, radius: 0.18 },
                arrivalAnchor: anchor,
                readyTriggered: t > (returning ? 0.31 : 0.72),
                revealTriggered: arrival >= 0,
                timings: { ignitionDelayMs: 0, blackoutStartMs: 360 },
            };
            const phase = {
                clock: time * 1000,
                elapsed: t * 1000,
                opening: clamp((t - 0.36) / 0.42),
                closing: clamp(t / 0.36),
            };
            const frame = transition.prototype.describeGate(run, phase, clamp(arrival / (returning ? 0.56 : 0.3)));
            ctx.clearRect(0, 0, width, height);
            drawPortalGate(ctx, gate, {
                width,
                height,
                ...frame,
                travel: time * 1.25,
                direction: returning ? -1 : 1,
                flash: clamp(Number(params.get('flash') ?? 1)),
            });
        },
        dispose() { canvas.remove(); },
    };
}
