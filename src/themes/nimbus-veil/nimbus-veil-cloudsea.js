/**
 * The sea is a volume, drawn over a flat proxy at the mean deck height. Use
 * that plane only to locate events and the horizon. Accumulate optical depth
 * front to back through moving billows. No normals, temporal history or jitter.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, abs, atan, cameraPosition, clamp, dot, exp, float, floor, fract, int, length, log,
    max, min, mix, normalize, sin, positionWorld, smoothstep, sqrt, texture, texture3D,
    uniformArray, vec2, vec3,
} from 'three/tsl';
import {
    RIG, TOWERS, nvApplyHaze, nvHash21, nvSpectrum, rgb,
} from './nimbus-veil-tsl.js';

/** Ripples on the deck that can spread at once (a lock a ripple). */
export const RIPPLE_SLOTS = 4;

/**
 * A chain's stepping stones: bars of light on the deck along the sun's bearing, one more for
 * each clear, each nearer the lens than the last (their distances from the rest camera). The
 * distances are chosen so the stones stand at even steps down the SCREEN (2.2 degrees apart,
 * from 3.6 degrees under the horizon): a stair of light from the sun to the eye. The sun's bearing
 * is where the layout parks the sun, so the stair always lies in the open stage.
 */
export const ROAD_STONES = Object.freeze([381, 236, 171, 133, 109, 92, 80, 70]);
/**
 * A stone's half-size at distance D, across the bearing and along it: the same size on screen
 * near or far (a fixed angle across; along, a fixed angle as the grazing eye sees the deck).
 */
export const stoneSize = (distance) => ({ across: distance * 0.096, along: distance * distance * 0.00042 });

/** Gaussian haze rate along the sea (1 / distance). */
export const SEA_HAZE = 1 / 1500;

export const SEA_FIELD = Object.freeze({
    top: 12, bottom: -7, period: 160, weather: 480, detail: 64,
});

export function ringLight(u, dist, wide = 1, knee = 0.8, room = 0.6) {
    const sum = float(0.0).toVar();
    const hot = float(0.0).toVar();
    const fringe = float(0.0).toVar();
    If(u.activity.x.greaterThan(0), () => {
        u.rings.forEach((P) => {
            const d = dist.sub(P.x).mul(P.y).div(wide).toVar();
            const r = exp(d.mul(d).mul(0.5).negate()).mul(P.z).toVar();
            const core = r.mul(exp(d.mul(d).mul(0.5).negate()));
            sum.addAssign(core);
            hot.addAssign(core.mul(P.w));
            fringe.addAssign(abs(d).mul(r));
        });
    });
    const heat = clamp(hot.div(max(sum, 1e-4)), 0.0, 1.0);
    // Bands that overlap add up to a soft limit: one wave reads as it always has, a procession
    // never floods the deck or a tower with light (linear to `knee`, then easing to knee + room).
    const over = max(sum.sub(knee), 0.0);
    const light = min(sum, knee).add(over.div(over.div(room).add(1.0)));
    return { sum: light, heat, fringe };
}

/**
 * Map the segment inside the slab to the density grid. Increase the scale
 * of distant banks continuously so the ray crosses a bounded number of
 * cells, even far out at the horizon. Depth within the bank drives shear.
 */
