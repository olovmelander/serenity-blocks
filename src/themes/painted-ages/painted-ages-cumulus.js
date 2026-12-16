/**
 * Painted Ages — the distant cumulus towers.
 *
 * The banks share a single 8-bit texture atlas. Each slice stack holds a soft union of
 * three-dimensional billows in bank widths. The draw samples a short column through it,
 * then follows the sun from the visible part of that column into the neighbouring lobes.
 */
import * as THREE from 'three/webgpu';
import {
    Discard, Fn, If, Loop, abs, attribute, clamp, cos, dot, exp, float, floor, mix, normalize,
    positionWorld, sin, smoothstep, texture, vec2, vec3, vec4,
} from 'three/tsl';
import { stepClock } from '../shared/build-steps.js';
import { DEG, EYE, mulberry32 } from './painted-ages-core.js';
import { columnU, noise3, paLuma } from './painted-ages-tsl.js';
import { skyColour } from './painted-ages-light.js';

export const BILLOWS = 26;
const NX = 96;
const NY = 72;
const NZ = 24;
// Two rows of 12 depth slices per bank. Even at ten banks the atlas is only
// 1152 × 1440. Use a 2D upload so software adapters can handle the same data.
const COLUMNS = 12;
const ROWS = NZ / COLUMNS;
const MARGIN = 0.16;
const BOTTOM = -0.10;
const TOP = 0.17;
const DEPTH = 0.48;
const SPAN = 1 + 2 * MARGIN;
const STRIDE = NX * NY * NZ;
const FALL = 0.042;
const CURL_SIZE = 192;

/**
 * The banks, most telling first (a lower tier draws the first few): bearing (degrees right of the
 * view axis), distance, width and height (metres), towers. A 16:9 frame shows ±33° and the board
 * covers the middle ±11°, so the first four stand in the side thirds — a tall tower each side
 * near the board, a raft and a second heap further out — every one clear of the sun's bearings
 * at first light (+27°) and sunset (−27°), so the disc stays in view and the heaps beside it take
 * its silver lining. Then two behind the board (narrow screens show them) and the wide flanks.
 */
const BANK_PLAN = Object.freeze([
    [-16.1, 38000, 11800, 6540, 1],
    [16.2, 41000, 13300, 6960, 2],
    [-35, 40000, 12900, 3800, 2],
    [37.5, 36000, 11200, 3640, 1],
    [-5, 45000, 17500, 4000, 2],
    [5.6, 42000, 11500, 4450, 1],
    [-55, 37000, 12000, 3200, 2],
    [57, 43000, 11500, 2600, 1],
    [-72, 41000, 10000, 3800, 1],
    [73, 38000, 12000, 3000, 2],
]);

export function cumulusBanks(count = 9, seed = 0xc0b5) {
    const random = mulberry32(seed);
    return BANK_PLAN.slice(0, count).map(([bearing, distance, width, height, towers]) => ({
        bearing: bearing + (random() - 0.5) * 2,
        distance: distance * (0.97 + random() * 0.06),
        base: 2110 + random() * 840,
        width: width * (0.92 + random() * 0.16),
        height: height * (0.9 + random() * 0.2),
        towers,
        seed: random(),
    }));
}

/** How a bank's billows are shared out: the floor, the mound under the towers, the two towers. */
const FLOOR_BILLOWS = 7;
const MOUND_BILLOWS = 6;
const MAIN_BILLOWS = 8;
const SIDE_BILLOWS = BILLOWS - FLOOR_BILLOWS - MOUND_BILLOWS - MAIN_BILLOWS;

/**
 * Each tuple gives x, y and radius in bank widths, then elevation within the heap.
 * Low billows spread into a shelf. Paired, progressively smaller billows form
 * a leaning tower with a broad shoulder and one or two rounded summits.
 */
