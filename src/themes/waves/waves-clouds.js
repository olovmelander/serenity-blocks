import { clamp01, mulberry32 } from './waves-core.js';

// A tile of cumulus seen from sea level. R and G store how much of the low light can
// reach the face from either side. B is optical depth and A is the surrounding moisture.
// One fetch can relight the bank as the sun moves, even on the lowest tier.
export const CLOUD_WIDTH = 1024;
export const CLOUD_HEIGHT = 192;

export function bakeClouds() {
    const random = mulberry32(0x51c0ad);
    const depth = new Float32Array(CLOUD_WIDTH * CLOUD_HEIGHT);
    const moisture = new Float32Array(depth.length);

    // Air above each larger lobe can still condense. Its soft boundary extends
    // above the existing face, giving the rising volume room to form new crowns.
    function humidAir(cx, cy, rx, ry) {
        const w = rx + 23;
        const h = ry + 23;
        for (let y = Math.max(1, Math.ceil(cy - h)); y <= Math.min(CLOUD_HEIGHT - 2, cy + h); y++) {
            const dy = (y - cy) / h;
            const width = w * Math.sqrt(1 - dy * dy);
            for (let x = Math.ceil(cx - width); x <= cx + width; x++) {
                const dx = (x - cx) / w;
                const at = y * CLOUD_WIDTH + ((x + CLOUD_WIDTH) % CLOUD_WIDTH);
                moisture[at] = Math.max(moisture[at], 1 - dx * dx - dy * dy);
            }
        }
    }

    function billow(cx, cy, rx, ry, reach) {
        if (rx > 8 && ry > 6) humidAir(cx, cy, rx, ry);
        const bottom = Math.max(1, Math.floor(cy - ry));
        const top = Math.min(CLOUD_HEIGHT - 2, cy + ry);
        for (let y = bottom; y <= top; y++) {
            const h = (y - cy) / ry;
            for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
                const side = (x - cx) / rx;
                const section = 1 - h * h - side * side;
                if (section <= 0) continue;
                const i = y * CLOUD_WIDTH + ((x + CLOUD_WIDTH) % CLOUD_WIDTH);
                const surface = Math.sqrt(section) * reach;
                const join = Math.max(0, 1 - Math.abs(depth[i] - surface) / 3);
                depth[i] = Math.max(depth[i], surface) + join * join * 0.75;
            }
        }
    }

    // Overlapping heads rise from a wide condensation shelf. Smaller lobes break
    // around their exposed shoulders and some of them project in front of the parent.
    function head(x, y, rx, ry, reach, level) {
        billow(x, y, rx, ry, reach);
        if (!level || rx < 4) return;
        const count = level === 1 ? 5 : 8;
        for (let i = 0; i < count; i++) {
            const angle = ((i + random()) / count) * 4.1 - 0.5;
            const size = 0.18 + random() * 0.34;
            const push = 0.57 + random() * 0.36;
            const px = x + Math.cos(angle) * rx * push;
            const py = y + Math.sin(angle) * ry * push;
            const front = reach * (1.07 - push * 0.64 + random() * 0.38);
            head(px, py, rx * size, ry * size * (0.65 + random() * 0.57), front, level - 1);
        }
    }

    // Centre, half-width, tower height, floor and lean in texels.
    const banks = [
        [34, 96, 93, 17, -0.19], [183, 87, 67, 25, 0.18],
        [343, 92, 82, 26, 0.04], [454, 35, 18, 30, -0.08],
        [607, 110, 120, 21, 0.10], [823, 97, 63, 18, -0.28], [923, 66, 50, 37, 0.23],
    ];
    for (const [cx, w, h, floor, lean] of banks) {
        for (let i = 0; i < 21; i++) {
            const u = (i - 10) / 10;
            const lift = 1 - u * u;
            const rx = w * (0.09 + random() * 0.14);
            const ry = 2 + h * (0.02 + lift * (0.05 + random() * 0.10));
            billow(cx + u * w * 0.91, floor + ry * 0.82 + random() * 4, rx, ry, 4 + ry * 1.65);
        }
        for (let i = -3; i <= 3; i++) {
            const u = i * 0.23;
            const hump = Math.max(0.06, 1 - (u - lean) ** 2 * 1.66);
            const height = h * hump * (0.53 + random() * 0.41);
            const x = cx + u * w;
            const rx = w * (0.094 + hump * 0.20);
            head(x, floor + height * 0.39, rx, height * 0.4, 6 + height * 0.52, 2);
            head(x + rx * lean, floor + height * 0.71, rx * 0.96, height * 0.29, 6 + height * 0.34, 2);
        }
    }

    // Torn shreds of a younger shelf collect between the higher banks.
    for (let i = 0; i < 38; i++) {
        const x = random() * CLOUD_WIDTH;
        const y = 18 + random() * 36;
        const size = 1.5 + random() * 4.5;
        head(x, y, size * 3.8, size, size * 1.3, 1);
    }

    // Stagger the shoulders of the tallest towers. Rounded heads spill
    // out of the side as a column of warm air reaches the stable layer.
    head(286, 63, 23, 18, 30, 2);
    head(346, 74, 19, 17, 24, 2);
    head(540, 52, 23, 17, 22, 2);
    head(577, 88, 24, 21, 33, 2);
    head(612, 96, 37, 19, 32, 2);
    head(651, 58, 24, 23, 33, 2);
    head(64, 71, 23, 22, 26, 2);
    head(157, 57, 21, 17, 19, 2);
    head(580, 95, 22, 16, 23, 2);
    head(646, 85, 24, 21, 28, 2);

    // Small convective cells swell out of the lit face too. They leave the
    // condensation level and the large silhouette alone.
    for (let j = 0; j < 1400; j++) {
        const cx = Math.floor(random() * CLOUD_WIDTH);
        const cy = Math.floor(12 + random() * 134);
        const r = 3 + random() ** 2 * 11;
        const bump = r * (random() * 0.43 + 0.25);
        if (depth[cy * CLOUD_WIDTH + cx] < 5) continue;
        for (let y = Math.max(0, Math.ceil(cy - r)); y <= cy + r; y++) {
            const v = (y - cy) / r;
            for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
                const u = (x - cx) / r;
                const f = 1 - u * u - v * v;
                if (f <= 0) continue;
                const index = y * CLOUD_WIDTH + ((x + CLOUD_WIDTH) % CLOUD_WIDTH);
                depth[index] += f * f * bump * Math.min(depth[index] * 0.12, 1);
            }
        }
    }

    // A slope at the edge catches fire. A taller neighbour further along the
    // light path can still shade it. Sample across the wrap seam on every scale.
    function cheek(i, x, direction) {
        const z = depth[i];
        const row = i - x;
        const near = depth[row + CLOUD_WIDTH + ((x + direction * 2 + CLOUD_WIDTH) % CLOUD_WIDTH)];
        const mid = depth[row + CLOUD_WIDTH * 4 + ((x + direction * 7 + CLOUD_WIDTH) % CLOUD_WIDTH)];
        const far = depth[row + CLOUD_WIDTH * 9 + ((x + direction * 19 + CLOUD_WIDTH) % CLOUD_WIDTH)];
        const face = (z - near) * 0.095 + (z - mid) * 0.032 + (z - far) * 0.009;
        return clamp01(0.36 + (face * 0.84) / (1.12 + Math.abs(face)));
    }
    const out = new Uint8Array(CLOUD_WIDTH * CLOUD_HEIGHT * 4);
    for (let i = CLOUD_WIDTH; i < CLOUD_WIDTH * (CLOUD_HEIGHT - 10); i++) {
        const z = depth[i];
        out[4 * i + 3] = Math.round(255 * moisture[i]);
        if (!z) continue;
        const x = i % CLOUD_WIDTH;
        out[4 * i] = Math.round(255 * cheek(i, x, -1));
        out[4 * i + 1] = Math.round(255 * cheek(i, x, 1));
        out[4 * i + 2] = Math.round(255 * clamp01(z / 52));
    }
    return out;
}

