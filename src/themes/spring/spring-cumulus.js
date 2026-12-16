/**
 * Spring — banks of cumulus seen from the valley floor.
 *
 * One rectangle per bank limits the rays to its part of the sky. A small field inside it
 * holds the distance to the billows in three dimensions. Only that shape is baked. Wind,
 * erosion, transmission and the light through the heap follow the weather and the sun.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, attribute, cos, dot, exp, float, floor, mix, mod, normalize,
    positionWorld, sin, smoothstep, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { drainSteps } from '../shared/build-steps.js';
import { DEG, mulberry32 } from './spring-core.js';
import { EYE } from './spring-plan.js';
import { noise3 } from './spring-tsl.js';
import { skyColour } from './spring-light.js';

export const BANK_LIFE = Object.freeze({ wrap: 192, boil: 0.032 });

// Bank coordinates are in widths. The third axis runs toward the eye. Pack depth
// slices down the texture and banks across it, up to 640 × 864 on Extreme.
export const BANK_FIELD = Object.freeze({
    x: 64, y: 36, z: 24, height: 0.5, depth: 0.38, scale: 0.16,
});

// Place the two opening banks over the far ridges. Heights and spans are fractions
// of their distance, and the rise of each bank is a fraction of its span.
const SHOULDERS = [
    {
        bearing: -23.5, span: 0.535, base: 0.10, rise: 0.385,
    },
    {
        bearing: 24, span: 0.52, base: 0.106, rise: 0.37,
    },
];

/** The two shoulders of the view open over the fall and over the river. Keep a window
 * between them. The other banks enter on the wind, even hours into the same game. */
export function cumulusBanks(count = 9, seed = 0x5c0b) {
    const random = mulberry32(seed);
    const banks = [];
    for (let i = 0; i < count; i++) {
        const shoulder = SHOULDERS[i];
        let bearing = shoulder?.bearing ?? -1;
        if (i > 2) {
            const arc = BANK_LIFE.wrap - (SHOULDERS[1].bearing - SHOULDERS[0].bearing);
            bearing = SHOULDERS[1].bearing + (arc * (i - 2)) / (count - 2) + (random() - 0.5) * 5;
        }
        const distance = 14400 + random() * 6100;
        const width = (shoulder?.span ?? 0.39 + 0.22 * random()) * distance;
        banks.push({
            bearing: bearing > BANK_LIFE.wrap / 2 ? bearing - BANK_LIFE.wrap : bearing,
            distance,
            base: distance * (shoulder?.base ?? 0.082 + random() * 0.055),
            width,
            height: width * (shoulder?.rise ?? 0.29 + random() * 0.17),
            seed: random(),
        });
    }
    return banks;
}

/** Lay one ellipsoid into the field. Only a narrow band outside it can affect the surface.
 * Smooth the join so small billows grow out of the parent instead of meeting at a crease. */
function billow(field, x, y, z, rx, ry, rz) {
    const {
        x: nx, y: ny, z: nz, height, depth,
    } = BANK_FIELD;
    const r = Math.min(rx, ry, rz);
    const margin = 1 + 0.047 / r;
    const left = Math.max(0, Math.floor((x - rx * margin) * nx));
    const right = Math.min(nx, Math.ceil((x + rx * margin) * nx));
    const bottom = Math.max(0, Math.floor(((y - ry * margin) * ny) / height));
    const top = Math.min(ny, Math.ceil(((y + ry * margin) * ny) / height));
    const soft = Math.min(r * 0.42, 0.011);
    for (let k = 0; k < nz; k++) {
        const dz = (((k + 0.5) / nz - 0.5) * depth - z) / rz;
        if (Math.abs(dz) > margin) continue;
        for (let j = bottom; j < top; j++) {
            const dy = (((j + 0.5) * height) / ny - y) / ry;
            const yz = dy * dy + dz * dz;
            if (yz > margin * margin) continue;
            const row = (k * ny + j) * nx;
            for (let i = left; i < right; i++) {
                const dx = ((i + 0.5) / nx - x) / rx;
                const d = (1 - Math.sqrt(dx * dx + yz)) * r;
                const old = field[row + i];
                const h = Math.max(0, soft - Math.abs(d - old));
                field[row + i] = Math.max(old, d) + (h * h) / (4 * soft);
            }
        }
    }
}

/** A continuous shelf, a broad updraft with two shoulders and smaller turrets riding it.
 * The lobes nearest the viewer cast shadows into those behind them when front-lit. */