export function billowsFor(bank, random) {
    const out = [];
    const aspect = bank.height / bank.width;
    // A low raft's billows are smaller (in widths), or they would stand taller than the bank.
    const size = Math.min(1, aspect / 0.42);
    const push = (x, y, r, share) => out.push([x, Math.max(Math.min(y, aspect - r * 0.9), r * 0.55), r, share]);
    // The floor: overlapping billows along a flat base, flattened (their centres low).
    for (let k = 0; k < FLOOR_BILLOWS; k++) {
        const r = 0.06 + random() * 0.043;
        push(0.09 + (0.82 * k) / (FLOOR_BILLOWS - 1) + (random() - 0.5) * 0.05, r * 0.55, r, 0);
    }
    const towers = Math.max(1, bank.towers || 1);
    const main = towers === 1 ? 0.35 + random() * 0.26 : 0.29 + random() * 0.14;
    // The mound: a broad hump under the towers, highest under the main one.
    for (let k = 0; k < MOUND_BILLOWS; k++) {
        const s = (k / (MOUND_BILLOWS - 1)) * 2 - 1;
        const r = (0.09 + random() * 0.035) * size;
        const reach = towers === 1 ? 0.25 : 0.33;
        const x = main + (towers === 1 ? 0 : 0.14) + s * reach + (random() - 0.5) * 0.04;
        push(x, aspect * (0.1 + 0.2 * (1 - s * s)) + r * 0.3, r, 0.28 * (1 - s * s));
    }
    // A tower: billows in zigzag pairs about an axis that leans a little with the wind shear.
    const tower = (count, centre, crown, girth) => {
        const lean = (random() - 0.5) * 0.17;
        for (let k = 0; k < count; k++) {
            const t = (k + random() * 0.5) / count;
            const r = (girth - girth * 0.225 * t) * (0.88 + random() * 0.24) * size;
            const side = k % 2 === 0 ? -1 : 1;
            const x = centre + lean * t + side * girth * 0.67 * (1 - 0.6 * t) * (0.4 + random() * 0.6);
            push(x, aspect * (0.28 + (crown - 0.28) * t ** 0.9), r, 0.32 + 0.68 * t);
        }
    };
    tower(MAIN_BILLOWS, main, 0.97, 0.124);
    // The lower turret stands beside the main tower; a second tower stands across the mound.
    const sideOf = main > 0.5 ? -1 : 1;
    const second = towers === 1 ? main + sideOf * (0.19 + random() * 0.07) : main + 0.265 + random() * 0.08;
    tower(SIDE_BILLOWS, Math.min(0.86, Math.max(0.14, second)), towers === 1 ? 0.60 : 0.61, 0.098);
    return out;
}

/**
 * Add a billow to a bank, touching only its bounding box. Store distance inside the
 * surface over a narrow band. Smooth maxima round the seams between neighbouring lobes.
 */
function addBillow(data, offset, rise, x, y, z, radius, flatten) {
    const dx = SPAN / NX;
    const dy = rise / NY;
    const dz = DEPTH / NZ;
    const reach = radius + FALL;
    const cx = (x + MARGIN) / dx - 0.5;
    const cy = (y - BOTTOM) / dy - 0.5;
    const cz = (z + DEPTH * 0.5) / dz - 0.5;
    const x0 = Math.max(0, Math.ceil(cx - reach / dx));
    const x1 = Math.min(NX - 1, cx + reach / dx);
    const y0 = Math.max(0, Math.ceil(cy - (reach * flatten) / dy));
    const y1 = Math.min(NY - 1, cy + (reach * flatten) / dy);
    const z0 = Math.max(0, Math.ceil(cz - reach / dz));
    const z1 = Math.min(NZ - 1, cz + reach / dz);
    const blend = Math.min(0.018, radius * 0.29) * (127 / FALL);
    for (let k = z0; k <= z1; k++) {
        const tile = offset + (Math.floor(k / COLUMNS) * NY * COLUMNS + (k % COLUMNS)) * NX;
        const d2 = ((k - cz) * dz) ** 2;
        for (let j = y0; j <= y1; j++) {
            const d = d2 + (((j - cy) * dy) / flatten) ** 2;
            if (d >= reach * reach) continue;
            const row = tile + j * NX * COLUMNS;
            for (let i = x0; i <= x1; i++) {
                const r2 = d + ((i - cx) * dx) ** 2;
                if (r2 >= reach * reach) continue;
                const m = 127.5 + (radius - Math.sqrt(r2)) * (127 / FALL);
                const prev = data[row + i];
                const h = Math.max(0, blend - Math.abs(m - prev));
                data[row + i] = Math.min(255, Math.max(m, prev) + (h * h) / (4 * blend) + 0.5);
            }
        }
    }
}