// One periodic field of rolling cumulus, sampled in three dimensions. Splat the
// round lobes into their own neighbourhoods so the bake is linear in voxel count.
// Each finer octave breaks up the shoulders of the one underneath.
export const VAPOUR_SIZE = 64;

export function bakeVapour() {
    const random = mulberry32(0x71d3);
    const n = VAPOUR_SIZE;
    const field = new Float32Array(n ** 3);
    const layer = new Float32Array(field.length);
    for (const [cells, weight] of [[4, 0.57], [8, 0.28], [16, 0.15]]) {
        const step = n / cells;
        layer.fill(0);
        for (let i = 0; i < cells ** 3; i++) {
            const cx = ((i % cells) + random()) * step;
            const cy = ((Math.floor(i / cells) % cells) + random()) * step;
            const cz = (Math.floor(i / (cells * cells)) + random()) * step;
            const r = (0.62 + random() * 0.42) * step;
            for (let z = Math.ceil(cz - r); z <= cz + r; z++) {
                const dz = (z - cz) / r;
                const slice = ((z + n) % n) * n * n;
                for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
                    const dy = (y - cy) / r;
                    const span = 1 - dz * dz - dy * dy;
                    if (span <= 0) continue;
                    const row = slice + ((y + n) % n) * n;
                    for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
                        const dx = (x - cx) / r;
                        const at = row + ((x + n) % n);
                        layer[at] = Math.max(layer[at], span - dx * dx);
                    }
                }
            }
        }
        for (let i = 0; i < field.length; i++) field[i] += layer[i] * weight;
    }
    const data = new Uint8Array(field.length);
    for (let i = 0; i < data.length; i++) data[i] = Math.round(field[i] * 255);
    return data;
}
