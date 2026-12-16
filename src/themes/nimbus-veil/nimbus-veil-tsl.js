/**
 * Nimbus Veil — shared TSL building blocks, palette and world constants.
 *
 * World frame: the sun sits at azimuth 0 (straight down −z), low over a sea of clouds; the
 * camera yaws (nimbus-veil-world.js) so the sun lands in the free screen zone beside the board.
 *
 * Colours are sRGB hex converted to linear by THREE.Color; values above 1.0 bloom.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    acos,
    clamp,
    cos,
    dot,
    exp,
    float,
    fract,
    max,
    min,
    mix,
    smoothstep,
    sqrt,
    vec3,
} from 'three/tsl';

// ── World constants ─────────────────────────────────────────────────────────────

/** Rest camera rig: flying low over the cloud sea. The lens is Hor+ (fixed vertical FOV). */
export const RIG = Object.freeze({
    x: 0,
    height: 24,
    z: 20,
    vfov: 56,
    hFovCap: 104,
    /** Where the horizon sits, as a fraction of the screen height from the top. */
    horizonFrac: 0.56,
    near: 0.5,
    far: 9000,
});

/** Sun: angular radius of the bright disc and its elevation above the horizon (radians). */
export const SUN = Object.freeze({
    radius: THREE.MathUtils.degToRad(2.4),
    elevation: THREE.MathUtils.degToRad(9.5),
});

/** Every scroll-dependent texture coordinate advances by whole periods at the wrap. */
export const SEA_SPEED = 1.65;
export const SEA_WRAP = 1920;

/**
 * Cloud groups in polar coordinates from the resting eye. w and h are full
 * extents of the field, including the empty air around the crown. Each has
 * its own wind phase and a different neighbouring updraft.
 */
export const TOWERS = Object.freeze([
    {
        az: 22, d: 596, w: 347, h: 329, shape: 0, phase: 0.6,
    },
    {
        az: 55, d: 482, w: 285, h: 264, shape: 2, phase: 2.3,
    },
    {
        az: -32, d: 467, w: 317, h: 216, shape: 1, phase: 3.9,
    },
    {
        az: -13, d: 856, w: 318, h: 311, shape: 4, phase: 5.3,
    },
    {
        az: 39, d: 385, w: 240, h: 176, shape: 3, phase: 1.8,
    },
    {
        az: 11, d: 1040, w: 415, h: 235, shape: 5, phase: 4.2,
    },
    {
        az: 77, d: 379, w: 195, h: 161, shape: 1, phase: 5.7,
    },
    {
        az: -47, d: 320, w: 208, h: 156, shape: 3, phase: 2.9,
    },
    {
        az: 47, d: 853, w: 370, h: 339, shape: 4, phase: 0.1,
    },
].map((t) => Object.freeze({
    ...t,
    x: RIG.x + Math.sin(THREE.MathUtils.degToRad(t.az)) * t.d,
    z: RIG.z - Math.cos(THREE.MathUtils.degToRad(t.az)) * t.d,
})));

/**
 * The sun's direction and the tangent of its height in the FIRST mood (the golden sunrise), as
 * plain numbers. The live sun rides an arc with the hours (nimbus-veil-moods.js `sun`): the
 * shaders read `u.sunDir` and `u.sunTan`, which the world writes each frame. Its bearing never
 * leaves −z, so the deck's shadows are always found along one axis.
 */
export const SUN_DIR = Object.freeze([0, Math.sin(SUN.elevation), -Math.cos(SUN.elevation)]);
/** tan(sun elevation): how fast a ray toward the sun climbs per unit of horizontal travel. */
export const SUN_TAN = Math.tan(SUN.elevation);