/** Scatter small growing lobes on each billow. The floor spreads into a low shelf. */
function* buildBankSteps(data, index, bank, clock) {
    const rise = bank.height / bank.width + TOP - BOTTOM;
    const random = mulberry32(Math.floor(bank.seed * 0x7fffffff));
    const balls = billowsFor(bank, random);
    const mainStart = FLOOR_BILLOWS + MOUND_BILLOWS;
    const sideStart = mainStart + MAIN_BILLOWS;
    const towardSide = Math.sign(balls[sideStart][0] - balls[mainStart][0]);
    const put = (x, y, z, r, flat) => addBillow(data, index * STRIDE, rise, x, y, z, r, flat);
    for (const [i, [x, y, radius, share]] of balls.entries()) {
        const low = share === 0;
        const flat = low ? 0.56 : 0.83 + random() * 0.25 - share * 0.1;
        const z = (random() - 0.5) * 0.16;
        const lift = low ? (random() - 0.5) * 0.038 : 0;
        put(x, y + lift, z, radius, flat);
        for (let j = 0; j < (low ? 4 : 7); j++) {
            const a = (j + random() * 0.8) * 2.4;
            const r = radius * (0.28 + random() * 0.33);
            const reach = radius - r * 0.38;
            const dx = Math.cos(a) * reach;
            const dy = Math.sin(a) * reach;
            const out = (random() - 0.26) * reach;
            put(x + dx, y + lift + dy * flat, z + out, r, flat);
        }
        // The tall plume spills out on the side facing the smaller summit.
        if (i >= sideStart - 2 && i < sideStart && bank.towers === 1 && bank.height > bank.width * 0.42) {
            const shoulder = x + towardSide * radius;
            put(shoulder, y - radius * 0.24, z - 0.025, radius * 0.91, 0.92);
            put(shoulder + towardSide * radius * 0.48, y, z + 0.035, radius * 0.64, 1);
            put(shoulder, y + radius * 0.48, z + 0.02, radius * 0.55, 0.95);
        }
        if (clock.due()) {
            yield 'cumulus';
            clock.restart();
        }
    }
}

/** Prepare immutable CPU data in the world's cancellable warm-up, shared on revisits. */
export function* prepareCumulusSteps(count) {
    const banks = cumulusBanks(count);
    const data = new Uint8Array(STRIDE * banks.length);
    const clock = stepClock(6);
    for (let i = 0; i < banks.length; i++) {
        yield* buildBankSteps(data, i, banks[i], clock);
    }
    yield 'cumulus';
    clock.restart();
    const curls = yield* bakeCurls(clock);
    return { banks, data, curls };
}

/**
 * A tile of small curls for the surface of the larger billows. Drop unequal caps at
 * random, wrap them over the edges and take a smooth maximum. The slope of this same
 * field supplies relief for the smaller scales too. No grid of cell centres.
 */