function buildBank(field, bank) {
    const rand = mulberry32(Math.floor(bank.seed * 0xffffff));
    const centre = 0.32 + rand() * 0.36;
    const lean = (rand() - 0.5) * 0.105;
    field.fill(-0.08);
    for (let i = 0; i < 10; i++) {
        const x = 0.132 + i * 0.081;
        billow(
            field,
            x,
            0.088 + rand() * 0.024,
            (rand() - 0.5) * 0.071,
            0.061 + rand() * 0.034,
            0.034 + rand() * 0.046,
            0.052 + rand() * 0.037,
        );
    }
    for (const side of [0, -1, 1]) {
        const x = centre + side * (0.12 + rand() * 0.086);
        const z = (rand() - 0.5) * 0.082;
        const rise = side === 0 ? 0.238 + rand() * 0.075 : 0.104 + rand() * 0.11;
        for (let k = 0; k < 4; k++) {
            const y = 0.104 + (rise * (k + 0.6)) / 4;
            const cx = x + (lean * k) / 3 + (rand() - 0.5) * 0.065;
            const r = (0.106 - k * 0.013) * (side === 0 ? 1 : 0.79) * (0.83 + rand() * 0.32);
            billow(field, cx, y, z, r * 1.16, r, r);
            for (let b = 0; b < 6; b++) {
                const a = ((b + rand()) * Math.PI) / 3;
                const s = r * (0.34 + rand() * 0.31);
                billow(
                    field,
                    cx + Math.cos(a) * r,
                    y + r * (rand() - 0.36),
                    z + Math.sin(a) * r * 0.72,
                    s,
                    s,
                    s,
                );
            }
        }
    }
}

/** One bounded bank at a time on the world's loading clock. No work on the CPU in play. */
export function* bakeBanksSteps(banks, clock) {
    const {
        x, y, z, height, depth, scale,
    } = BANK_FIELD;
    const field = new Float32Array(x * y * z);
    const data = new Uint8Array(field.length * banks.length);
    // Moist air condenses at a shared height. Round off strays near the box edges
    // and leave a band of clear air between adjacent banks in the texture.
    const edgeX = Float32Array.from({ length: x }, (_, i) => 0.442 - Math.abs((i + 0.5) / x - 0.5));
    const stride = x * banks.length;
    for (let b = 0; b < banks.length; b++) {
        buildBank(field, banks[b]);
        let index = 0;
        for (let k = 0; k < z; k++) {
            if (clock?.due()) {
                yield 'cloud banks';
                clock.restart();
            }
            const edgeZ = 0.145 - Math.abs((k + 0.5) / z - 0.5) * depth;
            for (let j = 0; j < y; j++) {
                const offset = (k * y + j) * stride + b * x;
                const h = ((j + 0.5) / y) * height;
                const edge = Math.min(h - 0.06, 0.454 - h, edgeZ);
                for (let i = 0; i < x; i++) {
                    const d = Math.min(field[index++], edgeX[i], edge);
                    data[offset + i] = Math.round(Math.min(1, Math.max(0, d / scale + 0.5)) * 255);
                }
            }
        }
    }
    return data;
}

// The volume lives in a 2D atlas so the software adapters can upload it too.
// The sampler interpolates in x and y, we interpolate in z. Clamp within the
// outer texel centres so a ray to the sun sees clear air beyond this bank.
function fieldAt(atlas, p, id, count) {
    const {
        x, y, z, depth, height, scale,
    } = BANK_FIELD;
    const u = p.x.clamp(0.5 / x, 1 - 0.5 / x).add(id).div(count);
    const v = p.y.div(height).clamp(0.5 / y, 1 - 0.5 / y);
    const slice = p.z.div(depth).add(0.5).mul(z).sub(0.5)
        .clamp(0, z - 1)
        .toVar();
    const first = floor(slice).min(z - 2).toVar();
    const uv = vec2(u, v.add(first).div(z)).toVar();
    const a = texture(atlas, uv).level(0).r;
    const b = texture(atlas, uv.add(vec2(0, 1 / z))).level(0).r;
    return mix(a, b, slice.sub(first)).sub(0.5).mul(scale);
}

export function createCumulus(u, t, tier, count = tier.banks) {
    return drainSteps(createCumulusSteps(u, t, tier, undefined, count));
}

