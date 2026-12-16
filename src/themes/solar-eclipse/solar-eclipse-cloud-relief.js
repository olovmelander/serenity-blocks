/**
 * A strip of distant cumulus seen from the flat. The worker builds one repeating relief for
 * both the direct sky and the mirror. No light colour or time is baked into it.
 *
 * R is signed distance near the silhouette, G is depth toward the eye, BA are exposure to
 * grazing light from the upper left and right. Sample between the two as the sun moves.
 */
export const BANK_WIDTH = 1024;
export const BANK_HEIGHT = 128;

const W = BANK_WIDTH;
const H = BANK_HEIGHT;

function unite(a, b, k) {
    const overlap = Math.max(k - Math.abs(a - b), 0);
    return Math.max(a, b) + (overlap * overlap) / (4 * k);
}

export function bakeCloudRelief(random) {
    const edge = new Float32Array(W * H).fill(-10);
    const depth = new Float32Array(W * H);
    const pixels = new Uint8Array(W * H * 4);

    // A mound, its rising lobes, and the fresh puffs curling out of each lobe.
    // Keep the children embedded in the parent and carry the shoulder forward
    // so the outline and the lit face of the heap are different shapes.
    function billow(cx, cy, rx, ry, z, generations) {
        const radius = Math.min(rx, ry);
        const x0 = Math.floor(cx - rx - 6);
        const x1 = Math.ceil(cx + rx + 6);
        const y0 = Math.max(0, Math.floor(cy - ry - 6));
        const y1 = Math.min(H - 1, Math.ceil(cy + ry + 6));
        for (let y = y0; y <= y1; y++) {
            const v = (y - cy) / ry;
            for (let x = x0; x <= x1; x++) {
                const u = (x - cx) / rx;
                const f = 1 - u * u - v * v;
                const i = y * W + (x & (W - 1));
                edge[i] = unite(edge[i], f * radius * 0.5, 1.1);
                if (f > 0) {
                    const front = (z + radius * Math.sqrt(f)) * Math.min(f * radius, 1);
                    depth[i] = unite(depth[i], front, 2.4);
                }
            }
        }
        if (!generations) return;
        const count = generations === 2 ? 8 : 5;
        for (let i = 0; i < count; i++) {
            const a = ((i + random()) / count) * 4.12 - 0.49;
            const size = radius * (0.24 + random() * 0.31);
            const reach = 0.57 + random() * 0.4;
            billow(
                cx + Math.cos(a) * rx * reach,
                cy + Math.sin(a) * ry * reach,
                size * (0.9 + random() * 0.38),
                size,
                z + radius * (0.14 + random() * 0.49),
                generations - 1,
            );
        }
    }

    // Widths and spacing are deliberately unequal. Broad bases leave slots of sunlit air.
    for (const [x, span, height] of [
        [16, 61, 58], [149, 52, 73], [244, 45, 59], [355, 60, 66],
        [440, 44, 69], [554, 72, 81], [686, 38, 43], [795, 58, 76], [912, 48, 57],
    ]) {
        const lean = (random() - 0.5) * 0.72;
        for (let i = -3; i <= 3; i++) {
            const t = i / 3;
            const h = 9 + random() * 7;
            billow(x + span * t * 0.83, 11 + h * 0.45, span * 0.36, h, 2, 1);
        }
        billow(x, height * 0.32, span * 0.67, height * 0.31, 4, 2);
        for (let i = -1; i <= 1; i++) {
            const top = height * (i === 0 ? 1 : 0.46 + random() * 0.32);
            const offset = (i * 0.45 + lean) * span;
            const radius = top * 0.24;
            billow(x + offset * 0.68, top * 0.51, radius * 1.34, top * 0.29, 5, 2);
            billow(x + offset, top * 0.72, radius * 0.97, radius, 4, 2);
        }
    }

    // How much sky can the surface see above the next curl, the adjacent
    // lobe and the far shoulder? Wrap the taps just like the texture sampler.
    const sample = (x, y) => depth[y * W + (x & (W - 1))] || 0;
    function exposure(x, y, z, sign) {
        const near = (z - sample(x + sign * 2, y + 1)) * 0.21;
        const middle = (z - sample(x + sign * 6, y + 4)) * 0.072;
        const far = (z - sample(x + sign * 17, y + 11)) * 0.026;
        const light = 0.35 + near * 0.5 + middle * 0.35 + far * 0.3;
        return Math.round(255 * Math.max(0, Math.min(1, light)));
    }
    for (let i = 0; i < depth.length; i++) {
        const x = i % W;
        const y = Math.floor(i / W);
        pixels[i * 4] = Math.round(Math.min(255, Math.max(0, 128 + edge[i] * 13)));
        pixels[i * 4 + 1] = Math.round(Math.min(255, depth[i] * 7));
        if (edge[i] < -4) continue;
        pixels[i * 4 + 2] = exposure(x, y, depth[i], -1);
        pixels[i * 4 + 3] = exposure(x, y, depth[i], 1);
    }
    return pixels;
}
