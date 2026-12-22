/**
 * Thermal Bloom — the backdrop: the basin's sky and its far rim, painted along every view ray
 * where nothing stands in front of it.
 *
 * The high cloud deck advects across a range with snow in the gullies. A lower
 * plateau and a stand of lodgepoles recede through progressively less air.
 * The sun is behind the viewer for the rainbows. The moon rises opposite it.
 * Below the rims (where the ground does not cover the frame) the pale apron, through its air.
 *
 * One far-plane triangle (vertexNode at z = w), drawn after the solids with the depth test on, so
 * it is shaded only where it shows.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    int,
    length,
    normalize,
    step,
    max,
    min,
    mix,
    positionGeometry,
    screenUV,
    select,
    sin,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    tbAerial,
    tbFarApron,
    tbHash21,
    tbPart,
    tbSky,
    tbViewRay,
} from './thermal-bloom-tsl.js';

/** The far rim's distances (metres): the forest on the apron's edge, the plateau beyond. */
const FOREST_DIST = 3800;

/** A falling star's slot (seconds): about every third slot holds one, by night. */
const METEOR_EVERY = 5.5;
/** The deepest the rim's forested face reaches under the horizon (radians, about half a degree). */
const FOREST_FACE = -0.008;

/**
 * The backdrop's light along a view direction.
 * @param {object} u    the shared uniforms
 * @param {object} dir  unit direction (vec3 node)
 * @param {object} tex  the world's baked textures (the noise atlas)
 * @returns {object} vec3 node (scene-linear HDR)
 */
