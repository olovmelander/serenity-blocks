/**
 * High Coast — cumulus over the sounds. Each bank has a broad condensation
 * level and two rising columns. The field is continuous through the joins,
 * including the light on the sheltered sides of the billows.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, attribute, dot, exp, float, floor, int, mix, normalize,
    positionLocal, positionWorld, sin, smoothstep, texture, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { DEG, EYE, mulberry32 } from './high-coast-core.js';
import { noise3 } from './high-coast-tsl.js';
import { skyColour } from './high-coast-light.js';

// Bearing, range, condensation level, spread and headroom in metres.
// The low sun travels between the inland weather and the seaward bank.
// The first six carry the composition even on Minimal.
const BANKS = [
    [-29, 17600, 470, 8400, 2820],
    [3, 17300, 530, 9470, 3560],
    [28, 15900, 840, 6200, 3180],
    [-12, 23200, 540, 9500, 2300],
    [16, 32000, 340, 9400, 1570],
    [-38, 14800, 1050, 6300, 3610],
    [-12, 14400, 1350, 7200, 3020],
    [43, 21700, 660, 10800, 3430],
    [-4, 28800, 540, 7800, 2150],
    [24, 24200, 3480, 5100, 1190],
    [51, 17900, 750, 9200, 2400],
    [-50, 20100, 680, 9600, 2640],
];

export function cumulusBanks(count = 9, seed = 0xc0b5) {
    const random = mulberry32(seed);
    return BANKS.slice(0, count).map(([bearing, distance, base, width, height]) => ({
        bearing, distance, base, width, height, seed: random(),
    }));
}

// The radius in each direction is stored as its reciprocal. Broad shoulders
// carry the smaller rising domes. The top leans independently of the foot.
function billowsFor(bank) {
    const rand = mulberry32(Math.floor(bank.seed * 0x7fffffff));
    const cells = [];
    const cell = (x, y, rx, ry) => cells.push(new THREE.Vector4(x, y, 1 / rx, 1 / ry));
    const summit = 0.34 + rand() * 0.32;
    const side = summit > 0.5 ? -1 : 1;
    const lean = (rand() - 0.45) * 0.14;
    const aspect = bank.height / bank.width;
    cell(0.5, 0.184, 0.35, 0.144);
    for (let i = 0; i < 5; i++) {
        const rise = 0.056 + rand() * 0.096;
        cell(0.183 + i * 0.154 + rand() * 0.02, 0.128 + rise * 0.85, 0.066 + rand() * 0.065, rise);
    }
    cell(summit, 0.326, 0.189, 0.244);
    cell(summit + side * 0.17, 0.31, 0.123, 0.175 + rand() * 0.13);
    cell(summit + side * 0.19, 0.408, 0.087, 0.094 + rand() * 0.22);
    cell(summit - side * 0.14, 0.325, 0.11, 0.104 + rand() * 0.11);
    cell(summit + lean * 0.45, 0.478, 0.154, 0.225);
    cell(summit + lean, 0.62, 0.077 + aspect * 0.071, 0.137 + rand() * 0.126);
    cell(summit + lean - side * 0.079, 0.565, 0.078, 0.09 + rand() * 0.103);
    cell(summit + lean + side * 0.079, 0.534, 0.077, 0.099 + rand() * 0.113);
    cell(summit + side * 0.118, 0.406, 0.078, 0.195);
    cell(summit - side * 0.078, 0.479, 0.099, 0.235);
    cell(summit - side * 0.194, 0.248, 0.103, 0.146);
    return cells;
}

// A tile of overlapping domes. Store their relief and normal together
// so the moving sun can rake across a billow in one filtered sample.
// Each octave is splatted only inside its radius. The byte array survives
// a renderer rebuild, but the GPU texture belongs to the individual world.
const SIZE = 128;
let detailBytes;
export function bakeCloudDetail() {
    const rand = mulberry32(0xc105d);
    const relief = new Float32Array(SIZE * SIZE);
    const layer = new Float32Array(relief.length);
    const wrap = (n) => n & (SIZE - 1);
    const at = (x, y) => wrap(y) * SIZE + wrap(x);
    for (const [cells, weight] of [[6, 0.58], [12, 0.28], [24, 0.14]]) {
        const pitch = SIZE / cells;
        layer.fill(0);
        for (let j = 0; j < cells; j++) {
            for (let i = 0; i < cells; i++) {
                const cx = (i + rand()) * pitch;
                const cy = (j + rand()) * pitch;
                const r = (0.54 + rand() * 0.64) * pitch;
                const inv = 1 / (r * r);
                const top = 0.69 + rand() * 0.31;
                for (let y = Math.ceil(cy - r); y < cy + r; y++) {
                    const dy = (y - cy) ** 2;
                    for (let x = Math.ceil(cx - r); x < cx + r; x++) {
                        const z = 1 - ((x - cx) ** 2 + dy) * inv;
                        if (z <= 0) continue;
                        const k = at(x, y);
                        layer[k] = Math.max(layer[k], top * Math.sqrt(z));
                    }
                }
            }
        }
        for (let i = 0; i < relief.length; i++) relief[i] += layer[i] * weight;
    }
    const bytes = new Uint8Array(relief.length * 4);
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const k = at(x, y);
            const sx = (relief[at(x - 1, y)] - relief[at(x + 1, y)]) * 6;
            const sy = (relief[at(x, y - 1)] - relief[at(x, y + 1)]) * 6;
            const inv = 127 / Math.sqrt(1 + sx * sx + sy * sy);
            bytes[k * 4] = relief[k] * 255;
            bytes[k * 4 + 1] = 128 + sx * inv;
            bytes[k * 4 + 2] = 128 + sy * inv;
            bytes[k * 4 + 3] = 2 * inv;
        }
    }
    return bytes;
}

function cloudDetail() {
    detailBytes ??= bakeCloudDetail();
    const tex = new THREE.DataTexture(detailBytes, SIZE, SIZE);
    tex.name = 'HighCoastBillows';
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

// The low, shallow streaks do not carry showers.
const RAIN_HEIGHT = 2100;

export function createCumulus(u, t, tier, count = 9) {
    const banks = cumulusBanks(count).sort((a, b) => b.distance - a.distance);
    const groups = banks.map(billowsFor);
    const positions = [];
    const uvs = [];
    const cards = [];
    const index = [];
    for (const [b, bank] of banks.entries()) {
        const a = bank.bearing * DEG;
        const right = Math.cos(a);
        const back = Math.sin(a);
        const base = positions.length / 3;
        const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
        // An apron under a deep cloud carries its own rain down to the
        // sea. Its vertices coincide with the foot of the cloud in dry air.
        if (tier.clouds > 1 && bank.height > RAIN_HEIGHT) {
            const bottom = -bank.base / bank.height;
            corners.push([-0.5, bottom], [0.5, bottom]);
            index.push(base + 4, base + 5, base + 1, base + 4, base + 1, base);
        }
        for (const [sx, sy] of corners) {
            const offset = bank.width * sx;
            positions.push(
                EYE.x + back * bank.distance + right * offset,
                bank.base + bank.height * Math.max(sy, 0),
                EYE.z - right * bank.distance + back * offset,
            );
            uvs.push(sx + 0.5, sy);
            cards.push(b, bank.width, bank.height, bank.seed);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCard', new THREE.Float32BufferAttribute(cards, 4));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();

    const detail = cloudDetail();
    const billows = uniformArray(groups.flat(), 'vec4');
    const stride = groups[0]?.length ?? 0;
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    material.name = 'HighCoastCumulus';
    const card = attribute('aCard', 'vec4');
    const st = attribute('uv', 'vec2');
    material.positionNode = Fn(() => {
        const phase = card.w.mul(6.2832);
        // Only a share of the level-up time lapse reaches the far clouds.
        const travel = u.time.mul(0.011).add(u.wind.x.mul(0.00015)).add(phase);
        const drift = sin(travel).sub(sin(phase).mul(0.52)).mul(u.motion);
        const surge = sin(travel.mul(2.4).add(phase)).mul(u.motion);
        const growth = u.weather.x.mul(0.54).add(0.665).add(surge.mul(0.103));
        const x = drift.mul(card.y).mul(0.204);
        const lower = st.y.min(0).mul(smoothstep(0.0, 0.14, u.weather.y));
        const y = growth.sub(1).mul(st.y.max(0)).add(lower).mul(card.z);
        return positionLocal.add(vec3(x, y, x.mul(0.16)));
    })();
    material.colorNode = Fn(() => {
        const first = int(floor(card.x.add(0.5))).mul(stride).toVar();
        const aspect = card.z.div(card.y).toVar();
        const along = normalize(positionWorld.sub(u.eye)).toVar();
        const mu = dot(along, u.sunDir).clamp(-1, 1).toVar();
        const lateral = along.x.mul(u.sunDir.z).sub(along.z.mul(u.sunDir.x));
        const key = normalize(vec2(lateral, u.sunDir.y.max(0.0).add(0.18))).toVar();
        const phase = card.w.mul(191.0).toVar();
        const clock = u.time.mul(0.018).add(u.wind.x.mul(0.00022)).mul(u.motion).toVar();
        const lift = smoothstep(0.096, 0.72, st.y).toVar();
        // Wind shear rotates the heads. Fresh billows climb through them
        // while the same condensation line holds along the whole bank.
        const p = vec2(st.x, st.y.mul(aspect)).toVar();
        const rise = vec3(p.mul(6.7), phase.add(clock.mul(0.48))).toVar();
        rise.y.subAssign(clock.mul(0.64));
        const flow = noise3(t.lattice, rise).sub(0.5).toVar();
        const q = p.add(flow.mul(vec2(0.054, 0.047))).toVar();
        const skin = vec3(q.mul(19.0), phase.sub(clock.mul(0.79))).toVar();
        skin.y.subAssign(clock);
        const fold = noise3(t.lattice, skin).sub(0.5).toVar();
        const shear = sin(phase.add(clock.mul(1.63))).mul(lift).mul(0.044);
        const warmAir = sin(phase.add(clock.mul(1.37)).add(st.x.mul(8.7)));
        const climb = warmAir.mul(0.068).add(0.039).mul(lift).mul(u.motion);
        const xy = vec2(st.x.add(shear), st.y.add(climb))
            .add(flow.mul(vec2(0.071, 0.089))).add(fold.mul(vec2(0.021, 0.032))).toVar();

        // Smooth maximum of the projected ellipsoids. Weighting their
        // slopes by the same field gives a continuous normal at every join.
        const sum = float(0).toVar();
        const slopes = vec2(0).toVar();
        Loop(stride, ({ i }) => {
            const b = billows.element(first.add(i)).toVar();
            const delta = xy.sub(b.xy).mul(b.zw).toVar();
            const inv = vec2(b.z, b.w.div(aspect));
            const weight = exp(float(1).sub(dot(delta, delta)).mul(3.35)).toVar();
            sum.addAssign(weight);
            slopes.addAssign(delta.mul(inv).mul(weight));
        });
        const depth = sum.max(1e-6).log().mul(0.28).toVar();
        const facing = dot(slopes.div(sum.max(0.001)), key).mul(0.064).clamp(-1, 1).toVar();

        const uv = q.mul(2.28).add(fold.mul(0.041)).add(vec2(card.w, clock.mul(-0.109))).toVar();
        const puff = texture(detail, uv).toVar();
        const fine = tier.clouds > 1
            ? texture(detail, vec2(uv.y, uv.x.negate()).mul(2.44).add(vec2(0.18, clock.mul(0.083)))).toVar()
            : null;
        const dome = (fine ? mix(puff.r, fine.r, 0.28) : puff.r).sub(0.65).toVar();
        const grain = noise3(t.lattice, skin.mul(4.23)).sub(0.5).toVar();
        const dry = smoothstep(0.08, 0.54, u.weather.x).oneMinus().toVar();
        const cycle = sin(clock.mul(1.6).add(phase)).mul(0.5).add(0.5).toVar();
        const edge = depth.add(dome.mul(2.59)).add(grain.x.mul(0.4)).add(fold.x.mul(0.59))
            .sub(cycle.oneMinus().mul(dry).mul(0.77))
            .toVar();
        const body = smoothstep(-0.12, 1.03, edge).toVar();
        const level = st.y.add(flow.y.mul(0.117)).add(grain.y.mul(0.041)).add(dome.mul(0.075));
        const margin = st.x.min(st.x.oneMinus()).min(st.y.oneMinus());
        const fade = smoothstep(0, 0.142, margin).mul(smoothstep(0.031, 0.172, level));
        const alpha = smoothstep(-0.51, 0.226, edge).mul(fade).toVar();

        const large = dot(puff.gb.sub(0.5), key);
        const small = fine ? dot(fine.gb.sub(0.5), vec2(key.y, key.x.negate())) : large.mul(0.26);
        const roll = large.mul(1.05).add(small.mul(0.49)).add(dome.mul(0.46)).toVar();
        const behind = smoothstep(-0.22, 0.98, mu).toVar();
        const sun = smoothstep(-0.025, 0.38, u.sunDir.y).toVar();
        const turbulence = roll.mul(lift.mul(0.48).add(0.52)).add(fold.y.mul(0.39));
        const direct = facing.mul(0.54).add(turbulence).add(lift.mul(0.59)).sub(body.mul(0.16))
            .toVar();
        const light = smoothstep(-0.45, 0.98, direct.sub(behind.mul(0.32))).toVar();
        const shine = facing.mul(0.53).add(roll.mul(0.4)).add(0.38).clamp(0, 1);
        const silver = exp(edge.max(0.0).mul(-2.87)).mul(behind).mul(shine);
        const warmth = vec3(1.07, 0.68, 0.51);
        const glow = u.cloudLit.mul(mix(warmth, vec3(0.9), sun)).toVar();
        const skyFill = u.cloudShade.mul(vec3(0.58, 0.65, 0.91)).mul(lift.mul(0.45).add(0.57));
        const warm = glow.mul(light.mul(light).mul(0.94).add(light.mul(0.22)));
        const col = skyFill.mul(light.mul(-0.59).add(1)).add(warm.mul(u.day.mul(0.82).add(0.18))).toVar();
        col.mulAssign(u.weather.y.mul(-0.34).add(1));
        col.addAssign(u.glow.mul(silver).mul(u.sunUp).mul(1.58));
        const baseLight = smoothstep(0.055, 0.346, st.y).oneMinus().mul(sun.oneMinus()).mul(u.day);
        col.addAssign(glow.mul(baseLight).mul(0.107));
        const far = smoothstep(16200, 31900, positionWorld.sub(u.eye).length()).toVar();
        // The last rose light shines through the foot. The summit still
        // picks up the blue of the high ice clouds during the light night.
        const twilight = u.day.oneMinus().mul(behind);
        col.addAssign(u.glow.mul(lift.mul(-0.7).add(1)).mul(twilight).mul(body.oneMinus()).mul(0.134));
        col.addAssign(vec3(0.058, 0.091, 0.205).mul(light).mul(lift).mul(u.nightShine)
            .mul(body.mul(-0.43).add(1)));
        const mist = far.mul(0.56).add(0.035).add(lift.oneMinus().mul(0.088));
        const air = skyColour(u, along, { withSun: false });
        const shade = mix(col, air, mist);
        const through = exp(mu.sub(1).mul(552)).mul(u.sunUp).mul(body.mul(-0.23).add(1));
        const presence = cycle.mul(0.16).add(0.78).add(u.weather.x.mul(0.32)).min(1.0);
        const mass = presence.mul(dry.mul(cycle.oneMinus()).mul(0.46).oneMinus());
        const opacity = alpha.mul(mass).mul(through.oneMinus()).toVar();
        const colour = shade.toVar();
        if (tier.clouds > 1) {
            If(u.weather.y.greaterThan(0.001).and(st.y.lessThan(0.34)), () => {
                const slant = st.x.add(st.y.mul(aspect).mul(0.38)).add(clock.mul(0.019));
                const drop = vec2(slant, st.y.mul(0.13).add(clock.mul(0.085))).toVar();
                const veil = texture(t.noise, drop.mul(vec2(0.73, 0.51)).add(card.w)).level(0).r;
                const strands = texture(t.noise, drop.mul(vec2(4.23, 0.61))).level(0).g;
                const spread = smoothstep(0.059, 0.306, st.x.sub(0.5).add(st.y.mul(aspect).mul(0.38)).abs())
                    .oneMinus().mul(smoothstep(RAIN_HEIGHT, 3200, card.z));
                const apron = smoothstep(0.03, 0.34, st.y).oneMinus().mul(spread).mul(far.oneMinus());
                const rain = veil.mul(0.38).add(strands.mul(0.71)).add(0.2).min(0.94)
                    .mul(apron)
                    .mul(u.weather.y);
                const wet = rain.mul(opacity.oneMinus()).mul(through.oneMinus()).toVar();
                const veilLight = mix(u.cloudShade.mul(0.39), air, smoothstep(-0.17, 0.18, st.y).mul(-0.42).add(0.54));
                opacity.addAssign(wet);
                colour.assign(mix(colour, veilLight, wet.div(opacity.max(0.0001))));
            });
        }
        return vec4(colour, opacity);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'HighCoastCumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    return {
        mesh,
        meshes: [mesh],
        banks,
        update() {},
        dispose() {
            detail.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
