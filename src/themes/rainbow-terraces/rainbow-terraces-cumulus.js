/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * The tower, cloud ocean and mist share one instanced draw. Transport
 * through a cell is integrated offline and relit in scene-linear space.
 */
import * as THREE from 'three/webgpu';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';
import {
    Fn, If, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, float, floor,
    fract, length, max, min, mix, normalize, positionGeometry, sin, smoothstep, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { DEG, mulberry32 } from './rainbow-terraces-core.js';
import { project, unproject } from './rainbow-terraces-frame.js';
import { CELL_SIZE, SCATTERING } from './rainbow-terraces-scattering.js';
import {
    airColour, bowStrokes, casterShadow, cloudLight, cloudShadeAt, createSpriteTexture, optics, tollLight, tollRings,
} from './rainbow-terraces-tsl.js';

const STRIDE = 12;

/** Frame anchors for the tower and the veils between isles. */
export function cumulusPlan(frame, showerBearing) {
    const smile = frame.plan === 'smile';
    const out = [];
    // A veil lying level from frame x0 to x1 (at the horizon's height), `dist` metres out, its
    // middle `elevDeg` under the horizon. (Laid before the tower, whose early returns keep them.)
    const veil = (x0, x1, elevDeg, dist, H, seed) => {
        if (!frame.cam || x1 - x0 < 0.08) return;
        const a = unproject(x0, frame.horizon, frame.cam, [0, 0, -1]);
        const b = unproject(x1, frame.horizon, frame.cam, [0, 0, -1]);
        const b0 = Math.atan2(a[0], -a[2]);
        const b1 = Math.atan2(b[0], -b[2]);
        const mid = (b0 + b1) / 2;
        out.push({
            x: Math.sin(mid) * dist,
            y: Math.tan(elevDeg * DEG) * dist,
            z: -Math.cos(mid) * dist,
            W: 2 * dist * Math.tan(Math.abs(b1 - b0) / 2),
            D: dist * 0.18,
            H,
            kind: 3,
            seed,
        });
    };
    if (!smile && frame.cam) {
        const free = frame.free || { left: 0.35, right: 0.75 };
        veil(-0.06, Math.min(0.36, free.left - 0.03), -0.75, 2300, 105, 23);
        veil(Math.max(0.62, free.right + 0.03), 1.08, -0.9, 2900, 120, 37);
    }
    const atBearing = (bearing, dist, elevDeg, W, D, H, kind, seed) => {
        const y = Math.tan(elevDeg * DEG) * dist;
        out.push({
            x: Math.sin(bearing) * dist, y, z: -Math.cos(bearing) * dist, W, D, H, kind, seed,
        });
    };
    // Keep the dense part of the crown clear of the card. Rain hangs below
    // it and the translucent shoulders carry the bow across the rest.
    if (!smile) {
        const dist = 20000;
        const W = 4000;
        let bearing = showerBearing - 0.035;
        if (frame.cam && frame.free) {
            const card = unproject(frame.free.left, frame.horizon, frame.cam, [0, 0, -1]);
            bearing = Math.min(bearing, Math.atan2(card[0], -card[2]) - Math.atan(W / 2 / dist) - 5 * DEG);
        }
        atBearing(bearing, dist, 3.3, W, 3200, 5800, 0, 11);
        return out;
    }
    // A smile frame shows only a strip of sky over the horizon: a tower whose crown would stand
    // above the frame's top edge is only a slab of its dark foot hanging from the edge. It stands
    // lower and smaller there, its crown inside the frame, or (no room for one) not at all.
    const dist = 17000;
    const base = 1.2;
    const y = Math.tan(base * DEG) * dist;
    const dir = [Math.sin(showerBearing), 0, -Math.cos(showerBearing)];
    let H = 3000;
    if (frame.cam) {
        // The highest elevation a crown may reach on that bearing: a little inside the top edge.
        const p = project(dir, frame.cam);
        const room = unproject(p.x, 0.035, frame.cam, [0, 0, -1]);
        const top = Math.tan(Math.asin(Math.max(-1, Math.min(1, room[1])))) * dist;
        H = Math.min(H, top - y);
    }
    if (H < 900) return out;
    atBearing(showerBearing, dist, base, Math.min(3400, H * 1.2), 2000, H, 0, 11);
    return out;
}

/**
 * Linear transport coefficients of four different cloud cells. They share a
 * single mipmapped texture, with a transparent gutter round every cell. Each
 * instance can turn with the light without needing a new bake or frame history.
 */
let atlas;

export function scatteringAtlas() {
    if (atlas) return atlas;
    const encoded = atob(SCATTERING);
    const packed = new Uint8Array(encoded.length);
    for (let i = 0; i < packed.length; i++) packed[i] = encoded.charCodeAt(i);
    const bytes = unzlibSync(packed);
    const n = CELL_SIZE;
    const row = n * 4;
    atlas = new Uint8Array(4 * n * row);
    for (let k = 0; k < 4; k++) {
        for (let y = 0; y < n; y++) {
            const start = (k * n + y) * row;
            for (let i = start + 4; i < start + row; i++) bytes[i] += bytes[i - 4];
            const offset = (Math.floor(k / 2) * n * 2 + y * 2 + (k % 2)) * row;
            atlas.set(bytes.subarray(start, start + row), offset);
        }
    }
    return atlas;
}

// One draw, sorted once, including the shelves that break the cloud sea's surface.
// The camera only breathes. The centres of a lane drift across its bearing, never
// through the next lane. Radii are in metres, with a separate horizontal stretch.
const TOWER = 0;
const SEA = 1;
const BANK = 2;
const VEIL = 3;
const MIST = 4;

function layClouds(frame, showerBearing, capacity, placement) {
    const puffs = [];
    const rand = mulberry32(10391);
    const add = (kind, bearing, dist, y, r, stretch, life, base, height, opacity) => {
        puffs.push({
            kind,
            x: Math.sin(bearing) * dist,
            z: -Math.cos(bearing) * dist,
            y,
            r,
            stretch,
            life,
            base,
            height,
            opacity,
            seed: rand() * 48,
        });
    };
    const plan = cumulusPlan(frame, showerBearing);
    const tower = plan.find((q) => q.kind === TOWER);
    if (tower) {
        const {
            x, y, z, H, W,
        } = tower;
        const b = Math.atan2(x, -z);
        const d = Math.hypot(x, z);
        // Uneven towers on a shared skirt. The sun breaks through the gap
        // between the updraught above the bell and the rain-bearing shoulder.
        const n = Math.round(capacity * 0.19);
        for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n;
            const column = i % 4;
            const peak = [1.08, 0.78, 0.62, 0.31][column];
            const h = (0.03 + t * 0.94) * peak;
            const u = [-0.12, -0.5, 0.44, 0.83][column] * (1.25 - h * 0.47)
                + (rand() - 0.5) * (0.48 - t * 0.26) + h * 0.16;
            const depth = d + (rand() - 0.5) * tower.D + (column === 3 ? 1500 : 0);
            const radius = (0.31 - h * 0.115) * H * (0.79 + rand() * 0.48);
            add(
                TOWER,
                b + u * (W / d),
                depth,
                y + H * h,
                radius,
                0.91 + rand() * 0.45,
                h,
                y - 0.24 * H,
                H,
                0.7 + rand() * 0.28,
            );
        }
    }
    for (const q of plan) {
        if (q.kind !== VEIL) continue;
        const b = Math.atan2(q.x, -q.z);
        const d = Math.hypot(q.x, q.z);
        const n = Math.round(capacity * 0.06);
        for (let i = 0; i < n; i++) {
            const f = (i + rand()) / n - 0.5;
            const h = (rand() - 0.64) * 1.3;
            add(
                VEIL,
                b + f * (q.W / d),
                d + (rand() - 0.5) * q.D,
                q.y + q.H * h,
                q.H * (0.36 + rand() * 0.63),
                2.2 + rand() * 2.9,
                rand(),
                q.y - 2 * q.H,
                q.H,
                (0.19 + rand() * 0.33) * (1 - 2.1 * f * f),
            );
        }
    }
    const half = Math.atan(frame.cam.tanX) + 0.14;
    const { yaw } = frame.cam;
    // A chain of banks on the horizon. Lower and further under the gate
    // and through the centre. Atmospheric haze separates them.
    const banks = Math.round(capacity * 0.12);
    for (let i = 0; i < banks; i++) {
        const a = yaw + half * ((i + rand()) * (2 / banks) - 1);
        const d = 15500 + rand() * 17400;
        const hill = 0.55 + 0.45 * Math.sin(a * 21 - 0.2);
        const radius = (0.021 + 0.044 * hill) * d * (0.55 + rand() * 0.65);
        add(
            BANK,
            a,
            d,
            radius * (rand() * 0.68 - 0.36),
            radius,
            1.45 + rand(),
            hill,
            -d * 0.1,
            radius,
            0.6 + 0.38 * rand(),
        );
    }
    // A long, gradually thinning wisp crossing the gap beyond the gate.
    // A second seam higher up drifts through it, breaking the outline.
    if (frame.plan !== 'smile') {
        const count = Math.round(capacity * 0.064);
        for (let i = 0; i < count; i++) {
            const f = (i + rand()) / count;
            const b = yaw + half * (0.32 + f * 0.74);
            const d = 21000 + rand() * 11000;
            const lift = 0.165 + 0.12 * f + 0.028 * Math.sin(f * 9.1) + rand() * 0.043;
            const r = d * (0.016 + rand() * 0.034);
            add(
                BANK,
                b,
                d,
                d * lift,
                r,
                2.5 + rand() * 2.7,
                f,
                0,
                r,
                (0.16 + rand() * 0.38) * (1 - 0.52 * Math.sin(Math.PI * f)),
            );
        }
    }
    // A few very thin streamers in front of the roots, the lower terraces
    // and the falling water. Keep their centres relative to the solved isles.
    if (placement) {
        for (const entry of [placement.spring, placement.twin]) {
            if (!entry) continue;
            const d = Math.hypot(entry.pos[0], entry.pos[2]);
            const b = entry.bearing;
            for (let i = 0; i < 7; i++) {
                const f = i / 7;
                const y = entry.pos[1] - (0.06 + f * 0.31) * d;
                add(
                    MIST,
                    b + (rand() - 0.5) * 0.4,
                    d * 0.62,
                    y * 0.62,
                    d * (0.014 + rand() * 0.031),
                    2.4 + rand() * 2.3,
                    f,
                    y - d,
                    d,
                    0.025 + f * 0.22,
                );
            }
        }
    }
    // Looking down on the sea exposes nearer water on narrow layouts.
    // Logarithmic depth spacing keeps the angular size of the gaps even.
    const near = frame.plan === 'smile' ? 510 : 2060;
    const n = capacity - puffs.length;
    const lanes = frame.plan === 'smile' ? 9 : 6;
    const densityScale = Math.min(1.55, Math.sqrt(142 / n));
    for (let i = 0; i < n; i++) {
        const lane = i % lanes;
        const across = (Math.floor(i / lanes) + 0.16 + rand() * 0.68) / Math.ceil((n - lane) / lanes);
        const a = yaw + (2 * across - 1) * half;
        const t = (lane + rand() * 0.66) / lanes;
        const d = near * (17000 / near) ** t;
        const swell = 0.5 + 0.5 * Math.sin(a * 10 + Math.sin(2.7 * lane) * 4.1 + lane);
        const radius = Math.min(470, (d + 800) * (0.035 + rand() * 0.039)) * (0.8 + swell * 0.47) * densityScale;
        const y = -995 + radius * (swell * 0.55 + rand() * 0.47 - 0.27);
        const spread = 1.32 + rand() * 1.2 + Math.max(0, densityScale - 1.27);
        add(SEA, a, d, y, radius, spread, swell, -1800, radius, 0.69 + 0.28 * rand());
    }
    puffs.sort((a, b) => Math.hypot(b.x, b.y, b.z) - Math.hypot(a.x, a.y, a.z));
    return puffs;
}

