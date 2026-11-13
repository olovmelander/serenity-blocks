import { normalizeQuality } from '../../utils/quality.js';

/**
 * Every tier keeps the whole picture: the nested wells, the light and its shadows, the seams'
 * glow and every event. Tiers trade the march's budget, how fine a scale is still traced as
 * stone (`lodPixels`: a scale is geometry while its cells are wider than this many pixels,
 * an engraving below), the shadow's and occlusion's samples and the post.
 *
 *   steps        march budget per ray
 *   shadowSteps  soft-shadow samples toward the light (0: the sky's occlusion only)
 *   aoSteps      occlusion samples along the normal
 *   lodPixels    see above
 *   pixelRatio   device-pixel-ratio cap; dynamic resolution works below it
 *   minScale     floor of the dynamic resolution scale
 */
export const QUALITY_PRESETS = Object.freeze({
    Extreme: Object.freeze({
        steps: 170,
        shadowSteps: 40,
        aoSteps: 5,
        lodPixels: 1.6,
        post: true,
        bloom: true,
        bloomScale: 0.5,
        bloomStrength: 0.62,
        rush: true,
        pixelRatio: 1.2,
        minScale: 0.6,
    }),
    Ultra: Object.freeze({
        steps: 150,
        shadowSteps: 34,
        aoSteps: 4,
        lodPixels: 1.85,
        post: true,
        bloom: true,
        bloomScale: 0.5,
        bloomStrength: 0.6,
        rush: true,
        pixelRatio: 1.1,
        minScale: 0.58,
    }),
    High: Object.freeze({
        steps: 128,
        shadowSteps: 28,
        aoSteps: 4,
        lodPixels: 2.2,
        post: true,
        bloom: true,
        bloomScale: 0.45,
        bloomStrength: 0.58,
        rush: true,
        pixelRatio: 1.0,
        minScale: 0.55,
    }),
    Medium: Object.freeze({
        steps: 104,
        shadowSteps: 20,
        aoSteps: 3,
        lodPixels: 2.8,
        post: true,
        bloom: true,
        bloomScale: 0.38,
        bloomStrength: 0.54,
        rush: true,
        pixelRatio: 0.95,
        minScale: 0.5,
    }),
    Low: Object.freeze({
        steps: 96,
        shadowSteps: 12,
        aoSteps: 2,
        lodPixels: 3.6,
        post: true,
        bloom: true,
        bloomScale: 0.3,
        bloomStrength: 0.5,
        rush: false,
        pixelRatio: 0.85,
        minScale: 0.5,
    }),
    Minimal: Object.freeze({
        steps: 84,
        shadowSteps: 0,
        aoSteps: 2,
        lodPixels: 4.5,
        post: false,
        bloom: false,
        bloomScale: 0,
        bloomStrength: 0,
        rush: false,
        pixelRatio: 0.85,
        minScale: 0.5,
    }),
});

export const QUALITY_NAMES = Object.freeze(Object.keys(QUALITY_PRESETS));

export function normalizeAbymeQuality(quality) {
    const legacyMinimum = String(quality ?? '').trim().toLowerCase() === 'minimum';
    return normalizeQuality(legacyMinimum ? 'Minimal' : quality);
}

export function resolveAbymeQuality(quality) {
    const name = normalizeAbymeQuality(quality);
    return { name, preset: QUALITY_PRESETS[name] };
}
