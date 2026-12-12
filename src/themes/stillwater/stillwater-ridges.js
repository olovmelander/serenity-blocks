/**
 * Four silhouettes in the same panorama, farthest in red. A branch is a stroke of
 * decreasing width with a drooping fringe. Baking the silhouettes lets the sky and its
 * reflection each read the whole forest once, with the same filtering at the waterline.
 */
import { MOON, mulberry32, smooth } from './stillwater-core.js';
import { valueNoise } from './stillwater-plan.js';

export const PANORAMA = Object.freeze({
    width: 2048, height: 384, span: 1.6, rise: 0.3,
});

/** The hills fold down towards the channel between the banks. Leave the low moon a saddle. */
function ridge(az, rank) {
    const gap = smooth(0.04, 0.35, Math.abs(az - MOON.azimuth));
    const a = az + 5.3 * rank;
    const folds = 0.068 * valueNoise(a * 3.8, 41) + 0.036 * valueNoise(a * 9.5, 23)
        + 0.012 * valueNoise(a * 21, 86) + 0.006 * valueNoise(a * 51, 52);
    return (0.068 - 0.031 * rank + folds * (0.48 + gap * 0.96)) * (1 - 0.48 * Math.exp(-az * az * 49));
}

const cache = new Map();

export function bakeRidges(wood = 3) {
    if (cache.has(wood)) return cache.get(wood);
    const {
        width, height, span, rise,
    } = PANORAMA;
    const field = new Uint8Array(width * height * 4);
    const scale = height / rise;
    for (let rank = 0; rank < 4; rank++) {
        const rand = mulberry32(391 + 85 * rank);
        const ground = new Int16Array(width);
        const paint = (x, y0, y1) => {
            if (x < 0 || x >= width) return;
            const bottom = Math.max(0, Math.floor(y0));
            const top = Math.min(height - 1, Math.ceil(y1));
            for (let y = bottom; y <= top; y++) field[(y * width + x) * 4 + rank] = 255;
        };
        for (let x = 0; x < width; x++) {
            ground[x] = Math.round(ridge((x / width - 0.5) * span, rank) * scale);
            paint(x, 0, ground[x]);
        }
        const size = [16, 33, 54, 91][rank];
        for (let x = 0; x < width; x += Math.ceil((size * (0.12 + rand() * 0.36)) / wood)) {
            const h = size * (0.34 + rand() ** 2 * 0.85);
            const base = ground[x] - 3;
            const radius = h * (0.09 + 0.12 * rand());
            const lean = (rand() - 0.5) * h * 0.11;
            for (let y = 0; y < h; y++) {
                const mid = Math.round(x + lean * (y / h));
                paint(mid, base + y, base + y + 1);
            }
            const stride = 1.1 + 0.044 * h;
            for (let y = 2; y < h; y += stride * (rand() * 0.6 + 0.7)) {
                const v = y / h;
                const mid = Math.round(x + lean * v);
                for (let side = -1; side <= 1; side += 2) {
                    const reach = radius * (1 - v) ** 0.73 * (0.46 + rand() * 0.67);
                    const sag = 0.15 + rand() * 0.45;
                    for (let dx = 1; dx < reach; dx++) {
                        const tip = base + y - dx * sag + rand() * 1.5;
                        const fringe = stride * (0.65 + rand()) * (1 - (dx / reach) * 0.65);
                        paint(mid + dx * side, tip - fringe, tip);
                    }
                }
            }
        }
    }
    cache.set(wood, field);
    return field;
}