function volume(u, view, dist, steps) {
    const {
        top, bottom, period, weather,
    } = SEA_FIELD;
    const advance = view.xz.div(max(view.y.negate(), 0.008)).toVar();
    const lengthK = float(1).div(max(view.y.negate(), 0.14)).toVar();
    const depth = float(top - bottom);
    const scale = depth.div(steps).mul(lengthK).mul(0.27).toVar();
    const high = smoothstep(0.047, 0.36, u.sunEl).toVar();
    const flow = vec2(u.cloudTime.mul(0.43), u.seaScroll.negate()).toVar();
    const air = float(1).toVar();
    const light = vec3(0).toVar();
    const center = vec2(0).toVar();
    const t = u.cloudTime;
    Loop(steps, ({ i }) => {
        const f = float(i).add(0.5).div(steps).toVar();
        const y = float(top).sub(depth.mul(f)).toVar();
        const range = cameraPosition.y.sub(y);
        const point = advance.mul(range).toVar();
        const xy = point.div(float(1).add(length(point).mul(0.0058))).add(cameraPosition.xz).toVar();
        const wind = texture(u.fields.noise, xy.add(flow).div(weather)
            .add(vec2(t.mul(-0.0016), t.mul(0.0007)))).level(1.7).toVar();
        const q = xy.add(flow).add(wind.rg.sub(0.5).mul(8)).div(period);
        const h = y.div(u.air.w.mul(21.5)).add(0.317).add(wind.b.sub(0.5).mul(0.28));
        const cell = texture3D(u.fields.sea, vec3(q, clamp(h, 0.02, 0.98))).level(0).toVar();
        const opacity = exp(cell.r.mul(scale).negate()).oneMinus().mul(air).toVar();
        const sun = mix(cell.g, cell.b, high);
        const sky = cell.a;
        light.addAssign(vec3(sun, sky, f.oneMinus()).mul(opacity));
        center.addAssign(xy.mul(opacity));
        air.subAssign(opacity);
    });
    // At a break in the deck the ray reaches the lower stratus layer.
    light.addAssign(vec3(0.18, 0.7, 0.13).mul(air));
    center.divAssign(max(air.oneMinus(), 0.01));
    const far = smoothstep(128, 540, dist);
    const exposure = mix(light.x, float(0.46), far.mul(0.82));
    return {
        exposure, sky: light.y, altitude: light.z, center,
    };
}

/**
 * The upper banks of the deck grow out of the continuous vapor. Distance
 * doubles every few rows. Only the neighbours of the ray can contribute,
 * their feet dissolving completely before a row leaves the window. Their
 * light is combined here so waves, shadows and mist reach them all together.
 */
function banks(u, view, t, fine) {
    const bearing = atan(view.x, view.z.negate()).toVar();
    const depth = view.y.negate().div(max(length(view.xz), 0.01));
    const angle = vec2(bearing, depth.mul(2.4)).toVar();
    const eddy = texture(u.fields.noise, angle.mul(0.47).sub(t.mul(0.0012))).toVar();
    const puff = texture(u.fields.noise, angle.mul(1.47).add(vec2(t.mul(-0.003), t.mul(-0.002)))).toVar();
    const warp = eddy.rg.sub(0.5).mul(vec2(0.065, 0.37)).add(puff.ba.sub(0.5).mul(vec2(0.018, 0.13)));
    const lane = log(depth.mul(18).add(1)).mul(4.6).add(warp.y)
        .sub(t.mul(0.047))
        .toVar();
    const first = floor(lane).toVar();
    const result = vec3(0).toVar();
    const low = smoothstep(0, 0.035, depth).toVar();
    const mip = clamp(log(u.invTanHalfV.mul(1.75).div(depth.add(0.065))).mul(0.79), 1.65, 3.6).toVar();
    Loop(fine ? 6 : 3, ({ i }) => {
        const j = float(i);
        const row = first.add(fine ? floor(j.mul(0.5)) : j).toVar();
        const layer = fine ? j.mod(2) : float(0);
        const seed = row.add(layer.mul(317)).mod(997).toVar();
        const offset = nvHash21(vec2(seed, 514)).toVar();
        const span = offset.mul(1.59).add(1.24);
        const x = bearing.add(warp.x).mul(span).sub(t.mul(0.0085))
            .add(offset.mul(47))
            .add(128)
            .toVar();
        const coin = nvHash21(vec2(floor(x).mod(1187), seed)).toVar();
        const phase = sin(t.mul(0.038).add(coin.mul(27)));
        const y = row.sub(lane).mul(0.35).add(0.29).add(layer.mul(0.064))
            .add(phase.mul(0.053))
            .add(puff.g.sub(0.5).mul(0.05))
            .toVar();
        const shape = floor(coin.mul(6)).toVar();
        const sx = fract(x);
        // A billow keeps its handedness even as its centre crosses the sun.
        const flip = sin(floor(x).sub(128).sub(offset.mul(47)).mul(1.47)).lessThan(0);
        const pos = vec2(flip.select(sx.oneMinus(), sx), clamp(y, 0.01, 0.98));
        const cell = vec2(shape.mod(3), floor(shape.div(3)));
        const coeff = texture(u.fields.atlas, pos.add(cell).div(vec2(3, 2))).level(mip).toVar();
        const cover = smoothstep(0.1, 0.36, y).mul(smoothstep(0, 0.12, min(sx, sx.oneMinus())))
            .mul(smoothstep(0.81, 0.91, y).oneMinus()).mul(coeff.a)
            .mul(low);
        const exposure = mix(coeff.r, coeff.g, u.twilight.y.mul(0.55).add(0.35));
        const weight = cover.mul(phase.mul(0.125).add(0.61));
        const light = exposure.mul(0.51).add(coeff.b.mul(0.31)).add(0.078);
        result.assign(mix(result, vec3(light, coeff.b.mul(0.8).add(0.15), 1), weight));
    });
    return result;
}

