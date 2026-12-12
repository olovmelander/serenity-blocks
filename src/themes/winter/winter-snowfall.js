/**
 * Winter — snow in the air.
 *
 *  - Snowfall: flakes in a box of air round the viewer, each falling at its own pace, swaying,
 *    carried on the wind and wrapped so the same flake comes round again. Its whole path is
 *    closed form in the world clock, the wind's run and the gusts, so nothing is simulated.
 *    Far flakes are points; near ones are six-armed; the nearest pass the lens as soft discs.
 *    They are lit as snow in the air is: brightest toward the moon.
 *  - Diamond dust: ice crystals that fire when the light finds them. It thickens as the fires
 *    rise, and takes their colour.
 */

import {
    Fn,
    abs,
    atan,
    attribute,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    fract,
    min,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    sin,
    smoothstep,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    EYE, mulberry32, wClip, wFxMaterial, wGust, wPart, wPow4, wQuadGeometry, wSq,
} from './winter-tsl.js';

/** The box of air the snowfall lives in (metres), and where its middle is from the eye. */
export const SNOW_BOX = Object.freeze([48, 26, 46]);
export const SNOW_CENTRE = Object.freeze([0, 8.5, -16]);

/**
 * @param {object} u
 * @param {number} count
 */
export function createSnowfall(u, count) {
    const aSeed = new Float32Array(count * 4);
    const rand = mulberry32(0x5f0a);
    for (let i = 0; i < count * 4; i++) aSeed[i] = rand();
    const geometry = wQuadGeometry(count, { aSeed: [aSeed, 4] });
    const seed = attribute('aSeed', 'vec4');
    const material = wFxMaterial('WinterSnowfall');

    const box = vec3(...SNOW_BOX);
    const heavy = seed.w.mul(seed.w);
    // Big flakes fall slower than they look, small ones dither down.
    const fall = heavy.mul(0.7).add(0.75);
    const carried = vec3(
        u.windRun.x.mul(seed.w.mul(0.35).add(0.85)),
        u.time.mul(fall).negate(),
        u.windRun.y.mul(seed.w.mul(0.35).add(0.85)),
    );
    const local = fract(seed.xyz.add(carried.div(box))).sub(0.5).mul(box).toVar();
    const swing = u.time.mul(seed.x.mul(0.7).add(0.5)).add(seed.y.mul(40.0));
    const flutter = sin(swing.mul(2.36).add(seed.z.mul(18.0)));
    const sway = vec3(
        sin(swing).mul(0.22).add(flutter.mul(0.085)),
        cos(swing.mul(1.7)).mul(0.065),
        cos(swing.mul(0.83)).mul(0.2),
    );
    const rest = vec3(EYE.x + SNOW_CENTRE[0], EYE.y + SNOW_CENTRE[1], EYE.z + SNOW_CENTRE[2]).add(local).add(sway);
    // A gust takes the flakes with it as its front passes.
    const gust = wGust(u, rest);
    const world = rest.add(vec3(gust.x, gust.z.mul(0.25), gust.y).mul(2.6));
    const clip = wClip(world);
    // (How large the flakes are is the weather's.)
    const metres = heavy.mul(0.036).add(0.019).mul(u.weather2.x);
    const rawPx = u.pxScale.mul(metres).div(max(clip.w, 0.3));
    // Never smaller than a pixel (they dim instead), never a blob that fills the lens.
    const px = clamp(rawPx, 1.3, u.viewport.y.mul(0.03));
    const half = u.viewport.mul(0.5);
    // On the wind a flake is a streak along the way it goes (as the eye and a shutter see driven
    // snow); in still air it is itself.
    const going = vec3(u.gale.mul(4.2).add(gust.z.mul(5.0)), fall.negate(), u.gale.mul(1.0));
    const ahead = wClip(world.add(going.mul(0.04)));
    const sc = clip.xy.div(max(clip.w, 0.3));
    const heading = ahead.xy.div(max(ahead.w, 0.3)).sub(sc).mul(half);
    const along = heading.div(max(length(heading), 1e-3));
    const across = vec2(along.y.negate(), along.x);
    const driven = smoothstep(0.24, 0.7, u.gale.add(gust.z.mul(0.8)));
    const stretch = driven.mul(1.8).add(1.0);
    const streaked = along.mul(positionGeometry.y.mul(stretch)).add(across.mul(positionGeometry.x));
    // Tumbling crystals briefly show a thin edge to the lens.
    const facing = mix(0.54, 1.0, abs(flutter));
    const offset = mix(positionGeometry.xy.mul(vec2(1.0, facing)), streaked, driven);
    material.vertexNode = vec4(clip.xy.add(offset.mul(px.mul(2.0)).div(half).mul(clip.w)), clip.z, clip.w);

    const toFlake = normalize(world.sub(cameraPosition));
    const toMoon = max(dot(toFlake, u.moonDir), 0.0);
    const lit = u.shade.mul(1.5).add(u.band.mul(0.55)).add(u.glow.mul(0.22))
        .add(u.moonCol.mul(wPow4(toMoon).mul(1.7).add(0.3)))
        .add(mix(u.fire, u.crown, 0.3).mul(u.power.mul(0.3)));
    // The edge of the box is not a wall: flakes thin out toward it.
    const edge = smoothstep(0.5, 0.4, abs(local.x).div(box.x)).mul(smoothstep(0.5, 0.4, abs(local.z).div(box.z)))
        .mul(smoothstep(0.5, 0.42, abs(local.y).div(box.y)));
    const dim = clamp(rawPx.div(1.3), 0.3, 1.0);
    // How much of the pool is in the air is the weather's too: each flake has its own place in the
    // queue, so the snowfall thickens and thins flake by flake, never all at once.
    const falling = smoothstep(0.0, 0.05, u.weather.x.sub(fract(seed.x.mul(7.31).add(seed.z.mul(3.17)))).add(0.05));
    const vLight = varying(lit.mul(u.breath.mul(0.8).add(0.2)), 'wFlakeLight');
    // (alpha, pixels across, spin)
    const spin = seed.z.mul(6.28).add(u.time.mul(seed.x.sub(0.5)).mul(0.9));
    const vShape = varying(vec3(edge.mul(dim).mul(falling), px, spin), 'wFlakeShape');
    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).mul(2.0);
        const d = length(q);
        const size = vShape.y;
        // Far: a soft point. Mid: a six-armed crystal. Against the lens: a pale disc.
        const point = exp(d.mul(d).mul(-4.3)).mul(0.73);
        const angle = atan(q.y, q.x).add(vShape.z);
        // Fold the plane into one sixth, then cut two barb pairs into the shaft.
        const sector = abs(fract(angle.mul(3 / Math.PI).add(0.5)).sub(0.5)).mul(Math.PI / 3);
        const x = cos(sector).mul(d);
        const y = sin(sector).mul(d);
        const barb = min(abs(x.sub(y).sub(0.32)), abs(x.sub(y).sub(0.56)));
        const branch = smoothstep(0.094, 0.02, barb).mul(smoothstep(0.235, 0.08, y));
        const arms = max(smoothstep(0.073, 0.012, y), branch).mul(smoothstep(0.95, 0.71, d))
            .add(exp(d.mul(d).mul(-8.0)).mul(0.34));
        const disc = smoothstep(1.0, 0.53, d).mul(0.24);
        const crisp = smoothstep(4.0, 9.0, size);
        const blurred = smoothstep(19.0, 32.0, size);
        const shape = mix(mix(point, clamp(arms, 0.0, 1.0), crisp), disc, blurred);
        const a = clamp(shape.mul(vShape.x).mul(0.8), 0.0, 1.0);
        return vec4(vLight.mul(a), a);
    })();
    const part = wPart('WinterSnowfall', geometry, material, 40);
    part.count = count;
    return part;
}