export function* createCumulusSteps(u, t, tier, clock, count = tier.banks) {
    const banks = cumulusBanks(count);
    const data = yield* bakeBanksSteps(banks, clock);
    const {
        x, y, z, depth, height,
    } = BANK_FIELD;
    const volume = new THREE.DataTexture(data, x * count, y * z, THREE.RedFormat);
    volume.name = 'SpringCumulusField';
    volume.minFilter = THREE.LinearFilter;
    volume.magFilter = THREE.LinearFilter;
    volume.needsUpdate = true;

    const cards = [];
    const homes = [];
    const order = banks.map((_, i) => i).sort((a, b) => banks[b].distance - banks[a].distance);
    for (const id of order) {
        const bank = banks[id];
        for (let k = 0; k < 4; k++) {
            cards.push(id, bank.width, bank.height, bank.seed);
            homes.push(bank.bearing * DEG, bank.distance, bank.base);
        }
    }
    const geometry = new THREE.BufferGeometry();
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const positions = banks.flatMap(() => corners.flatMap(([a, b]) => [a - 0.5, b, 0]));
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(banks.flatMap(() => corners.flat()), 2));
    geometry.setAttribute('aCard', new THREE.Float32BufferAttribute(cards, 4));
    geometry.setAttribute('aHome', new THREE.Float32BufferAttribute(homes, 3));
    geometry.setIndex(banks.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((v) => i * 4 + v)));

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'SpringCumulus';
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    const card = attribute('aCard', 'vec4');
    const st = attribute('uv', 'vec2');
    const basis = varying(vec3(0), 'spBankBasis');
    material.positionNode = Fn(() => {
        const home = attribute('aHome', 'vec3');
        const wrap = BANK_LIFE.wrap * DEG;
        const bearing = mod(home.x.add(u.bankTurn).add(wrap / 2), wrap).sub(wrap / 2).toVar();
        const sb = sin(bearing);
        const cb = cos(bearing);
        const across = card.y.mul(st.x.sub(0.5));
        const growth = sin(u.time.mul(0.045).add(card.w.mul(38))).mul(0.09)
            .add(u.sky.w.mul(0.63)).add(0.37);
        const lift = card.z.mul(growth);
        basis.assign(vec3(sb, cb, card.y.mul(height).div(lift)));
        return vec3(
            sb.mul(home.y).add(cb.mul(across)).add(EYE.x),
            home.z.add(lift.mul(st.y)),
            sb.mul(across).sub(cb.mul(home.y)).add(EYE.z),
        );
    })();

    const fine = tier.clouds > 1;
    const fineSteps = tier.banks >= 8 ? 18 : 13;
    const steps = fine ? fineSteps : 9;
    material.colorNode = Fn(() => {
        const id = floor(card.x.add(0.5)).toVar();
        const ray = normalize(positionWorld.sub(u.eye)).toVar();
        const along = dot(u.sunDir, ray).clamp(0, 1).toVar();
        const back = along.mul(along).mul(along).toVar();
        const sun = vec3(
            dot(u.sunDir.xz, basis.yx),
            u.sunDir.y.mul(basis.z),
            dot(u.sunDir.xz, vec2(basis.x.negate(), basis.y)),
        ).toVar();
        const wind = u.wind.x.div(6.5).toVar();
        const phase = wind.mul(BANK_LIFE.boil).add(card.w.mul(37)).toVar();
        const weather = smoothstep(0.08, 0.58, u.cloudCover).toVar();
        // Broad swells travel up through a bank. The smallest eddies fray its edges.
        const uv = vec2(st.x, st.y.mul(height)).toVar();
        const q = vec3(uv.mul(11), phase.mul(0.32)).sub(vec3(0, phase, 0)).toVar();
        const roll = noise3(t.lattice, q).sub(0.5).toVar();
        const curls = noise3(t.lattice, q.mul(3.1).add(4.6)).sub(0.5).toVar();
        const detail = texture(t.noisePlain || t.noise, uv.mul(3.3).sub(vec2(0, phase.mul(0.12)))).toVar();
        const warp = roll.mul(0.048).add(curls.mul(0.023)).add(detail.rg.sub(0.5).mul(0.025));
        const wisps = fine ? texture(t.noisePlain || t.noise, uv.mul(6.6).add(warp)
            .sub(vec2(phase.mul(0.045), phase.mul(0.19)))).sub(0.5).toVar() : detail.sub(0.5);
        const at = uv.add(warp).add(wisps.rg.mul(0.012)).toVar();
        const erosion = detail.b.sub(0.5).mul(0.015).add(wisps.g.mul(0.009)).add(curls.x.mul(0.018))
            .add(roll.x.mul(0.022))
            .add(weather.mul(0.014))
            .sub(0.019)
            .toVar();
        const air = skyColour(u, ray, { withSun: false }).toVar();
        const twilight = u.sky2.w.toVar();
        const night = u.sky2.z.toVar();
        const shade = mix(
            u.cloudShade.mul(vec3(0.32, 0.44, 0.69)),
            u.cloudShade.mul(vec3(0.48, 0.32, 0.79)),
            twilight,
        ).toVar();
        const edgeLight = u.glow.mul(back.mul(1.16).add(0.04)).mul(night.oneMinus()).toVar();
        const lit = u.cloudLit.mul(vec3(1.14, 1.15, 1.2)).toVar();
        const under = smoothstep(0.0, 0.37, uv.y).toVar();
        const ambient = shade.mul(under.mul(0.5).add(0.66)).add(u.fill.mul(0.15)).toVar();
        const transmission = float(1).toVar();
        const colour = vec3(0).toVar();
        // Look up through the bottom of the heap, from the near face to the far one.
        const slope = ray.y.mul(basis.z).toVar();
        const flow = vec3(warp.mul(0.44), phase.mul(0.045)).sub(vec3(0, phase.mul(0.074), 0)).toVar();
        const fringe = smoothstep(0.0, 0.026, uv.x.min(uv.x.oneMinus()).min(uv.y).min(float(height).sub(uv.y))).toVar();
        Loop(steps, ({ i }) => {
            const zAt = float(depth / 2).sub(float(i).add(0.5).mul(depth / steps)).toVar();
            const p = vec3(at.x, at.y.sub(zAt.mul(slope)), zAt).toVar();
            const field = fieldAt(volume, p, id, count).add(erosion).toVar();
            If(field.greaterThan(-0.046), () => {
                const texel = p.add(flow).toVar();
                const grain = noise3(t.lattice, texel.mul(17)).sub(0.5).toVar();
                const fineGrain = fine ? noise3(t.lattice, texel.mul(42).add(1.7)).sub(0.5) : grain;
                const eddy = grain.x.mul(0.048).add(grain.y.abs().mul(-0.027)).add(0.006)
                    .add(fineGrain.y.mul(0.022))
                    .toVar();
                const d = field.add(eddy).toVar();
                const density = smoothstep(-0.009, 0.017, d).toVar();
                const next = p.add(sun.mul(0.025)).toVar();
                const lee = fine ? noise3(t.lattice, next.add(flow).mul(17)).sub(0.5) : grain;
                const near = fieldAt(volume, next, id, count).add(erosion).add(lee.x.mul(0.042))
                    .sub(lee.y.abs().mul(0.022))
                    .add(0.008)
                    .toVar();
                const far = fine ? fieldAt(volume, p.add(sun.mul(0.082)), id, count) : near;
                const occlusion = smoothstep(-0.031, 0.037, near).mul(2.64)
                    .add(smoothstep(-0.038, 0.037, far).mul(fine ? 1.75 : 0.39));
                const light = exp(occlusion.negate()).toVar();
                const diffuse = light.mul(1.12).add(under.mul(0.115)).add(0.028)
                    .add(fineGrain.x.mul(0.085))
                    .clamp(0, 1);
                const silver = edgeLight.mul(light).mul(1.47);
                const albedo = mix(ambient, lit, diffuse).add(silver);
                const absorb = exp(density.mul(-19 / steps)).oneMinus().mul(transmission).toVar();
                colour.addAssign(albedo.mul(absorb));
                transmission.subAssign(absorb);
                If(transmission.lessThan(0.018), () => { Break(); });
            });
        });
        const alpha = transmission.oneMinus().toVar();
        const edge = alpha.oneMinus().toVar();
        const body = colour.div(alpha.max(0.0001))
            .add(edgeLight.mul(edge).mul(1.75))
            .add(u.glow.mul(u.sky2.y).mul(under.mul(0.36).add(0.12)));
        const haze = mix(float(0.18), float(0.048), under);
        const fade = smoothstep(0.018, 0.27, u.cloudCover).mul(0.88).add(0.12);
        return vec4(mix(body, air, haze), alpha.mul(fade).mul(fringe));
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'SpringCumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    return {
        mesh,
        meshes: [mesh],
        banks,
        update() {},
        dispose() {
            volume.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
