/**
 * Neon Dusk — shared TSL building blocks, palette and world constants.
 *
 * World frame: the sun sits at azimuth 0 (straight down −z), sinking into a pass between neon
 * mountain ranges; a glass floor with a neon grid runs from the camera to their feet. The camera
 * yaws (neon-dusk-world.js) so the sun lands in the free screen zone beside the board.
 *
 * Every helper carries a `setLayout`, so TSL emits it once as a real WGSL/GLSL function. No
 * `mx_noise_*` (a DXC compile pathology on this project's machines): value noise over a Hoskins
 * hash.
 *
 * Colours are sRGB hex converted to linear by THREE.Color; values above 1.0 bloom.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    cameraViewMatrix,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    select,
    sign,
    smoothstep,
    sqrt,
    tan,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

// ── World constants ─────────────────────────────────────────────────────────────

/** Rest camera rig: low over the glass floor. The lens is Hor+ (fixed vertical FOV). */
export const RIG = Object.freeze({
    x: 0,
    height: 7,
    z: 30,
    vfov: 54,
    hFovCap: 104,
    /** Where the horizon sits, as a fraction of the screen height from the top. */
    horizonFrac: 0.56,
    near: 0.5,
    far: 9000,
});

/** Sun: angular radius and elevation of its centre above the horizon (radians). */
export const SUN = Object.freeze({
    radius: THREE.MathUtils.degToRad(9.5),
    elevation: THREE.MathUtils.degToRad(5.2),
});

/** Grid cell size on the floor (world units) and its scroll toward the camera. */
export const GRID_SPACING = 4;
export const SCROLL_SPEED = 6;
export const SCROLL_WRAP = GRID_SPACING * 512;

/** A linear-space vec3 constant from an sRGB hex, optionally scaled (HDR). */
export function rgb(hex, scale = 1) {
    const c = new THREE.Color(hex);
    return vec3(c.r * scale, c.g * scale, c.b * scale);
}

// ── Hashes / noise ──────────────────────────────────────────────────────────────