/** The box of air round the viewer the dust lives in (metres). */
const DUST_BOX = [44, 20, 44];

/**
 * @param {object} u
 * @param {number} count
 */
export function createDust(u, count) {
    const aSeed = new Float32Array(count * 4);
    const rand = mulberry32(0xd057);
    for (let i = 0; i < count * 4; i++) aSeed[i] = rand();
    const geometry = wQuadGeometry(count, { aSeed: [aSeed, 4] });
    const seed = attribute('aSeed', 'vec4');
    const material = wFxMaterial('WinterDust');
    const drift = vec3(
        u.windRun.x.mul(0.5),
        u.time.mul(-0.16).add(sin(u.time.mul(0.4).add(seed.w.mul(20.0))).mul(0.3)),
        u.windRun.y.mul(0.5),
    );
    const box = vec3(...DUST_BOX);
    const local = fract(seed.xyz.add(drift.div(box))).sub(0.5).mul(box);
    const world = vec3(EYE.x, EYE.y + 5.5, EYE.z - 14.0).add(local);
    const clip = wClip(world);
    const half = u.viewport.mul(0.5);
    const px = clamp(u.pxScale.mul(0.014).div(max(clip.w, 0.5)), 1.0, u.viewport.y.mul(0.004));
    material.vertexNode = vec4(clip.xy.add(positionGeometry.xy.mul(px.mul(2.0)).div(half).mul(clip.w)), clip.z, clip.w);
    // A crystal fires when it turns a face to the light: briefly, and not all at once.
    const fire = sin(u.time.mul(seed.w.mul(3.0).add(1.5)).add(seed.x.mul(60.0))).mul(0.5).add(0.5);
    const flash = fire.mul(fire).mul(fire).mul(fire);
    const reach = smoothstep(0.5, 0.36, length(local.div(box)));
    const toMoon = max(dot(normalize(world.sub(cameraPosition)), u.moonDir), 0.0);
    const light = u.moonCol.mul(wSq(toMoon).mul(1.6).add(0.5))
        .add(mix(u.fire, u.crown, seed.y).mul(u.power.mul(1.6).add(u.surge.mul(1.4))
            .add(u.heat.y.mul(1.2))
            .add(u.heat.z.mul(1.6))));
    // More of it hangs in the air as the fires rise, and as play runs hot.
    // (In the ice haze the air is full of it whatever play does.)
    const present = smoothstep(0.0, 0.06, u.power.mul(0.75).add(0.3).add(u.surge.mul(0.4)).add(u.heat.x.mul(0.3))
        .add(u.weather.w.mul(0.6))
        .sub(seed.z));
    const vLight = varying(light.mul(flash.mul(reach).mul(present)).mul(u.breath), 'wDust');
    material.colorNode = Fn(() => {
        const q = uv().sub(0.5).mul(2.0);
        const d = length(q);
        const facets = exp(min(abs(q.x), abs(q.y)).mul(-11.0)).mul(0.42);
        return vec4(vLight.mul(exp(d.mul(d).mul(-7.0)).add(facets)).mul(smoothstep(1.0, 0.6, d)), 0.0);
    })();
    const part = wPart('WinterDust', geometry, material, 42);
    part.count = count;
    return part;
}
