/**
 * Sakura Twilight — low banks, high cirrus and the broken rows of a mackerel sky.
 * Build one tile during loading. Each layer then takes one filtered sample of it
 * per sky pixel, including in the reflected view.
 */
import * as THREE from 'three/webgpu';
import {
    If, float, max, mix, pow, saturate, sin, smoothstep, texture, vec2, vec3,
} from 'three/tsl';
import { stepClock } from '../shared/build-steps.js';

// A tile of billowing relief. A sample carries the mass of a fold, the light it
// receives from the low western sky and the high moon, and its fine structure.
// The garden's random stream is untouched. Its weather field bends this tile.
export function* createSakuraCloudRelief() {
    const budget = stepClock(8);
    const size = 256;
    const mask = size - 1;
    const area = size * size;
    const mass = new Float32Array(area);
    const fine = new Float32Array(area);
    const layer = new Float32Array(area);
    let state = 0x37a21;
    const roll = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };

    // Overlapping caps, from a handful of broad heads to their scalloped edges.
    // Wrap the footprints themselves so the shading crosses the seam too.
    let weight = 0.53;
    for (let cells = 4; cells <= 64; cells *= 2) {
        const pitch = size / cells;
        layer.fill(0);
        for (let i = 0; i < cells * cells; i += 1) {
            const cx = ((i % cells) + roll()) * pitch;
            const cy = (Math.floor(i / cells) + roll()) * pitch;
            const radius = (0.56 + roll() * 0.53) * pitch;
            const rise = 0.62 + roll() * 0.38;
            const k = rise / (radius * radius);
            for (let y = Math.ceil(cy - radius); y <= cy + radius; y += 1) {
                const row = (y & mask) * size;
                const line = rise - (y - cy) * (y - cy) * k;
                for (let x = Math.ceil(cx - radius); x <= cx + radius; x += 1) {
                    const p = row + (x & mask);
                    layer[p] = Math.max(layer[p], line - (x - cx) * (x - cx) * k);
                }
            }
        }
        for (let p = 0; p < area; p += 1) {
            mass[p] += layer[p] * weight;
            if (cells >= 16) fine[p] += layer[p] * 0.38;
        }
        weight *= 0.61;
        if (budget.due()) {
            yield 'cloud billows';
            budget.restart();
        }
    }

    // Near and far slopes give the small folds and their parent a common light.
    const data = new Uint8Array(area * 4);
    const at = (x, y) => mass[(y & mask) * size + (x & mask)];
    const byte = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
    for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
            const p = y * size + x;
            const h = mass[p];
            data[4 * p] = byte(h);
            data[4 * p + 1] = byte(0.35 + (h - at(x - 2, y - 2)) * 1.65 + (h - at(x - 7, y - 5)) * 1.02);
            data[4 * p + 2] = byte(0.35 + (h - at(x + 2, y + 3)) * 1.65 + (h - at(x + 8, y + 9)) * 1.02);
            data[4 * p + 3] = byte(fine[p]);
        }
        if (y % 32 === 31 && budget.due()) {
            yield 'cloud lighting';
            budget.restart();
        }
    }
    const relief = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    relief.name = 'SakuraCloudRelief';
    relief.wrapS = THREE.RepeatWrapping;
    relief.wrapT = THREE.RepeatWrapping;
    relief.magFilter = THREE.LinearFilter;
    relief.minFilter = THREE.LinearMipmapLinearFilter;
    relief.generateMipmaps = true;
    relief.needsUpdate = true;
    return relief;
}