/** A unit direction from a bearing (degrees from the sun's, toward +x) and a height (degrees). */
export function bearingVector(az, el) {
    const a = THREE.MathUtils.degToRad(az);
    const e = THREE.MathUtils.degToRad(el);
    return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** Where the young moon and the evening star stand, and the moon's angular radius (radians). */
export const MOON = Object.freeze({ az: 6.5, el: 16, radius: THREE.MathUtils.degToRad(1.15) });
export const EVENING_STAR = Object.freeze({ az: -5.5, el: 10.5 });

/** A linear-space vec3 constant from an sRGB hex, optionally scaled (HDR). */
export function rgb(hex, scale = 1) {
    const c = new THREE.Color(hex);
    return vec3(c.r * scale, c.g * scale, c.b * scale);
}

// ── Hashes / noise ──────────────────────────────────────────────────────────────

/** vec2 → [0,1) */
export const nvHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'nv_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

// ── Atmosphere: one horizon colour shared by sky, cloud sea and cumulus ───────

/** Sun alignment of a horizontal direction (dz = z of the NORMALISED horizontal direction). */
export const nvSunAlign = (dz) => exp(float(1.0).add(dz).mul(-3.2));

/*
 * The colours of the air are the live mood's (u.mood, nimbus-veil-moods.js), so the helpers below
 * are inline functions that take the world uniforms `u`, not laid-out ones: a laid-out function
 * is emitted once and reused by every later material, and a uniform it closed over would be
 * declared only in the first. Each material calls each of them once.
 */

/** Horizon haze: soft lavender-rose away from the sun, warm gold toward it (in today's mood). */
export const nvHazeColor = (u, sa) => mix(
    mix(u.mood.hazeA, u.mood.hazeT, sa),
    mix(rgb(0xcb4266), rgb(0xff6929, 1.48), sa),
    u.twilight.x.mul(0.87),
);

/**
 * The sun's light in the air along a view direction: a wide warm aureole, a tight core glow and a
 * band along the horizon under the sun. Continuous across the horizon, so the sky above it and the
 * haze over the cloud sea below it carry the same light. `pulse` = the gameplay sun pulse.
 */
export const nvSunGlow = (u, dir, pulse) => {
    const m = u.mood;
    const ang = acos(clamp(dot(dir, u.sunDir), -1.0, 1.0));
    const wide = exp(ang.mul(-3.7)).mul(pulse.mul(0.32).add(0.39));
    const core = exp(ang.mul(-16.0)).mul(pulse.mul(0.85).add(0.79));
    const front = smoothstep(0.0, 0.5, dir.z.negate());
    const band = exp(abs(dir.y).mul(-22.0)).mul(exp(abs(dir.x).mul(-2.2))).mul(front).mul(0.5);
    const tint = mix(m.glowWide, rgb(0xff5d24, 1.7), u.twilight.x);
    return tint.mul(wide).add(m.glowCore.mul(core)).add(m.glowBand.mul(band))
        .mul(float(1).sub(u.twilight.z.mul(0.84)));
};

/** The colour of the air on the horizon along a direction: haze plus the sun's glow. */
export const nvAir = (u, dir, pulse) => {
    const hLen = max(sqrt(dir.x.mul(dir.x).add(dir.z.mul(dir.z))), 1e-4);
    return nvHazeColor(u, nvSunAlign(dir.z.div(hLen))).add(nvSunGlow(u, dir, pulse));
};

/** Sky gradient over elevation e (no sun, no cirrus): haze, peach, lavender, azure (today). */
export const nvSkyGradient = (u, e, sa) => {
    const m = u.mood;
    const s = sqrt(max(e, 0.0));
    const c = nvHazeColor(u, sa).toVar();
    c.assign(mix(c, mix(m.lowA, m.lowT, sa), smoothstep(0.02, 0.2, s)));
    c.assign(mix(c, m.mid, smoothstep(0.16, 0.4, s)));
    c.assign(mix(c, m.upper, smoothstep(0.33, 0.58, s)));
    c.assign(mix(c, m.zenith, smoothstep(0.5, 0.82, s)));
    const fire = mix(rgb(0xce3d67), rgb(0xff6123, 1.24), sa);
    const color = mix(c, fire, u.twilight.x.mul(smoothstep(0, 0.29, e).oneMinus()).mul(0.9));
    return color.mul(float(1).sub(smoothstep(0.04, 0.55, e).mul(0.24)));
};

/**
 * Distance fog into the colour of the air on that bearing's horizon (nvAir), so whatever stands
 * in the distance dissolves into exactly the sky behind it; `rel` = worldPos - cameraPos.
 */
export const nvApplyHaze = (u, col, rel, k, pulse) => {
    const dist = sqrt(rel.x.mul(rel.x).add(rel.z.mul(rel.z)));
    // The air's own reach (u.air2.z: 1 on a plain day, more in mist, less when it clears).
    const fk = dist.mul(k).mul(u.air2.z);
    const amount = float(1.0).sub(exp(fk.mul(fk).negate()));
    // The horizon on this bearing (level direction): the sea line's own colour.
    const level = vec3(rel.x, 0.0, rel.z).div(max(dist, 1e-3));
    return mix(col, nvAir(u, level, pulse), min(amount, 1.0));
};

/** A colour of the spectrum, red (0) through green to violet (1). */
export const nvSpectrum = (t) => cos(vec3(0.0, 0.33, 0.67).sub(t.mul(0.8)).mul(6.2832)).mul(0.5).add(0.5);

/** Max of the three channels. */
export const nvMax3 = (c) => max(c.x, max(c.y, c.z));
