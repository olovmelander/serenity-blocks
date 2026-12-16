/**
 * The towers are projected volumes. A group has a main updraft and a younger
 * shoulder that can rise in front of it. Both are advected, eroded and relit
 * independently. The six fields were integrated through Blender VDB sculptures
 * at two sun elevations (scripts/nimbus-veil-scattering.py).
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, int,
    length, min, mix, positionGeometry, positionWorld, smoothstep, texture, vec2, vec3, vec4,
} from 'three/tsl';
import { TOWERS, nvApplyHaze, rgb } from './nimbus-veil-tsl.js';
import { SEA_HAZE, ringLight } from './nimbus-veil-cloudsea.js';

export const LANTERN_BEARING = -13;

export function lanternOrder(towers, bearing = LANTERN_BEARING) {
    return towers.map((tower, index) => ({ index, off: Math.abs(tower.az - bearing) }))
        .sort((a, b) => a.off - b.off)
        .map((entry) => entry.index);
}

/**
 * Shared by geometry and the shadows in the sea. One row per parent,
 * then one for each of the smaller thermals. xy is horizontal displacement
 * in the card plane and height scale, zw are width and condensation.
 */
export function moveTowers(u, count, shoulders, clock, yaw = 0) {
    const rows = u.towers.array;
    // The camera pans to leave room for the well. Keep one near column and
    // the more distant western bank in that same patch of open sky.
    const solo = THREE.MathUtils.smoothstep(yaw, 0.1, 0.49);
    const narrow = u.optics.value.w;
    // Stay parted while the sun is below the deck, even after the last glow fades.
    const lowSun = 1 - THREE.MathUtils.smoothstep(u.sunEl.value, 0.01, 0.14);
    const part = 0.073 * lowSun + 0.038 * u.twilight.value.w;
    for (let i = 0; i < count; i += 1) {
        const {
            phase, d, w, az,
        } = TOWERS[i];
        const boil = Math.abs(u.boil.value.x - THREE.MathUtils.degToRad(az)) < 0.01 ? u.boil.value.y : 0;
        const life = phase + clock * (0.017 + i * 0.0027);
        let drift = Math.sin(life * 0.62) * Math.min(74, d * 0.085) + Math.sin(life * 1.73) * 11;
        if (i === 0) drift = drift * (1 - 0.56 * solo) + d * (part - 0.13 * narrow - 0.185 * solo);
        if (i === 3) {
            const opening = part * 0.64;
            drift = drift * (1 - 0.54 * solo) + d * (0.071 * narrow + (0.064 - opening) * solo);
        }
        if (i === 5) drift += d * part;
        const growth = 0.5 + 0.5 * Math.sin(life * 1.43);
        const moisture = THREE.MathUtils.smoothstep(growth, 0.02, 0.38);
        const lift = 0.09 * u.climb.value.z + 0.15 * boil;
        rows[i].set(drift, 0.54 + 0.49 * growth + lift, 1.08 - 0.14 * growth, 0.6 + 0.4 * moisture);
        if (i < shoulders) {
            const rise = 0.5 + 0.5 * Math.sin(life * 2.03 + 2.2);
            const side = i === 0 || i % 2 ? 1 : -1;
            const walk = side * w * (0.15 + 0.22 * Math.sin(life * 1.23));
            rows[i + count].set(
                drift + walk,
                0.29 + 0.51 * rise + lift,
                0.54 + 0.25 * rise,
                THREE.MathUtils.smoothstep(rise, 0.015, 0.42),
            );
        }
    }
}

