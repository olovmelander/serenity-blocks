/**
 * Ice Temple — what hangs in the air: snow, diamond dust, and the mist that lies on the ice.
 *
 * All three are closed form: a flake's place is a function of its seed and of three numbers the
 * world integrates (metres fallen, metres drifted, the vortex's turn), so nothing is simulated,
 * `seek(t)` reproduces any frame, and the resonance can slow the snow, hold it still in the air
 * and send it back up without a single flake jumping.
 *
 * The snow is lit, not white: each flake takes the moon only where the colonnade lets it through
 * (so the moon's shafts between the columns are drawn by the snowfall itself), burns when it
 * drifts between the eye and the Great Crystal, and takes the colour of a lock's shell as the
 * shell passes through it.
 */

import {
    Fn,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    cos,
    dot,
    float,
    fract,
    length,
    max,
    mix,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    itClearLight,
    itFogAmount,
    itFxMaterial,
    itHeartLight,
    itLockLight,
    itMoonShadow,
    itPart,
    itQuadGeometry,
    itSaturate,
    itSpectrum,
    mulberry32,
} from './ice-temple-tsl.js';

/** The volume the snow falls through (metres), and where its centre is. */
export const SNOW_BOX = Object.freeze([66, 30, 80]);
export const SNOW_CENTRE = Object.freeze([0, 14, -30]);
/** The height the twist's vortex turns about. */
const SWIRL_AXIS_Y = 9;

const viewProjection = (world) => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1.0));

function seeds(count, seed) {
    const rand = mulberry32(seed);
    const data = new Float32Array(count * 4);
    for (let i = 0; i < data.length; i++) data[i] = rand();
    return data;
}

/** Where a flake is: its seed, wrapped through the box by the world's integrators. */
function flakePosition(u, seed, fallScale, driftScale, wander) {
    const speed = seed.w.mul(0.8).add(0.6);
    const sway = sin(u.time.mul(speed.mul(0.55)).add(seed.x.mul(40.0))).mul(wander);
    // Wind crosses the nave in sheets. Flakes at similar depths lean into a gust together.
    const gust = sin(u.snowDrift.mul(0.19).sub(seed.z.mul(8.0))).mul(u.polarWeather.x);
    const x = fract(seed.x.add(u.snowDrift.mul(speed).mul(driftScale / SNOW_BOX[0])).add(sway)
        .add(gust.mul(0.093 * driftScale)));
    const y = fract(seed.y.sub(u.snowFall.mul(speed).mul(fallScale / SNOW_BOX[1])));
    const z = fract(seed.z.add(sin(u.time.mul(0.31).add(seed.z.mul(31.0))).mul(wander * 0.6)));
    const local = vec3(
        x.sub(0.5).mul(SNOW_BOX[0]).add(SNOW_CENTRE[0]),
        y.mul(SNOW_BOX[1]).add(SNOW_CENTRE[1] - SNOW_BOX[1] / 2),
        z.sub(0.5).mul(SNOW_BOX[2]).add(SNOW_CENTRE[2]),
    );
    // The vortex: the air turns about the nave's axis, the outer flakes lagging.
    const a = u.swirl.mul(seed.w.mul(0.5).add(0.6));
    const c = cos(a);
    const s = sin(a);
    const rx = local.x;
    const ry = local.y.sub(SWIRL_AXIS_Y);
    return vec3(rx.mul(c).sub(ry.mul(s)), rx.mul(s).add(ry.mul(c)).add(SWIRL_AXIS_Y), local.z);
}

/** What lights a point in the air (vertex stage): the moon's shafts, the heart, the pulses. */
function airLight(u, p, { moon: withMoon = true } = {}) {
    const rel = p.sub(cameraPosition);
    const dist = length(rel);
    const Vd = rel.div(max(dist, 1e-3));
    const toHeart = u.heartPos.sub(p);
    const heartDir = toHeart.div(max(length(toHeart), 1.0));
    const through = pow(itSaturate(dot(Vd, heartDir)), 4.0);
    const heart = itHeartLight(u, p).mul(through.mul(3.2).add(0.25));
    const moon = withMoon ? u.moonColor.mul(u.ambient).mul(itMoonShadow(p)).mul(0.85) : vec3(0.0);
    const sky = u.skyHorizon.mul(u.ambient).mul(2.2).add(u.auroraA.mul(u.auroraGain).mul(0.05));
    const clear = itClearLight(u, p.z);
    const pulse = itLockLight(u, p).mul(2.2).add(clear.rgb.mul(1.6));
    const fog = itFogAmount(u, rel, dist);
    return { light: heart.add(moon).add(sky).add(pulse), fog, dist };
}

/**
 * Snow.
 * @param {object} u
 * @param {number} count
 */
