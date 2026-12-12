/**
 * Nebula Flow — the stars drawn as sprites over the nursery.
 *
 *   field    the cavity's own stars: a few bright ones with a space telescope's diffraction
 *            spikes (three long lines at 60° and a short horizontal one), many faint points.
 *            Stars that stand behind a pillar are hidden (worked out on the CPU from the dust's
 *            shape whenever the stage is laid out); a few stand in front of everything.
 *   births   the board's stars: every lock kindles a star in a pillar: the piece's own shape,
 *            solid, in its colour, drawing together into one star. Held in the dust it is a
 *            reddened ember with short spikes; a clear sets it free and it burns as a full star.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    clamp,
    cos,
    dot,
    exp,
    float,
    int,
    length,
    max,
    min,
    mix,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

import {
    BIRTH_CELL,
    BIRTH_ROWS,
    BIRTH_SLOTS,
    CONSTELLATION_HOLD,
    CONSTELLATION_MERGE,
    CONSTELLATION_TIGHT,
    KIND_GREAT,
    KIND_AMBIENT,
    dustDistance,
    mulberry32,
} from './nebula-flow-core.js';
import {
    nfBirthLight, nfClip, nfLightMaterial, nfPart, nfQuadGeometry,
} from './nebula-flow-tsl.js';

/**
 * A space telescope's point-spread pattern at q (units of the sprite's half-size): a core, a
 * halo, three long spikes at 90°, 30° and 150°, and a short, faint horizontal one. The halo is
 * tight (with the bloom on top, a broad one made every middling star a soft blob).
 */
export function spikes(q, sharp) {
    const r2 = dot(q, q);
    const core = exp(r2.mul(sharp).negate());
    const halo = exp(r2.mul(-29.0)).mul(0.07).add(float(0.088).div(r2.mul(223.0).add(1.0)));
    let rays = float(0);
    const lines = [[0, 1, 1.0], [0.866, 0.5, 0.85], [-0.866, 0.5, 0.85], [1, 0, 0.32]];
    lines.forEach(([dx, dy, w]) => {
        const along = abs(dot(q, vec2(dx, dy)));
        const perp = abs(dot(q, vec2(-dy, dx)));
        const len = dx === 1 ? 0.45 : 1.0;
        const fade = pow(clamp(float(1).sub(along.div(len)), 0, 1), 1.91);
        const thin = exp(perp.mul(perp).mul(13300.0).negate()).mul(0.8)
            .add(exp(perp.mul(perp).mul(1200.0).negate()).mul(0.2));
        rays = rays.add(thin.mul(fade).mul(w).mul(float(0.35).div(along.mul(14.0).add(1.0)).add(0.65)));
    });
    return { core, halo, rays };
}

/** Screen corner for a sprite at a nursery-space centre with a half-size. */
const toClip = (u, centre, half) => nfClip(u, centre.add(positionGeometry.xy.mul(half)));

// A pair of bright associations above the shoulders. Keep their centres off the
// solo well. Each one resolves into blue and warm companions in the same draw.
const ASSOCIATIONS = [
    [-0.76, 0.48, 1, 0.83],
    [0.589, 0.726, 0.93, 0.04],
    [0.877, 0.17, 0.8, 0.78],
];

function placeAssociation(star, look, i) {
    const group = Math.floor(i / 10);
    if (group >= ASSOCIATIONS.length) return;
    const [x, y, power, hue] = ASSOCIATIONS[group];
    const k = i % 10;
    const offset = i * 4;
    const phase = i * 2.4 + group;
    const distance = k === 0 ? 0 : 0.042 + k * 0.021 * star[offset + 3];
    star[offset] = x + Math.sin(phase) * distance * 0.62;
    star[offset + 1] = y + Math.cos(phase) * distance;
    const companion = k === 1 ? 0.64 : 0.26 + 0.27 * look[offset + 2];
    star[offset + 2] = k === 0 ? power : companion;
    if (!k) look[offset + 2] = hue;
}