export function createCumulus(u, { towers, shoulders, fine }) {
    const built = TOWERS.slice(0, towers);
    // On wide boards the first two lights belong out beyond the queue.
    const order = lanternOrder(built);
    const wide = lanternOrder(built, 55);
    const ranks = [];
    const layers = built.map((tower, index) => ({
        tower, index, near: false, d: tower.d,
    }));
    for (let i = 0; i < shoulders; i += 1) {
        layers.push({
            tower: built[i], index: i, near: true, d: built[i].d * 0.94,
        });
    }
    layers.sort((a, b) => b.d - a.d);
    const positions = [];
    const uvs = [];
    const cards = [];
    const axes = [];
    const index = [];
    for (const { tower, index: id, near } of layers) {
        const a = THREE.MathUtils.degToRad(tower.az);
        const shape = near ? [1, 4, 5, 3, 0, 4, 3, 5, 1][id] : tower.shape;
        const base = positions.length / 3;
        const rx = Math.cos(a);
        const rz = Math.sin(a);
        const offset = near ? -0.06 * tower.d : 0;
        for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            positions.push(tower.x + rz * offset, 0, tower.z - rx * offset);
            uvs.push(x, y);
            cards.push(near ? towers + id : id, shape, a, order.indexOf(id));
            ranks.push(wide.indexOf(id));
            axes.push(rx, rz, tower.w, tower.h);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCard', new THREE.Float32BufferAttribute(cards, 4));
    geometry.setAttribute('aWide', new THREE.Float32BufferAttribute(ranks, 1));
    geometry.setAttribute('aAxis', new THREE.Float32BufferAttribute(axes, 4));
    geometry.setIndex(index);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NimbusCumulus';
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    material.fog = false;

    const card = attribute('aCard', 'vec4');
    const axis = attribute('aAxis', 'vec4');
    const st = attribute('uv', 'vec2');
    material.positionNode = Fn(() => {
        const row = u.towers.element(int(card.x.add(0.5))).toVar();
        const across = st.x.sub(0.5).mul(row.z).mul(axis.z).add(row.x);
        const up = st.y.sub(0.083).mul(axis.w).mul(row.y);
        return positionGeometry.add(vec3(axis.x.mul(across), up, axis.y.mul(across)));
    })();
    material.colorNode = Fn(() => {
        const id = floor(card.x.add(0.5)).toVar();
        const row = u.towers.element(int(id)).toVar();
        const shape = floor(card.y.add(0.5)).toVar();
        const bearing = card.z.toVar();
        const rank = mix(card.w, attribute('aWide', 'float'), u.optics.z);
        const height = st.y.toVar();
        const skirt = float(1).sub(smoothstep(0.09, 0.42, height)).toVar();
        const t = u.cloudTime;
        const local = vec2(bearing.lessThan(0).select(st.x.oneMinus(), st.x), height).toVar();
        const flow = local.mul(vec2(0.78, 0.6)).add(vec2(id.mul(0.217), t.mul(-0.0026)));
        const wind = texture(u.fields.noise, flow).toVar();
        const grain = texture(u.fields.noise, local.mul(vec2(1.43, 2.15))
            .add(vec2(t.mul(-0.003), id.add(t.mul(-0.005))))).toVar();
        const warp = wind.rg.sub(0.5).mul(vec2(0.056, 0.045))
            .add(grain.ba.sub(0.5).mul(0.014)).mul(skirt.mul(2.4).add(1));
        const cell = vec2(shape.mod(3), floor(shape.div(3)));
        const coord = clamp(local.add(warp), 0.008, 0.992).add(cell).div(vec2(3, 2));
        const scatter = texture(u.fields.atlas, coord).toVar();
        const erode = grain.b.sub(0.5).mul(0.23).add(wind.a.sub(0.5).mul(0.13));
        const cover = clamp(scatter.a.add(erode.mul(scatter.a).mul(scatter.a.oneMinus()).mul(4)), 0, 1).toVar();
        const fray = smoothstep(0.01, 0.23, height).mul(smoothstep(0.04, 0.28, height.add(wind.b.sub(0.5).mul(0.23))));
        const alpha = cover.mul(fray).mul(float(1).sub(skirt.mul(grain.g).mul(0.7)))
            .mul(smoothstep(0.0, 0.045, min(st.x, st.x.oneMinus())))
            .mul(smoothstep(0.18, 0.8, row.w.add(wind.r.sub(0.5).mul(0.92))))
            .mul(row.w)
            .toVar();
        const rel = positionWorld.sub(cameraPosition).toVar();
        const dist = length(rel.xz).toVar();
        const lit = mix(scatter.r, scatter.g, smoothstep(0.05, 0.38, u.sunEl)).toVar();
        const sky = scatter.b.toVar();
        const diff = lit.mul(lit).toVar();
        const thin = cover.oneMinus().mul(cover).mul(4).toVar();
        const silver = diff.mul(0.94).add(lit.mul(0.32)).add(thin.mul(0.4)).toVar();
        const high = smoothstep(0.18, 0.74, height).toVar();
        const night = u.twilight.z;
        const reach = smoothstep(-0.048, 0.037, u.sunEl.add(positionWorld.y.mul(0.00018))).toVar();
        const key = mix(u.mood.sunLight, rgb(0xff6926, 2.4), u.twilight.x).mul(reach).toVar();
        const fill = mix(u.mood.shadeLow, u.mood.shadeHigh, sky.mul(0.68).add(high.mul(0.32)))
            .mul(sky.mul(0.86).add(0.56));
        const col = fill.add(key.mul(silver).mul(abs(bearing).mul(0.58).add(0.88))).toVar();
        col.addAssign(u.mood.glowCore.mul(lit.mul(0.19).add(sky.mul(sky).mul(0.14))).mul(reach));
        col.addAssign(rgb(0x779fff, 0.56).mul(silver.add(sky.mul(0.29))).mul(night));
        const rim = thin.mul(0.45).add(diff.mul(1.4)).add(sky.mul(0.11));
        col.addAssign(rgb(0xffb330, 3.1).mul(rim).mul(u.twilight.x).mul(high.mul(0.67).add(0.33)));
        const lining = thin.mul(lit.add(0.17)).mul(high.mul(0.7).add(0.3));
        col.addAssign(rgb(0xfff6d9, 0.69).mul(lining).mul(u.day));
        col.addAssign(rgb(0xffb135, 4.5).mul(lining.add(diff)).mul(u.twilight.x).mul(u.twilight.w));
        if (fine) {
            const lace = texture(u.fields.noise, local.mul(5.3).add(vec2(id, t.mul(-0.006)))).a;
            col.mulAssign(lace.sub(0.5).mul(0.14).add(1));
        }

        // Light front, ascending band, lantern and heat lightning are scattered
        // through the same volume. Empty spaces between lobes stay transparent.
        const wave = ringLight(u, dist, 2.5, 0.45, 0.35);
        col.addAssign(mix(u.mood.sunLight, rgb(0xff9450, 1.9), wave.heat).mul(wave.sum)
            .mul(lit.mul(0.7).add(0.12)).mul(u.lampInfo.z));
        const climbAt = height.add(sky.mul(0.044)).sub(u.climb.x);
        const climbBand = exp(climbAt.mul(climbAt).mul(-116));
        col.addAssign(u.mood.glowCore.mul(climbBand.mul(2.5).add(smoothstep(0, 0.2, climbAt.negate()).mul(0.23)))
            .mul(rim.add(sky).add(0.34)).mul(u.climb.y));
        const lantern = clamp(u.lanterns.sub(rank), 0, 1);
        const ld = local.sub(vec2(0.52, 0.43)).mul(vec2(5.2, 4.1));
        const center = exp(dot(ld, ld).mul(-0.88)).mul(sky.mul(0.36).add(0.8));
        const glow = mix(rgb(0xff5020, 3.2), rgb(0xffcc48, 4.9), center);
        col.addAssign(glow.mul(center).mul(lantern).mul(u.lampInfo.z).mul(sky.add(0.54)));
        const ed = st.sub(vec2(u.ember.z.add(0.5), u.ember.w)).mul(4.2);
        const ember = abs(bearing.sub(u.ember.x)).lessThan(0.01).select(u.ember.y, float(0));
        col.addAssign(rgb(0xffdec2, 2.6).mul(exp(dot(ed, ed).negate())).mul(ember).mul(sky.add(0.6)));
        col.addAssign(rgb(0xff7438, 1.85).mul(rim).mul(high).mul(u.blaze.y));
        col.addAssign(rgb(0xffb758, 1.6).mul(rim.add(0.16)).mul(high).mul(u.blaze.w));
        col.mulAssign(u.seaGlow.mul(0.12).add(1));
        const air = nvApplyHaze(u, col, rel, float(SEA_HAZE * 0.79), u.sunPulse);
        return vec4(air, alpha);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NimbusCumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return mesh;
}