export function createSnow(u, count) {
    const geometry = itQuadGeometry(count, { aSeed: [seeds(count, 0x5a0f), 4] });
    const seed = attribute('aSeed', 'vec4');
    const material = itFxMaterial('IceTempleSnow');
    const world = flakePosition(u, seed, 1.0, 1.0, 0.012);
    const clip = viewProjection(world);
    const half = u.viewport.mul(0.5);
    const air = airLight(u, world);
    const pxPerMetre = u.viewport.y.mul(u.projScale).div(max(clip.w, 0.3));
    // Flakes close to the lens are out of focus: bigger and fainter.
    const near = float(1.0).sub(smoothstep(1.5, 7.0, air.dist));
    const blur = near.mul(1.9).add(1.0);
    const sizeM = seed.w.mul(seed.w).mul(0.052).add(0.023).mul(blur);
    const sizePx = max(sizeM.mul(pxPerMetre), 1.6).min(u.viewport.y.mul(0.024));
    // A plate turns over in the draft. Its silhouette narrows as it catches the moon,
    // and dissolves into round bokeh close to the lens.
    const tumble = seed.y.mul(28).add(u.snowFall.mul(seed.w.mul(0.82).add(0.5)));
    const aspect = mix(sin(tumble).abs().mul(0.68).add(0.32), float(1), near);
    const spin = seed.z.mul(17).add(u.snowDrift.mul(seed.x.mul(0.7).add(0.28)));
    const c = cos(spin);
    const s = sin(spin);
    const xx = positionGeometry.x;
    const yy = positionGeometry.y.mul(aspect);
    const corner = vec2(xx.mul(c).sub(yy.mul(s)), xx.mul(s).add(yy.mul(c)));
    material.vertexNode = vec4(clip.xy.add(corner.mul(sizePx.mul(2.0)).div(half).mul(clip.w)), clip.z, clip.w);
    // (Out of focus, a flake's light is spread over a disc many times its area: it is faint,
    // falling faster than the disc grows so a half-blurred flake is no brighter orb.)
    const gain = float(1.0).sub(air.fog).div(blur.mul(blur).mul(blur))
        // A flake smaller than the pixel floor carries less light, not the same light.
        .mul(itSaturate(sizeM.mul(pxPerMetre).div(1.5)));
    const storm = u.polarWeather.x;
    const cohort = fract(seed.z.mul(13).add(seed.w.mul(7)));
    const active = smoothstep(cohort.sub(0.16), cohort.add(0.16), storm.mul(0.51).add(0.55));
    const shine = pow(sin(tumble).mul(0.5).add(0.5), 10).mul(1.8);
    const vLight = varying(air.light.add(u.auroraB.mul(u.ambient).mul(0.11))
        .mul(gain).mul(active).mul(aspect.mul(0.42).add(0.76).add(shine)), 'itSnowLight');
    const vNear = varying(near, 'itSnowNear');
    const vResolved = varying(smoothstep(2.7, 7.0, sizePx), 'itSnowResolved');
    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).mul(2.0).abs()
            .toVar();
        const d = length(q);
        const soft = float(1.0).sub(smoothstep(0.25, 1.0, d));
        const hex = max(q.y, dot(q, vec2(0.866, 0.5)));
        const rim = float(1.0).sub(smoothstep(0.05, 0.23, hex.sub(0.7).abs()));
        const spine = q.x.min(q.x.mul(0.5).sub(q.y.mul(0.866)).abs());
        const branches = float(1).sub(smoothstep(0.03, 0.15, spine));
        const plate = float(1.0).sub(smoothstep(0.72, 0.94, hex)).mul(rim.mul(0.38).add(0.25).add(branches.mul(0.78)));
        const bokeh = float(1.0).sub(smoothstep(0.82, 0.95, d)).mul(smoothstep(0.55, 0.9, d).mul(0.55).add(0.45));
        const shape = mix(mix(soft.mul(soft), plate, vResolved), bokeh, smoothstep(0.2, 0.7, vNear));
        return vec4(vLight.mul(shape).mul(vec3(0.9, 0.96, 1.0)).mul(1.15), 0.0);
    })();
    const part = itPart('IceTempleSnow', geometry, material, 40, false);
    part.count = count;
    return part;
}

/**
 * Diamond dust: ice crystals small enough to hang in the air. Each one is dark until one of its
 * faces turns to the eye; then it flashes, in a colour off the prism.
 * @param {object} u
 * @param {number} count
 */