/**
 * The field stars. `count` per tier; laid out once from the seed (x as a share of the aspect so a
 * resize keeps them), hidden behind the pillars by `cover()` whenever the stage changes.
 */
export function createFieldStars(u, { count = 120, seed = 0x51a2 } = {}) {
    const rand = mulberry32(seed);
    const star = new Float32Array(count * 4);
    const look = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
        const m = (rand() ** 4.5) * 0.84;
        star[i * 4] = rand() * 2 - 1;
        star[i * 4 + 1] = rand() * 2 - 1;
        star[i * 4 + 2] = m;
        star[i * 4 + 3] = rand();
        // (cover, in front of the dust, tint mix, twinkle rate)
        look[i * 4] = 1;
        look[i * 4 + 1] = rand() < 0.08 ? 1 : 0;
        look[i * 4 + 2] = rand();
        look[i * 4 + 3] = 0.4 + rand() * 1.4;
        placeAssociation(star, look, i);
    }
    const geometry = nfQuadGeometry(count, {
        aStar: { array: star, size: 4 },
        aLook: { array: look, size: 4 },
    });
    const lookAttr = geometry.getAttribute('aLook');
    lookAttr.setUsage(THREE.DynamicDrawUsage);

    const material = nfLightMaterial();
    const aStar = attribute('aStar', 'vec4');
    const aLook = attribute('aLook', 'vec4');
    const mag = aStar.z;
    // Half-size at 1080p ranges from six pixels to a bright association at 139.
    const span = smoothstep(0.5, 1.4, u.aspect).mul(0.36).add(0.64);
    const halfSize = max(u.design.mul(mix(6.0, 139.0, mag.mul(mag))).mul(span), u.texel.mul(2.5));
    // behind the dust, between the far stars' parallax and the gas's (the nursery pass reads the
    // dust at screen + cam, so a layer at depth k shows at its place − k·cam)
    const origin = vec2(aStar.x.mul(u.aspect), aStar.y);
    // Each star briefly grows a comet tail when the level wave reaches it.
    const ray = origin.sub(u.wipe.xy);
    const swept = smoothstep(0.38, 0.02, abs(length(ray).sub(u.wipe.z)));
    const half = halfSize.add(swept.mul(0.12));
    const centre = origin.sub(u.cam.mul(aLook.y.mul(0.3).add(0.3)));
    material.vertexNode = toClip(u, centre, half.mul(aLook.x.greaterThan(0.01).select(1, 0)));
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = Fn(() => {
        const q = positionGeometry.xy.mul(half.div(halfSize)).toVar();
        const { core, halo, rays } = spikes(q, float(mix(420.0, 680.0, mag)));
        const tint = mix(mix(vec3(1.0, 0.56, 0.24), vec3(0.25, 0.58, 1.0), aLook.z), u.starTint, 0.19);
        const twinkle = sin(u.time.mul(aLook.w).add(aStar.w.mul(40.0))).mul(0.12).add(0.94);
        const power = mix(0.6, 9.0, mag.mul(mag)).mul(aLook.x).mul(twinkle);
        // Chromatic fringes along the rays, strongest far from the white core.
        const rad = length(q);
        const bands = cos(rad.mul(65.0).add(vec3(0, 2.1, 4.2))).mul(0.24).add(0.95);
        const flare = sin(u.time.mul(0.51).add(aStar.w.mul(15))).mul(0.18).add(0.92);
        const white = bands.mul(rays).mul(smoothstep(0.5, 0.9, mag)).mul(flare)
            .add(core.mul(1.6))
            .add(halo);
        const rgb = tint.mul(white).add(vec3(core.mul(0.8))).mul(power).mul(float(1).sub(u.hush.mul(0.6)));
        const dir = ray.div(max(length(ray), 0.001));
        const at = positionGeometry.xy.mul(half);
        const across = dot(at, vec2(dir.y, dir.x.negate()));
        const fall = dot(at, dir);
        const tail = exp(clamp(fall.mul(26), -30, 0)).mul(smoothstep(0.006, -0.003, fall))
            .mul(exp(across.mul(across).mul(-66000))).mul(smoothstep(0.94, 0.52, length(positionGeometry.xy)));
        const comet = mix(tint, u.veil, 0.62).mul(tail.mul(2.4).add(white)).mul(swept)
            .mul(u.motion)
            .mul(aLook.x)
            .mul(0.55);
        return vec4(rgb.add(comet), 0);
    })();
    const part = nfPart('stars', geometry, material, 10);

    /** Hide the stars that stand behind the dust of this stage (no relief: a soft edge). */
    part.cover = (pillars, aspect) => {
        const arr = lookAttr.array;
        for (let i = 0; i < count; i += 1) {
            const front = arr[i * 4 + 1] > 0.5;
            const d = dustDistance(pillars, star[i * 4] * aspect, star[i * 4 + 1]);
            arr[i * 4] = front ? 1 : Math.min(1, Math.max(0, (d + 0.01) / 0.08));
        }
        lookAttr.needsUpdate = true;
    };
    part.count = count;
    return part;
}