export function createCumulus({ tier, U, tex }) {
    const capacity = tier.cumulusPuffs;
    const field = createSpriteTexture(scatteringAtlas(), CELL_SIZE * 2, 'rainbow-terraces-transport');
    const base = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.getAttribute('position'));
    const data = new Float32Array(capacity * STRIDE);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
    geometry.setAttribute('iPuff', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('iTone', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    geometry.setAttribute('iCloud', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
    geometry.instanceCount = 0;
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, depthTest: true, fog: false, premultipliedAlpha: true,
    });
    material.name = 'rainbow-terraces-cumulus';
    const puff = attribute('iPuff', 'vec4'); // centre, radius
    const tone = attribute('iTone', 'vec4'); // height in tower, seed, opacity, atlas cell
    const cloud = attribute('iCloud', 'vec4'); // base, height, kind, stretch
    const local = varying(vec2(0), 'vCuLocal');
    const world = varying(vec3(0), 'vCuWorld');
    const life = varying(vec4(0), 'vCuLife');
    const weights = varying(vec4(0), 'vCuWeights');
    const vStrokes = varying(vec4(0), 'vCuStrokes');
    const vThread = varying(vec3(0), 'vCuThread');
    const vThread2 = varying(vec3(0), 'vCuThread2');
    material.vertexNode = Fn(() => {
        const tower = float(cloud.z.equal(TOWER));
        const sea = float(cloud.z.equal(SEA));
        const bank = float(cloud.z.equal(BANK));
        const mist = float(cloud.z.equal(MIST));
        const thin = float(cloud.z.greaterThanEqual(VEIL));
        weights.assign(vec4(tower, sea, bank, thin));
        const t = U.mistClock;
        const turn = t.mul(fract(tone.y).mul(0.048).add(0.063)).add(tone.y);
        const wave = sin(t.mul(0.061).sub(tone.x.mul(4.0)).add(puff.x.mul(0.0007)));
        const boil = sin(turn).mul(0.54).add(wave.mul(0.46));
        const build = sin(t.mul(0.037).add(0.71)).mul(0.14).add(0.91)
            .add(U.rainfall.mul(0.12))
            .add(boil.mul(0.09));
        const heave = build.sub(1).mul(cloud.y).mul(tone.x).mul(tower);
        const lift = heave.add(boil.mul(puff.w).mul(sea.mul(0.42).add(bank.mul(0.4)).add(thin.mul(0.86)).add(0.11)))
            .add(U.veilAmt.sub(1).mul(puff.w).mul(0.6).mul(thin));
        const sway = sin(t.mul(0.023).add(tone.y)).mul(thin.mul(2.4).add(bank.mul(0.94)).add(0.32))
            .add(wave.mul(0.13)).mul(puff.w);
        const across = normalize(vec2(puff.z.negate(), puff.x));
        const centre = puff.xyz.add(vec3(across.x.mul(sway), lift, across.y.mul(sway))).toVar();
        const radius = puff.w.mul(boil.mul(0.15).add(1)).mul(U.seaSwell.sub(1).mul(sea).add(1));
        const view = cameraViewMatrix.mul(vec4(centre, 1));
        const g = positionGeometry.xy;
        local.assign(g);
        const span = g.mul(vec2(cloud.w, 1)).mul(radius);
        const P = centre.add(cameraViewMatrix.transpose().mul(vec4(span, 0, 0)).xyz).toVar();
        world.assign(P);
        const visible = smoothstep(-1.12, -0.02, boil.add(tower.mul(0.11)).add(sea.mul(0.36)));
        const thick = mix(float(1), U.veilAmt.mul(0.77).add(0.24), thin);
        const cloudShade = cloudShadeAt(centre.xz, U, tex).mul(sea).mul(0.55);
        life.assign(vec4(min(1, visible.mul(thick).mul(tone.z)), cloudShade, boil, mist));
        const thread = vec3(0).toVar();
        const thread2 = vec3(0).toVar();
        vStrokes.assign(bowStrokes(normalize(P.sub(cameraPosition)), U, thread, thread2));
        vThread.assign(thread);
        vThread2.assign(thread2);
        // Draw the sea cells at their near skin along the same ray. Their
        // centres would slice the lower billows against the opaque relief.
        const skin = float(1).sub(sea.mul(0.26));
        return cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(span, 0)).mul(skin), 1.0));
    })();
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = Fn(() => {
        const { light } = U;
        const tower = weights.x;
        const sea = weights.y;
        const bank = weights.z;
        const thin = weights.w;
        const rel = world.sub(cameraPosition);
        const dist = length(rel).toVar();
        const V = rel.div(dist).toVar();
        // Wind pulls the vapour upwards through each cell. The independent
        // flow fields move through the shape, not across the whole screen.
        const clock = U.mistClock;
        const at = local.mul(0.148).add(tone.y).sub(vec2(clock.mul(0.0015), clock.mul(0.0026)));
        const flow = texture(tex.noise, at).toVar();
        const eddy = texture(tex.noise, at.mul(2.17).add(vec2(clock.mul(0.005), 0.47))).toVar();
        const offset = flow.rb.sub(0.5).mul(0.31).add(eddy.ga.sub(0.5).mul(0.096));
        const flip = fract(tone.y).lessThan(0.5).select(float(-1), float(1));
        const p = local.add(offset.mul(thin.mul(0.8).add(1))).mul(vec2(flip, 1));
        const tile = floor(tone.w.add(0.5));
        const origin = vec2(tile.mod(2), floor(tile.mul(0.5)));
        const cell = texture(field, p.mul(0.5).add(0.5).clamp(0.011, 0.989).add(origin)
            .mul(0.5)).toVar();
        const edge = float(1).sub(smoothstep(0.81, 0.995, max(abs(local.x), abs(local.y))));
        const density = cell.w.mul(edge).toVar();
        const veil = smoothstep(0.16, 0.67, flow.g.add(eddy.b.sub(0.5).mul(0.4)));
        const merge = mix(float(1), smoothstep(-1290, -922, world.y), sea);
        const alpha = density.mul(life.x).mul(mix(float(1), veil, thin)).mul(merge).toVar();
        const col = vec3(0).toVar();
        If(alpha.greaterThan(0.001), () => {
            const rise = world.y.sub(cloud.x).div(cloud.y).sub(0.24);
            const sun = mix(cell.r, cell.g, clamp(U.shadeKey.x.mul(1.05).sub(0.16).mul(flip).add(0.5), 0.08, 0.92));
            const depth = mix(float(1), smoothstep(-0.27, 0.73, rise), tower);
            // A corner sample can miss an entire island shadow. Evaluate
            // the two near islands only on the visible skin of the sea.
            const shade = life.y.toVar();
            If(sea.greaterThan(0.5), () => {
                shade.assign(min(0.8, shade.add(casterShadow(world, U, 2).mul(U.shadowDepth))));
            });
            const storm = U.rainfall.mul(tower).mul(float(1).sub(smoothstep(0.06, 0.67, rise)));
            const diffuse = sun.mul(0.78).add(cell.b.mul(0.3)).add(life.z.mul(0.025));
            const facing = smoothstep(0.22, 0.96, diffuse).mul(depth.mul(0.76).add(0.24))
                .mul(float(1).sub(shade)).toVar();
            const floorLight = mix(light.mistShade, light.cloudShade, cell.b.mul(0.65));
            const body = mix(floorLight, light.shower, storm.mul(0.85));
            const dark = float(1).sub(facing).mul(0.73).add(float(1).sub(depth).mul(0.27));
            const lit = cloudLight(
                U,
                facing.mul(float(1).sub(storm.mul(0.65))),
                float(0),
                dark,
                { shade: body, gain: U.cloudGain.mul(1.05) },
            );
            // Grazing light within the optically thin skin, strongest on
            // upward-facing wisps. It fades with extinction at either end.
            const rim = float(1).sub(density).mul(cell.b.mul(0.72).add(sun.mul(0.52)));
            const bounce = cell.b.mul(cell.b).mul(0.04).add(rim.mul(0.46)).mul(float(1).sub(storm.mul(0.62)));
            const silver = light.cloudLit.mul(bounce).mul(U.keyGain);
            const haze = bank.mul(0.51).add(sea.mul(smoothstep(2800, 15500, dist)).mul(0.63))
                .add(tower.mul(0.06)).add(0.025);
            const vapour = lit.add(silver).mul(float(1).sub(shade.mul(0.46))).mul(thin.mul(-0.18).add(1));
            col.assign(mix(vapour, airColour(V, U), haze));
            If(sea.greaterThan(0.5).and(U.toll.y.greaterThan(0)), () => {
                col.addAssign(tollLight(U).mul(tollRings(world, U)));
            });
            // The very near streamers pass in front of the bow. At other
            // depths preserve its spectrum across the changing optical depth.
            const theta = dot(V, U.A);
            If(theta.greaterThan(0.50).and(life.w.lessThan(0.5)), () => {
                const opt = optics(V, U, tex, {
                    rain: U.showerAmt.mul(tower.add(bank.mul(0.35))),
                    deep: true,
                    deepMist: sea,
                    strokes: { masks: vStrokes, thread: vThread, thread2: vThread2 },
                }).toVar();
                col.assign(col.mul(float(1).sub(opt.w)).add(opt.xyz));
            });
        });
        return vec4(col.mul(alpha), alpha);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'rainbow-terraces-cumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 52;
    return {
        mesh,
        capacity,
        place(frame, showerBearing, placement) {
            const puffs = layClouds(frame, showerBearing, capacity, placement);
            const n = Math.min(capacity, puffs.length);
            for (let i = 0; i < n; i++) {
                const q = puffs[i];
                data.set([q.x, q.y, q.z, q.r, q.life, q.seed, q.opacity, Math.floor(q.seed) % 4,
                    q.base, q.height, q.kind, q.stretch], i * STRIDE);
            }
            geometry.instanceCount = n;
            buffer.needsUpdate = true;
            return n;
        },
        dispose() {
            field.dispose();
            base.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