export function tbBackdrop(u, dir, tex, ghosts = false) {
    const el = dir.y.toVar();
    const az = atan(dir.x, dir.z.negate()).toVar();
    // A radian of the view covers this many pixels: silhouettes anti-alias over one of them.
    const px = max(u.pixelAngle, 1e-5);
    const crestNoise = (scale, row, level) => texture(tex.noise, vec2(az.mul(scale), row)).level(level);
    // The deck is long in the wind direction. Warp the fine fibres with the
    // broader field so the banks pull apart and re-form as the wind shears.
    const sky = tbSky(u, dir).toVar();
    const drift = u.weather.w;
    const cp = vec2(az.mul(0.54).sub(drift.mul(0.0026)), el.mul(2.4).add(az.mul(0.23)));
    const shape = texture(tex.noise, cp).level(1);
    const fibre = texture(tex.noise, cp.mul(vec2(1.7, 3.1)).add(shape.y.mul(0.15))
        .add(vec2(drift.mul(0.003), 0.53))).level(0);
    const field = shape.x.mul(0.66).add(shape.z.mul(0.16)).add(fibre.y.mul(0.18))
        .add(u.weather.x.mul(0.18))
        .toVar();
    const wisp = smoothstep(0.565, 0.715, field).mul(smoothstep(0.024, 0.071, el)).toVar();
    const edge = smoothstep(0.64, 0.79, field);
    const pearl = u.sunColor.mul(vec3(0.77, 0.86, 1.05)).add(u.alpen.mul(1.35)).add(u.twilight.mul(0.5));
    const cloud = mix(pearl, u.haze.mul(0.46).add(u.zenith.mul(0.26)), edge);
    sky.assign(mix(sky, cloud, wisp.mul(0.78)));
    // A small moon emerges in the gap between the rising columns. Keep the
    // limb circular along the sphere, with a much wider ice-blue aureole.
    If(u.stars.greaterThan(0.01), () => {
        const moonDir = normalize(vec3(-0.2, sin(drift.mul(0.014)).mul(0.009).add(0.109), -1.0));
        const d = length(dir.sub(moonDir)).toVar();
        const disc = float(1).sub(smoothstep(float(0.012).sub(px), px.add(0.012), d));
        const maria = texture(tex.noise, dir.xy.mul(8.0)).level(1).y;
        const glow = exp(d.mul(-48)).mul(0.22).add(exp(d.mul(-16)).mul(0.044));
        sky.addAssign(vec3(0.65, 0.84, 1.0).mul(glow.add(disc.mul(maria.add(0.82))))
            .mul(u.stars.mul(u.stars)).mul(wisp.mul(0.82).oneMinus()));
    });
    // ── The night sky (thermal-bloom-hours.js): stars and the galaxy's band, only while the
    // hour shows them and only above the rim (a uniform branch: by day it costs nothing) ──
    If(u.stars.greaterThan(0.003).and(el.greaterThan(0.0)), () => {
        // Two layers on the sky's own grid (azimuth, elevation), cells shifted positive for the
        // hash: many faint stars, a few bright ones that twinkle. A star is about a pixel and a half.
        const starLayer = (cells, keep, gain, seed) => {
            const g = vec2(az.add(4.0), el.add(1.0)).mul(cells);
            const cell = floor(g);
            const h1 = tbHash21(cell.add(vec2(seed, 0.5)));
            const h2 = tbHash21(cell.add(vec2(0.5, seed + 7.0)));
            const h3 = tbHash21(cell.add(vec2(seed + 3.0, seed + 11.0)));
            const at = vec2(h1, h2).mul(0.6).add(0.2);
            const d = length(fract(g).sub(at)).div(cells);
            const r = px.mul(1.35);
            const point = float(1.0).sub(smoothstep(r.mul(0.35), r, d));
            const twinkle = sin(u.time.mul(h3.mul(2.4).add(0.8)).add(h1.mul(40.0))).mul(0.28).add(0.72);
            const mag = smoothstep(keep, 1.0, h3);
            // A star's colour: most blue-white, some warm.
            const tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.8, 0.58), smoothstep(0.7, 1.0, h2));
            return tint.mul(point.mul(mag).mul(mag).mul(twinkle).mul(gain));
        };
        // The galaxy: a band that rises out of the far rim to the left of the card and leans away
        // to the right, cloudy, with dark lanes, densest in stars.
        const bandN = vec3(0.86, -0.42, 0.29);
        const off = dot(dir, bandN);
        const bandNoise = texture(tex.noise, vec2(az.mul(1.9).add(el.mul(2.2)), el.mul(5.0).sub(az.mul(0.6))).mul(0.5))
            .level(0);
        const band = exp(off.mul(off).mul(-34.0)).mul(bandNoise.x.mul(0.9).add(0.35));
        const lanes = smoothstep(0.42, 0.7, bandNoise.z).mul(exp(off.mul(off).mul(-120.0))).mul(0.7);
        const galaxy = vec3(0.32, 0.4, 0.62).mul(band).mul(float(1.0).sub(lanes)).mul(0.05)
            .add(vec3(0.6, 0.42, 0.34).mul(exp(off.mul(off).mul(-160.0)).mul(bandNoise.y).mul(0.022)));
        const dense = band.mul(float(1.0).sub(lanes)).mul(1.6).add(1.0);
        const starLight = starLayer(120.0, 0.72, 0.55, 1.0).mul(dense)
            .add(starLayer(38.0, 0.8, 2.4, 5.0))
            .add(galaxy);
        // A falling star now and then: one slot every METEOR_EVERY seconds, most of them empty; a
        // short bright streak that draws itself down the sky and is gone within a second.
        const slot = floor(u.time.div(METEOR_EVERY));
        const mAge = u.time.sub(slot.mul(METEOR_EVERY));
        const m1 = tbHash21(vec2(slot, 3.7));
        const m2 = tbHash21(vec2(slot, 11.3));
        const m3 = tbHash21(vec2(slot, 23.9));
        const mDir = normalize(vec2(mix(float(-1.0), float(1.0), step(0.5, m3)).mul(m2.mul(0.5).add(0.6)), -0.5));
        const mHead = vec2(m1.sub(0.5).mul(1.3), m2.mul(0.07).add(0.1)).add(mDir.mul(mAge.mul(0.22)));
        const mRel = vec2(az, el).sub(mHead);
        const mAlong = dot(mRel, mDir.negate());
        const mPerp = length(mRel.add(mDir.mul(mAlong)));
        const mLen = float(0.07).mul(smoothstep(0.0, 0.25, mAge));
        const mTail = clamp(float(1.0).sub(mAlong.div(max(mLen, 1e-4))), 0.0, 1.0);
        const meteor = float(1.0).sub(smoothstep(px.mul(0.6), px.mul(2.0), mPerp))
            .mul(step(0.0, mAlong)).mul(mTail.mul(mTail))
            .mul(smoothstep(0.0, 0.12, mAge))
            .mul(float(1.0).sub(smoothstep(0.45, 0.9, mAge)))
            .mul(step(0.6, m3.add(m1).mul(0.5)));
        // The last degrees above the rim are thick air: the stars sink into it; cirrus hides them.
        const clear = smoothstep(0.012, 0.085, el).mul(float(1.0).sub(wisp.mul(0.8)));
        sky.addAssign(starLight.add(vec3(0.9, 0.95, 1.0).mul(meteor.mul(2.6))).mul(u.stars).mul(clear));
    });
    // A broken skyline with two dominant summits, a low saddle in the middle
    // and overlapping spurs. Use the same coordinates on the face so that
    // snow follows the fluting instead of tracing a line along the top.
    const summit = max(
        float(0.089).sub(abs(az.add(0.435)).mul(0.36)),
        float(0.079).sub(abs(az.sub(0.355)).mul(0.32)),
    );
    const ragged = crestNoise(1.7, 0.07, 0).x.sub(0.5).mul(0.042)
        .add(crestNoise(3.1, 0.33, 0).z.sub(0.5).mul(0.012));
    const range = max(summit, crestNoise(0.95, 0.76, 1).y.mul(0.047).add(0.022)).add(ragged).toVar();
    const cover = (height) => clamp(height.sub(el).div(px).add(0.5), 0, 1);
    const inRange = cover(range);
    const ridge = vec2(az.add(el.mul(0.65)).mul(3.8), el.mul(2.4));
    const stone = texture(tex.noise, ridge).level(0);
    const facets = stone.y.mul(0.64).add(stone.w.mul(0.36)).toVar();
    const snow = smoothstep(0.069, 0.082, el.add(u.snow.mul(0.026))
        .add(facets.sub(0.47).mul(0.073)).sub(stone.z.mul(0.007)));
    const sun = smoothstep(0.36, 0.7, facets);
    const rock = u.plateau.mul(vec3(0.54, 0.69, 0.95)).mul(sun.mul(0.55).add(0.54));
    const cap = u.haze.mul(0.61).add(u.sunColor.mul(sun.mul(0.47)));
    const rangeLit = mix(rock, cap, snow).add(u.alpen.mul(sun.mul(0.75).add(snow.mul(0.7))));
    const rangeCol = mix(rangeLit, u.haze, smoothstep(0.023, 0.086, el).mul(-0.46).add(0.64));
    const roll = crestNoise(1.2, 0.63, 1).y;
    const plateau = crestNoise(0.91, 0.31, 1).x.mul(0.048).add(0.007).add(roll.mul(0.013))
        .add(ragged.mul(0.34))
        .add(crestNoise(8.7, 0.63, 0).w.mul(0.0025));
    const inPlateau = cover(plateau);
    const plateauCol = mix(
        u.plateau.mul(facets.mul(0.55).add(0.14)),
        u.haze,
        smoothstep(0.005, 0.042, el).mul(-0.26).add(0.32),
    );

    // Individual tips catch light on one side. Broader stands break up the
    // silhouette and a low bank of drifting mist hides the roots.
    const base = max(u.camPos.y.div(FOREST_DIST).negate(), FOREST_FACE);
    const row = az.add(4).mul(332).add(crestNoise(19, 0.24, 0).y.mul(0.68)).toVar();
    const tips = tbHash21(vec2(floor(row), 6));
    const peak = fract(row).sub(tips.mul(0.35).add(0.325));
    const top = max(float(1).sub(abs(peak).mul(2.4)), 0).mul(tips.mul(0.83).add(0.24));
    const back = abs(fract(row.mul(1.49)).sub(0.5)).mul(-1.1).add(0.48);
    const tops = max(top, back).mul(smoothstep(0.002, 0.004, px).mul(-0.75).add(1));
    const stands = crestNoise(3.4, 0.19, 1).x;
    const forest = roll.mul(0.026).add(stands.mul(0.012)).add(tops.mul(0.009)).sub(0.007);
    const inForest = cover(forest).mul(clamp(el.sub(base).div(px).add(0.5), 0.0, 1.0));
    const crowns = texture(tex.noise, vec2(az.mul(24), el.mul(10).add(0.43))).level(0).z;
    const forestLit = u.rim.mul(crowns.mul(0.75).add(stands).add(0.16))
        .add(u.sunColor.mul(tops.mul(0.044)).mul(smoothstep(0.35, 0.75, crowns))).toVar();
    // First Frost: aspens flame gold in a few groves along the rim (a quarter of it or so), each
    // broken into rounded clumps among the dark pines — never a comb of single crowns.
    const clumps = texture(tex.noise, vec2(az.mul(55.0), el.mul(160.0).add(0.29))).level(0).z;
    // (the clumps fray the grove's edge, so it never ends in a straight vertical cut)
    const grove = smoothstep(0.55, 0.72, crestNoise(2.6, 0.71, 1).y.add(clumps.sub(0.5).mul(0.3)));
    const aspens = grove.mul(smoothstep(0.38, 0.6, clumps)).mul(u.frost).mul(float(1.0).sub(u.snow));
    forestLit.assign(mix(forestLit, mix(vec3(0.5, 0.31, 0.05), vec3(0.52, 0.2, 0.04), stands).mul(u.land), aspens));
    const mist = texture(tex.noise, vec2(az.mul(1.2).sub(drift.mul(0.003)), el.mul(5))).level(1).x;
    const skirt = float(1).sub(smoothstep(0, mist.mul(0.017).add(0.004), el.sub(base)));
    const forestCol = mix(forestLit, u.haze, skirt.mul(0.49).add(mist.mul(0.042)));
    const snowy = mix(forestCol, u.haze, u.snow.mul(crowns).mul(0.39));
    const above = mix(mix(mix(sky, rangeCol, inRange), plateauCol, inPlateau), snowy, inForest);

    // Below: the far apron beyond the basin's mesh, seen through its air, up to the forest's foot,
    // where a ragged strip of rim meadow (the season's: green, straw gold, gold, snow) meets the trees.
    const downY = min(dir.y, -1e-3);
    const dist = max(u.camPos.y, 1.0).div(downY.negate());
    const apron = tbFarApron(u, min(dist, float(FOREST_DIST)), dir).toVar();
    const meadowEdge = base.sub(crestNoise(9.0, 0.53, 1).x.mul(0.006).add(0.002));
    const inMeadow = clamp(el.sub(meadowEdge).div(px).add(0.5), 0.0, 1.0);
    const meadowLit = u.meadow.mul(u.sunColor.mul(0.95).add(mix(u.haze, u.zenith, 0.6).mul(0.3)));
    const meadowTone = mix(float(0.82), float(1.08), crestNoise(31.0, 0.37, 0).y);
    apron.assign(mix(apron, tbAerial(u, meadowLit.mul(meadowTone), float(FOREST_DIST * 0.6), dir), inMeadow.mul(0.85)));
    const below = mix(apron, snowy, inForest);
    const out = select(dir.y.greaterThan(0.0), above, below).toVar();
    if (ghosts) {
        // Far columns the tier keeps no sheets for (§1.7: every tier keeps the whole picture):
        // soft stems widening into billows, pearl on the sun's side, seen through the air.
        const ghost = float(0.0).toVar();
        Loop({
            start: int(0), end: u.ghostCount, type: 'int', condition: '<', name: 'gh',
        }, ({ gh }) => {
            const G = u.ghosts.element(gh);
            const lift = el.sub(G.y).div(max(G.w.sub(G.y), 1e-4));
            const dx = az.sub(G.x).div(max(G.z.mul(lift.mul(1.6).add(0.5)), 1e-4));
            const n = texture(tex.noise, vec2(dx.mul(0.35), lift.mul(2.2).sub(u.time.mul(0.03))).div(4.0)).x;
            const body = exp(dx.mul(dx).negate()).mul(smoothstep(0.0, 0.06, lift))
                .mul(float(1.0).sub(smoothstep(0.5, 1.0, lift)));
            ghost.assign(max(ghost, body.mul(smoothstep(0.28, 0.7, n))));
        });
        const lit = u.sunColor.mul(0.78).add(mix(u.haze, u.zenith, 0.5).mul(0.15));
        out.assign(mix(out, tbAerial(u, lit, float(2500.0), dir), ghost.mul(0.42).mul(u.steam)));
    }
    return out;
}

/**
 * The backdrop part.
 * @param {object} u    the shared uniforms
 * @param {object} tier the quality tier
 * @param {object} tex  the world's baked textures
 */
export function createSky(u, tier, tex) {
    const backdropFn = Fn(() => {
        const d = tbViewRay(u, screenUV).toVar();
        return vec4(max(tbBackdrop(u, d, tex, tier.plumes < 8), vec3(0.0)), 1.0);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: true, depthWrite: false });
    material.name = 'ThermalBloomSky';
    material.fog = false;
    material.depthFunc = THREE.LessEqualDepth;
    // At the far plane: anything solid in front of it keeps its pixels.
    material.vertexNode = vec4(positionGeometry.xy, 1.0, 1.0);
    material.colorNode = backdropFn();
    // Drawn after the solids among the opaque parts, so it is shaded only where it shows.
    return tbPart('ThermalBloomSky', geometry, material, 50);
}
