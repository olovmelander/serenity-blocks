import { mulberry32 } from './halcyon-apex-core.js';

// The camera sees the low sky side-on. One repeat spans a half-turn at unit scale.
// Leave clear space above and below each bank for wind and erosion at draw time.
export const CLOUD_WIDTH = 1024;
export const CLOUD_HEIGHT = 160;
const SCALE = CLOUD_WIDTH / Math.PI;
const FLOOR = 22;
export const CLOUD_BASE = FLOOR / CLOUD_HEIGHT;
export const CLOUD_RISE = SCALE / CLOUD_HEIGHT;

const byte = (value) => Math.min(255, Math.max(0, Math.round(255 * value)));

/**
 * A soft union of paraboloids. The derivative of the joined relief is continuous,
 * so light runs from one shoulder to the next without outlining every sphere.
 * R = signed margin, G = depth, B/A = illumination from the left/right.
 */
export function bakeCloudField() {
    const random = mulberry32(0x1ce1a);
    const w = CLOUD_WIDTH;
    const h = CLOUD_HEIGHT;
    const depth = new Float32Array(w * h).fill(-32);
    // Keep a border for the signed margin, its derivative and the soft join.
    const reach = 20;

    function billow(x, y, rx, ry) {
        const radius = Math.min(rx, ry);
        const softness = Math.max(1.3, radius * 0.41);
        const extent = Math.sqrt(1 + reach / radius);
        const x0 = Math.floor(x - rx * extent);
        const x1 = Math.ceil(x + rx * extent);
        const y0 = Math.max(0, Math.floor(y - ry * extent));
        const y1 = Math.min(h - 1, Math.ceil(y + ry * extent));
        for (let j = y0; j <= y1; j++) {
            const v = (j - y) / ry;
            for (let i = x0; i <= x1; i++) {
                const u = (i - x) / rx;
                const d = (1 - u * u - v * v) * radius;
                const index = j * w + ((i + w) % w);
                const old = depth[index];
                if (old - d >= softness) continue;
                const blend = Math.max(0, 1 - Math.abs(old - d) / softness);
                depth[index] = Math.max(d, old) + softness * 0.25 * blend * blend;
            }
        }
    }

    // Broad bases with a rising windward shoulder, an asymmetric tower, then
    // smaller heads growing on the flanks. Coordinates are in texels.
    function bank(centre, span, height, lean) {
        const x = w * 0.5 + centre * SCALE;
        const foot = FLOOR + random() * 5;
        for (let i = -6; i <= 6; i++) {
            const f = i / 6;
            const size = (1.3 - Math.abs(f)) * Math.min(height * 0.23, span * 0.14);
            billow(x + span * f, foot + size * 0.42, span * (0.13 + random() * 0.16), size * (0.6 + random() * 0.5));
        }
        const tuft = (cx, cy, r) => {
            billow(cx, cy, r * 1.16, r);
            for (let i = 0; i < 8; i++) {
                const a = i * 0.47 - 0.16 + random() * 0.24;
                const lobe = r * (0.17 + random() * 0.31);
                const dx = Math.cos(a);
                const dy = Math.sin(a);
                const px = cx + dx * (r - lobe * 0.28);
                const py = cy + dy * (r - lobe * 0.45);
                billow(px, py, lobe, lobe * (0.68 + random() * 0.54));
                billow(px + dx * lobe * 0.79, py + dy * lobe * 0.72, lobe * 0.46, lobe * 0.48);
            }
        };
        for (let i = -3; i <= 3; i++) {
            const f = i / 3.65;
            const radius = Math.min(span * 0.36, height * 0.35) * (1 - f * f) * (0.72 + random() * 0.7);
            tuft(x + f * span, foot + radius * (0.75 + 0.36 * random()), radius);
        }
        const main = Math.min(height * 0.36, span * 0.38);
        tuft(x + lean * 0.4 * span, foot + height * 0.42, main);
        tuft(x + lean * span, foot + height - main * 1.04, main);
        tuft(x + (lean - 0.35) * span, foot + height * 0.54, main * 0.72);
    }

    bank(-1.41, 58, 55, -0.07);
    bank(-1.05, 43, 26, 0.27);
    bank(-0.79, 84, 82, -0.11);
    bank(-0.37, 34, 18, 0.14);
    bank(-0.085, 83, 87, -0.14);
    bank(0.25, 45, 37, 0.16);
    bank(0.57, 67, 87, 0.14);
    bank(1.12, 72, 49, 0.25);

    // Estimate the sky visible over each shoulder. The short and long samples
    // let a high head shade its neighbour as well as the folds on its own face.
    const data = new Uint8Array(w * h * 4);
    for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        const nearRow = Math.min(h - 1, y + 3) * w;
        const farRow = Math.min(h - 1, y + 9) * w;
        for (let x = 0; x < w; x++) {
            const i = row + x;
            const d = depth[i];
            if (d < -12) continue;
            const dx = (depth[row + ((x + 1) % w)] - depth[row + ((x + w - 1) % w)]) * 0.5;
            const dy = (depth[i + w] - depth[i - w]) * 0.5;
            const inverse = 1 / Math.sqrt(0.8 + dx * dx + dy * dy);
            data[i * 4] = byte(0.5 + d / 24);
            data[i * 4 + 1] = byte(Math.max(0, d) / 30);
            for (let side = -1; side <= 1; side += 2) {
                const near = depth[nearRow + ((x + w + side * 6) % w)];
                const far = depth[farRow + ((x + w + side * 20) % w)];
                const shade = Math.min(1, Math.max(0, (near - d) / 10, (far - d) / 22));
                const light = -(side * dx * 0.82 + dy * 0.57) * inverse;
                data[i * 4 + (side < 0 ? 2 : 3)] = byte(0.45 + 0.59 * light - 0.29 * shade);
            }
        }
    }
    return data;
}