function* bakeCurls(clock) {
    const size = CURL_SIZE;
    const random = mulberry32(0xacc7);
    const relief = new Float32Array(size * size);
    const address = (x, y) => ((y + size) % size) * size + ((x + size) % size);
    for (let k = 0; k < 510; k++) {
        const cx = random() * size;
        const cy = random() * size;
        const radius = 4 + random() * 8;
        const gain = 0.38 + radius * 0.05;
        for (let j = Math.ceil(cy - radius); j < cy + radius; j++) {
            for (let i = Math.ceil(cx - radius); i < cx + radius; i++) {
                const h = 1 - ((i - cx) ** 2 + (j - cy) ** 2) / (radius * radius);
                if (h <= 0) continue;
                const m = gain * Math.sqrt(h);
                const q = address(i, j);
                const s = relief[q];
                const blend = Math.max(0, 0.14 - Math.abs(m - s));
                relief[q] = Math.max(m, s) + (blend * blend) / 0.56;
            }
        }
        if (k % 32 === 0 && clock.due()) {
            yield 'curls';
            clock.restart();
        }
    }
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const k = address(i, j);
            pixels[k * 4] = relief[k] * 255;
            pixels[k * 4 + 1] = 128 + (relief[address(i - 1, j)] - relief[address(i + 1, j)]) * 445;
            pixels[k * 4 + 2] = 128 + (relief[address(i, j - 1)] - relief[address(i, j + 1)]) * 445;
            pixels[k * 4 + 3] = 255;
        }
        if (j % 16 === 0 && clock.due()) {
            yield 'curls';
            clock.restart();
        }
    }
    return new Uint8Array(pixels.buffer);
}

function curlTexture(pixels) {
    const tex = new THREE.DataTexture(pixels, CURL_SIZE, CURL_SIZE);
    tex.name = 'painted-ages-curls';
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
}

function volumeFor(banks, data) {
    const tex = new THREE.DataTexture(data, NX * COLUMNS, NY * ROWS * banks.length, THREE.RedFormat);
    tex.name = 'painted-ages-billows';
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    return tex;
}