/** Constructed inside the dome's color node, in azimuth and sine of elevation. */
export function sakuraCloudLayer(light, relief, {
    azimuth, up, sky, moonward, toward,
}) {
    const clock = light.uCloudClock;
    // The broad field steers the high ice, the far bank and the heads above it.
    // The light follows the folds as the three layers move past one another.
    const air = light.noise(vec2(
        azimuth.mul(0.52).sub(clock.mul(0.0011)),
        up.mul(0.83).add(clock.mul(0.00027)),
    )).toVar();
    const drift = azimuth.sub(clock.mul(0.00225)).toVar();
    const curl = air.rg.sub(0.5).mul(vec2(0.055, 0.029)).toVar();
    const storm = smoothstep(0.1, 0.62, light.uCloud).toVar();
    // Keep an opening around the disc even when the moon moves for a tall screen.
    const opening = smoothstep(0.974, 0.998, moonward).oneMinus().toVar();

    // The low bank recedes into the glow on the far shore. Its crowns drift
    // more slowly than the taller, broken band lifting off the ridge.
    const far = texture(relief, vec2(
        azimuth.mul(1.37).sub(clock.mul(0.0016)),
        up.mul(4.8).add(0.6),
    ).add(curl)).toVar();
    const ridge = up.sub(0.101).mul(3.88).toVar();
    const farDepth = far.r.sub(0.68).add(air.g.sub(0.5).mul(0.53)).sub(ridge).toVar();
    const shelf = smoothstep(-0.024, 0.095, farDepth).mul(smoothstep(0.035, 0.1, up))
        .mul(0.74).toVar();
    const heads = texture(relief, vec2(
        drift.mul(0.87).add(0.09),
        up.mul(1.78).sub(clock.mul(0.00065)),
    ).add(curl).add(far.ba.sub(0.5).mul(0.025))).toVar();
    const base = up.sub(0.154).add(curl.y.mul(0.72)).add(far.a.sub(0.61).mul(0.018)).toVar();
    const depth = heads.r.sub(0.742).add(air.r.sub(0.5).mul(0.51))
        .add(storm.mul(0.226)).sub(base.mul(2.12))
        .toVar();
    const bank = smoothstep(-0.018, 0.084, depth).mul(smoothstep(-0.017, 0.01, base))
        .mul(storm.mul(0.21).add(0.72)).toVar();
    const mass = mix(shelf, float(1), bank).toVar();
    const body = mass.mul(smoothstep(0.06, 0.16, light.uCloud)).toVar();
    // The two banks overlap. Weight their lighting by the visible share of the front bank.
    const front = bank.div(max(mass, 0.001)).toVar();
    const folds = mix(far.gb, heads.gb, front).toVar();

    // Wind shears the high silk into long, fine, curved threads.
    const shear = air.r.mul(0.31).add(air.b.mul(0.041));
    const thread = texture(relief, vec2(
        azimuth.mul(0.56).sub(clock.mul(0.0018)),
        up.mul(3.78).sub(azimuth.mul(0.51)).add(shear).add(clock.mul(0.00083)),
    )).toVar();
    const lace = smoothstep(0.732, 1.0, thread.r.add(thread.a.sub(0.62).mul(0.17))
        .add(air.g.sub(0.5).mul(0.28)));
    const wisp = lace.mul(light.uWisps).mul(0.45).mul(smoothstep(0.07, 0.28, up)).toVar();

    // Crosswind waves gather the small cloudlets into broken rows, closer
    // together towards the horizon. Keep this read inside the weather gate.
    // x is coverage. yz carry the two lighting directions through the weather branch.
    const scales = vec3(0).toVar();
    If(light.uMackerel.greaterThan(0.01), () => {
        const elevation = saturate(up).toVar();
        const height = elevation.mul(7.6).div(elevation.add(0.3));
        const sheet = vec2(drift.mul(1.97), height.add(azimuth.mul(0.39))).add(curl.mul(2.9)).toVar();
        const row = sin(sheet.y.mul(43).add(air.b.mul(2.5)).add(clock.mul(0.11)));
        const ripple = texture(relief, sheet).toVar();
        const breaks = sin(sheet.x.mul(44).add(air.a.mul(4.5)));
        const cells = smoothstep(0.636, 0.91, ripple.r.add(row.mul(0.137)).add(breaks.mul(0.088)));
        const amount = cells.mul(smoothstep(0.11, 0.69, air.g)).mul(smoothstep(0.135, 0.33, up))
            .mul(light.uMackerel).mul(0.72);
        scales.assign(vec3(amount, ripple.gb));
    });
    const thin = saturate(wisp.add(scales.x)).toVar();
    const cover = mix(body, float(1), thin).mul(opening).toVar();

    // Warm undersides in the west, cool silver on the moon-facing folds.
    const warm = pow(toward, 6).mul(saturate(up.mul(-1.28).add(1.13))).toVar();
    const crest = smoothstep(0.0, 0.135, mix(farDepth, depth, front)).oneMinus().toVar();
    const high = mix(thread.gb, scales.yz, scales.x.div(max(0.001, thin)));
    const facing = mix(high, folds, body).toVar();
    const lining = smoothstep(-0.014, 0.049, base).oneMinus().mul(bank).toVar();
    const sun = saturate(facing.x.mul(0.98).add(crest.mul(body).mul(0.61)).add(lining.mul(0.56))
        .add(thin.mul(0.38))
        .sub(0.083)).toVar();
    const silver = facing.y.mul(1.1).add(crest.mul(body).mul(0.6)).add(thin.mul(0.4)).toVar();
    const cloud = mix(light.uCloudShade, light.uCloudLit, saturate(silver))
        .add(light.uAfterglow.mul(warm).mul(sun.mul(0.58).add(0.047)))
        .add(light.uEmber.mul(warm).mul(sun.mul(sun).mul(0.87).add(lining.mul(0.27))))
        .add(light.uMoonColor.mul(pow(moonward, 8)).mul(silver).mul(0.51))
        .toVar();
    cloud.assign(mix(cloud, sky, pow(saturate(up).oneMinus(), 10).mul(0.78)));
    return { cloud, cover };
}