export function createCloudSea(u, {
    steps, fine, shade, towers,
}) {
    const geometry = new THREE.PlaneGeometry(7400, 7400);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NimbusCloudSea';
    material.fog = false;

    const locations = uniformArray(TOWERS.slice(0, towers).map((t) => new THREE.Vector4(t.x, t.z, t.w, t.h)), 'vec4');
    material.colorNode = Fn(() => {
        const p = positionWorld;
        const rel = p.sub(cameraPosition).toVar();
        const dist = length(rel.xz).toVar();
        const V = normalize(rel).toVar();
        const {
            exposure, sky, altitude, center,
        } = volume(u, V, dist, steps);
        const q = center.add(vec2(u.cloudTime.mul(0.43), u.seaScroll.negate())).toVar();
        const veil = texture(u.fields.noise, q.div(SEA_FIELD.period)).toVar();
        const detail = fine ? texture(u.fields.noise, q.div(SEA_FIELD.detail).add(u.cloudTime.mul(0.0018))).a : veil.g;
        const grain = detail.sub(0.5).mul(0.13).add(veil.a.sub(0.5).mul(0.15))
            .mul(float(1).sub(smoothstep(85, 390, dist)))
            .toVar();
        const bank = banks(u, V, u.cloudTime, fine).toVar();
        const open = bank.z.oneMinus();
        const tops = sky.mul(open).add(bank.y).toVar();
        const crown = clamp(altitude.mul(0.35).add(tops.mul(0.76)).add(grain), 0, 1).toVar();
        const towerLit = float(1).toVar();
        // Centre, height and width follow the growing group. The penumbra
        // opens with distance from its base, breaking up in the moving vapor.
        Loop(towers, ({ i }) => {
            const base = locations.element(i).toVar();
            const row = u.towers.element(i).toVar();
            const along = p.z.sub(base.y).toVar();
            const height = along.mul(max(u.sunTan, 0)).add(altitude.mul(16)).toVar();
            const top = base.w.mul(row.y).mul(0.84).toVar();
            const width = base.z.mul(row.z).mul(float(0.33).sub(clamp(height.div(top), 0, 1).mul(0.19)));
            const pen = max(along, 0).mul(0.072).add(19);
            const ox = abs(p.x.sub(base.x).sub(row.x).add(veil.r.sub(0.5).mul(28)));
            const edge = smoothstep(pen.negate(), pen, width.sub(ox));
            const depth = smoothstep(-16, 44, along).mul(smoothstep(-32, 24, top.sub(height)));
            towerLit.mulAssign(float(1).sub(edge.mul(depth).mul(row.w).mul(0.85)));
        });
        if (shade) {
            const cover = texture(u.fields.noise, p.xz.div(740).add(u.ceilFlow.mul(0.35))).r;
            towerLit.mulAssign(float(1).sub(smoothstep(0.43, 0.78, cover).mul(u.air2.x).mul(0.58)));
        }
        const toward = max(dot(V, u.sunDir), 0).toVar();
        const lobe = exp(toward.sub(1).mul(14)).toVar();
        const shadow = clamp(exposure.mul(open).add(bank.x).add(grain.mul(0.28)), 0, 1).toVar();
        const gloam = u.day.oneMinus().toVar();
        const ember = u.twilight.x;
        const noon = u.twilight.y;
        const moon = u.twilight.z;
        const fill = mix(u.mood.skyLow, u.mood.skyHigh, tops).mul(tops.mul(0.88).add(0.78))
            .mul(towerLit.mul(0.42).add(0.58)).toVar();
        const lit = shadow.mul(towerLit).mul(u.day).toVar();
        const sun = mix(u.mood.sunLight, rgb(0xff8234, 2.45), ember);
        const light = lit.mul(shadow.mul(0.65).add(0.44)).mul(noon.mul(0.21).add(0.62))
            .add(crown.mul(towerLit).mul(u.day).mul(0.12));
        const col = fill.add(sun.mul(light)).toVar();
        col.addAssign(u.mood.glowCore.mul(lobe.mul(0.83).add(0.14)).mul(lit)
            .mul(u.sunPulse.mul(0.5).add(0.75)));
        col.addAssign(rgb(0x688aff, 0.54).mul(moon).mul(shadow.mul(0.45).add(crown.mul(0.38))));
        const fire = crown.mul(shadow).mul(towerLit.mul(0.7).add(0.3));
        col.addAssign(rgb(0xff9229, 3.8).mul(fire).mul(lobe.add(0.47)).mul(ember));
        col.addAssign(rgb(0xff983d, 1.4).mul(lobe).mul(crown).mul(u.blaze.z));
        col.addAssign(mix(u.mood.glowCore, rgb(0xff943d), ember).mul(lobe)
            .mul(shadow.mul(0.56).add(0.24)).mul(u.day.add(ember.mul(0.38))));
        // Skimming sunlight catches exposed rims, leaving the clefts cool.
        const edge = smoothstep(0.21, 0.68, fire).mul(ember).mul(u.twilight.w.mul(1.4).add(0.54));
        col.addAssign(rgb(0xffbb39, 2.8).mul(edge).mul(lobe.add(0.55)));
        // A front crests on the puffs and disappears into the valleys. The
        // small-scale distortion follows the same wind as the density field.
        const relief = tops.sub(0.47).mul(0.112).add(veil.g.sub(0.5).mul(0.076)).toVar();
        const crest = smoothstep(0.21, 0.81, crown.add(veil.a.sub(0.5).mul(0.41))).toVar();
        const waveDist = dist.mul(altitude.sub(0.5).mul(0.14).add(relief).add(1)).toVar();
        const ring = ringLight(u, waveDist, 1, 0.7, 0.4);
        // (u.lampInfo.z: event light is as bright as the hour lets it be; the night's is dimmer.)
        const ringCol = mix(rgb(0xffe6a1, 2.4), rgb(0xff653b, 2.6), ring.heat).mul(u.lampInfo.z);
        // The shade at a band's shoulders (on the sunlit deck a band is no brighter than the deck).
        col.mulAssign(float(1.0).sub(min(ring.fringe, 1.0).mul(0.36).mul(u.day.mul(0.6).add(0.4))));
        // A hot band leaves the shadows darker: it reads as a line of fire on the crowns.
        // The waves are light of their own: they cross a deck in shade as brightly as a lit one.
        const waveLit = mix(shadow.mul(towerLit), float(1.0), gloam);
        col.addAssign(ringCol.mul(ring.sum.mul(crest.mul(1.06).add(0.42))
            .mul(mix(float(0.6).sub(ring.heat.mul(0.35)), float(1.0), waveLit))));

        // ── A perfect clear's wave carries the spectrum: red on its leading edge, violet behind ──
        const { glory } = u;
        const across = waveDist.sub(glory.x).mul(glory.y).toVar();
        col.addAssign(nvSpectrum(clamp(float(0.5).sub(across.mul(0.36)), 0.0, 1.0)).mul(0.46).add(rgb(0xffaf5e, 0.51))
            .mul(exp(across.mul(across).negate()).mul(glory.z).mul(mix(float(0.55), float(1.0), crown)).mul(1.35))
            .mul(u.lampInfo.z));

        // ── A chain's stepping stones (u.road: x how many are lit, y on/off): a stair of bars
        // of light down the sun's bearing, the newest the nearest. Each has a core of light and
        // a rim of shade, as the waves have, so it reads on the sunlit deck too. ──
        If(u.road.y.greaterThan(0.003), () => {
            const aside = p.x.sub(RIG.x).toVar();
            const depth = float(RIG.z).sub(p.z).toVar();
            const stones = float(0.0).toVar();
            const rims = float(0.0).toVar();
            ROAD_STONES.forEach((distance, k) => {
                const size = stoneSize(distance);
                const ex = aside.div(size.across).add(veil.r.sub(0.5)).add(k % 2 ? 0.32 : -0.32);
                const ez = depth.sub(distance).div(size.along);
                const d2 = ex.mul(ex).add(ez.mul(ez)).toVar();
                const wide = exp(d2.mul(-0.5)).mul(clamp(u.road.x.sub(k), 0.0, 1.0)).toVar();
                stones.addAssign(wide.mul(exp(d2.mul(-0.5))));
                rims.addAssign(sqrt(d2).mul(wide));
            });
            col.mulAssign(float(1.0).sub(min(rims, 1.0).mul(0.7).mul(u.day.mul(0.6).add(0.4))));
            col.addAssign(u.lampTint.mul(min(stones, 1.4).mul(mix(float(0.65), float(1.0), crown)).mul(3.8))
                .mul(u.lampInfo.z));
        });

        // ── A lock's ripple: a ring of light spreading on the deck beside the board ──
        const ripple = float(0.0).toVar();
        const trough = float(0.0).toVar();
        If(u.activity.z.greaterThan(0), () => {
            Loop({
                start: int(0), end: int(RIPPLE_SLOTS), type: 'int', condition: '<',
            }, ({ i }) => {
                const slot = u.ripples.element(i);
                const from = length(vec2(p.x, p.z).sub(slot.xy)).toVar();
                const off = from.sub(slot.z).add(relief.mul(slot.z).mul(1.63));
                const wide = slot.z.mul(0.16).add(1.5);
                // The crest, a soft light inside it that it leaves behind, and the trough that
                // runs ahead of it: on a deck this bright a ripple reads by its shade as much.
                ripple.addAssign(exp(off.mul(off).div(wide.mul(wide)).negate())
                    .add(float(1.0).sub(smoothstep(0.0, slot.z, from)).mul(0.2)).mul(slot.w));
                const ahead = off.sub(wide.mul(1.9));
                trough.addAssign(exp(ahead.mul(ahead).div(wide.mul(wide)).negate()).mul(slot.w));
            });
        });
        col.mulAssign(float(1.0).sub(min(trough, 1.0).mul(0.43)));
        col.addAssign(u.lampTint.mul(min(ripple, 1.6).mul(crest.mul(1.1).add(0.32)).mul(2.6))
            .mul(u.lampInfo.z));

        col.mulAssign(u.seaGlow.mul(0.14).add(1));
        return nvApplyHaze(u, col, rel, float(SEA_HAZE), u.sunPulse);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NimbusCloudSea';
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return mesh;
}