export function createCumulus(u, t, tier, prepared) {
    const { banks } = prepared;
    const volume = volumeFor(banks, prepared.data);
    const curls = curlTexture(prepared.curls);
    const positions = [];
    const uvs = [];
    const cards = [];
    const index = [];
    // Back to front within the single transparent draw. Preserve the plan's indices for lightning.
    const order = banks.map((_, i) => i).sort((a, b) => banks[b].distance - banks[a].distance);
    for (const b of order) {
        const bank = banks[b];
        const a = bank.bearing * DEG;
        const cx = EYE.x + Math.sin(a) * bank.distance;
        const cz = EYE.z - Math.cos(a) * bank.distance;
        const aspect = bank.height / bank.width;
        const base = positions.length / 3;
        const corners = [
            [-MARGIN, BOTTOM], [1 + MARGIN, BOTTOM],
            [1 + MARGIN, aspect + TOP], [-MARGIN, aspect + TOP],
        ];
        for (const [sx, sy] of corners) {
            const across = bank.width * (sx - 0.5);
            positions.push(cx + Math.cos(a) * across, bank.base + bank.width * sy, cz + Math.sin(a) * across);
            uvs.push(sx, sy);
            cards.push(b, a, aspect, bank.seed);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCard', new THREE.Float32BufferAttribute(cards, 4));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PaintedAgesCumulus';
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    const card = attribute('aCard', 'vec4');
    const st = attribute('uv', 'vec2');
    const rich = tier.clouds > 1;
    const steps = rich ? 16 : 10;
    material.colorNode = Fn(() => {
        const aspect = card.z;
        const p = st;
        const height = clamp(p.y.div(aspect), 0.0, 1.0).toVar();
        const clock = u.boil.add(card.w.mul(71.0)).toVar();
        const bearing = card.y;
        const right = vec3(cos(bearing), 0.0, sin(bearing));
        const out = vec3(sin(bearing).negate(), 0.0, cos(bearing));
        const along = normalize(positionWorld.sub(u.eye)).toVar();
        const mu = dot(along, u.sunDir).toVar();
        const sunCard = vec3(dot(u.sunDir, right), u.sunDir.y, dot(u.sunDir, out)).toVar();
        const moonCard = vec3(dot(u.moonDir, right), u.moonDir.y, dot(u.moonDir, out)).toVar();

        // The foot stays low while warm plumes lift and the upper wind pulls at their crowns.
        const tower = smoothstep(0.06, 0.75, height);
        const pulse = sin(clock.mul(0.078).add(st.x.mul(5.5)));
        const swell = sin(clock.mul(0.11).add(st.x.mul(11.0)).sub(height.mul(2.0)));
        const grow = u.towerGrow.mul(0.46).add(0.526).add(pulse.mul(0.064)).add(swell.mul(0.022))
            .toVar();
        const drift = sin(clock.mul(0.024).add(card.w.mul(6.0))).mul(0.028);
        const shear = sin(clock.mul(0.043).add(height.mul(0.7))).mul(0.05).add(0.014);
        const coord = vec2(p.x.add(drift).add(shear.mul(tower)), p.y.div(grow)).toVar();
        const seed = card.w.mul(42.0);
        const curl = noise3(t.lattice, vec3(coord.mul(6.3), clock.mul(0.044))).sub(0.5).toVar();
        const rolled = coord.add(curl.mul(0.048)).toVar();
        const spin = rolled.add(vec2(clock.mul(0.0015), clock.mul(-0.0031))).toVar();
        const middle = noise3(t.lattice, vec3(spin.mul(15.7), clock.mul(0.08).add(seed))).sub(0.5).toVar();
        const fine = noise3(t.lattice, vec3(spin.mul(38.1), clock.mul(0.115))).sub(0.5).toVar();
        const vapour = rolled.add(middle.mul(0.021)).add(fine.mul(0.009)).toVar();
        const grain = rich ? noise3(t.lattice, vec3(spin.mul(94.0), clock.mul(0.14))).x.sub(0.5) : float(0.0);
        // Two scales of rolls, convecting along the moving skin. Their slopes affect
        // lighting and their height breaks up the silhouette in the same place.
        const turn = vec2(spin.x.mul(0.8).add(spin.y.mul(0.6)), spin.y.mul(0.8).sub(spin.x.mul(0.6)));
        const broad = texture(curls, spin.mul(0.98).add(fine.mul(0.014)).add(seed)).rgb.toVar();
        const tight = rich ? texture(curls, turn.mul(2.42).add(clock.mul(0.002)).add(seed)).rgb.toVar() : broad;
        const crimp = broad.x.sub(0.735).mul(0.038).add(tight.x.sub(0.735).mul(0.017)).toVar();
        const erode = middle.x.mul(0.012).add(fine.y.mul(0.008)).add(grain.mul(0.007))
            .add(crimp)
            .add(swell.mul(0.005))
            .toVar();
        const uvw = vec3(
            vapour.x.add(MARGIN).div(SPAN),
            vapour.y.sub(BOTTOM).div(aspect.add(TOP - BOTTOM)),
            0.5,
        ).toVar();
        const size = vec3(1 / SPAN, float(1).div(aspect.add(TOP - BOTTOM)), 1 / DEPTH).toVar();
        // Interpolate between adjacent slices. Clamp the footprint half a texel
        // inside each tile so even a sun probe outside the bank sees only that bank.
        const cell = vec2(1 / COLUMNS, 1 / (ROWS * banks.length));
        const inset = vec2(0.5 / NX, 0.5 / NY);
        const origin = vec2(0.0, card.x.mul(ROWS)).toVar();
        const sample = (q) => {
            const xy = q.xy.clamp(inset, inset.oneMinus()).add(origin).toVar();
            const z = q.z.mul(NZ).sub(0.5).clamp(0, NZ - 1).toVar();
            const lo = floor(z).min(NZ - 2).toVar();
            const read = (k) => {
                const row = floor(k.div(COLUMNS));
                const tile = vec2(k.sub(row.mul(COLUMNS)), row);
                return texture(volume, tile.add(xy).mul(cell)).level(0).r;
            };
            return mix(read(lo), read(lo.add(1)), z.sub(lo)).sub(0.5).mul(2 * FALL);
        };

        // Front-to-back extinction. Track the first moment of scattered light so we can
        // sample the sun and sky from the visible lobes instead of the centre plane.
        const transmission = float(1.0).toVar();
        const moment = float(0.0).toVar();
        const depth = float(0.0).toVar();
        const absorption = u.showerPower.mul(12.0).add(49.0).mul(DEPTH / steps).toVar();
        Loop(steps, ({ i }) => {
            const z = float(1.0).sub(float(i).add(0.5).div(steps));
            const dist = sample(vec3(uvw.xy, z)).add(erode);
            const tau = smoothstep(-0.009, 0.019, dist).mul(absorption).toVar();
            const thru = exp(tau.negate()).toVar();
            moment.addAssign(z.mul(transmission).mul(thru.oneMinus()));
            transmission.mulAssign(thru);
            depth.addAssign(tau);
        });
        const alpha = transmission.oneMinus().toVar();
        If(alpha.lessThan(0.001), () => { Discard(); });
        const front = vec3(uvw.xy, moment.div(alpha.max(0.001))).toVar();
        const surface = (offset) => sample(front.add(offset.mul(size)));
        const r = 0.014;
        const normal = vec3(
            surface(vec3(-r, 0.0, 0.0)).sub(surface(vec3(r, 0.0, 0.0))),
            surface(vec3(0.0, -r, 0.0)).sub(surface(vec3(0.0, r, 0.0))),
            surface(vec3(0.0, 0.0, -r)).sub(surface(vec3(0.0, 0.0, r))).max(0.002),
        );
        const fineSlope = tight.yz.sub(0.5);
        const turnSlope = vec2(
            fineSlope.x.mul(0.8).sub(fineSlope.y.mul(0.6)),
            fineSlope.x.mul(0.6).add(fineSlope.y.mul(0.8)),
        );
        const slope = broad.yz.sub(0.5).mul(0.026).add(turnSlope.mul(0.014)).add(fine.mul(0.009));
        const nrm = normalize(normal.add(vec3(slope, 0.003))).toVar();

        // A low sun sees across a tower's full breadth. A high sun sees the small
        // turrets shadowing the shelf immediately below them.
        const probe = (dir, distance) => smoothstep(-0.022, 0.033, surface(dir.mul(distance)));
        const shadePath = probe(sunCard, 0.033).mul(0.95)
            .add(probe(sunCard, 0.085).mul(1.1))
            .add(probe(sunCard, 0.16).mul(1.1))
            .add(probe(sunCard, 0.265).mul(0.82))
            .toVar();
        const skyPath = probe(vec3(0.0, 1.0, 0.0), 0.065).toVar();
        const high = tower;
        const face = dot(nrm, sunCard).toVar();
        const skylight = nrm.y.mul(0.31).add(0.91).sub(skyPath.mul(0.26)).add(crimp.mul(7.5));
        const daylight = u.sunUp.mul(0.92).add(0.08);
        const direct = exp(shadePath.mul(-0.92)).mul(smoothstep(-0.63, 0.66, face).mul(0.73).add(0.27));
        const soft = exp(shadePath.mul(-0.38)).mul(0.26).mul(high.mul(0.57).add(0.43));
        const base = u.cloudShade.mul(skylight).mul(high.mul(0.31).add(0.64))
            .add(u.fill.mul(high.mul(0.19).add(0.035)));
        const col = mix(base, u.cloudLit.mul(daylight), direct.mul(0.93).add(soft).clamp(0.0, 1.0)).toVar();

        // Forward scattering through the edges. Optical depth controls the width of the rim.
        const nearSun = smoothstep(0.48, 0.995, mu).toVar();
        const back = smoothstep(0.16, 0.9, mu);
        const fringe = exp(depth.mul(-1.3)).toVar();
        const lining = dot(nrm.xy, normalize(sunCard.xy.add(vec2(1e-4, 0.0)))).mul(0.46).add(0.54);
        const gold = nearSun.mul(nearSun).mul(0.89).add(0.11).mul(back);
        const bright = fringe.mul(2.5).add(exp(depth.mul(-0.42)).mul(0.32)).mul(lining);
        const wall = smoothstep(0.3, 5.2, depth);
        col.mulAssign(float(1).sub(gold.mul(wall).mul(0.51)));
        col.addAssign(u.cloudLit.mul(smoothstep(0.0, 0.82, nrm.y)).mul(0.11).mul(daylight));
        col.addAssign(u.glow.mul(gold).mul(bright).mul(2.8));
        const silver = dot(nrm, moonCard).mul(0.5).add(0.5);
        col.addAssign(u.moon.mul(silver.mul(1.45).add(fringe.mul(2.0))));
        // Sheet lightning branches behind the visible lobes. Thin gaps transmit
        // the blue-white core. Thicker shoulders catch only the scattered violet.
        If(u.flicker.y.greaterThan(0.002).and(abs(u.flicker.x.sub(card.x)).lessThan(0.5)), () => {
            const centre = vec2(
                u.flicker.z.mul(0.5).add(0.25),
                aspect.mul(u.flicker.z.mul(0.37).fract().mul(0.4).add(0.29)),
            );
            const d = vapour.sub(centre).toVar();
            const offset = d.mul(vec2(0.92, 1.22));
            const halo = exp(dot(offset, offset).div(-0.035)).toVar();
            const bend = middle.y.mul(0.085).add(fine.x.mul(0.042)).add(grain.mul(0.009));
            const arc = d.y.add(d.x.mul(0.52)).add(bend);
            const fork = d.y.sub(d.x.mul(1.02)).sub(bend).sub(0.028);
            const branch = exp(abs(fork).mul(-64.0)).mul(smoothstep(-0.02, 0.045, d.x));
            const core = exp(abs(arc).mul(-48.0)).add(branch.mul(0.58));
            const facing = dot(nrm, normalize(vec3(d.negate(), -0.035)));
            const wrap = smoothstep(-0.86, 0.7, facing).mul(0.78).add(0.22);
            const through = exp(depth.mul(-0.19)).mul(0.89).add(0.11);
            const scatter = vec3(0.32, 0.31, 0.94).mul(wrap.mul(0.58).add(through.mul(0.24)));
            const light = vec3(0.69, 0.83, 1.0).mul(core).mul(through).mul(3.8);
            col.addAssign(scatter.add(light).mul(halo).mul(u.flicker.y));
        });
        // Perfect clear: the heaps take the LAND'S OWN strata, bed over bed up their height (the
        // column of beds the hills are cut from, read up the cloud: oxblood, ochre, cream, sage),
        // their light and shade kept. (Bands of pure spectrum read as candy stripes.)
        If(u.paint.greaterThan(0.01), () => {
            // The projected strata climb and fold around the swell of the heap.
            const fold = sin(p.x.mul(9.0).add(card.w.mul(11)).sub(u.boil.mul(0.54))).mul(4.3);
            const g = p.y.mul(109.0).add(fold).add(nrm.y.mul(2.8)).add(p.x.mul(9.0))
                .add(card.w.mul(260.0))
                .sub(160.0);
            const bed = texture(t.column, vec2(columnU(g), 0.5)).level(3.0).rgb;
            const pigment = mix(vec3(paLuma(bed)), bed, 1.45).max(0.0);
            col.assign(mix(col, pigment.mul(paLuma(col).mul(2.3).add(0.12)), u.paint.mul(0.72)));
        });
        // The approaching shower turns the undersides of the banks to slate.
        const storm = u.showerPower.mul(float(1.0).sub(height.mul(0.73)));
        col.assign(mix(col, col.mul(vec3(0.27, 0.43, 0.61)), storm));
        // The air: thirty kilometres of it along this line, taking more of the lower heap (and
        // less toward the sun, where the heaps stand dark against the glow).
        const air = skyColour(u, along, { withSun: false });
        const veil = float(0.31).sub(high.mul(0.20)).mul(float(1.0).sub(nearSun.mul(0.5)));
        return vec4(mix(col, air, veil), alpha.mul(0.97));
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PaintedAgesCumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    return {
        mesh,
        meshes: [mesh],
        banks,
        textures: [volume, curls],
        update() {},
        dispose() {
            curls.dispose();
            volume.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