/** vec2 → [0,1) */
export const ndHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'nd_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec2 → vec2 in [0,1)² */
export const ndHash22 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(vec2(p3.x.add(p3.y).mul(p3.z), p3.x.add(p3.z).mul(p3.y)));
}).setLayout({ name: 'nd_hash22', type: 'vec2', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** Smooth 2D value noise in [0,1]. */
export const ndNoise2 = /* @__PURE__ */ Fn(([pIn]) => {
    const i = floor(pIn).toVar();
    const f = fract(pIn).toVar();
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    const a = ndHash21(i);
    const b = ndHash21(i.add(vec2(1.0, 0.0)));
    const c = ndHash21(i.add(vec2(0.0, 1.0)));
    const d = ndHash21(i.add(vec2(1.0, 1.0)));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}).setLayout({ name: 'nd_noise2', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** Three-octave value fbm in ~[0,1]. */
export const ndFbm3 = /* @__PURE__ */ Fn(([pIn]) => ndNoise2(pIn).mul(0.54)
    .add(ndNoise2(pIn.mul(2.03).add(vec2(17.1, 3.7))).mul(0.3))
    .add(ndNoise2(pIn.mul(4.11).add(vec2(-9.3, 11.9))).mul(0.16)))
    .setLayout({ name: 'nd_fbm3', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

// ── Anti-aliased lines ──────────────────────────────────────────────────────────

/**
 * Energy-conserving anti-aliased line (after Ben Golus' "pristine grid"): d = distance from the
 * line centre, hw = half-width, fw = fwidth of the continuous coordinate d is measured in. A line
 * thinner than a pixel is drawn one pixel wide at proportionally lower intensity, so distant
 * lines fade to their true average instead of crawling into moiré.
 */
export const ndLineAA = /* @__PURE__ */ Fn(([d, hw, fw]) => {
    const w = max(hw, fw.mul(0.5));
    const edge = fw.mul(0.75);
    return float(1.0).sub(smoothstep(w.sub(edge), w.add(edge), abs(d))).mul(hw.div(w));
}).setLayout({
    name: 'nd_lineAA',
    type: 'float',
    inputs: [{ name: 'd', type: 'float' }, { name: 'hw', type: 'float' }, { name: 'fw', type: 'float' }],
});

// ── Atmosphere: one horizon colour shared by sky, floor, mountains and mist ────

/** Sun alignment of a horizontal direction (dz = z of the NORMALISED horizontal direction). */
export const ndSunAlign = /* @__PURE__ */ Fn(([dz]) => exp(float(1.0).add(dz).mul(-6.0)))
    .setLayout({ name: 'nd_sunAlign', type: 'float', inputs: [{ name: 'dz', type: 'float' }] });

/*
 * The colours below are the live mood's (u.mood, neon-dusk-moods.js), so these helpers are inline
 * functions, not laid-out ones: a laid-out function is emitted once and reused by every later
 * material, and the uniforms it closed over would be declared only in the first.
 */

/** Horizon haze: dusk violet away from the sun, hot coral toward it (in today's mood). */
export const ndHazeColor = (u, sa) => mix(u.mood.hazeA, u.mood.hazeT, sa);

/**
 * Dusk sky over elevation e (no sun, clouds or stars): a hot band hugging the horizon, then
 * magenta, violet and a deep indigo zenith (in today's mood). Runs on sqrt(e) so the warm band
 * stays thin.
 */
export const ndSkyGradient = (u, e, sa) => {
    const m = u.mood;
    const s = sqrt(max(e, 0.0));
    const c = ndHazeColor(u, sa).toVar();
    c.assign(mix(c, mix(m.lowA, m.lowT, sa), smoothstep(0.0, 0.1, s)));
    c.assign(mix(c, mix(m.midA, m.midT, sa), smoothstep(0.06, 0.22, s)));
    c.assign(mix(c, m.high, smoothstep(0.17, 0.4, s)));
    c.assign(mix(c, m.upper, smoothstep(0.34, 0.62, s)));
    c.assign(mix(c, m.zenith, smoothstep(0.56, 0.92, s)));
    return mix(c, m.zenith.add(m.galaxy.mul(0.055)), u.night.mul(0.82));
};

/** Max of the three channels. */
export const ndMax3 = (c) => max(c.x, max(c.y, c.z));

// ── The sun's disc, drawn in the lens's image plane ────────────────────────────

/**
 * Where a world direction lands in the image plane of the camera drawing it: (x, y) in tangent
 * units, z = its depth along the view axis (the cosine of its angle off the axis for a unit d).
 * Built from the camera nodes, so the floor's mirror camera gets its own image plane.
 */
export const ndImagePlane = (d) => {
    const v = cameraViewMatrix.mul(vec4(d, 0.0)).xyz;
    const depth = v.z.negate();
    return vec3(v.xy.div(max(depth, 1e-4)), depth);
};

/**
 * The sun's disc in sun radii from its centre, measured in the drawing camera's image plane: a
 * true circle on screen wherever the yaw puts it (a disc measured on the sky stretches into an
 * oval toward the frame's edge). Its size matches the sky disc's height. y runs toward world up
 * for the mirror camera too (the reflector rolls it upside down), so both draw the same face.
 * `mirrored` draws the sun's image in the glass along a view ray d (the analytic mirror): the
 * mirrored sun stands below the horizon, its face upside down.
 */
export const ndSunDisc = (u, d, mirrored = false) => {
    const s = mirrored ? vec3(u.sunDir.x, u.sunDir.y.negate(), u.sunDir.z) : u.sunDir;
    const P = ndImagePlane(d);
    const S = ndImagePlane(s);
    const rImg = tan(u.sunRadius).div(max(S.z, 1e-3));
    const local = P.xy.sub(S.xy).div(rImg);
    const up = sign(cameraViewMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).y);
    return vec2(local.x, local.y.mul(mirrored ? up.negate() : up));
};

/**
 * Where a view direction d lies round a small body at world direction s (a planet), in the body's
 * angular radii, measured in the drawing camera's image plane (round on screen at any yaw) along
 * two WORLD axes: `axisX` (the body's east) and `axisY` (its north). Read through world axes, the
 * floor's mirror camera draws the same body, whichever way its own image plane is handed.
 * z is the body's depth along the view axis (negative behind the lens).
 */
export const ndBodyPlane = (d, s, radius, axisX, axisY) => {
    const P = ndImagePlane(d);
    const S = ndImagePlane(s);
    const rImg = tan(radius).div(max(S.z, 1e-3));
    const raw = P.xy.sub(S.xy).div(rImg);
    const ax = cameraViewMatrix.mul(vec4(axisX, 0.0)).xy;
    const ay = cameraViewMatrix.mul(vec4(axisY, 0.0)).xy;
    const axn = ax.div(max(length(ax), 1e-4));
    const ayn = ay.div(max(length(ay), 1e-4));
    return vec3(dot(raw, axn), dot(raw, ayn), S.z);
};

// ── The neon triangle ──────────────────────────────────────────────────────────

/**
 * Signed distance to an equilateral triangle, apex up, centred on its centroid: `r` is half its
 * side (negative inside).
 */
export const ndSdTriangle = /* @__PURE__ */ Fn(([pIn, r]) => {
    const k = 1.7320508;
    const px = abs(pIn.x).sub(r).toVar();
    const py = pIn.y.add(r.div(k)).toVar();
    const fold = px.add(py.mul(k)).greaterThan(0.0);
    const fx = select(fold, px.sub(py.mul(k)).mul(0.5), px).toVar();
    const fy = select(fold, px.mul(-k).sub(py).mul(0.5), py).toVar();
    const cx = fx.sub(clamp(fx, r.mul(-2.0), 0.0));
    return length(vec2(cx, fy)).negate().mul(sign(fy));
}).setLayout({
    name: 'nd_sdTriangle',
    type: 'float',
    inputs: [{ name: 'pIn', type: 'vec2' }, { name: 'r', type: 'float' }],
});