/**
 * The board's stars: one sprite per birth slot. At ignition the piece stands in the dust as one
 * solid shape of light in its own shape and colour (one body, one outline round the whole piece, no
 * seams between its cells); it draws together into one star, which wears the cluster's spikes.
 * Held in the dust it is a reddened ember with short spikes; a clear sets it free and it burns as
 * a full star.
 */
export function createBirths(u) {
    const slot = new Float32Array(BIRTH_SLOTS);
    for (let i = 0; i < BIRTH_SLOTS; i += 1) slot[i] = i;
    const geometry = nfQuadGeometry(BIRTH_SLOTS, { aSlot: { array: slot, size: 1 } });
    const material = nfLightMaterial();
    const base = int(attribute('aSlot', 'float').add(0.5)).mul(BIRTH_ROWS);
    const A = u.births.element(base);
    const C = u.births.element(base.add(1));
    const E = u.births.element(base.add(2));
    const age = u.time.sub(A.z);
    const live = A.w.greaterThan(0.001).and(age.greaterThan(0));
    const light = nfBirthLight(age, E.y, C.w).mul(A.w);
    const freed = E.y.greaterThanEqual(0).and(age.greaterThan(E.y));
    const great = C.w.greaterThan(KIND_GREAT - 0.5).and(C.w.lessThan(KIND_GREAT + 0.5));
    // the constellation draws together into one star
    const shrink = mix(1.0, CONSTELLATION_TIGHT, smoothstep(CONSTELLATION_HOLD, CONSTELLATION_MERGE, age));
    const spread = float(BIRTH_CELL).mul(E.z).mul(shrink);
    // a freed or great star wears long spikes; one still in the dust only short ones
    // ignition: the new star flares with long spikes for a moment
    const ambient = C.w.greaterThan(KIND_AMBIENT - 0.5);
    const flare = exp(max(age, 0).mul(-2.2)).mul(0.18);
    // the great star's spikes settle from the frame's width to a bright star's over a few seconds
    const greatReach = exp(max(age, 0).mul(-0.2)).mul(2.07).add(1.24);
    const peak = mix(0.068, 0.121, freed.select(1, 0)).mul(great.select(greatReach, 1.0)).add(flare)
        .mul(min(float(1.6), pow(light.add(0.05), 0.5)));
    const reach = ambient.select(0.173, peak).mul(E.z);
    const half = max(reach, spread.mul(2.4)).mul(live.select(1, 0));
    // in the dust's frame: the nursery pass shows the dust at its place − cam
    material.vertexNode = toClip(u, A.xy.sub(u.cam), max(half, float(0)));
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = Fn(() => {
        const q = positionGeometry.xy.toVar();
        const h = max(half, 1e-4);
        // the cells, in cells about the piece's centre (y up)
        const c0 = u.births.element(base.add(3));
        const c1 = u.births.element(base.add(4));
        const cellR = spread.div(h);
        const at = [c0.xy, c0.zw, c1.xy, c1.zw];
        // The piece as ONE solid shape: the union of one box over every pair of joined cells (two
        // cells side by side make one 2×1 box), so every seam between two cells lies inside a box
        // and the union has no inside edges: one body, one outline round the whole piece.
        const qc = q.div(max(cellR, 1e-4)).toVar();
        const round = 0.16;
        const d = float(1e3).toVar();
        for (let i = 0; i < 4; i += 1) {
            for (let j = i + 1; j < 4; j += 1) {
                const gap = length(at[i].sub(at[j]));
                const joined = gap.greaterThan(0.5).and(gap.lessThan(1.2));
                const lo = min(at[i], at[j]).sub(0.5);
                const hi = max(at[i], at[j]).add(0.5);
                const k = abs(qc.sub(lo.add(hi).mul(0.5))).sub(hi.sub(lo).mul(0.5)).add(round);
                const box = length(max(k, vec2(0))).add(min(max(k.x, k.y), 0)).sub(round);
                d.assign(min(d, joined.select(box, float(1e3))));
            }
        }
        // in cells from the outline (negative inside): a body of one light, one line round it,
        // a soft glow in the dust about it
        const body = float(1).sub(smoothstep(-0.07, 0.04, d));
        const outline = exp(abs(d).mul(-14.0));
        const aura = exp(max(d, 0).mul(-3.5)).mul(0.09);
        // the piece holds its shape a moment, then draws together into one star
        const shapeFade = float(1).sub(smoothstep(CONSTELLATION_HOLD, CONSTELLATION_MERGE, age));
        const shape = body.mul(0.32).add(outline.mul(0.54)).add(aura).mul(shapeFade);
        const v = q.mul(h.div(max(reach, 1e-4)));
        const { core, halo, rays } = spikes(v, great.select(880.0, ambient.select(398.0, 260.0)));
        const merged = smoothstep(CONSTELLATION_HOLD, CONSTELLATION_MERGE, age);
        const embedded = freed.or(great).select(0, 1);
        // the piece's colour, white-hot where it is brightest; held in the dust it reddens
        const hot = C.rgb.mul(mix(1.0, 0.6, embedded)).add(vec3(1.0, 0.32, 0.16).mul(embedded.mul(0.4)));
        const star = core.mul(0.6).add(halo.mul(0.7)).add(rays.mul(mix(1.0, 0.3, embedded)))
            .mul(merged.mul(0.8).add(0.2));
        // the shape in one colour: white-hot as it lights, then the piece's own
        const shapeRgb = mix(C.rgb, vec3(1), exp(max(age, 0).mul(-5)).mul(0.19)).mul(shape);
        const rgb = mix(hot, vec3(1), clamp(core.mul(merged).mul(0.4), 0, 0.8)).mul(star).add(shapeRgb);
        // A red protostar in a glowing equatorial disc, normal to its jet.
        const axis = vec2(cos(E.x), sin(E.x));
        const disc = vec2(dot(v, axis), dot(v, vec2(axis.y, axis.x.negate()))).mul(vec2(12, 3.2));
        const red = vec3(1, 0.024, 0.012);
        const pulse = sin(u.time.mul(0.84).add(E.w.mul(56))).mul(0.26).add(1.16);
        const cocoon = red.mul(exp(dot(v, v).mul(-6.5)).mul(0.52).add(halo.mul(13)))
            .add(vec3(1, 0.16, 0.04).mul(exp(dot(disc, disc).negate())).mul(1.37))
            .add(vec3(1, 0.48, 0.19).mul(core.mul(7).add(rays.mul(0.67)))).mul(pulse);
        return vec4(ambient.select(cocoon, rgb).mul(light).mul(u.iris), 0);
    })();
    return nfPart('births', geometry, material, 12);
}