export function createDust(u, count) {
    const geometry = itQuadGeometry(count, { aSeed: [seeds(count, 0xd057), 4] });
    const seed = attribute('aSeed', 'vec4');
    const material = itFxMaterial('IceTempleDust');
    // Dust barely falls, and wanders more.
    const world = flakePosition(u, seed, 0.12, 0.45, 0.02);
    const clip = viewProjection(world);
    const half = u.viewport.mul(0.5);
    const air = airLight(u, world);
    const turn = sin(u.time.mul(seed.w.mul(3.5).add(1.4)).add(seed.x.mul(97.0))).mul(0.5).add(0.5);
    const flash = pow(turn, 22.0);
    const pxPerMetre = u.viewport.y.mul(u.projScale).div(max(clip.w, 0.3));
    const sizePx = max(float(0.026).mul(pxPerMetre), 1.45).mul(flash.mul(2.8).add(0.6)).min(12);
    const corner = positionGeometry.xy.mul(sizePx.mul(2.0)).div(half).mul(clip.w);
    material.vertexNode = vec4(clip.xy.add(corner), clip.z, clip.w);
    const hue = itSpectrum(seed.y.add(u.time.mul(0.03)));
    const tint = mix(vec3(0.86, 0.95, 1), hue, 0.34);
    const vLight = varying(
        air.light.add(0.02).mul(tint).mul(flash.mul(9.0).add(0.05)).mul(float(1.0).sub(air.fog))
            .mul(u.dustGain)
            .mul(u.polarWeather.y.mul(0.72).add(0.53)),
        'itDustLight',
    );
    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).abs().mul(2.0);
        // A four-point glint.
        const star = max(float(1.0).sub(q.x.mul(6.0).add(q.y)), float(1.0).sub(q.y.mul(6.0).add(q.x)));
        const core = float(1.0).sub(smoothstep(0.0, 0.5, length(q)));
        return vec4(vLight.mul(max(star, 0.0).mul(0.6).add(core.mul(core))), 0.0);
    })();
    const part = itPart('IceTempleDust', geometry, material, 41, false);
    part.count = count;
    return part;
}

/**
 * Mist banks: low, wide sheets of fog drifting over the ice. They are what the moon's shafts
 * and a lock's shell are seen in.
 * @param {object} u
 * @param {number} count
 */
export function createMist(u, count) {
    const data = seeds(count, 0x3157);
    const geometry = itQuadGeometry(count, { aSeed: [data, 4] });
    const seed = attribute('aSeed', 'vec4');
    const material = itFxMaterial('IceTempleMist');
    const span = 84;
    const x = fract(seed.x.add(u.snowDrift.mul(seed.w.mul(0.5).add(0.5)).div(span))).sub(0.5).mul(span);
    const z = seed.z.mul(-74.0).add(1.0);
    const y = seed.y.mul(1.6).add(0.36);
    const centre = vec3(x, y, z);
    // A sheet facing the nave: wide, low, a little taller further off.
    const w = seed.w.mul(9.0).add(11.0);
    const h = seed.y.mul(1.6).add(1.9);
    const world = centre.add(vec3(positionGeometry.x.mul(w), positionGeometry.y.mul(h), 0.0));
    material.positionNode = world;
    const vWorld = varying(world, 'itMistWorld');
    const vSeed = varying(seed, 'itMistSeed');
    // A bank is soft and many metres wide: everything but the moon's shafts is lit per corner.
    const air = airLight(u, world, { moon: false });
    const vLight = varying(air.light.mul(0.5), 'itMistLight');
    const vFade = varying(
        smoothstep(2.0, 9.0, air.dist).mul(float(1.0).sub(smoothstep(60.0, 95.0, air.dist))),
        'itMistFade',
    );
    material.colorNode = Fn(() => {
        const st = uv();
        const offset = st.x.mul(1.3).add(vSeed.x.mul(7.0)).add(u.time.mul(0.008));
        const n = u.noise(vec2(offset, st.y.mul(0.6).add(vSeed.z.mul(3.0))));
        const edge = smoothstep(0.0, 0.3, st.x).mul(float(1.0).sub(smoothstep(0.7, 1.0, st.x)))
            .mul(smoothstep(0.0, 0.35, st.y)).mul(float(1.0).sub(smoothstep(0.45, 1.0, st.y)));
        const body = smoothstep(0.3, 0.8, n.r.mul(0.8).add(n.g.mul(0.4))).mul(edge);
        const light = u.moonColor.mul(u.ambient).mul(itMoonShadow(vWorld)).mul(0.5).add(vLight);
        // Never a wall in front of the lens, never a card in the far haze.
        const a = body.mul(vFade).mul(u.polarWeather.x.mul(0.16).add(u.polarWeather.y.mul(0.065)).add(0.105));
        return vec4(light.mul(a), a.mul(0.35));
    })();
    const part = itPart('IceTempleMist', geometry, material, 20, false);
    part.count = count;
    return part;
}
