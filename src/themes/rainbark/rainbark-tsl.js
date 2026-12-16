/**
 * Rainbark — shared TSL building blocks.
 *
 * Rules (from the fleet's perf sweeps and the WebGL2 leg):
 *  - every helper that is called more than once carries `setLayout`, so it is emitted ONCE as a
 *    real shader function; laid-out helpers are pure (no captured uniforms or textures);
 *  - builders that read the uniform bag or a texture (rbViewRay, rbAir, …) are plain JavaScript
 *    inlined inside a material's Fn, never laid out;
 *  - no MaterialX noise, no 3D textures, no ShaderMaterial: noise is baked on the CPU into 2D
 *    DataTextures (rainbark-bake.js) or hashed arithmetically;
 *  - nothing is lit by scene lights: every part writes its own light, scene-linear and unbounded
 *    (HDR); the post stack owns the tone map;
 *  - ONE uniform bag `u`: the world writes `.value`, materials only read. Exactly two uniform
 *    arrays (the palette and the event table), so a stage stays far under its uniform-buffer
 *    budget; every other value is a plain uniform.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    atan,
    cameraPosition,
    clamp,
    cos,
    cross,
    dot,
    exp,
    exp2,
    float,
    floor,
    fract,
    fwidth,
    int,
    inversesqrt,
    length,
    log,
    log2,
    max,
    min,
    mix,
    mod,
    normalize,
    reflect,
    select,
    sin,
    smoothstep,
    sqrt,
    step,
    texture,
    uniform,
    uniformArray,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

import {
    AGE_PHASE_STOPS,
    ATLAS_CONSISTENT,
    ATLAS_ISLANDS,
    ATLAS_RIBBONS,
    BARK_ACCENT,
    BARK_ALBEDO,
    BARK_CHROMA,
    BARK_FRESH_DIM,
    BARK_TEAR,
    BARK_TILE,
    CANOPY_CROWNS,
    CANOPY_LACE,
    CANOPY_Y,
    EVENT_ROWS,
    RAIN,
    HELIX,
    KNOCK,
    MOULT,
    PEEL,
    SHED,
    FLECK,
    GAP_MASK,
    GROUP_CYCLE,
    ISLAND_LIFT,
    LATTICE_SLICE,
    MATRIX_AGE,
    PATCH_BUILD,
    PATCH_EDGE_RANGE,
    PATCH_LIFE,
    PATCH_REVEAL,
    PALETTE_ROWS,
    TIDE_LIGHT,
    TRUNK_FLUTE,
    PIECE_AGE,
    ZONES,
    ZONE_COLOR_KEYS,
    barkAlbedo,
    buildMips,
    climbHeight,
    evenRibbonPhases,
    fleckLodAt,
    hexToLinear,
    mistGrainAt,
    rampAt,
    sunDirection,
    tideAt,
} from './rainbark-core.js';

export * from './rainbark-core.js';

const DEG_TSL = Math.PI / 180;
const TAU_TSL = Math.PI * 2;

// ── Laid-out pure helpers ───────────────────────────────────────────────────────

/** vec2 → [0,1) */
export const rbHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'rb_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec3 → [0,1) */
export const rbHash31 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.zyx.add(31.32)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'rb_hash31', type: 'float', inputs: [{ name: 'pIn', type: 'vec3' }] });

/** v rotated by the unit quaternion q (xyz, w). */
export const rbQuatRotate = /* @__PURE__ */ Fn(([q, v]) => {
    const t = cross(q.xyz, v).mul(2.0);
    return v.add(t.mul(q.w)).add(cross(q.xyz, t));
}).setLayout({
    name: 'rb_quatRotate', type: 'vec3', inputs: [{ name: 'q', type: 'vec4' }, { name: 'v', type: 'vec3' }],
});

/** Rounded-box signed distance in pixels. rect = (x0, y0, x1, y1) in pixels (top-left origin). */
export const rbRoundBoxSdf = /* @__PURE__ */ Fn(([p, rect, radius]) => {
    const c = rect.xy.add(rect.zw).mul(0.5);
    const h = rect.zw.sub(rect.xy).mul(0.5);
    const q = abs(p.sub(c)).sub(h).add(radius);
    return length(max(q, vec2(0.0))).add(min(max(q.x, q.y), 0.0)).sub(radius);
}).setLayout({
    name: 'rb_roundBoxSdf',
    type: 'float',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 'rect', type: 'vec4' }, { name: 'radius', type: 'float' }],
});

/** Rec.709 luminance. */
export const rbLuma = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));

/** Max of three channels. */
export const rbMax3 = (c) => max(c.x, max(c.y, c.z));

/**
 * The house filmic: a hue-preserving shoulder on the max channel (identity below k = 0.48), then
 * a path to white for what the sun burns (FILMIC_WHITE: from a peak of `from` to `to`, at most
 * `most` of the way), so the bark keeps its colour in shade and haze, and a fleck on a jewel
 * patch glows toward white-gold the way sunlit colour does, never a flat full-chroma fill.
 */
export const FILMIC_WHITE = Object.freeze({ from: 2.0, to: 9, most: 0.45 });
export const rbFilmic = /* @__PURE__ */ Fn(([cIn]) => {
    const c = max(cIn, vec3(0.0));
    const peak = max(rbMax3(c), 1e-5);
    const k = float(0.48);
    const shoulder = k.add(float(1.0).sub(k).mul(float(1.0).sub(exp(peak.sub(k).div(float(1.0).sub(k)).negate()))));
    const mapped = select(peak.greaterThan(k), shoulder, peak);
    const toned = c.mul(mapped.div(peak));
    const white = smoothstep(FILMIC_WHITE.from, FILMIC_WHITE.to, peak).mul(FILMIC_WHITE.most);
    return mix(toned, vec3(mapped, mapped, mapped), white);
}).setLayout({ name: 'rb_filmic', type: 'vec3', inputs: [{ name: 'cIn', type: 'vec3' }] });

/** Schlick's Fresnel, written as products (a pow of a hair below zero is NaN). */
export const rbSchlick = /* @__PURE__ */ Fn(([cosT, f0]) => {
    const x = float(1.0).sub(clamp(cosT, 0.0, 1.0));
    const x2 = x.mul(x);
    return f0.add(float(1.0).sub(f0).mul(x2.mul(x2).mul(x)));
}).setLayout({
    name: 'rb_schlick', type: 'float', inputs: [{ name: 'cosT', type: 'float' }, { name: 'f0', type: 'float' }],
});

/**
 * Henyey–Greenstein forward scatter as a 0..1 mix weight: 1 looking straight at the sun, about
 * 0.025 looking away (g = 0.55). x·√x of x = (1 − g)² / (1 + g² − 2g·c); the cosine is clamped.
 */
export const rbHgMix = /* @__PURE__ */ Fn(([cIn, g]) => {
    const c = clamp(cIn, -1.0, 1.0);
    const one = float(1.0).sub(g);
    const x = one.mul(one).div(float(1.0).add(g.mul(g)).sub(g.mul(c).mul(2.0)));
    return x.mul(sqrt(x));
}).setLayout({
    name: 'rb_hgMix', type: 'float', inputs: [{ name: 'cIn', type: 'float' }, { name: 'g', type: 'float' }],
});

/**
 * The grove's age bias on a cyclic age (§3.4; TSL twin of warpAge): b ≥ 0 pushes ages old,
 * b < 0 young. Powers written as exp/log of clamped bases, so no exponent leaves [−20, 0].
 */
export const rbWarpAge = /* @__PURE__ */ Fn(([aIn, b]) => {
    const a = clamp(aIn, 0.0, 1.0);
    const older = float(1.0).sub(exp(log(max(float(1.0).sub(a), 1e-4)).mul(b.add(1.0))));
    const younger = exp(log(max(a, 1e-4)).mul(float(1.0).sub(b)));
    return select(b.greaterThanEqual(0.0), older, younger);
}).setLayout({
    name: 'rb_warpAge', type: 'float', inputs: [{ name: 'aIn', type: 'float' }, { name: 'b', type: 'float' }],
});

/** A warped life phase → its age on the ramp (TSL twin of ageOfPhase: AGE_PHASE_STOPS). */
export const rbAgeOfPhase = /* @__PURE__ */ Fn(([w]) => {
    let age = float(0.0);
    for (let i = 1; i < AGE_PHASE_STOPS.length; i++) {
        const [w0, a0] = AGE_PHASE_STOPS[i - 1];
        const [w1, a1] = AGE_PHASE_STOPS[i];
        age = age.add(clamp(w.sub(w0).div(w1 - w0), 0.0, 1.0).mul(a1 - a0));
    }
    return age;
}).setLayout({ name: 'rb_ageOfPhase', type: 'float', inputs: [{ name: 'w', type: 'float' }] });

/**
 * A bark patch now: (its age on the ramp, seconds since it last wrapped to fresh skin, seconds
 * until it next does). `cell` = (patch id, its tile around, its tile up), `salt` the trunk's seed,
 * `cycle` = (its group's life scale, the share of the group's patches that cycle), `place` the
 * ribbon's place in its tile's cycle (ribbonPhases: spread by area, so every tile shows the
 * designed mix of ages by area at every moment, never two big ribbons in one narrow band).
 * The ribbons of one tile share a life ((240–600 s) × scale, hashed per tile) and turn round it
 * from their places, offset per tile. Each runs on its group's clock, warped by its group's age
 * bias; a ribbon that does not cycle holds its place (and reports a wrap long ago and long ahead).
 */
export const rbPatchAge = /* @__PURE__ */ Fn(([cell, salt, clock, bias, cycle, place]) => {
    const home = vec3(cell.y.mul(1.31).add(salt.mul(0.731)), cell.z.mul(0.77).add(salt.mul(0.113)), 3.7);
    const tile = rbHash31(home).toVar();
    const own = rbHash31(cell.zxy.add(vec3(17.13, salt.mul(0.377), 5.29)));
    const life = tile.mul(PATCH_LIFE.span).add(PATCH_LIFE.min).mul(cycle.x).toVar();
    const cycles = step(own, cycle.y);
    const start = fract(place.add(fract(tile.mul(97.31))));
    const phase = fract(clock.div(life).mul(cycles).add(start)).toVar();
    const far = float(1e4).mul(float(1.0).sub(cycles));
    return vec3(
        rbAgeOfPhase(rbWarpAge(phase, bias)),
        phase.mul(life).mul(cycles).add(far),
        float(1.0).sub(phase).mul(life).mul(cycles)
            .add(far),
    );
}).setLayout({
    name: 'rb_patchAge',
    type: 'vec3',
    inputs: [
        { name: 'cell', type: 'vec3' }, { name: 'salt', type: 'float' },
        { name: 'clock', type: 'float' }, { name: 'bias', type: 'float' }, { name: 'cycle', type: 'vec2' },
        { name: 'place', type: 'float' },
    ],
});

/**
 * A cluster of soft light spots at a point of a cell lattice (cells of unit size): each of the nine
 * nearest cells holds one spot (most of them: a hash may leave one empty) at a jittered place, an
 * ellipse at a hashed angle, its radius from a power law (many small, a few large: `spots` =
 * (smallest share, largest radius in cells, present share)), its edge soft over the outer
 * RB_SPOT_SOFT of its radius. Overlapping spots merge (a screen union) into brighter pools, as the
 * pinhole images of neighbouring gaps do. 0 … 1. (The nine-cell search holds a spot of up to 1.1
 * cells whole: never cut straight along the lattice.)
 */
const RB_SPOT_SOFT = 0.45;
export const rbSpots = /* @__PURE__ */ Fn(([p, spots]) => {
    const base = floor(p).toVar();
    const best = float(0.0).toVar();
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            const cell = base.add(vec2(i, j));
            // (rb_hash21's arithmetic, inline: a laid-out helper calling another is emitted in a
            // different order by a material's second build (a prewarm, then the render), and on the
            // WebGL2 backend a different source is a whole second compile.)
            const p3 = fract(vec3(cell.x, cell.y, cell.x).mul(0.1031)).toVar();
            p3.addAssign(dot(p3, p3.yzx.add(33.33)));
            const h = fract(p3.x.add(p3.y).mul(p3.z)).toVar();
            const h2 = fract(h.mul(37.17)).toVar();
            const h3 = fract(h.mul(113.9));
            const h4 = fract(h.mul(251.3)).toVar();
            const off = p.sub(cell.add(vec2(h, h2).mul(0.8).add(0.1))).toVar();
            const ca = cos(h4.mul(9.7)).toVar();
            const sa = sin(h4.mul(9.7)).toVar();
            const along = off.x.mul(ca).add(off.y.mul(sa));
            const across = off.y.mul(ca).sub(off.x.mul(sa)).mul(h2.mul(0.8).add(1.0));
            const r = h3.mul(h3).mul(float(1.0).sub(spots.x)).add(spots.x).mul(spots.y)
                .toVar();
            const d = length(vec2(along, across));
            const spot = float(1.0).sub(smoothstep(r.mul(1 - RB_SPOT_SOFT), r, d)).mul(step(h4, spots.z));
            best.addAssign(spot.mul(float(1.0).sub(best)));
        }
    }
    return best;
}).setLayout({
    name: 'rb_spots', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'spots', type: 'vec3' }],
});

/**
 * How much of a pixel a band [0, w] of a distance field covers at distance d, for a pixel
 * footprint fw (fwidth of d): crisp where the band is wide on screen, a faint line of the right
 * weight where it is thinner than a pixel (never a broad grey smear).
 */
export const rbBand = /* @__PURE__ */ Fn(([d, w, fw]) => {
    const aa = max(fw, 1e-5);
    return clamp(w.sub(d).div(aa).add(0.5), 0.0, 1.0).mul(min(w.div(aa), 1.0));
}).setLayout({
    name: 'rb_band',
    type: 'float',
    inputs: [{ name: 'd', type: 'float' }, { name: 'w', type: 'float' }, { name: 'fw', type: 'float' }],
});

// ── The uniform bag ─────────────────────────────────────────────────────────────

const rows = (count) => Array.from({ length: count }, () => new THREE.Vector4(0, 0, 0, 0));

/**
 * Write a zone's colour set (sRGB hexes) into the palette rows, as linear rgb; the shade haze's row
 * carries the zone's `pearl` in w (u.pearl), every other row 1.
 */
export function writeZoneColors(table, colors, pearl = 0) {
    const rgb = [0, 0, 0];
    ZONE_COLOR_KEYS.forEach((key) => {
        hexToLinear(colors[key], rgb);
        table[PALETTE_ROWS[key]].set(rgb[0], rgb[1], rgb[2], key === 'hazeShade' ? pearl : 1);
    });
}

/** Write the ribbons' places in their cycle (ribbonPhases) into the palette's phase rows. */
export function writeRibbonPhases(table, phases) {
    for (let r = 0; r < Math.ceil(ATLAS_RIBBONS / 4); r++) {
        const at = (i) => (r * 4 + i < phases.length ? phases[r * 4 + i] : 0);
        table[PALETTE_ROWS.phases + r].set(at(0), at(1), at(2), at(3));
    }
}

/**
 * The sun's light at the Bole (scene-linear): SUN_WHITE of it white, the rest the zone's fleck
 * colour (Fleck Gold at the Bole); other zones tint it by their own fleck colour. Bright enough
 * that a fleck stands four stops over the shade beside it and blooms (§2.4): the bark that faces
 * the sun most squarely (N·L 0.57) takes about 7.4 in a fleck's heart, the spec's
 * (4.2, 3.7, 2.9) roughly at the soft rim's half-light (a deviation from §4.2 recorded in the
 * spec). Little of it is white, so a fleck on the slate lands near Fleck Gold and on a jewel
 * patch stays saturated.
 */
export const SUN_WHITE = 0.1;
export const SUN_BOLE = Object.freeze([13, 10.29, 5.41]);

/**
 * Every uniform the scene's materials share, set for the Bole zone on level 4. The world owns
 * the values; materials only read. `textures` (createBarkTextures) adds the samplers.
 */
export function createRainbarkUniforms(textures = null) {
    const zone = ZONES[1];
    const palette = rows(PALETTE_ROWS.total);
    const events = rows(EVENT_ROWS.total);
    writeZoneColors(palette, zone.colors, zone.pearl);
    const rgb = [0, 0, 0];
    // The group means start as old bark; the piece-age rows hold the bark at each piece's age.
    rampAt(0.86, rgb);
    for (let g = 0; g < 4; g++) palette[PALETTE_ROWS.groupMean + g].set(rgb[0], rgb[1], rgb[2], 0.86);
    PIECE_AGE.forEach((age, code) => {
        rampAt(age, rgb);
        palette[PALETTE_ROWS.pieceAge + code].set(rgb[0], rgb[1], rgb[2], age);
    });
    // The ribbons' places in their cycle: evenly spread until the atlas's own (by area) arrive.
    writeRibbonPhases(palette, evenRibbonPhases());
    const sun = sunDirection(zone.sunElevation);
    const camY = climbHeight(4);
    const tables = { palette, events };
    const u = {
        time: uniform(0),
        viewport: uniform(new THREE.Vector2(1920, 1080)),
        /** Radians of view per pixel of the drawing buffer. */
        pixelAngle: uniform(0.0008),
        // The camera, for the full-screen backdrop (drawn without one).
        camPos: uniform(new THREE.Vector3(0, camY, 0)),
        camRight: uniform(new THREE.Vector3(1, 0, 0)),
        camUp: uniform(new THREE.Vector3(0, 1, 0)),
        camFwd: uniform(new THREE.Vector3(0, 0, -1)),
        tanHalf: uniform(new THREE.Vector2(0.83, 0.47)),
        /** Unit vector toward the sun (L). */
        sunDir: uniform(new THREE.Vector3(sun[0], sun[1], sun[2])),
        /** The walkway's height and the mist floor's top (metres). */
        camY: uniform(camY),
        tide: uniform(tideAt(0, zone)),
        /** The canopy plane (metres). */
        canopyY: uniform(CANOPY_Y),
        /** The mist's drift (x, z metres, wrapped) and its slow boil (noise cells): mistDrift(). */
        mistDrift: uniform(new THREE.Vector3(0, 0, 0)),
        /** The grain of the mist top's billows (mistGrainAt: finer from just over the mist). */
        mistGrain: uniform(mistGrainAt(camY, zone)),
        /**
         * The cards' union on screen (x0, y0, x1, y1 fractions, y down): what falls or drifts in
         * the world keeps out of it.
         */
        cardRect: uniform(new THREE.Vector4(0.407, 0.149, 0.593, 0.851)),
        /** The air: σA at the zone's tide top (u.hazeY), its scale height, and σM inside the mist. */
        hazeY: uniform(zone.tideTop),
        sigmaA: uniform(zone.sigmaA),
        scaleHeight: uniform(zone.scaleHeight),
        sigmaM: uniform(zone.sigmaM),
        /**
         * The tide clock (tideClock): the haze's gain on rays at and above the horizon, how far above
         * the tide the vapour begins (metres), how high the water stands (0 … 1) and how it moves
         * (−1 draining fastest … 1 rising fastest).
         */
        airGain: uniform(1),
        mistOnset: uniform(TIDE_LIGHT.onset[0]),
        tideHigh: uniform(0),
        tideRise: uniform(0),
        /** The post's iris, inverted: event lights are raised by it so they read at any exposure. */
        iris: uniform(1),
        /** The beam field's light (the world's: the mood, the tide, a sunbreak, the big moments). */
        beamGain: uniform(1),
        /**
         * How much the crowns shade the sunlit air between the beams (0 … 1; BEAMS.gapShade on a
         * tier that draws the beam field, none on one that does not: its air keeps all its light).
         */
        airShade: uniform(0),
        /** How far the night has come (the light wheel's dusk: 0 by day … 1): the fireflies' share. */
        night: uniform(0),
        /** The Sunshower's bow: how much of it shows (0 … 1 times its gain: BOW). */
        bow: uniform(0),
        /** How hard the wind blows through the leaves (0 calm … 1 a gust): the foliage's swing. */
        gust: uniform(0),
        /** The rest lens's top and foot edges as slopes (lensEdges): what hangs by the frame reads it. */
        lens: uniform(new THREE.Vector2(0.601, 0.344)),
        /** The zone's exposure (the post's): what a light must stand under to land where it means. */
        exposure: uniform(zone.exposure),
        /**
         * The mist top's billow contrast (billowContrast: 0 while the Climb swaps the billows'
         * grain at its midpoint, so the swap happens while the floor is flat).
         */
        billowK: uniform(1),
        /** The sun's light (scene-linear), and the sheen's strength over the tide (0.6 … 1.0). */
        sunCol: uniform(new THREE.Vector3(SUN_BOLE[0], SUN_BOLE[1], SUN_BOLE[2])),
        sheenK: uniform(0.8),
        /**
         * The canopy's gobo (rbFleck): its wind (tiles of the gap mask: canopyWind), the zone's
         * threshold (fleckThreshold), the flecks' light over the tide clock (and none under
         * Mistfall), and the one level Low and Minimal read the mask at (the eye's: fleckLodAt);
         * `fleckMean` is the flecks' mean light (fleckThreshold), which far bark melts into.
         */
        wind: uniform(new THREE.Vector2(0, 0)),
        fleckThr: uniform(1),
        fleckMean: uniform(0.2),
        fleckLight: uniform(1),
        fleckLod: uniform(fleckLodAt(camY, sun[1])),
        /** The bark's four group clocks (seconds, wrapped) and the grove's age bias per group. */
        groupClock: uniform(new THREE.Vector4(0, 0, 0, 0)),
        ageBias: uniform(new THREE.Vector4(0.4, 0.4, 0.4, 0.4)),
        tables,
        /** Zone colours, group means and piece-age rows (PALETTE_ROWS). */
        palette: uniformArray(palette, 'vec4'),
        /** Peels, girdles, helices, knocks, gaps and the moult (EVENT_ROWS); live rows compacted. */
        events: uniformArray(events, 'vec4'),
        /**
         * The two peel lanes (θ0, θ1 with θ1 > θ0, the trunk's code, how old the lane stands: 0 … 1),
         * written when the grove is placed: the Elder's and Sister One's.
         */
        /** The Sunshower: how much of the drops pool falls (0 … 1), the streaks' length scale, the grove's wetness. */
        rain: uniform(0),
        rainLength: uniform(1),
        wet: uniform(0),
        /** The Floor: how far the mist has drained (0 … 1), and the shed curls' carpet on it (0 … 1). */
        drain: uniform(0),
        carpet: uniform(0),
        laneA: uniform(new THREE.Vector4(0, 0, 1, 0)),
        laneB: uniform(new THREE.Vector4(0, 0, 2, 0)),
        peelCount: uniform(0, 'int'),
        girdleCount: uniform(0, 'int'),
        helixCount: uniform(0, 'int'),
        knockCount: uniform(0, 'int'),
        gapCount: uniform(0, 'int'),
    };
    /** The zone colours by name, as nodes (linear rgb). */
    u.col = Object.fromEntries(ZONE_COLOR_KEYS.map((key) => [key, u.palette.element(PALETTE_ROWS[key]).xyz]));
    /** How pearly the zone is (ZONES[i].pearl, crossfaded: 1 in the Fog Line and under Mistfall). */
    u.pearl = u.palette.element(PALETTE_ROWS.hazeShade).w;
    if (textures) {
        u.tex = textures;
        /** The age ramp (linear rgb), read at texel centres from age 0 to 1. */
        u.ramp = (age) => texture(textures.ramp, vec2(clamp(age, 0.0, 1.0).mul(255 / 256).add(0.5 / 256), 0.5))
            .level(0).rgb;
        /** The four fBm bands, filtered through their mips (or at a level). */
        u.fbm = (st) => texture(textures.fbm, st);
        u.fbmLod = (st, lod = 0) => texture(textures.fbm, st).level(lod);
        /** The patch atlas: ids (nearest) and the signed edge distance (linear), never mipped. */
        u.atlasIds = (st) => texture(textures.atlasNear, st).level(0);
        u.atlasEdge = (st) => texture(textures.atlasLin, st).level(0);
        /** The canopy's leaf coverage (0 sky … 1 leaves) at a mip level. */
        if (textures.lace) u.lace = (st, lod) => texture(textures.lace, st).level(lod).r;
        /**
         * The canopy's crown field at a mip level (bakeCrownField: vec4 of the signed distance to
         * the leaves' edge, the limbs, the openings' half-width and the masses' tone, all 0 … 1).
         */
        if (textures.crowns) u.crowns = (st, lod) => texture(textures.crowns, st).level(lod);
        /** The canopy's gap mask (0 leaves … 1 open) at a level of its Gaussian pyramid. */
        if (textures.gap) u.gap = (st, lod) => texture(textures.gap, st).level(lod).r;
        /** 3D value noise from the 2D lattice: two independent trilinear fields, one fetch. */
        u.noise3 = (at) => {
            const cell = floor(at);
            const f0 = fract(at);
            const f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0)));
            const size = textures.lattice.image.width;
            const st = cell.xy.add(vec2(LATTICE_SLICE[0], LATTICE_SLICE[1]).mul(cell.z)).add(f.xy).add(0.5).div(size);
            const t = texture(textures.lattice, st).level(0);
            return mix(t.xz, t.yw, f.z);
        };
    }
    return u;
}

/**
 * The bakes (rainbark-bake.js) as textures. The patch atlas is ONE typed array behind two views:
 * nearest for the ids (a filtered id is meaningless) and linear for the edge distance.
 */
export function createBarkTextures({
    atlas, ramp, fbm, lattice, lace = null, crowns = null, gap = null,
}) {
    const textures = {
        atlasNear: createRainbarkTexture(atlas.data, atlas.size, atlas.size, {
            name: 'rainbark-atlas-ids', filter: 'nearest',
        }),
        atlasLin: createRainbarkTexture(atlas.data, atlas.size, atlas.size, {
            name: 'rainbark-atlas-edge', filter: 'linear',
        }),
        ramp: createRainbarkTexture(ramp.data, ramp.width, ramp.height, {
            name: 'rainbark-ramp', filter: 'linear', wrap: 'clamp',
        }),
        fbm: createRainbarkTexture(fbm.data, fbm.size, fbm.size, {
            name: 'rainbark-fbm', filter: 'mipmap', mipmaps: fbm.mipmaps,
        }),
        lattice: createRainbarkTexture(lattice.data, lattice.size, lattice.size, {
            name: 'rainbark-lattice', filter: 'linear',
        }),
    };
    if (lace) {
        textures.lace = createRainbarkTexture(lace.data, lace.size, lace.size, {
            name: 'rainbark-lace', filter: 'mipmap', channels: 1, mipmaps: lace.mipmaps,
        });
    }
    if (crowns) {
        textures.crowns = createRainbarkTexture(crowns.data, crowns.size, crowns.size, {
            name: 'rainbark-crowns', filter: 'mipmap', channels: crowns.channels || 1, mipmaps: crowns.mipmaps,
        });
    }
    if (gap) {
        textures.gap = createRainbarkTexture(gap.data, gap.size, gap.size, {
            name: 'rainbark-gaps', filter: 'mipmap', channels: 1, mipmaps: gap.mipmaps,
        });
    }
    return textures;
}

// ── Inline builders (they read the bag) ─────────────────────────────────────────

/** The view ray through a UV of the frame (y down), from the camera uniforms. */
export const rbViewRay = (u, st) => {
    const nx = st.x.mul(2.0).sub(1.0);
    const ny = float(1.0).sub(st.y.mul(2.0));
    return u.camFwd.add(u.camRight.mul(nx.mul(u.tanHalf.x))).add(u.camUp.mul(ny.mul(u.tanHalf.y))).normalize();
};

/**
 * How much darker the haze grows looking up toward the canopy's shade (from 6° up, full at 37°;
 * half of it in a pearly zone, where the vapour overhead is lit): the top of the frame is its
 * darkest broad band, the value anchor the luminous air below is read against.
 */
export const HAZE_UPWARD_DIM = 0.6;
/**
 * The sunlit side of the air: looking toward the sun's azimuth (however high it stands) the haze
 * warms and brightens broadly, from a cosine of `from` to the sun's azimuth to full at `to`, up to
 * `k` of the way to the sunlit vapour at the horizon and `lift` brighter than it, so the open right
 * of the frame (the aisle behind the HUD) is the brightest broad area, cream toward the sun, and
 * the shade on the left stays blue-violet: the light enters from the open right (§2.1, §2.4). The
 * way from the blue to the cream runs round through a lavender-rose (their mean times `rose`,
 * channel gains), as a sky's does, never through grey; and toward the sun it turns cream (`warm`,
 * channel gains, as the sun side fills in), never a neutral pale.
 */
export const HAZE_SUN_SIDE = Object.freeze({
    from: 0.1,
    to: 0.68,
    k: 1.0,
    lift: 0.0,
    rose: Object.freeze([1.12, 0.94, 1.0]),
    warm: Object.freeze([1.08, 1.0, 0.72]),
});
/**
 * The low air's glow on rays that look down. Their haze lies mostly just over the mist (the air
 * thickens toward it), where the mist's sunlit top lights it from below; so it turns toward the
 * mist's own light (half its top, half its warm underglow) and gains `add` of the underglow on
 * top, but only on a ray that meets the mist's top near: fully within `near` metres, none beyond
 * `far` (both for an eye `ref` metres over the mist, and scaled with the eye's height over the mean
 * of the zone's tide top u.hazeY and the tide, at least `least`: the glow keeps to the bottom of the
 * frame on every storey, and the tide moves it only half as far as the mist itself moves). At the
 * Bole's rest that is the bottom ~15% of the frame; the band
 * from the horizon down stays the blue-lavender air the ghost grove dissolves in, the mist only
 * glimmering through it (a cream field running out to the horizon reads as a sea of cloud, §9 #4).
 * The glow's share is `mix` of the way to the mist's light, times how high the water stands
 * (exp((tide − top)/`tide`)), never under `floor` of that (at low water the floor stays cream on
 * blue, only lower and a little fainter) nor over `most`. As the water rises the glow climbs the
 * frame (the mist nearer at every angle) and strengthens; as it drains it sinks and fades. (§4.4
 * adds 0.35 of the underglow from 27° down whatever the mist does; through the blue haze that
 * reads lavender, or grey, over the mist, never the cream vapour of §2.1.)
 */
export const HAZE_UNDERGLOW = Object.freeze({
    near: 71, far: 150, ref: 25, least: 6, mix: 0.7, floor: 1.35, most: 0.95, add: 0.05, tide: 17,
});
/**
 * The air's light never stands over `peak` (scene-linear, its brightest channel, before the
 * exposure), rolled off softly from `knee`: the luminous air stays under the bloom's knee, which
 * belongs to the flecks, the sheen and the haze's one luminous core (HAZE_CORE, which raises the
 * cap round it); a broad field of air blooming would wash the open right to a flat pale cream.
 */
export const HAZE_PEAK = Object.freeze({ knee: 0.54, peak: 0.74 });
/**
 * The gold of the sunlit air (a deliberate departure from the spec's low-chroma Sunlit Vapour,
 * recorded in its §4.4: the A4b review measured the open right at a chroma of 12 against the
 * sunset theme's 38, an overcast pastel). Toward the sun's azimuth (its cosine from `from` to
 * `to`, about 70° to 25° off it: the aisle behind the HUD and the right edge of the frame) the haze
 * turns up to `k` of the way to the sun's own gold (the zone's fleck hue at `chroma` times its
 * chroma, at the haze's lightness: about #F4D9A0 at the Bole), most near the horizon (gone by a
 * slope of `low[1]`, full under `low[0]`),
 * so warm on cool reads as a real split: Terpene Haze blue on the left, gold on the right; the low
 * air's glow off the mist (HAZE_UNDERGLOW) turns `glow` of the way there on the same side. Only in
 * a zone whose sunlit haze is warm (its red's lead over its blue, as a share of its blue, from
 * `warmth[0]` to `warmth[1]`: the Bole, the Limb Storey, most of Crown Light; never Buttress Deep's
 * cool storey nor the Fog Line's pearl).
 */
export const HAZE_GOLD = Object.freeze({
    from: 0.3,
    to: 0.9,
    k: 1.0,
    chroma: 1.3,
    glow: 0.5,
    low: Object.freeze([0.05, 0.5]),
    warmth: Object.freeze([0.1, 0.45]),
});
/**
 * The picture's light source: one luminous core in the gold air, `azimuth` degrees right of the
 * view axis (between the aisle behind the HUD and Sister One, toward the sun's side) and
 * `elevation` degrees up, `across` radians wide (the first toward the card, the second toward the
 * sun) and `up` (a sine) tall (Gaussian), where the haze brightens by up to `gain` and turns
 * `gold` further toward the sun's gold, its cap raised to
 * `peak` (so the bloom catches it: the trunks before it stand dark against light). As warm as the
 * zone's sunlit haze (HAZE_GOLD.warmth); in a pearly zone, `pearl` of it.
 */
export const HAZE_CORE = Object.freeze({
    azimuth: 29,
    elevation: 12,
    across: Object.freeze([0.19, 0.34]),
    up: 0.16,
    gain: 1.26,
    gold: 0.7,
    peak: 1.7,
    pearl: 0.3,
});
/**
 * The shade side of the air (looking away from the sun's azimuth: its cosine from `from` up to
 * `to`) darkens further upward (`dim` more of HAZE_UPWARD_DIM's ramp) and leans `indigo` of the
 * way to the zone's deepest shade hue (Understory Indigo at the Bole): the light enters from the
 * gold right, read against a dark upper left.
 */
export const HAZE_SHADE = Object.freeze({
    from: 0.4, to: -0.3, dim: 0.35, indigo: 0.35,
});

/**
 * A colour rolled off softly under `peak` on its brightest channel from `knee` (hue preserving):
 * what a broad field of light (the air, the mist's top) never stands over. `peak` may be a node.
 */
export function rbRollOff(col, { knee, peak }) {
    const m = max(rbMax3(col), 1e-5).toVar();
    const roll = float(peak).sub(knee);
    const over = max(m.sub(knee), 0.0).div(roll.negate());
    const rolled = float(knee).add(roll.mul(float(1.0).sub(exp(over))));
    return col.mul(min(m, rolled).div(m));
}

/** How far the camera stands inside the mist (0 above its top … 1 a couple of metres under it). */
export const rbMistInside = (u) => smoothstep(-2.0, 2.0, u.tide.sub(u.camPos.y));

/**
 * Breaking out on top of the mist (the Fog Line's c = 7, any storey whose eye stands within
 * `eye[0]`–`eye[1]` metres over the tide): the top would run out to the horizon as an open sea of
 * cloud (§9 #4) and meet the haze in a line. There the vapour toward the horizon melts into the
 * haze itself: fully from a ray `fade[0]` (sine of its depression: 3°) under the horizon, none from
 * `fade[1]` (14°; from an eye under `low.eye[1]` metres over the top, down to `low.eye[0]`, none
 * from `low.fade`, 24°): the mist's top shows only below and between the trunks, the luminous haze
 * running on down through the far band with the grove standing in it, and from just over the top
 * the floor is vapour round the trunks' feet, never a ground plane. The haze is brighter than
 * anything in it: the top's light never stands over `cap` of the haze's along the same ray (rolled
 * off under it), the low air's glow off the near mist (HAZE_UNDERGLOW) keeps only 1 − `glow` of
 * itself (none: there the low air is the haze), and the billows' slopes are read over `soften` times the range (MIST_BILLOWS), so their
 * lees are diffuse shade in the vapour, never crisp blotches on a snowfield.
 */
export const MIST_BREAKOUT = Object.freeze({
    eye: Object.freeze([8, 18]),
    fade: Object.freeze([0.05, 0.24]),
    low: Object.freeze({ fade: 0.41, eye: Object.freeze([6, 12]) }),
    cap: 0.75,
    soften: 2.5,
    glow: 1.0,
});
/** How near the eye is to breaking out on top of the mist (MIST_BREAKOUT: 0 well over it … 1 at it). */
export const rbBreakout = (u) => float(1.0)
    .sub(smoothstep(MIST_BREAKOUT.eye[0], MIST_BREAKOUT.eye[1], u.camPos.y.sub(u.tide)))
    .mul(float(1.0).sub(rbMistInside(u)));

/**
 * The light the air scatters toward the eye along a direction (§4.4): blue-violet shade, warming
 * to sunlit vapour toward the sun (Henyey–Greenstein forward scatter, and broadly on the sun's side
 * of the sky), and the mist's glow on rays that look down and meet it near (HAZE_UNDERGLOW).
 */
export function rbInscatter(u, dir) {
    const G = HAZE_UNDERGLOW;
    const toward = rbHgMix(dot(dir, u.sunDir), float(0.55));
    const flat = dir.xz.div(max(length(dir.xz), 1e-3)).toVar();
    const sunFlat = normalize(u.sunDir.xz).toVar();
    const cosAz = dot(flat, sunFlat).toVar();
    const side = smoothstep(HAZE_SUN_SIDE.from, HAZE_SUN_SIDE.to, cosAz).mul(float(1.0).sub(abs(dir.y))).toVar();
    const span = max(u.camPos.y.sub(mix(u.hazeY, u.tide, 0.5)), G.least).div(G.ref).toVar();
    // (From an eye at the mist's top, as from one `least` metres over it: the glow keeps to the
    // bottom of the frame, never switching on a degree under the horizon in a line.)
    const toMist = max(u.camPos.y.sub(u.tide), G.least).div(max(dir.y.negate(), 1e-3));
    const down = float(1.0).sub(smoothstep(span.mul(G.near), span.mul(G.far), toMist)).toVar();
    // A touch darker upward, toward the canopy's shade (every part's air agrees with the backdrop),
    // and darker still and indigo on the shade side (HAZE_SHADE).
    const rising = smoothstep(0.1, 0.6, dir.y).toVar();
    const shadeSide = smoothstep(HAZE_SHADE.from, HAZE_SHADE.to, cosAz).mul(rising).toVar();
    const up = rising.mul(HAZE_UPWARD_DIM).mul(float(1.0).sub(u.pearl.mul(0.5)))
        .add(shadeSide.mul(HAZE_SHADE.dim));
    const base = mix(u.col.hazeShade, u.col.hazeSun, toward).toVar();
    const sunAir = u.col.hazeSun.mul(side.mul(HAZE_SUN_SIDE.lift).add(1.0)).toVar();
    const rose = mix(base, sunAir, 0.5).mul(vec3(...HAZE_SUN_SIDE.rose)).toVar();
    const w = side.mul(HAZE_SUN_SIDE.k).toVar();
    const cream = mix(mix(base, rose, w), mix(rose, sunAir, w), w).mul(mix(vec3(1.0), vec3(...HAZE_SUN_SIDE.warm), w))
        .toVar();
    // The sunlit air's gold (HAZE_GOLD), as warm as the zone's sunlit haze, and its one luminous
    // core (HAZE_CORE).
    const hs = u.col.hazeSun;
    const warmth = smoothstep(HAZE_GOLD.warmth[0], HAZE_GOLD.warmth[1], hs.x.sub(hs.z).div(max(hs.z, 1e-3))).toVar();
    const fleckHue = u.col.fleck.div(max(rbLuma(u.col.fleck), 1e-4));
    const goldHue = max(fleckHue.sub(1.0).mul(HAZE_GOLD.chroma).add(1.0), vec3(0.0)).toVar();
    const low = float(1.0).sub(smoothstep(HAZE_GOLD.low[0], HAZE_GOLD.low[1], abs(dir.y)));
    const sunward = smoothstep(HAZE_GOLD.from, HAZE_GOLD.to, cosAz).mul(warmth).toVar();
    const goldK = sunward.mul(low).mul(HAZE_GOLD.k);
    const golden = mix(cream, goldHue.mul(rbLuma(cream)), goldK).toVar();
    const coreAz = HAZE_CORE.azimuth * DEG_TSL;
    const coreFlat = vec2(Math.sin(coreAz), -Math.cos(coreAz));
    const offUp = dir.y.sub(Math.sin(HAZE_CORE.elevation * DEG_TSL)).div(HAZE_CORE.up);
    // (Narrower toward the card than toward the sun: the card keeps its calm pale air.)
    const toSunSide = smoothstep(-0.05, 0.05, dot(flat, vec2(Math.cos(coreAz), Math.sin(coreAz))));
    const across = mix(float(HAZE_CORE.across[0]), float(HAZE_CORE.across[1]), toSunSide);
    const offAcross = float(1.0).sub(dot(flat, coreFlat)).div(across.mul(across).mul(0.5));
    const core = exp(max(offAcross.add(offUp.mul(offUp)).negate(), -30.0))
        .mul(warmth).mul(mix(float(1.0), float(HAZE_CORE.pearl), u.pearl)).toVar();
    const lit = mix(golden, goldHue.mul(rbLuma(golden)), core.mul(HAZE_CORE.gold))
        .mul(core.mul(HAZE_CORE.gain).add(1.0));
    const indigo = u.col.gradeShadow.div(max(rbLuma(u.col.gradeShadow), 1e-4));
    const haze = mix(lit, indigo.mul(rbLuma(lit)), shadeSide.mul(HAZE_SHADE.indigo))
        .mul(mix(vec3(0.58, 0.72, 0.87), vec3(1, 0.88, 0.75), side));
    // (The low air's glow off the mist is gold toward the sun too: HAZE_GOLD.glow.)
    const mistLight = mix(u.col.underglow, u.col.mistTop, 0.5);
    const glow = mix(mistLight, goldHue.mul(rbLuma(mistLight)), sunward.mul(HAZE_GOLD.glow));
    const risen = exp(clamp(u.tide.sub(u.hazeY).div(G.tide), -2.0, 2.0)).toVar();
    // (Breaking out on top of the mist, the low air is the haze itself: MIST_BREAKOUT.glow.)
    const kept = float(1.0).sub(rbBreakout(u).mul(MIST_BREAKOUT.glow)).toVar();
    const share = min(max(risen, G.floor).mul(G.mix), G.most).mul(down).mul(kept);
    const lowAir = mix(haze.mul(float(1.0).sub(up)), glow, share);
    // (Between the beams the crowns shade the sunlit air: the beam field brings its light back as
    // beams, so the gold side has depth instead of one even wash. u.airShade; none without beams.)
    const shaded = float(1.0).sub(u.airShade.mul(side));
    const air = lowAir.mul(shaded).add(u.col.underglow.mul(max(risen, G.floor).mul(down).mul(G.add).mul(kept)))
        .mul(float(1).sub(down.mul(0.26)));
    // Rolled off under HAZE_PEAK (hue preserving, on the brightest channel), raised round the core.
    return rbRollOff(air, { knee: HAZE_PEAK.knee, peak: mix(float(HAZE_PEAK.peak), float(HAZE_CORE.peak), core) });
}

/**
 * The mist floor's density ramp: from nothing u.mistOnset metres above the tide (the tide clock's
 * onset: higher at high water, so immersion swallows the trunks' feet higher) to full this many
 * metres below it (a closed-form ramp, not a step), so trunk feet fade into the vapour over a long
 * band that varies with depth instead of all ending on one line.
 */
export const MIST_DEPTH = 13;
/**
 * The mist's light against the air's, after the haze in front of it: its luminance never more than
 * `lift` times the light the air in front of it scatters, rolled off softly from `knee` of that (a
 * crest flattens into a glow, never a clipped plate). A flat field brighter than everything would
 * pull the eye off the card and read as a lake.
 */
export const MIST_LIFT = Object.freeze({ lift: 1.9, knee: 0.9 });
/**
 * And the mist's light never stands over `peak` (scene-linear, its brightest channel, before the
 * exposure), rolled off from `knee`, wherever the mist shows through the haze (its transmittance
 * from `fade`[0] to [1]): its pools stay under the bloom's knee, which belongs to the flecks (a
 * pool that blooms reads as a lamp in the floor). Toward the horizon, where the haze in front
 * (already rolled off) is all there is, the light the haze's own pattern adds rolls off only from
 * the light under it, up to `roll` more: the haze is never rolled twice (it would step where the
 * air meets the mist).
 */
export const MIST_PEAK = Object.freeze({
    knee: 0.6, peak: 0.8, roll: 0.14, fade: Object.freeze([0.05, 0.3]),
});
/**
 * The mist top's billows (§4.4 item 4): a lattice noise of `scale` cells a metre on the top's plane
 * (times the grain, u.mistGrain: finer where the eye stands just over the mist), drifting
 * with u.mistDrift and boiling at `boil[0]` times its boil, and a second octave `second` times
 * finer weighing `weight` (boiling at `boil[1]` times; Low and Minimal drop it). They are shaded by
 * their slope to the sun, not by thresholding their dips: the field read again `slope` cells
 * toward the sun's azimuth, the drop to there over `slopeRange` is a front facing the sun (lit, up
 * to `lit` brighter) and a rise a lee side turned from it: a connected network of lit fronts and
 * lees, never isolated round pools. `crest` of the light comes from the height itself (over the
 * wide ramp `ramp`; a narrow cut of a noise is confetti), so the low ground between billows is in
 * shade as a whole; where the light falls the lee turns blue (MIST_HOLLOW). Where a
 * pixel covers more than `fade` of an octave's cells on the plane, that octave melts into its mean,
 * and on a ray within `graze` (|dir.y|) of the horizontal the whole pattern does (squashed that
 * flat, a billow could only read as a streak). With one octave (Low, Minimal) `one`: its light
 * takes `crest` from the height, only `amp` of two octaves' contrast, and its lees are only `lee`
 * as blue (a lone round dip would read as a crater, a lit far wall inside a dark ring).
 * With two octaves a third, `third` times finer still, shades the billows' own surface (`relief`
 * of its slope's light, never their blue): the small rounded heads a vapour's top is built of, so
 * a lit front reads as cloud, never a flat cream plate, and a lee's edge breaks up instead of
 * running round it as one smooth line; it melts out by its own footprint like the others.
 */
export const MIST_BILLOWS = Object.freeze({
    scale: 0.03,
    second: 2.3,
    weight: 0.45,
    third: 2.6,
    relief: 0.32,
    boil: Object.freeze([1, 2]),
    slope: 0.4,
    slopeRange: 0.26,
    lit: 1.25,
    crest: 0.45,
    ramp: Object.freeze([0.2, 0.8]),
    fade: Object.freeze([0.06, 0.25]),
    graze: Object.freeze([0.06, 0.28]),
    one: Object.freeze({ crest: 0.8, lee: 0.45, amp: 0.5 }),
});
/**
 * Broad pools of sunlight lie on the mist (the canopy's gobo seen from far: where its openings
 * cluster, the sun gets through in pools tens of metres across): where the sun ray from the mist
 * crosses the canopy plane, the gap mask read on a `tile` metre tile at a fixed `level` of its
 * pyramid, drifting with the canopy's wind, cut over `cut`; a pool lifts the top by up to `gain`.
 * Where a pixel covers more than `fade` metres of the plane the pools melt into their `mean` (the
 * cut's mean over the mask at that level), and on a grazing ray they melt as the billows do
 * (MIST_BILLOWS.graze): a ray near the horizon meets the plane so far off, and so slanted, that
 * the pools would only lie in horizontal bands.
 */
export const MIST_POOLS = Object.freeze({
    tile: 210, cut: Object.freeze([0.12, 0.5]), level: 2, gain: 1.4, fade: Object.freeze([12, 45]), mean: 0.097,
});
/**
 * A billow's lee side (from a slope of `from` toward the sun's opposite, full at the steepest)
 * turns up to `blue` of the way to a blue shadow: the shade haze's hue (`hue` of it, the rest
 * grey) at its own lightness; it is `dim` as much dimmer as a lit front is brighter (a shadow on
 * vapour is cool more than dark: dimmed as far as a front is lit, cream would only turn grey).
 * Warm on cool (§2.1: blue shadow fills its hollows, never a grey smudge): the shadow takes the
 * second of `blue` and `hue`, the skylight's full blue (a third of the way to it reads only as grey
 * on cream), under a warm-topped mist (the Bole, the Limb Storey, Crown Light: the top's red over
 * its blue, times `warmth`, reaching 1) or a pale shade haze (the Fog Line's pearl, Mistfall: its
 * blue's lead over its red, as a share of its blue, under `pale[0]`, none of this from `pale[1]`);
 * a cool top under a saturated shade (Buttress Deep) keeps the first (its deep blue there would read
 * as periwinkle puddles). A pale shade haze's hue is lent at least `chroma` of chroma (its colour
 * over its luminance, less one, at least this long): the pearl's own faint blue would leave the
 * hollows grey.
 */
export const MIST_HOLLOW = Object.freeze({
    blue: Object.freeze([0.6, 0.72]),
    hue: Object.freeze([0.65, 1.0]),
    warmth: 6,
    pale: Object.freeze([0.35, 0.7]),
    chroma: 0.5,
    dim: 0.75,
    from: 0.15,
});
/** How far the mist's hollows take the skylight's full blue (MIST_HOLLOW: 0 … 1). */
export const rbHollowBlue = (u) => {
    const warm = clamp(u.col.mistTop.x.sub(u.col.mistTop.z).mul(MIST_HOLLOW.warmth), 0.0, 1.0);
    const shade = u.col.hazeShade;
    const lead = shade.z.sub(shade.x).div(max(shade.z, 1e-3));
    const pale = float(1.0).sub(smoothstep(MIST_HOLLOW.pale[0], MIST_HOLLOW.pale[1], lead));
    return max(warm, pale);
};
/**
 * Warm on cool on the mist: where the sun's pools rest (from the pools' mean to `full` of the
 * cut, up to `pool` of the way) and on the billows' lit fronts (`front` of their light) the vapour
 * turns to the sun's gold (the zone's fleck hue at `chroma` times its chroma, at the vapour's own
 * lightness), the lees keeping their blue; in a pearly zone, 1 − `pearl` of it.
 */
export const MIST_GOLD = Object.freeze({
    pool: 0.45, full: 1.0, front: 0.5, chroma: 1.3, pearl: 0.6,
});
/**
 * The billows' and pools' light carried by the haze over the mist: `pattern` of their relative
 * light and `hollow` of the lees' blue, as far as the haze veils the top. The air over a sunlit
 * pool is itself in the sun (the canopy's light comes down through it), the air over a lee in
 * its shade; so the pattern survives the long slant down to the mist, which the veil alone would
 * wash out to a flat grey. Only the near air carries it: where less than `fade` of the top shows
 * through the haze (toward the horizon) it melts away, as the far billows would only streak.
 * Where the hollows take the full blue (rbHollowBlue) it is laid over the air's glow as a whole,
 * not only as far as the haze veils the top: the cream glow of the near air would otherwise wash
 * what blue is left back to grey.
 */
export const MIST_AIR_PATTERN = Object.freeze({ pattern: 1.0, hollow: 1.0, fade: Object.freeze([0.12, 0.4]) });
/**
 * The mist top's own light (times its colour) before its billows and pools: held a little under
 * white, so its lit fronts and pools can rise over it before the tone curve flattens them.
 */
export const MIST_TOP_LIGHT = 0.8;
/** The bark above tints the mist top under it (the R1/R2 group's mean hue), this much (§0.2). */
export const MIST_BLEED = 0.08;
/**
 * A pale, neutral mist top (the Fog Line's pearl, Crown Light's white: its red's lead over its
 * blue, as a share of its blue, under `neutral`; a cream top, the Bole's, keeps its own) leans up
 * to `lean` of the way to the sun's cream (the zone's fleck colour at `chroma` times its chroma) on
 * the sun's side of the sky (the azimuth's cosine from `side[0]` to `side[1]`) and on the billows'
 * lit fronts (`front` of their light): warm on cool, the lees keeping their blue, never a neutral
 * snowfield.
 */
export const MIST_WARM = Object.freeze({
    lean: 0.6, chroma: 2.0, neutral: 0.2, side: Object.freeze([-0.2, 0.9]), front: 0.6,
});
/**
 * The vapour seen from inside the mist (the Fog Line, Mistfall): pearly and high-key. Its
 * lightness is `bright` of the way from the shade haze's to the mist top's; its hue a cool pearl
 * (`pearl` of the way from the shade haze to the mist top), warming to cream (the top gilded by
 * the sun's colour, `cream`) only within about 35° of the sun's azimuth (`sunSide`, the cosine's
 * ramp, up to `side` of the way) and glowing toward the sun itself (`glow`, forward scatter in the
 * vapour); brighter looking up, by `up`, and by up to `top` more as its lit top nears overhead
 * (from 14 m to 2 m above the eye); darker and a little cooler looking down into its depth, by up
 * to `down`. Its density varies slowly: one octave of lattice noise along the view ray `grain`
 * metres out (cells as large), drifting with the mist, ±`vary` of its light. Inside the mist the
 * vapour is the air: `haze` of the clear haze under the zone's tide top is not counted there (so
 * the first rank, 45 m off, still stands as a ghost while trunks dissolve within 60 m).
 */
export const MIST_INTERIOR = Object.freeze({
    bright: 0.93,
    pearl: 0.4,
    cream: 0.55,
    sunSide: Object.freeze([0.62, 0.94]),
    side: 0.8,
    glow: 0.12,
    up: 0.25,
    top: 0.45,
    down: 0.3,
    grain: 25,
    vary: 0.07,
    haze: 1.0,
});
/**
 * How far below the tide (metres) the backdrop paints the mist's vapour: some way into the mist,
 * where its density has built up, not on the tide's plane. The haze runs only to that plane on any
 * ray that goes deeper (the backdrop's ray ends there), so a trunk sinking past it melts into the
 * very pixel painted round it.
 */
export const MIST_SEEN_DEPTH = MIST_DEPTH * 0.6;
/**
 * In the middle distance the air keeps some of a colour's hue as it pales it (pastel, not grey):
 * `keep` of the colour's own chroma comes back, and the air's own hue turned toward violet (the
 * shade haze times `violet`) lends it `tint` of the light's chroma, most where the haze is half
 * through, so R3 reads as a pastel and R4 as a blue-violet ghost, not one slate blue-grey.
 */
export const AIR_PASTEL = Object.freeze({
    keep: 0.8, tint: 0.75, violet: Object.freeze([1.3, 0.9, 1.0]),
});

/**
 * The mist's warm bounce on the bark fades over this many metres above its top (§2.4 says 25 with
 * the Bole's top at 38 m; the build's top stands 12 m lower, so the glow reaches as far up the
 * trunks at eye height as the spec's did).
 */
export const BOUNCE_HEIGHT = 35;
/**
 * The bounce as the painting needs it (§2.1: the Elder's shade half lit from below by the mist):
 * its colour `warm` of the way from the underglow to the sun's and then `ember` of the way on to
 * a deeper warm (the slate it lands on is blue, and only a warm well past cream turns it so), and
 * up to `eye` times more below the eye (full `below` metres under it, none `above` over it; on
 * bark facing the sun only `lit` of that), `dim` less over it: the floor fills more of the view of
 * bark below the eye and less of bark above, and the glow must read where the frame shows the
 * bark plunging toward it, against the cool shade above.
 */
export const BOUNCE = Object.freeze({
    warm: 0.7, ember: 0.6, eye: 0.6, lit: 0.35, dim: 0.6, below: 4, above: 3, glaze: 0.34,
});
/** The deeper warm the bounce leans to (linear rgb): a sunlit cream seen against blue shade. */
const BOUNCE_EMBER = [1.0, 0.62, 0.28];
/**
 * The sky's fill on bark: down below the eye the crowns and the trunks around hide more of the
 * sky, so its cool fill falls to `low` of itself `from` metres under the eye (full `to` metres
 * over it) and the mist's warm bounce beats it; over the eye it is the canopy's blue skylight,
 * cooled by `cool` (channel gains) so the shade above reads blue against the warm glow below.
 */
export const SKY_FILL_LOW = Object.freeze({
    low: 0.25, from: -6, to: 14, cool: Object.freeze([0.8, 0.94, 1.18]),
});

/** How much the bark's sheen sees of the mist's top, against its own light (seen low, hazed). */
export const SHEEN_FLOOR = 0.85;

/** The bounce's colour (BOUNCE: past the underglow toward the sun's, then toward a deeper warm). */
export const rbBounceColor = (u) => mix(
    mix(u.col.underglow, u.col.fleck, BOUNCE.warm),
    vec3(...BOUNCE_EMBER),
    BOUNCE.ember,
);

/** How far below the eye a height is, for the bounce (0 BOUNCE.above over it … 1 BOUNCE.below under it). */
export const rbBelowEye = (u, y) => float(1.0).sub(smoothstep(u.camY.sub(BOUNCE.below), u.camY.add(BOUNCE.above), y));

/**
 * The mist's warm bounce at a height (§2.4): BOUNCE's colour, fading over BOUNCE_HEIGHT metres
 * above the mist's top, lifted below the eye and dimmed above it (BOUNCE); `facing` (bark that
 * faces down takes more) and `away` (0 … 1, how far the bark is turned from the sun: the shade
 * side takes the whole lift). Shared by the trunks and the backdrop's ghost grove, so the two glow
 * alike.
 */
export function rbBounce(u, y, facing, away) {
    const above = clamp(y.sub(u.tide), 0.0, 400.0);
    const col = rbBounceColor(u);
    const below = rbBelowEye(u, y).toVar();
    const lift = below.mul(mix(float(BOUNCE.lit), float(1.0), away)).mul(BOUNCE.eye);
    const eye = lift.sub(float(1.0).sub(below).mul(BOUNCE.dim)).add(1.0);
    return col.mul(exp(above.div(-BOUNCE_HEIGHT))).mul(facing).mul(eye);
}

/**
 * The floor's glaze on satin bark below the eye: a broad reflection of the lit mist (its top's and
 * underglow's light, BOUNCE.glaze of it, fading over BOUNCE_HEIGHT above the mist), on the shade
 * side (`away`) most. Added to the bark's light, not multiplied by its albedo: on blue slate the
 * multiplied bounce alone only greys it, the glaze turns it warm (§2.1: the shade half lit from
 * below by a warm glow off the mist floor).
 */
export function rbGlaze(u, y, away) {
    const above = clamp(y.sub(u.tide), 0.0, 400.0);
    const glow = mix(mix(u.col.mistTop, u.col.underglow, 0.5), rbBounceColor(u), 0.5);
    const k = rbBelowEye(u, y).mul(mix(float(BOUNCE.lit), float(1.0), away)).mul(BOUNCE.glaze);
    return glow.mul(exp(above.div(-BOUNCE_HEIGHT)).mul(k));
}

/** The sky's fill at a height (SKY_FILL_LOW): its share, and over the eye its cooler blue. */
export const rbSkyFill = (u, y) => {
    const over = smoothstep(u.camY.add(SKY_FILL_LOW.from), u.camY.add(SKY_FILL_LOW.to), y);
    return mix(vec3(SKY_FILL_LOW.low), vec3(...SKY_FILL_LOW.cool), over);
};

/**
 * How much of a point's own light the mist over it has taken (0 above the vapour … 1 deep in it):
 * the sun's path down through the vapour's density ramp to it, in closed form. A trunk's foot
 * plunging into the mist loses its sunlit side, its sky and its warm bounce to the vapour's
 * diffuse light round it (MIST_DROWN_LIGHT of the mist top's): a silhouette melting into the
 * light, never a pale pillar standing in it.
 */
export function rbDrown(u, y) {
    const W = u.mistOnset.add(MIST_DEPTH).toVar();
    const h = clamp(u.tide.add(u.mistOnset).sub(y).div(W), 0.0, 40.0).toVar();
    const c = min(h, 1.0);
    const phi = c.mul(c).mul(0.5).add(max(h.sub(1.0), 0.0));
    return float(1.0).sub(exp(min(u.sigmaM.mul(W).mul(phi).div(max(u.sunDir.y, 0.2)), 30.0).negate()));
}
/** The light round a point drowned in the mist (rbDrown): this share of the mist top's own. */
export const MIST_DROWN_LIGHT = 0.8;

/**
 * The eye's height over the tide (metres) over which the mist top's pattern (billows, lees, pools)
 * comes up from nothing to full: an eye at the top is in its thin upper vapour, which veils the
 * pattern to a soft glow (the Fog Line's c = 7 at high water).
 */
export const MIST_SKIM = Object.freeze([-1, 5]);
/** The mist top's flat field (no light, no lee, the pools' mean): what its billows melt into far off. */
export const rbMistFlat = () => vec3(0.0, 0.0, MIST_POOLS.mean);

/**
 * The mist top's field along a downward direction (§4.4 item 4), where the ray meets the plane the
 * vapour is painted on (MIST_SEEN_DEPTH into the mist): vec3(light −1 … 1, lee 0 … 1, pool 0 … 1).
 * `billows` octaves of drifting, boiling lattice noise (MIST_BILLOWS), shaded by their slope to the
 * sun, and the sun's broad pools (MIST_POOLS), each melting into the flat field (rbMistFlat) where a
 * pixel covers too much of it; `billows: 0` is the flat field itself (no texture read). The
 * backdrop and every point sinking into the mist read it the same way along their own ray, so a
 * foot melts into the very pixel painted round it.
 */
export function rbMistField(u, dir, { billows = 2 } = {}) {
    if (!billows) return rbMistFlat();
    const B = MIST_BILLOWS;
    const downY = max(dir.y.negate(), 1e-3).toVar();
    const seenY = u.tide.sub(MIST_SEEN_DEPTH);
    const t = min(clamp(u.camPos.y.sub(seenY), 0.5, 1e4).div(downY), 1e5).toVar();
    const hit = u.camPos.xz.add(dir.xz.mul(t)).toVar();
    const foot = t.mul(u.pixelAngle).div(max(downY, 0.02)).toVar();
    const scale = u.mistGrain.mul(B.scale).toVar();
    const cells = foot.mul(scale).toVar();
    const graze = smoothstep(B.graze[0], B.graze[1], downY).toVar();
    const fine = float(1.0).sub(smoothstep(B.fade[0], B.fade[1], cells)).mul(graze).mul(u.billowK)
        .toVar();
    const p = hit.add(u.mistDrift.xy).mul(scale).toVar();
    // The step toward the sun's azimuth, in cells of either octave.
    const toSun = normalize(u.sunDir.xz).mul(B.slope).toVar();
    const boil1 = u.mistDrift.z.mul(B.boil[0]);
    let h = u.noise3(vec3(p, boil1)).x;
    let hs = u.noise3(vec3(p.add(toSun), boil1)).x;
    if (billows > 1) {
        const p2 = p.mul(B.second).add(vec2(17.3, 41.9)).toVar();
        const boil2 = u.mistDrift.z.mul(B.boil[1]).add(5.0);
        const fine2 = float(1.0).sub(smoothstep(B.fade[0], B.fade[1], cells.mul(B.second))).toVar();
        const n2 = u.noise3(vec3(p2, boil2)).y;
        const n2s = u.noise3(vec3(p2.add(toSun), boil2)).y;
        h = mix(h, mix(float(0.5), n2, fine2), B.weight);
        hs = mix(hs, mix(float(0.5), n2s, fine2), B.weight);
    }
    const hv = h.toVar();
    // Falling toward the sun: a front facing it; rising: a lee turned from it.
    const range = mix(float(B.slopeRange), float(B.slopeRange * MIST_BREAKOUT.soften), rbBreakout(u)).toVar();
    const slope = clamp(hv.sub(hs).div(range), -1.0, 1.0).mul(fine).toVar();
    // (The billows' own heads, MIST_BILLOWS.third: their slope's light only, so the lees keep
    // their broad blue.)
    let relief = null;
    if (billows > 1) {
        const p3 = p.mul(B.second * B.third).add(vec2(5.7, 23.1)).toVar();
        const boil3 = u.mistDrift.z.mul(B.boil[1] * 1.5).add(11.0);
        const fine3 = float(1.0).sub(smoothstep(B.fade[0], B.fade[1], cells.mul(B.second * B.third))).mul(fine);
        const n3 = u.noise3(vec3(p3, boil3)).x;
        const n3s = u.noise3(vec3(p3.add(toSun), boil3)).x;
        relief = clamp(n3.sub(n3s).div(range), -1.0, 1.0).mul(fine3).mul(B.relief);
    }
    const crest = smoothstep(B.ramp[0], B.ramp[1], hv).sub(0.5).mul(2.0).mul(fine);
    // (One octave, Low and Minimal: its lone round dips would read as craters, a lit far wall in a
    // dark ring, so its light comes mostly from the height and its lees are held lighter.)
    const crestK = billows > 1 ? B.crest : B.one.crest;
    const light = clamp(slope.mul(1 - crestK).add(crest.mul(crestK)), -1.0, 1.0)
        .mul(billows > 1 ? 1 : B.one.amp).toVar();
    // The lee: wherever the light falls (a slope turned from the sun, and the low ground between
    // billows as a whole, so a dip is one soft shadow, never a lit floor inside a dark ring).
    // (Pinned before the heads' light is added: an expression is emitted where it is read.)
    const lee = smoothstep(MIST_HOLLOW.from, 1.0, light.negate()).mul(billows > 1 ? 1 : B.one.lee).toVar();
    if (relief) light.assign(clamp(light.add(relief), -1.0, 1.0));
    // The sun's broad pools: where the sun ray from the mist crosses the canopy plane.
    const up = u.canopyY.sub(seenY).div(max(u.sunDir.y, 0.2));
    const q = hit.add(u.sunDir.xz.mul(up)).div(MIST_POOLS.tile).add(u.wind.mul(GAP_MASK.tile / MIST_POOLS.tile))
        .add(vec2(0.13, 0.57));
    const pooled = smoothstep(MIST_POOLS.cut[0], MIST_POOLS.cut[1], u.gap(q, float(MIST_POOLS.level)));
    // An eye skimming the top sees it through its own thin vapour: the pattern softens as the eye
    // sinks to it (MIST_SKIM), never a crisp floor with a lit crest streaking at its feet.
    const skim = smoothstep(MIST_SKIM[0], MIST_SKIM[1], u.camPos.y.sub(u.tide)).toVar();
    const poolFine = float(1.0).sub(smoothstep(MIST_POOLS.fade[0], MIST_POOLS.fade[1], foot)).mul(graze).mul(skim);
    return vec3(light.mul(skim), lee.mul(skim), mix(float(MIST_POOLS.mean), pooled, poolFine));
}

/**
 * A colour shaded by the mist top's field: lit by its fronts and pools against the flat top
 * (`kLift` of the way: fronts and pools brighter, lees dimmer; 1 on the flat field), and its lees
 * turned toward the shade haze's blue at their own lightness (`kHollow` of MIST_HOLLOW).
 */
export function rbMistShade(u, col, field, kLift, kHollow) {
    const flatLift = 1 + MIST_POOLS.gain * MIST_POOLS.mean;
    const x = field.x.toVar();
    const lift = max(x, 0.0).mul(MIST_BILLOWS.lit).sub(max(x.negate(), 0.0).mul(MIST_HOLLOW.dim)).add(1.0)
        .mul(field.z.mul(MIST_POOLS.gain).add(1.0))
        .div(flatLift);
    const lifted = col.mul(mix(float(1.0), lift, kLift)).toVar();
    // Where the sun's pools rest and on the lit fronts the vapour turns gold (MIST_GOLD).
    const gold = u.col.fleck.div(max(rbLuma(u.col.fleck), 1e-4)).sub(1.0).mul(MIST_GOLD.chroma).add(1.0);
    const pool = smoothstep(MIST_POOLS.mean, MIST_GOLD.full, field.z).mul(MIST_GOLD.pool);
    const goldK = min(pool.add(max(x, 0.0).mul(MIST_GOLD.front)), 1.0).mul(kLift)
        .mul(float(1.0).sub(u.pearl.mul(MIST_GOLD.pearl)));
    const lit = mix(lifted, max(gold, vec3(0.0)).mul(rbLuma(lifted)), goldK).toVar();
    const l = rbLuma(lit).toVar();
    const full = rbHollowBlue(u).toVar();
    const hue = mix(float(MIST_HOLLOW.hue[0]), float(MIST_HOLLOW.hue[1]), full);
    const blue = mix(float(MIST_HOLLOW.blue[0]), float(MIST_HOLLOW.blue[1]), full);
    const chroma = u.col.hazeShade.div(max(rbLuma(u.col.hazeShade), 1e-4)).sub(1.0).toVar();
    const long = max(length(chroma), 1e-4).toVar();
    const lent = chroma.mul(max(long, MIST_HOLLOW.chroma).div(long));
    const shadeHue = max(lent.mul(hue).add(1.0), 0.0).mul(l);
    return mix(lit, shadeHue, field.y.mul(kHollow).mul(blue));
}

/**
 * The mist floor's lit top along a downward direction (§4.4 item 4): cream, brighter toward the
 * sun, at the pools' mean lift, faintly tinted by the bark above (MIST_BLEED); then shaded by its
 * field (rbMistField: the billows' lit fronts and blue lees, the sun's pools).
 */
export function rbMistTop(u, dir, field) {
    const W = MIST_WARM;
    const forward = u.col.hazeSun.mul(rbHgMix(dot(dir, u.sunDir), float(0.6)).mul(0.25));
    const raw = u.col.mistTop.mul(MIST_TOP_LIGHT).add(forward);
    const mean = u.palette.element(int(PALETTE_ROWS.groupMean + 1)).xyz;
    const tint = mix(vec3(1.0), mean.div(max(rbLuma(mean), 1e-4)), MIST_BLEED);
    const base = raw.mul(tint).mul(1 + MIST_POOLS.gain * MIST_POOLS.mean).toVar();
    // A pale, neutral top leans to the sun's cream on its lit side (MIST_WARM).
    const top = u.col.mistTop;
    const neutral = float(1.0).sub(smoothstep(0.0, W.neutral, top.x.sub(top.z).div(max(top.z, 1e-3))));
    const flat = dir.xz.div(max(length(dir.xz), 1e-3));
    const side = smoothstep(W.side[0], W.side[1], dot(flat, normalize(u.sunDir.xz)));
    const lit = clamp(side.add(max(field.x, 0.0).mul(W.front)), 0.0, 1.0);
    const fleck = u.col.fleck.div(max(rbLuma(u.col.fleck), 1e-4));
    const cream = fleck.sub(1.0).mul(W.chroma).add(1.0).mul(rbLuma(base));
    const warmed = mix(base, max(cream, vec3(0.0)), neutral.mul(lit).mul(W.lean));
    return rbMistShade(u, warmed, field, float(1.0), float(1.0));
}

/**
 * The vapour seen from inside the mist (the Fog Line, Mistfall), MIST_INTERIOR: a cool, high-key
 * pearl, cream only toward the sun's azimuth, glowing toward the sun and toward its lit top
 * overhead (the more the nearer it is), a little darker looking down into its depth, its density
 * varying slowly along the ray.
 */
export function rbMistInterior(u, dir) {
    const I = MIST_INTERIOR;
    const bright = mix(rbLuma(u.col.hazeShade), rbLuma(u.col.mistTop), I.bright).toVar();
    const hue = (c) => c.mul(bright.div(max(rbLuma(c), 1e-4)));
    const pearl = hue(mix(u.col.hazeShade, u.col.mistTop, I.pearl));
    const flat = dir.xz.div(max(length(dir.xz), 1e-3));
    const side = smoothstep(I.sunSide[0], I.sunSide[1], dot(flat, normalize(u.sunDir.xz))).mul(I.side);
    const cream = hue(mix(u.col.mistTop, u.col.fleck, I.cream));
    const lit = mix(pearl, cream, side).toVar();
    // Its density, slowly varying along the ray (cells `grain` metres across, drifting with the mist).
    const q = u.camPos.add(dir.mul(I.grain)).div(I.grain);
    const at = vec3(
        q.x.add(u.mistDrift.x.div(I.grain)),
        q.z.add(u.mistDrift.y.div(I.grain)),
        q.y.add(u.mistDrift.z),
    );
    const vary = u.noise3(at).x.sub(0.5).mul(2 * I.vary).add(1.0);
    const near = float(1.0).sub(smoothstep(2.0, 14.0, u.tide.sub(u.camPos.y)));
    const up = smoothstep(-0.15, 0.6, dir.y).mul(near.mul(I.top).add(I.up));
    const down = smoothstep(0.0, 0.5, dir.y.negate()).mul(I.down).toVar();
    const deep = mix(lit, u.col.hazeShade.mul(rbLuma(lit).div(max(rbLuma(u.col.hazeShade), 1e-4))), down);
    const glow = u.col.fleck.mul(rbHgMix(dot(dir, u.sunDir), float(0.5)).mul(I.glow));
    return deep.mul(float(1.0).sub(down).add(up)).mul(vary).add(glow);
}

/**
 * Breaking out on top of the mist, the vapour's light under the haze's along the same ray
 * (MIST_BREAKOUT.cap of its luminance, rolled off softly from 0.8 of that), as far as the eye is
 * breaking out (`breakout`, rbBreakout unless given): the haze is brighter than anything in it.
 */
export function rbUnderHaze(u, col, haze, breakout = null) {
    const k = breakout || rbBreakout(u);
    const capL = rbLuma(haze).mul(MIST_BREAKOUT.cap).toVar();
    const knee = capL.mul(0.8).toVar();
    const span = max(capL.sub(knee), 1e-4);
    const l = max(rbLuma(col), 1e-4).toVar();
    const rolled = knee.add(span.mul(float(1.0).sub(exp(max(l.sub(knee), 0.0).div(span).negate()))));
    return col.mul(mix(float(1.0), min(l, rolled).div(l), k));
}

/**
 * The vapour the mist floor shows along a direction: its lit top shaded by `field` (rbMistTop), or
 * from inside the mist its interior. Which one is a branch on the camera alone (coherent over the
 * frame), so only a camera at the mist's top pays for both. With the air's light along the ray
 * (`haze`), an eye breaking out on top sees the vapour toward the horizon melt into it
 * (MIST_BREAKOUT).
 */
export function rbVapour(u, dir, field, haze = null) {
    const inside = rbMistInside(u).toVar();
    const out = vec3(0.0).toVar();
    If(inside.lessThan(0.999), () => {
        out.assign(rbMistTop(u, dir, field));
    });
    If(inside.greaterThan(0.001), () => {
        out.assign(mix(out, rbMistInterior(u, dir), inside));
    });
    if (!haze) return out;
    const B = MIST_BREAKOUT;
    const breakout = rbBreakout(u).toVar();
    const capped = rbUnderHaze(u, out, haze, breakout);
    const low = float(1.0).sub(smoothstep(B.low.eye[0], B.low.eye[1], u.camPos.y.sub(u.tide)));
    const far = float(1.0).sub(smoothstep(B.fade[0], mix(float(B.fade[1]), float(B.low.fade), low), dir.y.negate()));
    return mix(capped, haze, far.mul(breakout));
}

/** How far from the eye (metres) the haze begins: the air nearer than this is clear. */
export const AIR_CLEAR = 12;
/**
 * A ray climbing steeply toward the canopy crosses only the thin air under the crowns, in their
 * shade (no sunlit motes there): from a slope (its sine) of `from` to `to` its haze thins to `thin`
 * of the profile's and the tide's air gain fades away, so the dark lace overhead reads through it
 * as the frame's darkest broad band, never a grey ceiling.
 */
export const AIR_UPWARD = Object.freeze({ thin: 0.75, from: 0.12, to: 0.5 });

/**
 * Transmittance of the air from the camera (§4.4), as vec2 (haze, mist): the haze to the point
 * `hazeAt` (P unless given: the backdrop's ray ends at the plane it paints the mist on, and so
 * does the haze in front of anything sunk past it), the mist to P itself. The haze is closed form
 * through the height-falling profile (σA·exp(−(y − top)/Hs) from the zone's tide top, u.hazeY:
 * the haze stands still while the tide breathes, so the risen mist reads nearer, not hazier; the
 * tide clock's air gain thickens it on rays at and above the horizon; inside the mist the vapour
 * is the air, MIST_INTERIOR.haze), the mist through its density ramp from u.mistOnset over the
 * tide to MIST_DEPTH under it (the mean of the ramp along the ray, in closed form). Every exponent
 * is bounded.
 */
export function rbAirTransmittance2(u, P, hazeAt = null) {
    const Q = hazeAt || P;
    const V = Q.sub(u.camPos).toVar();
    const d = max(length(V), 1e-4).toVar();
    const Vy = V.y.div(d).toVar();
    const Hs = u.scaleHeight;
    // From the eye's own height (breath and all): integrated from anywhere else, a ray that
    // barely climbs would divide a finite difference by almost nothing at the horizon.
    const eyeY = u.camPos.y;
    const a0 = clamp(eyeY.sub(u.hazeY).div(Hs), -8.0, 40.0);
    const a1 = clamp(Q.y.sub(u.hazeY).div(Hs), -8.0, 40.0);
    const e0 = exp(max(a0, 0.0).negate()).toVar();
    const e1 = exp(max(a1, 0.0).negate()).toVar();
    // Above the tide top the haze falls off exponentially (closed form); below it, it holds at σA
    // over the share of the ray that runs there (from inside the mist, a ray that barely climbs
    // would otherwise meet no haze at all and part from the level one in a line at the horizon),
    // less what the mist's own vapour stands for when the camera is in it.
    const clear = float(1.0).sub(rbMistInside(u).mul(MIST_INTERIOR.haze)).toVar();
    // A ray that barely climbs: the haze at the camera's height over the whole distance (under the
    // tide top, as clear of the vapour's share as a slanting ray is, so the two meet at the horizon).
    const level = u.sigmaA.mul(mix(e0, clear, step(eyeY, u.hazeY))).mul(d);
    const VyS = select(Vy.lessThan(0.0), min(Vy, -1e-3), max(Vy, 1e-3)).toVar();
    const lowY = min(eyeY, Q.y);
    const highY = max(eyeY, Q.y);
    const underTide = max(u.hazeY.sub(lowY), 0.0).sub(max(u.hazeY.sub(highY), 0.0)).div(max(highY.sub(lowY), 1e-4));
    const slanted = u.sigmaA.mul(Hs).mul(e0.sub(e1)).div(VyS)
        .add(u.sigmaA.mul(d).mul(clamp(underTide, 0.0, 1.0)).mul(clear));
    // The tide's air gain, on rays at and above the horizon only: the risen mist below reads
    // nearer and brighter, never hazier. A ray climbing steeply toward the canopy crosses only
    // the thin air under the crowns (AIR_UPWARD).
    const upward = smoothstep(AIR_UPWARD.from, AIR_UPWARD.to, Vy).toVar();
    const gain = mix(float(1.0), u.airGain, smoothstep(-0.1, 0.05, Vy).mul(float(1.0).sub(upward)))
        .mul(mix(float(1.0), float(AIR_UPWARD.thin), upward));
    // The first AIR_CLEAR metres are clear (the haze builds with depth: the trunks nearest the eye
    // keep their darks against the luminous air instead of standing behind a veil of it).
    const clearNear = clamp(float(1.0).sub(float(AIR_CLEAR).div(d)), 0.0, 1.0);
    const tauA = select(abs(Vy).greaterThan(1e-3), slanted, level).mul(gain).mul(clearNear);
    // The mist's ramp h = (tide + onset − y)/W, clamped to 0..1; Φ(h) = ∫₀ʰ ramp is its integral.
    const dM = hazeAt ? max(length(P.sub(u.camPos)), 1e-4) : d;
    const W = u.mistOnset.add(MIST_DEPTH).toVar();
    const top = u.tide.add(u.mistOnset);
    const h0 = clamp(top.sub(eyeY).div(W), -40.0, 40.0).toVar();
    const h1 = clamp(top.sub(P.y).div(W), -40.0, 40.0).toVar();
    const phi = (h) => {
        const c = clamp(h, 0.0, 1.0);
        return c.mul(c).mul(0.5).add(max(h.sub(1.0), 0.0));
    };
    const dh = h1.sub(h0).toVar();
    const meanSlant = abs(phi(h1).sub(phi(h0))).div(max(abs(dh), 1e-4));
    const meanLevel = clamp(h0.add(h1).mul(0.5), 0.0, 1.0);
    const mean = select(abs(dh).greaterThan(0.004), meanSlant, meanLevel);
    const tauM = u.sigmaM.mul(dM).mul(mean);
    return vec2(exp(min(max(tauA, 0.0), 30.0).negate()), exp(min(max(tauM, 0.0), 30.0).negate()));
}

/** Transmittance of the haze and the mist together, from the camera to a point. */
export function rbAirTransmittance(u, P) {
    const T = rbAirTransmittance2(u, P);
    return T.x.mul(T.y);
}

/**
 * A colour seen through transmittances T (haze, mist): the mist's vapour first, then the light in
 * front of it (the haze's, or from inside the mist the vapour's own).
 */
export function rbAirOver(col, T, front, vapour) {
    const seen = col.mul(T.y).add(vapour.mul(float(1.0).sub(T.y)));
    return seen.mul(T.x).add(front.mul(float(1.0).sub(T.x)));
}

/**
 * The share of the ray from the camera to P that the haze runs over: all of it, unless P lies
 * below the plane the backdrop paints the mist's vapour on (MIST_SEEN_DEPTH under the tide); then
 * only to that plane, where the backdrop's own ray down ends (from at least half a metre above it).
 */
export function rbMistReach(u, P, buried = null) {
    const eyeY = u.camPos.y;
    const seenY = u.tide.sub(MIST_SEEN_DEPTH);
    const plane = max(eyeY.sub(seenY), 0.5).div(max(eyeY.sub(P.y), 1e-3));
    // At low tide the mist plane can be below the ground. Finish the
    // haze ray there too, or the end of the trunk leaves a pale cap.
    return buried ? mix(min(plane, 1.0), plane, buried) : min(plane, 1.0);
}

/**
 * The mist's top seen through the haze, finished: the haze over it carries the field's light
 * (MIST_AIR_PATTERN, as far as it veils the top: `Tx` is the haze's transmittance), then the light
 * rolls off against the air's in front of it (MIST_LIFT). `w` is how much of the pixel is the
 * mist's vapour (a point sunk into it); a pixel with none is untouched.
 */
export function rbMistAir(u, over, field, Tx, front, w) {
    const near = smoothstep(MIST_AIR_PATTERN.fade[0], MIST_AIR_PATTERN.fade[1], Tx);
    const veil = float(1.0).sub(Tx).mul(near).mul(w)
        .toVar();
    const kLift = veil.mul(MIST_AIR_PATTERN.pattern);
    const kHollow = mix(veil, w.mul(near), rbHollowBlue(u)).mul(MIST_AIR_PATTERN.hollow);
    const shaded = rbMistShade(u, over, field, kLift, kHollow).toVar();
    const cap = rbLuma(front).mul(MIST_LIFT.lift);
    const knee = cap.mul(MIST_LIFT.knee).toVar();
    const span = max(cap.sub(knee), 1e-4);
    const l = max(rbLuma(shaded), 1e-4).toVar();
    const rolled = knee.add(span.mul(float(1.0).sub(exp(max(l.sub(knee), 0.0).div(span).negate()))));
    const capped = shaded.mul(min(l, rolled).div(l)).toVar();
    // MIST_PEAK, from the light under the pattern (or its knee, if higher).
    const m = max(rbMax3(capped), 1e-5).toVar();
    const knee0 = max(float(MIST_PEAK.knee), rbMax3(over)).toVar();
    const roll = max(float(MIST_PEAK.peak).sub(knee0), MIST_PEAK.roll).toVar();
    const top = knee0.add(roll.mul(float(1.0).sub(exp(max(m.sub(knee0), 0.0).div(roll).negate()))));
    const kept = capped.mul(min(m, top).div(m)).toVar();
    const seenMist = smoothstep(MIST_PEAK.fade[0], MIST_PEAK.fade[1], Tx);
    return mix(shaded, mix(kept, rbRollOff(kept, MIST_PEAK), seenMist), w);
}

/**
 * A colour seen through the air from the camera to the point P (§4.4): the haze in front, then,
 * for a point down in the mist floor, the mist itself. A point sinking into the mist fades into
 * its vapour as the mist's own transmittance along its ray falls (its ramp in closed form, so a
 * trunk's foot plunges on into the vapour as a fading ghost, never ending on one line); the vapour
 * it fades into is the mist's top as the backdrop paints it along this very ray (rbMistField with
 * `billows` octaves, read only where the point is under the mist's top), and the haze in front of
 * it runs only as far as the backdrop's own ray down, so a foot lost in the mist is exactly the
 * pixel painted round it. The haze over the vapour carries the billows' light (rbMistAir). From
 * inside the mist there is no top: the vapour is the mist's interior, the air runs all the way,
 * and the light in front of a point is the vapour's own. `pre` hands in what the caller already
 * has along P's direction: { inscatter, vapour (the mist's light along it), field (its field) };
 * `opaque` says P is the vapour itself (the backdrop's ray down). Away from the mist, in the middle
 * distance, the haze leaves some of the colour's hue and lends it the air's own (AIR_PASTEL).
 */
export function rbAir(u, col, P, pre = null, {
    billows = 2, opaque = false, share = null, roots = false,
} = {}) {
    const inside = rbMistInside(u).toVar();
    // Fade the last few metres of each trunk into the billow behind
    // it. A perfect clear drains that veil to reveal the buttresses.
    const buried = roots ? float(1).sub(smoothstep(0, 7.5, P.y)).mul(float(1).sub(u.drain)).toVar() : null;
    const reach = mix(rbMistReach(u, P, buried), float(1.0), inside);
    const seen = u.camPos.add(P.sub(u.camPos).mul(reach));
    const T = rbAirTransmittance2(u, P, seen).toVar();
    if (buried) T.y.mulAssign(float(1).sub(buried));
    let inscatter;
    let vapour;
    let field;
    if (pre) {
        ({ inscatter, vapour } = pre);
        field = pre.field || rbMistFlat();
    } else {
        const dir = P.sub(u.camPos).normalize().toVar();
        inscatter = rbInscatter(u, dir).toVar();
        field = vec3(rbMistFlat()).toVar();
        if (billows > 0) {
            // The billows are read only where a point is under the mist's top (from inside the
            // mist there is no top to ripple).
            If(P.y.lessThan(u.tide.add(u.mistOnset)).and(inside.lessThan(0.999)), () => {
                field.assign(rbMistField(u, dir, { billows }));
            });
        }
        vapour = rbVapour(u, dir, field, inscatter).toVar();
    }
    // (Handed back on request: what else lies along this ray sees the same air.)
    if (share) Object.assign(share, { inscatter, vapour });
    const front = mix(inscatter, vapour, inside).toVar();
    const over = rbAirOver(col, T, front, vapour).toVar();
    // How much of the pixel is the mist's vapour (none from inside: there it is the air).
    const sunk = opaque ? float(1.0) : float(1.0).sub(T.y);
    const w = sunk.mul(float(1.0).sub(inside)).toVar();
    const midway = T.x.mul(float(1.0).sub(T.x)).mul(float(1.0).sub(w)).toVar();
    const violet = u.col.hazeShade.mul(vec3(...AIR_PASTEL.violet));
    const tint = violet.sub(vec3(rbLuma(violet))).div(max(rbLuma(violet), 1e-4)).mul(rbLuma(over));
    // (Times the mist's own transmittance: a colour the vapour hides never leaks its hue.)
    const pastel = col.sub(vec3(rbLuma(col))).mul(AIR_PASTEL.keep).add(tint.mul(AIR_PASTEL.tint)).mul(midway)
        .mul(T.y);
    return rbMistAir(u, over.add(pastel), field, T.x, front, w);
}

/** How much of the canopy plane the crowns cover where no field is baked (the rest is sky). */
const CANOPY_COVER = 0.72;
/** How far below the canopy plane (metres) a trunk starts to dissolve into it (twice: its shade). */
export const CANOPY_SHADE = 14;
/**
 * A limb's dissolving top turns from the crowns' leaves alone to the canopy as the backdrop paints
 * it (openings and all) over its whole band, so its tube ends in the very pixel painted round it; a
 * trunk's lets the openings in only `trunkOpen` of the way (a trunk ends in its own crown: under a
 * gap its top melts into leaves, never sawn off in open air); the crowns' shade on it comes in over
 * at least `shade` metres.
 */
export const CANOPY_TOP = Object.freeze({ shade: 6, trunkOpen: 0.3 });
/**
 * A limb melts into the leaves over the last of its length, from this share of it on (whatever
 * height it is seen from: a branch runs into the foliage, never ends in open air).
 */
export const LIMB_INTO = 0.45;
/**
 * Up in the crowns a limb stands in their shade: from `from` metres under the canopy plane (fully
 * at `to`) its light falls to `light` and its colour keeps `chroma` of its saturation, so the limbs
 * read as dark lines running into the leaves, never lit, striped poles.
 */
export const LIMB_SHADE = Object.freeze({
    from: 40, to: 22, light: 0.5, chroma: 0.5,
});
/** The same for the far grove (its tops seen from below melt into the lace over a longer climb). */
export const CANOPY_SHADE_FAR = 30;
/**
 * Those bands shrink as the eye nears the canopy: to the eye's height under it over `ref` metres
 * of them, never under `least` of them; from inside the mist they are `mist` times as long (the
 * canopy is lost in the vapour, so a trunk's top dissolves upward into it long before its
 * silhouette could end against the pearl).
 */
export const CANOPY_FADE_NEAR = Object.freeze({ ref: 60, least: 0.6, mist: 2.5 });
/**
 * The canopy as foliage seen from below (rbCanopy): dark clumps of leaves against the bright sky.
 *  - The leaves are a signed field (bakeCrownField: metres to the leaves' edge, + in the leaves):
 *    round clumps in leaf masses through every crown, ragged by pointed sprays of leaves, the
 *    channels of crown shyness between the crowns. It is read at the pixel's footprint (`bias`
 *    mips over it; the geometric mean of the footprints across and down the ray) and the sky
 *    shows where it falls under `cut` metres (+ more sky), its edge `aa` pixels soft whatever the
 *    distance: crisp, scalloped convex arcs and pointed sprays, never a blurred iso-line.
 *  - The crown tile is laid in cells (texture bombing: each cell turned a quarter turn or mirrored,
 *    one of eight ways, and shifted by a hash of its place), and every cell's edges blended over
 *    `seam` metres into three more lattices of cells offset half a cell along x, along z and both
 *    (each weighing nothing at its own edges), so no repeat lines up and no seam shows.
 *  - Near, where a leaf is more than a pixel, the leaf lace (bakeLeafLace, read `ragBias` mips over
 *    the footprint: whole blades, never pixel grain) rags the edge with single lanceolate leaves
 *    (`rag` metres of its detail either way).
 *  - No opening narrower than `least` pixels (the first at the Bole, the second just under the
 *    canopy) is drawn: the field holds every opening's half-width (its widest disc of sky), and an
 *    opening whose half-width falls under half of `least` pixels (down the ray, where a slanting
 *    opening is thinnest on screen; pixels of a frame `rows` tall at most, so a smaller drawing
 *    buffer draws the same openings) closes (from 1.5 times it), so
 *    never a hairline vein nor a scatter of white chips: the canopy closes far off by its openings
 *    dropping out whole, never by its edges blurring.
 *  - The cut rises by `under` metres just under the canopy (the Limb Storey and Crown Light: more
 *    sky; from `near[0]` metres under the canopy, fully at `near[1]`); a slanting ray crosses more
 *    leaves, so it falls by `layers` metres per unit of cot(elevation): the canopy closes toward the
 *    horizon and opens toward the zenith.
 *  - The leaves: dark crown green (`light` of it: the first far below the canopy, where more
 *    leaves stand overhead and less light comes through, the second just under it; each leaf mass
 *    its own tone within ±`tone`),
 *    darker toward a clump's heart (to `core[2]` of it from `core[0]` to `core[1]` metres in), lit
 *    through by the sun above (`through[0]` of the way to the backlit green, `through[1]` of that
 *    by the forward scatter, `through[2]` less in a clump's thick heart), and
 *    the leaves nearest an opening (`rim` metres, or a pixel and a half if wider) lit through toward
 *    their backlit edge (#6E9A4A at the Bole) by the forward scatter (`rimLit` of the way at most);
 *    where single leaves resolve only the leaves themselves are lit (`fringe`: the lace from
 *    `fringe[0]` to `fringe[1]`; far, `fringe[2]` of the rim): a fringe of lit leaves, never a band
 *    tracing the opening. The mass glows toward the sun (up to 1 + `glow`). The crowns' limbs (the
 *    field's G) are dark lines across the openings (`limbs[0]` of the way to the leaves' darkest;
 *    none in the crown gap's heart, where they would read as cracks in the light, nor where a
 *    pixel covers over `limbFoot[1]` metres, from `limbFoot[0]`: a limb thinner than a couple of
 *    pixels draws hairline cracks) and faintly over the leaves (`limbs[1]`). Round the crown gap's
 *    heart its light comes through the leaves (`heartLit` of the way to their backlit green).
 *  - Through an opening: the sky, Skylight low and the zone's zenith azure overhead (from a sine of
 *    `zenith[0]` to `zenith[1]`), `lift` brighter far below the canopy (gone half-way up the
 *    near band, none from the Limb Storey's middle up: a glow
 *    seen through the haze, light coming in), up to `sunGap` brighter toward the sun; only the
 *    openings toward the sun (the narrow forward scatter from `toward[0]` to `toward[1]`) whiten,
 *    `whiten` of the way to the light grade's cream.
 *  - Along the ray the canopy reads to `seen[0]` metres and melts into its own mean by `seen[1]`
 *    (`seen[2]` just under the canopy, where the band runs down to the horizon): dark leaves with
 *    `farOpen` of sky; that mean then melts into the air's own light along the ray over `seen[2]`
 *    to `seen[3]` (so the far band ends in the haze, never on a step); just under the canopy the
 *    openings close from `closeFar[0]` to `closeFar[1]` metres along the ray. In a pearly zone (u.pearl: the
 *    Fog Line, Mistfall) those distances are `pearl` as long, no opening shows and the canopy is
 *    `faint[0]` of the way to the shade haze at `faint[1]` of its light: a faint shadow high in the
 *    pearl.
 *  - The air under a sunlit canopy is lit through its leaves: the canopy as seen is graded by
 *    `understory` (green-gold; not in a pearly zone), up steeply only (from a ray's sine
 *    `understoryUp`[0] to [1]: lower rays are the haze's own).
 *  - Farther than single leaves resolve, the clumps' edges rag over `fringeFar`[1] pixels with a
 *    noise of `fringeFar`[0] pixels' period (never a cloud's smooth rim).
 *  - Each mass hangs as a dome (`relief`): the field read `step` metres (or `px` pixels, if more)
 *    either way along the sun's azimuth, at that step's own level, gives its slope toward the sun;
 *    over the last `depth` metres of its rim (its heart stays level: no crease down its middle) the
 *    rim facing the sun glows `lit` of the way to the backlit green (the first looking away from
 *    the sun, the second toward it) and the rim turned away falls `shade` darker (`depth` and
 *    `shade`: far below the canopy, then just under it, where a dome is seen whole). The storeys under
 *    the canopy (CANOPY_MID, CANOPY_UNDER) are domed the same way, and a trunk rising past one goes
 *    into its clusters' undersides: up to `hang` metres under its plane in a cluster's heart
 *    (reached `hangIn` metres in), softly over `soft` metres, never at one level line.
 *  - Low and Minimal (`lite`) keep the picture on fewer reads: no leaf lace (the field's sprays rag
 *    the edges alone), no crown-gap lobes, no relief and no storeys; the size test is the same
 *    field's. With no bloom to lift the dark leaves against the bright sky (its halation), their
 *    leaves are `liteLift` as light.
 */
export const CANOPY = Object.freeze({
    bias: 0.0,
    aa: 0.9,
    seam: 6,
    rag: 0.42,
    ragBias: 0.75,
    least: Object.freeze([4, 3.5]),
    rows: 1080,
    cut: -0.3,
    under: 0.5,
    near: Object.freeze([70, 20]),
    layers: 0.16,
    layersDeep: 0.42,
    light: Object.freeze([0.55, 1.0]),
    halo: Object.freeze([0.14, 2.2]),
    understory: Object.freeze([0.93, 1.2, 0.8]),
    understoryUp: Object.freeze([0.28, 0.45]),
    fringeFar: Object.freeze([4, 3]),
    liteLift: 1.6,
    tone: 0.2,
    clusters: Object.freeze({ tile: 48, shade: 0.34, lit: 0.22 }),
    relief: Object.freeze({
        step: 1.4,
        px: 2.5,
        depth: Object.freeze([2.6, 5.5]),
        lit: Object.freeze([0.35, 0.75]),
        shade: Object.freeze([0.45, 0.62]),
        hang: 5,
        hangIn: 3,
        soft: 1.2,
    }),
    core: Object.freeze([0.4, 2.2, 0.82]),
    through: Object.freeze([0.42, 0.5, 0.7]),
    rim: 0.3,
    rimLit: 1.1,
    rimBase: 0.25,
    rimPx: 4.5,
    fringe: Object.freeze([0.45, 0.75, 0.55]),
    glow: 0.75,
    limbs: Object.freeze([0.9, 0.3]),
    limbFoot: Object.freeze([0.1, 0.25]),
    heartLit: 0.4,
    zenith: Object.freeze([0.15, 0.85]),
    lift: 3.6,
    sunGap: 0.6,
    toward: Object.freeze([0.45, 0.9]),
    whiten: 0.6,
    seen: Object.freeze([230, 290, 600, 900]),
    closeFar: Object.freeze([110, 200]),
    pearl: 0.45,
    faint: Object.freeze([0.7, 0.75]),
    farOpen: 0.05,
});
/**
 * The crowns' lower storey (rbCanopy): leaf clusters `drop` metres under the canopy plane, its
 * pattern scaled by `scale` and shifted by `shift`, `sparse` metres of its field cut away (only
 * the clusters' hearts stand), `dark` of the leaves' light, its rim `rim` of the backlit edge,
 * melting out from `seen`[0] to [1] metres along the ray.
 */
/**
 * A far trunk's own tone (rbBark, the far draw): ±`value` of its albedo, and up to `warm` toward warm
 * (or as much toward cool), hashed from its seed; and its own share of the haze in front of it,
 * `haze`[0] … [1] of the air's (from `over` metres above the mist's top up).
 */
export const BARK_TONE = Object.freeze({
    value: 0.15, warm: Object.freeze([0.06, 0.0, -0.06]), haze: Object.freeze([0.6, 1.1]), over: 12,
});
/**
 * A far trunk is a column standing in bright air with the sun to its right and a little behind
 * it (rbBark, the far draw): its sun side's edge takes the sunlit haze wrapping round it (the
 * zone's sunlit haze, `k` times its forward scatter toward the sun at g = `g`, over the edge's
 * last `edge` power of 1 − N·V, from a sun side of `side`[0] to [1]), a warm sliver that rounds
 * the pole; its shade side keeps only `shadeSheen` of the satin's sheen (two bright hairlines, one
 * down either edge, read as glass pipes) and its body falls toward the shade by `shade` (the
 * ambient on bark turned from the sun): lit on one side, cool on the other, never a tube.
 */
export const GROVE_RIM = Object.freeze({
    k: 0.85, g: 0.45, edge: 2.2, side: Object.freeze([0.55, 0.95]), shadeSheen: 0.08, shade: 0.55,
});
/**
 * The crowns' middle storey (rbCanopy), between the canopy plane and the lower storey: the same
 * fields as CANOPY_UNDER (below), denser and lighter, so the crowns stand in three depths.
 */
export const CANOPY_MID = Object.freeze({
    drop: 12,
    scale: 0.86,
    shift: Object.freeze([5.3, 29.7]),
    sparse: 0.45,
    dark: 0.92,
    rim: 0.7,
    seen: Object.freeze([200, 340]),
    near: Object.freeze([8, 22]),
});
export const CANOPY_UNDER = Object.freeze({
    drop: 24,
    scale: 0.72,
    shift: Object.freeze([17.3, 41.9]),
    sparse: 0.9,
    dark: 0.85,
    rim: 0.6,
    seen: Object.freeze([180, 320]),
    near: Object.freeze([16, 34]),
});
/** The backlit edge of a leaf: the crown's green, translucent, a little warm (#6E9A4A at the Bole). */
const BACKLIT_GAIN = 3.6;
const BACKLIT_WARM = [0.06, 0.09, 0.0];
/**
 * The crown gap above the card (§2.6): one opening of sky-white light (`white` of the way from
 * the sky to the zone's light grade, times `gain`, at its centre; the sky at its rim) behind dark
 * lace, centred straight ahead at `elevation` degrees and `radius` times the lens's vertical
 * half-tangent across (so it is the same size on any screen), at full strength on an upright
 * screen and `landscape` of it on a wide one. Toward its heart the canopy's cut rises by `open`
 * metres, so clump after clump falls away and the gap is ringed by their silhouettes (never a blob
 * cut by a noise).
 */
export const CROWN_GAP = Object.freeze({
    elevation: 42, radius: 0.26, soft: 0.5, landscape: 0.3, white: 0.6, gain: 1.2, open: 2.4,
});

/**
 * The crown field's texel coordinates (tiles) for a point of the canopy plane `g` (tiles) in a
 * cell of the bombing lattice: the cell's eight-way turn (quarter turns and a mirror) about its
 * centre, and its shift, from a hash of the cell and `salt`.
 */
const crownCell = (g, salt) => {
    const cell = floor(g);
    const f = fract(g).sub(0.5);
    const h = rbHash21(cell.add(vec2(salt, 41.3)));
    const k = floor(h.mul(8.0));
    const quarter = floor(k.mul(0.5));
    const flip = k.sub(quarter.mul(2.0)).mul(2.0).sub(1.0);
    const fx = f.x.mul(flip);
    const a = quarter.mul(Math.PI / 2);
    const c = floor(cos(a).add(0.5));
    const s = floor(sin(a).add(0.5));
    const shift = vec2(rbHash21(cell.add(vec2(71.1, salt))), rbHash21(cell.add(vec2(salt, 97.7))));
    return vec2(fx.mul(c).sub(f.y.mul(s)), fx.mul(s).add(f.y.mul(c))).add(shift);
};

/** The storeys under the canopy plane, farthest first (rbStoreys), and their lattices' salts. */
const STOREYS = Object.freeze([CANOPY_MID, CANOPY_UNDER]);
const STOREY_SALTS = Object.freeze([[71.9, 53.3], [83.1, 97.3]]);
/**
 * How far (metres of the crown field) a storey's clusters are cut back as the eye climbs to it
 * (its `near` band): more than a cluster's deepest heart, so at the band's start none is left.
 */
const STOREY_THIN = 7;

/**
 * A storey's leaves (rbStoreys, the tiers with the canopy's relief): inside a mass, boughs `tile`/4
 * metres across (a band of the fBm, from `hollow`[0] to [1]) stand beside hollows `shade` darker,
 * a leaf-scale speckle of ±`fine`/2 on both, and where another band passes `sun` the sun comes
 * through a bough (`lit` of the way to the backlit leaf, more toward the sun).
 */
export const STOREY_LEAVES = Object.freeze({
    tile: 22, hollow: Object.freeze([0.4, 0.6]), shade: 0.6, fine: 0.7, sun: Object.freeze([0.56, 0.8]), lit: 0.6,
});

/**
 * The storeys of leaf clusters under the canopy plane along a view ray (STOREYS: CANOPY_MID, then
 * CANOPY_UNDER, the nearer laid last), each nearer, sparser and darker than the one above it, its
 * own pattern (scaled, shifted), rimmed with light toward the sun and domed by its relief
 * (CANOPY.relief): the crowns read in layers that part as the camera breathes and climbs, never one
 * flat ceiling. Each is seen through its own, nearer air (`pre`: the air's inscatter and vapour
 * along the ray), read only where it can show and laid over `base` (what the ray sees behind it).
 * The backdrop lays them over the canopy; a trunk that rises past a storey's plane lies behind it
 * (`beyondY`, the height the ray ends at: a storey hides it only where the ray crosses the storey's
 * plane first), so the trunks climb into the crowns, never through them, and the leaves over a
 * trunk are the very leaves painted beside it. One Loop over the storeys: the body (its field
 * reads and its air) is written once.
 * @param {object} u    the shared uniforms (with textures)
 * @param {object} dir  unit view direction (vec3 node)
 * @param {object} pre  { inscatter, vapour } along dir
 * @param {object} base  what the ray sees behind the storeys (vec3 node)
 * @param {object} [options]
 * @param {boolean} [options.relief]  the clusters' relief toward the sun
 * @param {object} [options.solid]  how far a trunk's dissolving top fills the canopy (none of the storeys then)
 * @param {object} [options.beyondY]  the height of what the ray ends on (float node), if not the sky
 * @returns {object} vec3 node: `base` with the storeys laid over it
 */
export function rbStoreys(u, dir, pre, base, { relief = true, solid = null, beyondY = null } = {}) {
    const C = CANOPY;
    const RL = C.relief;
    const T = CANOPY_CROWNS.tile;
    const R = CANOPY_CROWNS.range;
    const texel = T / u.tex.crowns.image.width;
    const upY = max(dir.y, 1e-3).toVar();
    const cot = sqrt(max(float(1.0).sub(upY.mul(upY)), 0.0)).div(upY).toVar();
    const under = smoothstep(u.canopyY.sub(C.near[0]), u.canopyY.sub(C.near[1]), u.camPos.y);
    const lightOf = u.col.crown.mul(mix(float(C.light[0]), float(C.light[1]), under)).toVar();
    const cosSun = dot(dir, u.sunDir).toVar();
    const glow = rbHgMix(cosSun, float(0.75)).mul(C.glow).add(1.0).toVar();
    const forward = rbHgMix(cosSun, float(0.5)).toVar();
    const backlit = u.col.crown.mul(BACKLIT_GAIN).add(vec3(...BACKLIT_WARM)).toVar();
    const sunFlat = normalize(u.sunDir.xz).toVar();
    const out = vec3(base).toVar();
    Loop({
        start: int(0), end: int(STOREYS.length), type: 'int', condition: '<', name: 'sy',
    }, ({ sy }) => {
        // (Each storey's constants, picked by the index.)
        const second = sy.equal(1);
        const pick = (key) => select(second, float(STOREYS[1][key]), float(STOREYS[0][key]));
        const pick2 = (key, j) => select(second, float(STOREYS[1][key][j]), float(STOREYS[0][key][j]));
        const salt = (j) => select(second, float(STOREY_SALTS[1][j]), float(STOREY_SALTS[0][j]));
        const scale = pick('scale').toVar();
        const yS = u.canopyY.sub(pick('drop')).toVar();
        const tU = max(yS.sub(u.camPos.y), 1.0).div(upY).toVar();
        const atU = u.camPos.add(dir.mul(tU)).toVar();
        // (It thins out as the eye climbs near it: from just under it, its clusters would be slabs.
        // Thinned, never faded: its clusters shrink and drop out whole (STOREY_THIN), so no
        // half-seen leaves ever hang over a trunk as a ghost.)
        const above = yS.sub(u.camPos.y);
        const nearK = smoothstep(pick2('near', 0), pick2('near', 1), above).toVar();
        let shows = float(1.0).sub(smoothstep(pick2('seen', 0), pick2('seen', 1), tU))
            .mul(float(1.0).sub(u.pearl));
        if (beyondY) shows = shows.mul(step(yS.sub(RL.hang + RL.soft), beyondY));
        if (solid) shows = shows.mul(float(1.0).sub(solid));
        shows = shows.toVar();
        If(shows.mul(nearK).greaterThan(0.001), () => {
            const footU = tU.mul(u.pixelAngle).mul(inversesqrt(upY)).mul(scale).toVar();
            const lodU = clamp(log2(footU.div(texel)).add(C.bias), 0.0, 9.0);
            const gU = atU.xz.mul(scale).add(vec2(pick2('shift', 0), pick2('shift', 1))).div(T).toVar();
            const s0 = salt(0).toVar();
            const s1 = salt(1).toVar();
            const read = (gIn, lodIn) => {
                const fU = fract(gIn).sub(0.5);
                const ux = smoothstep(0.0, C.seam, float(0.5).sub(abs(fU.x)).mul(T)).toVar();
                const uz = smoothstep(0.0, C.seam, float(0.5).sub(abs(fU.y)).mul(T)).toVar();
                const f = u.crowns(crownCell(gIn, s0), lodIn).mul(ux.mul(uz)).toVar();
                If(ux.lessThan(0.999).or(uz.lessThan(0.999)), () => {
                    f.addAssign(u.crowns(crownCell(gIn.add(0.5), s1), lodIn).mul(float(1.0).sub(ux.mul(uz))));
                });
                return f;
            };
            const dU = read(gU, lodU).x.mul(2 * R).sub(R).sub(pick('sparse')).add(cot.mul(C.layers))
                .sub(float(1.0).sub(nearK).mul(STOREY_THIN))
                .toVar();
            const wU = footU.mul(C.aa);
            const rimU = float(1.0).sub(smoothstep(0.0, max(float(C.rim), footU.mul(1.5)), dU));
            const c = mix(lightOf.mul(pick('dark')).mul(glow), backlit.mul(glow), rimU.mul(min(forward.mul(C.rimLit), 1.0)).mul(pick('rim')))
                .toVar();
            if (relief) {
                const reachU = max(float(RL.step), footU.mul(RL.px)).toVar();
                const lodRU = clamp(log2(reachU.div(texel)), 0.0, 9.0).toVar();
                const offU = sunFlat.mul(reachU.div(T)).toVar();
                const tiltU = clamp(read(gU.sub(offU), lodRU).x.sub(read(gU.add(offU), lodRU).x).mul(R).div(reachU), -1.0, 1.0)
                    .toVar();
                const bevelU = exp(max(dU, 0.0).div(-RL.depth[0])).toVar();
                const litK = mix(float(RL.lit[0]), float(RL.lit[1]), forward);
                c.assign(mix(c, backlit.mul(glow), max(tiltU, 0.0).mul(bevelU).mul(litK)));
                c.mulAssign(float(1.0).sub(max(tiltU.negate(), 0.0).mul(bevelU).mul(RL.shade[0])));
            }
            if (relief) {
                // (Inside a storey's mass, its leaves: boughs a few metres across standing lit beside
                // the dark hollows between them, a finer speckle of leaf on both, sunlit where the
                // light comes through: STOREY_LEAVES. A mass is foliage, never one flat slab of green.
                // Read at an explicit level: the backdrop is branched.)
                const SL = STOREY_LEAVES;
                const lodL = clamp(log2(footU.div(scale).div(SL.tile / 256)), 0.0, 8.0);
                const lf = u.fbmLod(atU.xz.div(SL.tile).add(vec2(s0.mul(0.13), s1.mul(0.29))), lodL).toVar();
                // Pull the silhouette in and out at two leaf scales, in the
                // same world coordinates in the sky and on occluded trunks.
                const fray = lf.b.sub(0.5).mul(1.32).add(lf.a.sub(0.5).mul(0.81));
                dU.addAssign(fray.mul(float(1).sub(smoothstep(0.32, 1.7, footU))));
                const bough = smoothstep(SL.hollow[0], SL.hollow[1], lf.g);
                c.mulAssign(mix(float(1.0 - SL.shade), float(1.0), bough).mul(lf.a.sub(0.5).mul(SL.fine).add(1.0)));
                c.assign(mix(c, backlit.mul(glow), smoothstep(SL.sun[0], SL.sun[1], lf.r).mul(bough).mul(SL.lit)
                    .mul(forward.mul(0.6).add(0.4))));
            }
            let cover = smoothstep(wU.negate(), wU, dU).mul(shows);
            if (beyondY) {
                // (A trunk goes into a cluster's underside, which hangs lower toward its heart.)
                const hang = float(RL.hang).mul(float(1.0).sub(exp(max(dU, 0.0).div(-RL.hangIn)))).toVar();
                cover = cover.mul(smoothstep(yS.sub(hang).sub(RL.soft), yS.sub(hang).add(RL.soft), beyondY));
            }
            out.assign(mix(out, rbAir(u, c, atU, pre, { billows: 0 }), cover));
        });
    });
    return out;
}

/**
 * The canopy where a view ray meets its plane (§4.4 item 3), seen through the air: dark clumps of
 * leaves against the bright sky (CANOPY), read in perspective at the footprint, the crowns' limbs
 * running across its openings, the crown gap above the card on an upright screen (CROWN_GAP);
 * near, single leaves rag its edges. Far along the ray it melts into the air. The backdrop paints
 * it above the horizon; a trunk or a limb dissolves into it where it enters the canopy (`solid`:
 * how far its openings are filled with leaves, so a tube enters the leaves, never a hole).
 * @param {object} u    the shared uniforms (with textures)
 * @param {object} dir  unit view direction (vec3 node)
 * @param {object} [pre]  the air's inscatter and vapour along dir, when the caller has them
 * @param {object} [options]
 * @param {object} [options.solid]  how far the openings are filled with leaves (float node 0 … 1)
 * @param {boolean} [options.lite]  Low and Minimal: fewer reads (CANOPY)
 * @param {boolean} [options.lowerStorey]  the storeys under the canopy (CANOPY_MID, CANOPY_UNDER); a
 *   trunk's dissolving top, which enters the canopy plane itself, leaves them out (they would double
 *   the canopy's air in the bark's shader, a slow compile on the WebGL2 backend)
 * @param {boolean} [options.relief]  the masses' relief toward the sun (CANOPY.relief; never on Low and
 *   Minimal)
 */
export function rbCanopy(u, dir, pre = null, {
    solid = null, lite = false, lowerStorey = true, relief = true,
} = {}) {
    const C = CANOPY;
    const upY = max(dir.y, 1e-3).toVar();
    const t = max(u.canopyY.sub(u.camPos.y), 1.0).div(upY).toVar();
    const at = u.camPos.add(dir.mul(t)).toVar();
    const sky = mix(u.col.sky, u.col.zenith, smoothstep(C.zenith[0], C.zenith[1], dir.y)).toVar();
    if (!u.lace || !u.crowns) return rbAir(u, mix(sky, u.col.crown, CANOPY_COVER), at, pre, { billows: 0 });
    const q = at.xz.toVar();
    // A pixel's footprint on the plane (metres): across the ray, down it (stretched by the
    // slant), and their geometric mean; and the slant itself.
    const across = t.mul(u.pixelAngle).toVar();
    const foot = across.mul(inversesqrt(upY)).toVar();
    const cot = sqrt(max(float(1.0).sub(upY.mul(upY)), 0.0)).div(upY).toVar();
    const under = smoothstep(u.canopyY.sub(C.near[0]), u.canopyY.sub(C.near[1]), u.camPos.y).toVar();
    // ── The crown field, bombed: lattices of turned, mirrored, shifted cells, every edge blended
    // over CANOPY.seam (fixed levels: the backdrop is branched) ──
    const T = CANOPY_CROWNS.tile;
    const texel = T / u.tex.crowns.image.width;
    const lod = clamp(log2(foot.div(texel)).add(C.bias), 0.0, 9.0).toVar();
    // (Four lattices, offset half a cell along x, along z and both: each weighs nothing at its own
    // edges, so the blend is seamless; inside a cell only the first is read.)
    const bombed = (gIn, lodIn) => {
        const fA = fract(gIn).sub(0.5);
        const tx = smoothstep(0.0, C.seam, float(0.5).sub(abs(fA.x)).mul(T)).toVar();
        const tz = smoothstep(0.0, C.seam, float(0.5).sub(abs(fA.y)).mul(T)).toVar();
        const f = u.crowns(crownCell(gIn, 13.7), lodIn).mul(tx.mul(tz)).toVar();
        const seamX = tx.lessThan(0.999);
        const seamZ = tz.lessThan(0.999);
        If(seamX, () => {
            f.addAssign(u.crowns(crownCell(gIn.add(vec2(0.5, 0.0)), 29.3), lodIn).mul(float(1.0).sub(tx).mul(tz)));
        });
        If(seamZ, () => {
            f.addAssign(u.crowns(crownCell(gIn.add(vec2(0.0, 0.5)), 47.9), lodIn).mul(tx.mul(float(1.0).sub(tz))));
        });
        If(seamX.and(seamZ), () => {
            f.addAssign(u.crowns(crownCell(gIn.add(0.5), 61.1), lodIn).mul(float(1.0).sub(tx).mul(float(1.0).sub(tz))));
        });
        return f;
    };
    const g = q.div(T).toVar();
    const field = bombed(g, lod);
    const R = CANOPY_CROWNS.range;
    const d = field.x.mul(2 * R).sub(R).toVar();
    // ── The masses' relief toward the sun (CANOPY.relief): the field read a step either way along
    // the sun's azimuth, at that step's own level (smooth), gives each mass's slope toward the sun:
    // + on a rim that faces it, − on the rim turned from it. ──
    const RL = C.relief;
    const sunFlat = normalize(u.sunDir.xz).toVar();
    let tilt = null;
    if (!lite && relief) {
        const reach = max(float(RL.step), foot.mul(RL.px)).toVar();
        const lodR = clamp(log2(reach.div(texel)), 0.0, 9.0).toVar();
        const off = sunFlat.mul(reach.div(T)).toVar();
        const toward = bombed(g.add(off), lodR).x;
        const away = bombed(g.sub(off), lodR).x;
        tilt = clamp(away.sub(toward).mul(R).div(reach), -1.0, 1.0).toVar();
    }
    const limb = field.y;
    const halfWidth = field.z.mul(R);
    const tone = field.w;
    // ── Near, single leaves rag the edge (the lace's detail against its own coarser read) ──
    let leaf = float(0.5);
    let nearK = float(0.0);
    if (!lite) {
        const size = u.tex.lace.image.width;
        const { tile } = CANOPY_LACE;
        const lodL = clamp(log2(foot.div(tile / size)).add(C.ragBias), 0.0, 9.0).toVar();
        nearK = float(1.0).sub(smoothstep(1.0, 2.5, lodL)).toVar();
        const st = q.div(tile).add(vec2(0.37, 0.61)).toVar();
        leaf = u.lace(st, lodL).toVar();
        d.addAssign(leaf.sub(u.lace(st, lodL.add(2.0))).mul(C.rag * 2).mul(nearK));
        // Farther, where single leaves no longer resolve, the clumps' edges still rag over a few
        // pixels: a fringe of leaves, never a cloud's smooth rim (CANOPY.fringeFar: its period and
        // reach in pixels).
        const fringeN = u.fbm(q.div(foot.mul(C.fringeFar[0]))).toVar();
        // (Only at the edge: inside a clump the noise would streak its shading.)
        const atEdge = float(1.0).sub(smoothstep(foot.mul(C.fringeFar[1]), foot.mul(C.fringeFar[1] * 2.5), abs(d)));
        d.addAssign(fringeN.r.mul(0.65).add(fringeN.g.mul(0.35)).sub(0.5).mul(foot.mul(C.fringeFar[1]))
            .mul(float(1.0).sub(nearK))
            .mul(atEdge));
    }
    // ── The crown gap above the card: clumps fall away toward its heart (upright screens) ──
    const el = CROWN_GAP.elevation * DEG_TSL;
    const offset = dir.sub(vec3(0.0, Math.sin(el), -Math.cos(el)));
    // An irregular opening: its radius wanders with a broad noise round it.
    let wander = float(1.0);
    if (!lite) {
        const lobes = u.fbmLod(offset.xz.div(u.tanHalf.y.mul(CROWN_GAP.radius * 3)).add(vec2(0.31, 0.77)), 3.0);
        wander = lobes.r.mul(0.7).add(lobes.g.mul(0.3)).sub(0.5).mul(1.1)
            .add(1.0);
    }
    const toward = length(offset).div(u.tanHalf.y.mul(CROWN_GAP.radius).mul(wander)).toVar();
    const upright = float(1.0).sub(smoothstep(0.62, 1.5, u.tanHalf.x.div(u.tanHalf.y)));
    const strength = mix(float(CROWN_GAP.landscape), float(1.0), upright).toVar();
    const gapField = float(1.0).sub(smoothstep(1.0 - CROWN_GAP.soft, 1.0 + CROWN_GAP.soft, toward)).mul(strength);
    // ── The cut (metres, + more sky): higher just under the canopy and toward the crown gap's
    // heart, lower as the ray slants through more leaves ──
    // (Far below the canopy more leaves stand overhead along a slanting ray: most openings close
    // there, and the few left are the ones toward the zenith: a dark lace, never camouflage.)
    const cut = float(C.cut).add(under.mul(C.under)).add(gapField.mul(CROWN_GAP.open))
        .sub(cot.mul(mix(float(C.layersDeep), float(C.layers), under)))
        .toVar();
    const dd = d.sub(cut).toVar();
    // ── The openings: crisp at any distance; none narrower than CANOPY.least pixels ──
    // (Measured down the ray, where a slanting opening is thinnest on screen: far off the canopy
    // closes by its openings dropping out whole. In pixels of a frame `rows` rows tall at most: a
    // smaller drawing buffer, Low's or a phone's, draws the same openings, never fewer and so chips.)
    const least = mix(float(C.least[0]), float(C.least[1]), under);
    const designPx = min(u.pixelAngle, u.tanHalf.y.mul(2 / C.rows));
    const narrowest = least.mul(0.5).mul(t.mul(designPx).div(upY)).toVar();
    const wide = max(halfWidth.add(cut), dd.negate());
    const kept = smoothstep(narrowest, narrowest.mul(1.5), wide);
    const w = foot.mul(C.aa).toVar();
    const open = float(1.0).sub(smoothstep(w.negate(), w, dd)).mul(kept).toVar();
    // ── The leaves' colour: a clump's heart dark, the leaves nearest an opening lit through toward
    // the sun (a fringe of single leaves where they resolve), the mass glowing toward the sun ──
    const cosSun = dot(dir, u.sunDir).toVar();
    const sunward = rbHgMix(cosSun, float(0.75)).toVar();
    const forward = rbHgMix(cosSun, float(0.5));
    const glow = sunward.mul(C.glow).add(1.0).toVar();
    const backlit = u.col.crown.mul(BACKLIT_GAIN).add(vec3(...BACKLIT_WARM)).toVar();
    // (Low and Minimal have no bloom to lift the dark leaves against the bright sky: CANOPY.liteLift.)
    const lightOf = u.col.crown.mul(mix(float(C.light[0]), float(C.light[1]), under)).mul(lite ? C.liteLift : 1)
        .toVar();
    const inLeaves = max(dd, 0.0);
    // (Toward the sun the backlit rim reads a few pixels wide at any distance: CANOPY.rimPx.)
    const rimPx = mix(float(1.5), float(C.rimPx), smoothstep(0.1, 0.6, forward));
    const rim = float(1.0).sub(smoothstep(0.0, max(float(C.rim), foot.mul(rimPx)), inLeaves));
    const core = smoothstep(C.core[0], C.core[1], inLeaves);
    // (The sun stands above the canopy: its leaves glow with the light through them, green and a
    // little warm, most at a clump's thin edges and toward the sun, least in its thick heart:
    // CANOPY.through. Never a grey lid in the haze.)
    const thin = float(1.0).sub(core.mul(C.through[2])).mul(forward.mul(C.through[1]).add(1.0 - C.through[1]));
    // (Inside a mass, its clusters: the undersides of leaf clusters a few metres across shaded, their
    // edges lit through toward the sun, CANOPY.clusters, so a mass reads as foliage, never one flat
    // patch of camouflage; the texture's own mips melt them into their mean where they are smaller
    // than a pixel.)
    const cl = u.fbm(q.div(C.clusters.tile).add(vec2(0.21, 0.67))).toVar();
    const clusterShade = cl.b.mul(0.7).add(cl.a.mul(0.3)).sub(0.5).mul(2.0);
    const clusterK = float(1.0).add(clusterShade.mul(mix(float(C.clusters.shade), float(C.clusters.lit), forward)));
    const deep = mix(lightOf, backlit, thin.mul(C.through[0])).mul(mix(float(1.0 - C.tone), float(1.0 + C.tone), tone))
        .mul(mix(float(1.0), float(C.core[2]), core))
        .mul(clusterK);
    const fringe = rim.mul(mix(float(C.fringe[2]), smoothstep(C.fringe[0], C.fringe[1], leaf), nearK));
    // (The rims glow lime with the sun through them anywhere under the canopy, most toward it:
    // CANOPY.rimBase of the way at the least.)
    const rimLight = mix(float(C.rimBase), float(1.0), min(forward.mul(C.rimLit), 1.0));
    let leafCol = mix(deep, backlit, fringe.mul(rimLight)).mul(glow);
    if (!lite) leafCol = mix(leafCol, lightOf.mul(C.core[2]), limb.mul(C.limbs[1]));
    leafCol = leafCol.toVar();
    if (tilt) {
        // (A mass hangs as a dome: its rim toward the sun glows with the light through it, the rim
        // turned away falls into its own shade; only the rims tilt, over CANOPY.relief.depth metres,
        // so its heart is level and no crease runs down its middle.)
        const bevel = exp(inLeaves.div(mix(float(RL.depth[0]), float(RL.depth[1]), under)).negate()).toVar();
        const toSun = max(tilt, 0.0).mul(bevel);
        const fromSun = max(tilt.negate(), 0.0).mul(bevel);
        leafCol.assign(mix(leafCol, backlit.mul(glow), toSun.mul(mix(float(RL.lit[0]), float(RL.lit[1]), forward))));
        leafCol.mulAssign(float(1.0).sub(fromSun.mul(mix(float(RL.shade[0]), float(RL.shade[1]), under))));
    }
    // (A limb narrower than a couple of pixels would only draw hairline cracks: CANOPY.limbFoot.)
    const limbK = limb.mul(float(1.0).sub(smoothstep(C.limbFoot[0], C.limbFoot[1], foot))).toVar();
    // ── Through an opening: the sky (brighter far below, toward the sun; only the openings toward
    // the sun whiten), crossed by the crowns' limbs; the crown gap's heart sky-white ──
    const sunlit = sky.mul(sunward.mul(C.sunGap).add(1.0)).toVar();
    const whiten = smoothstep(C.toward[0], C.toward[1], sunward).mul(C.whiten);
    const lift = float(1.0).sub(smoothstep(0.0, 0.5, under)).mul(C.lift).add(1.0);
    const white = mix(sky, u.col.gradeLight, CROWN_GAP.white).mul(CROWN_GAP.gain);
    const heart = float(1.0).sub(smoothstep(0.0, 1.0, toward)).mul(strength);
    // (Round the crown gap's heart its light comes through the leaves too: CANOPY.heartLit.)
    leafCol.assign(mix(leafCol, backlit.mul(glow), heart.mul(C.heartLit)));
    let through = mix(mix(sunlit, u.col.gradeLight.mul(rbMax3(sunlit)), whiten).mul(lift), white, heart.mul(heart));
    through = mix(through, lightOf.mul(C.core[2]), limbK.mul(C.limbs[0]).mul(float(1.0).sub(heart))).toVar();
    // (The leaves round an opening take a soft halo of its light: the glare of the sky through
    // them, never a hard-edged hole in a flat lid. CANOPY.halo: its share and its reach in pixels.)
    leafCol.assign(mix(leafCol, through.mul(0.55), exp(inLeaves.div(foot.mul(C.halo[1])).negate().max(-30.0)).mul(C.halo[0])));
    // From inside the mist its openings glow only as far as the vapour lets their light through
    // (scattered on the way: never crisp specks of sky through metres of mist), and the crowns
    // themselves fade into its glowing top as much again (the vapour overhead is lit from above:
    // from under it, the canopy is a shadow in the light, never a dark lid). In a pearly zone, and
    // in a trunk's dissolving top (`solid`), no opening shows.
    const seenAt = t.div(mix(float(1.0), float(C.pearl), u.pearl)).toVar();
    // (Just under the canopy, where the band runs on toward the horizon, the openings close from
    // `closeFar[0]` to `closeFar[1]` metres along the ray: the far crowns read as one leafy band
    // under the gold air, never warm-white slivers.)
    open.mulAssign(float(1.0).sub(smoothstep(C.closeFar[0], C.closeFar[1], seenAt).mul(under)));
    const veiled = rbAirTransmittance2(u, at).y.toVar();
    const inside = rbMistInside(u).toVar();
    open.mulAssign(mix(float(1.0), veiled.mul(veiled), inside).mul(float(1.0).sub(u.pearl)));
    if (solid) open.mulAssign(float(1.0).sub(solid));
    // (In a pearly zone the canopy is a faint shadow in the pearl: CANOPY.faint.)
    const canopy = mix(mix(leafCol, through, open), u.col.hazeShade.mul(C.faint[1]), u.pearl.mul(C.faint[0])).toVar();
    const lost = pre ? mix(canopy, pre.vapour, inside.mul(float(1.0).sub(veiled))) : canopy;
    // Beyond what can be told apart the canopy is its mean (dark leaves with `farOpen` of sky), and
    // farther still the air's own light along the ray (in a pearly zone those distances are
    // `pearl` as long).

    const seen = float(1.0).sub(smoothstep(C.seen[0], mix(float(C.seen[1]), float(C.seen[2]), under), seenAt));
    const meanTone = mix(
        mix(lightOf.mul(C.core[2]).mul(glow), sunlit, C.farOpen),
        u.col.hazeShade.mul(C.faint[1]),
        u.pearl.mul(C.faint[0]),
    );
    const airLight = pre ? pre.inscatter : rbInscatter(u, dir);
    const farTone = mix(meanTone, airLight, smoothstep(C.seen[2], C.seen[3], seenAt));
    // (The canopy is never seen through the mist's top: from under the top it is the interior.)
    // (Under a sunlit canopy the air itself is lit through the leaves: green-gold, never a grey
    // lid; CANOPY.understory, gone in the pearl.)
    let seenThrough = rbAir(u, mix(farTone, lost, seen), at, pre, { billows: 0 });
    // (The storeys under the canopy plane, laid over it: rbStoreys.)
    if (!lite && lowerStorey && pre) seenThrough = rbStoreys(u, dir, pre, seenThrough, { relief, solid });
    // (Only where the canopy is what the ray sees, up steeply: low rays are the haze's own.)
    // (On the leaves, never the sky through an opening.)
    const understoryK = smoothstep(C.understoryUp[0], C.understoryUp[1], dir.y).mul(float(1.0).sub(u.pearl))
        .mul(float(1.0).sub(open.mul(seen)));
    return seenThrough.mul(mix(vec3(1.0), vec3(...C.understory), understoryK));
}

/**
 * The value inside a younger patch (fresh bark is flat, bright satin with little texture: the bark
 * notes' #4, #5): lighter toward one end, its own way along the trunk (a slow wave of `wave`
 * radians a metre, ±`end`), toward one edge (a wave round the trunk, `acrossCycles` to an atlas
 * tile, ±`across`), a low mottle (±`mottle` over the coarse grain's broad bands), its rim `rim`
 * lighter over `rimWidth` metres (the fresher edge), and only a trace of the grain (`grain` of the
 * worn bark's streaks, striation and fine mottle) and a very slight value noise both ways alike
 * (±`iso`/2 over BARK_ISO's 10 cm cells); its colour drifts by up to ±`drift`/2 of age across it.
 */
/**
 * The streaks of younger bark (rbBark): an fBm read `across` cells round an atlas tile and a cell
 * every `along` metres up the trunk, its broad band ±`value`/2 of the patch's value and its fine
 * one ±`fine`/2: long fibrous bands along the grain.
 */
export const BARK_STREAKS = Object.freeze({
    across: 10, along: 3.2, value: 0.26, fine: 0.1,
});
export const BARK_PATCH_VALUE = Object.freeze({
    wave: 0.3,
    end: 0.12,
    across: 0.05,
    acrossCycles: 4,
    mottle: 0.14,
    rim: 0.06,
    rimWidth: 0.08,
    drift: 0.14,
    grain: 0.12,
    iso: 0.18,
});
/**
 * The worn bark's texture (the slate matrix, fully; an old patch, BARK_WORN.patch of it): broad
 * faint streaks along the grain (±`streaks`/2, the fine grain's broad band), striation (±`lines`/2,
 * filtered through its mips), a mottle that runs both ways alike (BARK_ISO's square tile: ±`mottle`/2
 * over 10 cm cells and ±`mottleFine`/2 over 5 cm) and tiny lighter flecks (`speck` lighter where
 * the 5 cm band passes `specks`). The streaks and the striation are kept faint: they are what
 * reads as brushed metal when they lead.
 */
export const BARK_WORN = Object.freeze({
    patch: 0.35,
    streaks: 0.1,
    lines: 0.08,
    mottle: 0.3,
    mottleFine: 0.2,
    speck: 0.14,
    specks: Object.freeze([0.8, 0.9]),
});
/** The isotropic grain's tile (metres both ways; it divides BARK_TILE.around, so it never seams). */
export const BARK_ISO = 1.6;
/**
 * The bark's relief on the detail tiers (Medium and up), on worn bark: the striation's ridges tilt
 * the normal by the slope of their height round the trunk (`grain` times the difference of two
 * taps `step` texels apart, at most `grainMax` radians), and a broad ripple runs both ways alike
 * (BARK_ISO's 40 and 80 cm bands, at most `rippleMax`; `young` of it on fresh satin), so a fleck
 * breaks up on the slate and lies whole on a jewel patch. The ridges tilt only the direct light, and
 * only on bark turned to the sun (N·L from `lit`[0], full at [1]).
 */
export const BARK_RELIEF = Object.freeze({
    grain: 1.0, grainMax: 0.12, step: 2, rippleMax: 0.06, young: 0.3, lit: Object.freeze([0.2, 0.5]),
});
/**
 * The bark's light (§2.4, as the painting needs it):
 *   sky        the sky fill's share on upright bark (plus 0.2 · N.y), cool: `blue` of the way from
 *              the zone's sky to its shade haze (the shade half of a trunk reads blue-violet; on
 *              old slate `slateBlue` of the way, so the matrix stays a cool blue-grey in shade
 *              against the warm glow from below);
 *              the bark turned from the open air (a sun-side cosine under skyOpen[1]) sees less
 *              of it, down to skyOpen[0] of it facing straight away (the grove is dense there):
 *              the shade side darkens toward its far edge, so a trunk reads round;
 *   bounce     the mist's warm bounce on the bark (rbBounce), this much of it: [0] on bark turned to
 *              the sun or over the eye, rising to [1] on the shade side below it (as the square of
 *              rbBelowEye: the glow gathers toward the frame's foot; only on the near trunks, fading
 *              out from `footNear`[0] to [1] metres off, so the farther trunks keep their feet in
 *              the air's light, never a pale band across the grove; the left half lit
 *              from below by a warm glow off the mist floor, §2.1), never warming the whole shade
 *              side at the eye's height; and `glaze` of the floor's glaze on the satin (rbGlaze:
 *              added light, so more of it would grey the shade's colours; [0] to [1] as the
 *              bounce);
 *   fleck      the flecks' light on the bark against the sun's (the brightest light in the frame:
 *              over the air's, so the flecks carry the top of the range): [0] on younger bark, [1]
 *              on the old slate (dark and cool, it would otherwise take a fleck as a dim cream, no
 *              brighter than the air: there a fleck lands gold and bright); only on a fleck's body
 *              (its light from `fleckBody`[0] to [1], where the flecks are whole), never on the
 *              dapple between them or their mean where they melt, and only on the low storeys'
 *              broad soft flecks (the eye's mask level over FLECK.sharpenLod, down to none at the
 *              Limb Storey's small crisp ones);
 *   youngSky   how much of its blue young bark is spared (its colours survive the shade);
 *   haze       the broad warm light of the bright haze on the sun's side (hazeSun), from a sun-side
 *              cosine of `hazeFrom` (round past the terminator) to full facing the sun: [0] on a
 *              trunk in the clear air near the eye (AIR_CLEAR), [1] on one standing in the haze
 *              (from hazeNear[0] to hazeNear[1] times AIR_CLEAR off), which it lights broadly
 *              round its sun side;
 *   shadeChroma the chroma lift coloured bark (every age short of the slate, `vividTo`) takes in
 *              its indirect light, so ember and rust stay red-orange in the shade, never maroon;
 *   slateSun   how much richer old slate takes the sun (its gold pushed this much further from its
 *              grey: on the cool slate a fleck would otherwise cancel to a pale cream, and it
 *              should land near Fleck Gold while the slate around it stays cool);
 *   groove     how much of the fill a flute's groove loses (the trunk reads carved, its shade
 *              never one flat value);
 *   lipTurn    how far a lifted lip's normal turns up (so it takes a little more of the sun), and
 *   lip        how much lighter its bark is (its own colour lit, never a white line);
 *   terminator the N·L over which a fleck's light fades in, and its contrast melts into the
 *              flecks' mean below terminator × `graze` (a fleck stretched along a grazing surface
 *              would draw a long bar: two or three of them side by side read as stripes);
 *   fleckPx    a pinhole image under fleckPx[0] pixels melts into the flecks' mean (full at [1]);
 *   fleckFar   and beyond fleckFar[0] metres the flecks' contrast and the sheen fade toward
 *              their mean, falling by 1/e every fleckFar[1] metres (the far ranks' flecks would
 *              otherwise ladder their edges in even dashes; §2.1 depth cue 7);
 *   sunFloor   the sun's side never falls under `k` times the flecks' mean light (from N·L
 *              `ndl`[0] to [1]; `k`[0] on the near trunks, `k`[1] beyond `dist`[0]…[1] metres, where
 *              a pinhole's image is too big for a trunk to catch whole flecks often): between
 *              flecks the lit side of every trunk reads against its shade side. That light is the
 *              canopy's diffuse glow, `warm` of the way from neutral to the sun's gold (the slate
 *              between the flecks stays cool; only the flecks are gold).
 */
export const BARK_LIGHT = Object.freeze({
    sky: 0.28,
    skyOpen: Object.freeze([0.25, 0.5]),
    blue: 0.45,
    slateBlue: 0.8,
    bounce: Object.freeze([0.35, 1.7]),
    glaze: Object.freeze([0.55, 3.0]),
    fleck: Object.freeze([1.4, 1.4]),
    fleckBody: Object.freeze([0.15, 0.6]),
    footNear: Object.freeze([14, 24]),
    youngSky: 0.5,
    haze: Object.freeze([0.35, 1.0]),
    hazeFrom: Object.freeze([0.3, -0.1]),
    hazeNear: Object.freeze([0.9, 1.8]),
    shadeChroma: 0.8,
    vividTo: Object.freeze([0.86, 0.9]),
    slateSun: 0.18,
    groove: 0.3,
    lipTurn: 0.4,
    lip: 0.24,
    terminator: 0.25,
    graze: 1.6,
    fleckPx: Object.freeze([2, 6]),
    fleckFar: Object.freeze([20, 45]),
    sunFloor: Object.freeze({
        k: Object.freeze([0.75, 2.2]), dist: Object.freeze([12, 18]), ndl: Object.freeze([0.0, 0.3]), warm: 0.35,
    }),
});
/**
 * A fleck's light on the bark (albedo times the sun's direct light) never stands over `peak`
 * (its brightest channel, after the zone's exposure: scene-linear it is `peak` over u.exposure),
 * rolled off from `knee` with its hue kept (rbRollOff): a fleck glows in the patch's own colour,
 * never a blank cream or white sticker over it (the filmic's path to white starts above it). In a
 * pearly zone (u.pearl) the mist overhead takes `pearl` of the sun's direct light. Bark of low
 * chroma (old slate, husk) takes the sun's gold in its light, up to `gold` of the way to Fleck
 * Gold's hue at its own lightness (1 − its chroma of that), in every zone: warm on cool, never a
 * grey-white paper patch on the slate.
 */
/**
 * A ring's blaze (the Shed, the Unwinding) is wet First Skin glistening, never a flat fill: along
 * the grain (the noise from `grain`[0] to [1]) its light runs from `deep` of First Skin's between
 * the streaks to `bright` of it in them, turned `gold` of the way to the flecks' gold there (sap
 * catching the sun), and it stands at `edge` of itself at its torn edges, whole `heart` metres in.
 * A twist's helix blazes `twist` of the way to gold instead of lime: its own light.
 */
export const BLAZE_SAP = Object.freeze({
    grain: Object.freeze([0.3, 0.72]), deep: 0.38, bright: 1.5, gold: 0.35, edge: 0.45, heart: 0.09, twist: 0.85,
});

export const FLECK_SHOULDER = Object.freeze({
    knee: 0.75, peak: 1.3, pearl: 0.6, gold: 0.28,
});
/** Fleck Gold (#FFE3A0) as a hue at unit luminance: what low-chroma bark takes in the sun. */
const FLECK_GOLD_HUE = (() => {
    const c = hexToLinear('#FFE3A0');
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return c.map((v) => v / l);
})();
/**
 * The wet satin's sheen and glints: Schlick's f0, its strength `k`, the forward-scattering haze's
 * extra brightness in what it mirrors toward the sun (`glow`), the share the shade side keeps
 * (`shade`), at most `most` (scene-linear, on its brightest channel: at the silhouette the sheen
 * must not stack into a white band that blooms), and less by `fleck` of a fleck's light where one
 * lands (the two never stack into white); and the sun's glints (GGX-lite, at most `glintMax` of
 * the lobe, times `glint`).
 */
export const BARK_SHEEN = Object.freeze({
    f0: 0.05, k: 0.85, glow: 0.8, shade: 0.35, most: 1.2, fleck: 0.8, glint: 0.6, glintMax: 40,
});

/**
 * A fleck's dapple (rbFleck): the mask read `finer` levels finer against the fleck's own read,
 * clamped to `range`, carries `mix` of the fleck's light: the pinholes of its cluster show.
 */
export const FLECK_DAPPLE = Object.freeze({ finer: 2, range: Object.freeze([0.15, 2.1]), mix: 0.88 });
/**
 * A fleck's spots (rbFleck, rbSpots): cells `cell` of the pinhole image across, `spots` = (the
 * smallest spot's share of the largest, the largest radius in cells, the share of cells holding
 * one), lit to `gain` over a `floor` between them, `mix` of the fleck's light; where a caller gives
 * the pixel's footprint, melting into their mean from `px`[1] down to `px`[0] pixels a cell. On the
 * near bark a finer dapple (`inner`: cells `scale` times finer, laid on the bark itself and
 * `stretch` times taller than wide, never as slats) plays inside the flecks after their shoulder,
 * on the flecks' own share of the light only (never dots on the bare slate's glow): a power law of
 * pinholes in two layers, `big` (cells `big`[0] times the inner ones, sizes from `big`[1] to
 * `big`[2] cells, `big`[3] of the crowd present) and `small` (likewise), their number swelling and
 * thinning with a slow noise (`crowd`, over cells `crowdScale` as fine) so they gather into pools
 * and thin out between, `light`[0] … [1] of the flecks' light (their mean, 0.37, keeps it whole):
 * a fleck's heart is never one flat plateau, nor a printed grid of dots; it comes in from a fleck's
 * faint edge (its light `from`[0] of a fleck's, whole by [1]). Toward a fleck's rim, from
 * `rimSpan` times its cut down to the cut, the floor between the spots falls away, so its outline
 * dissolves into them.
 */
export const FLECK_SPOTS = Object.freeze({
    inner: Object.freeze({
        scale: 2.4,
        stretch: 1.5,
        crowd: Object.freeze([0.35, 1.0]),
        crowdScale: 0.09,
        big: Object.freeze([0.5, 0.45, 1.0, 0.8]),
        small: Object.freeze([1.6, 0.25, 0.75, 0.9]),
        light: Object.freeze([0.45, 1.85]),
        from: Object.freeze([0.12, 0.35]),
    }),
    cell: 0.28,
    spots: Object.freeze([0.4, 1.0, 0.85]),
    gain: 1.6,
    floor: 0.35,
    mix: 0.92,
    from: Object.freeze([0.45, 0.9]),
    px: Object.freeze([4, 8]),
    rimSpan: 1.9,
    nearSoft: 3,
});

/**
 * The canopy's sunfleck at a world point (§4.5; the TSL twin of fleckAt): 0 shade … 1 a fleck's
 * heart (up to FLECK.pools in a combo gap's pool). The point's sun ray runs dC up to the canopy
 * plane and crosses it at q; there the sun's disc makes every opening a pinhole image
 * FLECK.disc·dC metres across, so the gap mask is read at that size's level (finer as the point
 * climbs toward the canopy: smaller, crisper flecks), gained so a pinhole's image stays a bright
 * disc, and cut at the zone's threshold over a soft rim, the canopy's dapple between (FLECK). The
 * mask drifts with u.wind. `lod`: 'pixel' (a level per pixel), 'penumbra' (plus a second, crisper
 * tap: a defined disc in its soft halo), or 'fixed' (the eye's level, u.fleckLod, for the whole
 * frame). `rimSoft` widens the rim about its middle (the near bark's big flecks: FLECK_SPOTS.nearSoft,
 * a ramp over many pixels, never a pasted pill's edge). `pools` adds the combo gaps' pools
 * (max-combined, never summed: §6.6). `foot` (metres a
 * pixel, optional): the mask is never read finer than it, and where a spot's cell spans fewer than
 * FLECK_SPOTS.px pixels the spots melt into their mean (seen from far off they would only speckle).
 * Every read gives its level, so it may sit inside a branch.
 */
export function rbFleck(u, P, {
    lod: mode = 'pixel', pools = false, foot = null, rimSoft = 1,
} = {}) {
    const L = u.sunDir;
    const dC = max(u.canopyY.sub(P.y), 0.0).div(max(L.y, 0.2)).toVar();
    const q = P.xz.add(L.xz.mul(dC)).toVar();
    const texel = GAP_MASK.tile / GAP_MASK.size;
    const lod = mode === 'fixed'
        ? u.fleckLod
        : clamp(log2(max(dC.mul(FLECK.disc), texel).div(texel)), 0.0, FLECK.maxLod).toVar();
    const st = q.div(GAP_MASK.tile).add(u.wind).toVar();
    // (fleckSharpen's twin.)
    const [sFrom, sTo] = FLECK.sharpenLod;
    const climbK = clamp(float(sFrom).sub(lod).div(sFrom - sTo), 0.0, 1.0);
    const sharpen = mix(float(FLECK.sharpen[0]), float(FLECK.sharpen[1]), climbK);
    let at = max(lod.sub(sharpen), 0.0);
    // (Never read finer than the pixel's own footprint, where the caller knows it: a far floor read
    // finer than its pixels would only alias into speckle. The gain stays the pinhole's own.)
    if (foot) at = max(at, clamp(log2(max(foot, texel).div(texel)), 0.0, FLECK.maxLod));
    let m = u.gap(st, at);
    if (mode === 'penumbra') m = m.mul(0.6).add(u.gap(st, max(at.sub(1.0), 0.0)).mul(0.4));
    const v = m.mul(exp2(lod.mul(FLECK.gain))).toVar();
    const thr = max(u.fleckThr, FLECK.least).toVar();
    // (In a pearly zone the vapour overhead blurs a fleck's rim: FLECK.pearlSoft.)
    const soft = u.pearl.mul(FLECK.pearlSoft).add(1.0).mul(FLECK.soft);
    // (The rim from thr to thr·(1 + soft), or `rimSoft` times as wide about the same middle.)
    const mid = soft.mul(0.5).add(1.0);
    const half = soft.mul(0.5 * rimSoft);
    const fl = max(smoothstep(thr.mul(mid.sub(half)), thr.mul(mid.add(half)), v), clamp(v.div(thr), 0.0, 1.0).mul(FLECK.dapple))
        .toVar();
    // Dapple: a fleck is the light of a cluster of pinholes, never one even disc. Its envelope (the
    // gobo above, calibrated per storey) holds a cluster of soft spots on a lattice laid where the
    // sun's ray crosses the canopy (so they drift with it), its cells FLECK_SPOTS.cell of the
    // pinhole image across: a few merging blobs a fleck at any storey, a touch brighter on the
    // whole than the whole fleck was (the spots' mean, 0.44, times the gain, over the floor: 1.05),
    // as the shoulder rolls off the merged pools' peaks.
    const pen0 = max(dC.mul(FLECK.disc), 0.05);
    const lattice = rbFleckLattice(u, q, pen0);
    const cluster = rbSpots(lattice, vec3(...FLECK_SPOTS.spots)).toVar();
    // (Only a large, soft fleck breaks up: the small crisp ones up in the Limb Storey stay whole.)
    let breakUp = smoothstep(FLECK_SPOTS.from[0], FLECK_SPOTS.from[1], pen0).mul(FLECK_SPOTS.mix);
    if (foot) {
        const cellPx = pen0.mul(FLECK_SPOTS.cell).div(max(foot, 1e-4));
        breakUp = breakUp.mul(smoothstep(FLECK_SPOTS.px[0], FLECK_SPOTS.px[1], cellPx));
    }
    // (Toward its rim the floor between the spots falls away: its outline dissolves into them.)
    const rimK = float(1.0).sub(smoothstep(thr, thr.mul(FLECK_SPOTS.rimSpan), v));
    const between = float(FLECK_SPOTS.floor).mul(float(1.0).sub(rimK));
    fl.mulAssign(mix(float(1.0), cluster.mul(FLECK_SPOTS.gain).add(between), breakUp));
    if (pools) {
        // A combo gap's pool: the gap's own pinhole image (its radius, blurred by the sun's disc),
        // drifting with the canopy.
        const pen = dC.mul(FLECK.disc).toVar();
        Loop({
            start: int(0), end: u.gapCount, type: 'int', condition: '<', name: 'gp',
        }, ({ gp }) => {
            const gap = u.events.element(gp.add(EVENT_ROWS.gaps));
            const d = length(q.sub(gap.xy.add(u.wind.mul(GAP_MASK.tile))));
            // (The gap's pinhole image: a solid disc, FLECK.poolReach of the penumbra past the gap's
            // radius, its edge FLECK.poolEdge of it either side.)
            const reach = gap.z.add(pen.mul(FLECK.poolReach)).toVar();
            const edge = pen.mul(FLECK.poolEdge);
            const rim = smoothstep(reach.sub(edge), reach.add(edge).add(1e-3), d);
            // (Brightest in its heart, faintly dappled by the leaves round the gap: light, never a
            // disc of paint.)
            const heart = float(1.0).sub(smoothstep(0.0, reach, d).mul(0.2));
            const pool = float(1.0).sub(rim).mul(gap.w).mul(heart)
                .mul(mix(float(1.0), cluster.mul(FLECK_SPOTS.gain).add(0.35), 0.25));
            fl.assign(max(fl, pool.mul(FLECK.pools)));
        });
    }
    return fl;
}

/**
 * The fleck spots' lattice (rbFleck, the bark's inner dapple) for a point `q` of the canopy plane
 * (where the point's sun ray crosses it) under a pinhole image `pen0` metres across: drifting with
 * the canopy's wind, cells FLECK_SPOTS.cell of the image.
 */
function rbFleckLattice(u, q, pen0) {
    return q.div(GAP_MASK.tile).add(u.wind).mul(GAP_MASK.tile).div(pen0.mul(FLECK_SPOTS.cell));
}

/** An angle node wrapped into [−π, π). */
const rbWrapPi = (a) => a.sub(floor(a.add(Math.PI).div(TAU_TSL)).mul(TAU_TSL));

/** Cambium Cream (#EFE7C8), the torn edge of a peel, and Fleck Gold (#FFE3A0), its split. */
const CAMBIUM_CREAM = hexToLinear('#EFE7C8');
const FLECK_GOLD = hexToLinear('#FFE3A0');

/**
 * How old a lane trunk's bark stands at bearing θ (0 … 1): inside either peel lane (u.laneA,
 * u.laneB) the bark is old (rust, maroon, slate), so every band the board peels reads against it.
 * Its edges are soft and torn by `rag` (0 … 1 noise), never a ruled line.
 */
export function rbLaneOld(u, code, theta, rag) {
    const one = (L) => {
        const mid = L.x.add(L.y).mul(0.5);
        const half = L.y.sub(L.x).mul(0.5);
        // (A narrow edge: a broad one would carry a patch's age through every colour of the ramp,
        // a rainbow smear along the lane.)
        const d = abs(rbWrapPi(theta.sub(mid))).add(rag.sub(0.5).mul(0.16));
        const inside = step(d, half);
        return inside.mul(L.w).mul(step(abs(L.z.sub(code)), 0.5));
    };
    return max(one(u.laneA), one(u.laneB));
}

/**
 * The board's marks on a near trunk at (θ, y) (§4.11 as built): the newest peel band covering the
 * point (`k`: how much of the pixel it covers; `age`: its bark age, ripening; `since`: seconds since
 * it was bared; `hard`), its torn rim (`rim` the shadow line outside, `cream` the cambium inside),
 * the `split` hairline of its first instants and the `lifting` shadow under its front while it
 * unzips; and the hard drops' gloss pulses running up the trunk (`knock`). `rag` and `grain` are
 * 0 … 1 noise reads (the torn edge, the erosion islands); `fwT`, `fwY` the pixel's footprint in θ
 * and y. One Loop per block over its live, compacted rows (u.peelCount, u.knockCount).
 */
export function rbBarkEvents(u, {
    code, theta, y, rag, grain, fibre, fwT, fwY,
}) {
    const k = float(0.0).toVar();
    const age = float(0.0).toVar();
    const since = float(1e4).toVar();
    const hard = float(0.0).toVar();
    const best = float(-1e9).toVar();
    const rim = float(0.0).toVar();
    const cream = float(0.0).toVar();
    const split = float(0.0).toVar();
    const lifting = float(0.0).toVar();
    const knock = float(0.0).toVar();
    const blaze = float(0.0).toVar();
    const flushK = float(0.0).toVar();
    const inside = float(1.0).toVar();
    /** 1 where the mark on top is a twist's helix (its blaze is gold, a ring's First Skin lime). */
    const spun = float(0.0).toVar();
    const aaY = max(fwY, 1e-4).toVar();
    const tear = rag.sub(0.5).mul(2.0 * PEEL.tear).toVar();
    Loop({
        start: int(0), end: u.peelCount, type: 'int', condition: '<', name: 'pl',
    }, ({ pl }) => {
        const base = pl.mul(3).add(EVENT_ROWS.peels);
        const A = u.events.element(base).toVar();
        If(abs(A.x.sub(code)).lessThan(0.5).and(y.greaterThan(A.z.sub(0.6))).and(y.lessThan(A.y.add(0.6))), () => {
            const B = u.events.element(base.add(1)).toVar();
            const C = u.events.element(base.add(2)).toVar();
            const t = u.time.sub(A.w).toVar();
            const r = max(B.w, 0.1);
            const aa = max(max(fwT, 1e-5).mul(r), aaY).mul(0.75).toVar();
            // A torn ribbon in (arc metres, height) round the band, like the bark's own: widest at
            // its middle, tapering to ragged points at both ends, leaning a little its own way
            // (< 0 inside).
            const mid = A.y.add(A.z).mul(0.5);
            const halfH = max(A.y.sub(A.z).mul(0.5), 0.05);
            const v = clamp(y.sub(mid).div(halfH), -1.0, 1.0);
            const taper = float(1.0).sub(v.mul(v)).max(0.0).pow(PEEL.taper);
            const lean = C.w.mul(0.618).fract().sub(0.5).mul(2.0 * PEEL.lean);
            // Each side meanders on its own along the grain (two waves from the band's seed) and the
            // whole ribbon sways: a torn ribbon, never a pill.
            const halfW = B.y.mul(r).mul(taper.mul(1.0 - PEEL.point).add(PEEL.point)).toVar();
            const ph = C.w.mul(0.731).toVar();
            const sway = sin(y.mul(1.7).add(ph.mul(3.1))).mul(halfW.mul(PEEL.sway));
            const signed = rbWrapPi(theta.sub(B.x)).mul(r).sub(lean.mul(y.sub(mid))).sub(sway)
                .toVar();
            const right = step(0.0, signed);
            const wobL = sin(y.mul(2.3).add(ph.mul(5.3))).mul(0.6).add(sin(y.mul(5.9).add(ph.mul(2.9))).mul(0.4));
            const wobR = sin(y.mul(2.7).add(ph.mul(4.1))).mul(0.6).add(sin(y.mul(6.4).add(ph.mul(7.7))).mul(0.4));
            const wob = mix(wobL, wobR, right).mul(PEEL.meander).add(1.0);
            const dx = abs(signed).sub(halfW.mul(wob)).add(tear).toVar();
            // Its ends are torn across the grain: fibres splinter out a few centimetres.
            const ends = fibre.sub(0.5).mul(PEEL.fibre).add(tear.mul(0.8));
            const edge = max(dx, max(y.sub(A.y), A.z.sub(y)).add(ends)).toVar();
            const inBand = float(1.0).sub(smoothstep(aa.negate(), aa, edge)).toVar();
            // The front runs down the strip from its top (eased out; a hard drop tears it whole).
            const dur = mix(float(PEEL.unzip), float(PEEL.unzipHard), C.z);
            const p = clamp(t.sub(PEEL.delay).div(dur), 0.0, 1.0).toVar();
            const q = float(1.0).sub(p);
            const front = A.y.sub(A.y.sub(A.z).mul(float(1.0).sub(q.mul(q)))).toVar();
            const bared = smoothstep(front.sub(aaY), front.add(aaY), y).mul(step(PEEL.delay, t)).toVar();
            // It erodes back into the mosaic in islands over the last of its life, or at once
            // (PEEL.kill) when it is told to go.
            const natural = smoothstep(A.w.add(C.y.mul(1 - PEEL.erode)), A.w.add(C.y), u.time);
            const killed = clamp(u.time.sub(C.x).div(PEEL.kill), 0.0, 1.0);
            const e = max(natural, killed).mul(1.12).sub(0.02);
            const keep = smoothstep(e.sub(0.08), e, grain.mul(0.9).add(0.05)).toVar();
            const cover = inBand.mul(bared).mul(keep).toVar();
            If(cover.greaterThan(0.002).and(A.w.greaterThan(best)), () => {
                best.assign(A.w);
                k.assign(cover);
                // (Bared as fresh First Skin, it ripens into the piece's own age over PEEL.toPiece.)
                age.assign(B.z.mul(smoothstep(PEEL.toPiece[0], PEEL.toPiece[1], t)).add(t.mul(PEEL.ripen)));
                since.assign(t);
                hard.assign(C.z);
                flushK.assign(exp(t.div(-PEEL.flushTau)).mul(PEEL.flush));
                blaze.assign(0.0);
                spun.assign(0.0);
                inside.assign(edge.negate());
                // (An older band's rim and cream stay under the newer band: never its outline.)
                rim.mulAssign(float(1.0).sub(cover));
                cream.mulAssign(float(1.0).sub(cover));
            });
            // The torn rim: a shadow line just outside the band, the cambium's cream just inside.
            const reach = smoothstep(front.sub(0.08), front, y).mul(keep);
            const outside = smoothstep(0.0, aa, edge).mul(float(1.0).sub(smoothstep(PEEL.rim * 0.35, PEEL.rim, edge)));
            rim.assign(max(rim, outside.mul(reach)));
            // (Broken along the tear where the cambium shows: never a continuous outline.)
            const within = smoothstep(-PEEL.cream * 1.8, -PEEL.cream * 0.4, edge).mul(inBand)
                .mul(smoothstep(0.35, 0.7, fibre));
            cream.assign(max(cream, within.mul(bared).mul(keep)));
            // The split: a hairline of light along the top edge as the strip lets go.
            const flash = float(1.0).sub(smoothstep(0.02, 0.16, t)).mul(step(0.0, t));
            const line = float(1.0).sub(smoothstep(0.0, aaY.mul(1.5).add(0.006), abs(y.sub(A.y))))
                .mul(float(1.0).sub(smoothstep(0.0, aa, dx)));
            split.assign(max(split, line.mul(flash)));
            // Under the front, the strip still lifting off the trunk: its shadow.
            const under = smoothstep(front.sub(0.12), front.sub(0.01), y).mul(float(1.0).sub(bared)).mul(inBand);
            lifting.assign(max(lifting, under.mul(step(PEEL.delay * 0.5, t)).mul(float(1.0).sub(p).mul(6.0).min(1.0))));
        });
    });
    // The Shed's rings: a girdle across the trunk's visible arc at a cleared row's height (SHED).
    Loop({
        start: int(0), end: u.girdleCount, type: 'int', condition: '<', name: 'gl',
    }, ({ gl }) => {
        const base = gl.mul(3).add(EVENT_ROWS.girdles);
        const G = u.events.element(base).toVar();
        If(abs(G.x.sub(code)).lessThan(0.5).and(abs(y.sub(G.y)).lessThan(G.z.add(0.5))), () => {
            const H = u.events.element(base.add(1)).toVar();
            const I = u.events.element(base.add(2)).toVar();
            const t = u.time.sub(G.w).toVar();
            // Its latest blaze (a ring cleared again re-blazes: I.w; else its own t0).
            const tBlaze = u.time.sub(I.w).toVar();
            // Across the visible arc, screen left (0) to right (1).
            const f = rbWrapPi(theta.sub(H.z)).div(H.w).toVar();
            const inArc = smoothstep(-0.015, 0.01, f).mul(float(1.0).sub(smoothstep(0.99, 1.015, f)));
            // Torn, never cut: each edge meanders on its own round the trunk (two waves, phased by
            // the ring's time), with a short fringe of fibres (SHED.tear).
            const ph = fract(G.w.mul(0.1373)).mul(TAU_TSL).toVar();
            const wobU = sin(theta.mul(7.0).add(ph)).mul(0.6).add(sin(theta.mul(19.0).add(ph.mul(2.3))).mul(0.4))
                .mul(SHED.tear)
                .add(1.0)
                .toVar();
            const wobD = sin(theta.mul(8.0).add(ph.mul(1.7))).mul(0.6).add(sin(theta.mul(23.0).add(ph.mul(3.1))).mul(0.4))
                .mul(SHED.tear)
                .add(1.0);
            const ends = fibre.sub(0.5).mul(PEEL.fibre * 0.35).add(tear.mul(0.5));
            const edge = abs(y.sub(G.y)).sub(G.z.mul(mix(wobD, wobU, step(G.y, y)))).add(ends).toVar();
            const inBand = float(1.0).sub(smoothstep(aaY.negate(), aaY, edge)).toVar();
            // The bark peels down off the ring after the split.
            const p = clamp(t.sub(SHED.split).div(SHED.bare - SHED.split), 0.0, 1.0).toVar();
            const q = float(1.0).sub(p);
            // (From above its torn top edge to below its bottom one.)
            const reachT = G.z.mul(1.0 + SHED.tear);
            const front = G.y.add(reachT).sub(reachT.mul(2.0).mul(float(1.0).sub(q.mul(q)))).toVar();
            const bared = smoothstep(front.sub(aaY), front.add(aaY), y).mul(step(SHED.split, t)).toVar();
            // A re-blaze sweeps down the ring the same way; above its front the ring reads its
            // latest blaze, below it the one before (never a hole in the ring while it passes).
            const pB = clamp(tBlaze.sub(SHED.split).div(SHED.bare - SHED.split), 0.0, 1.0);
            const qB = float(1.0).sub(pB);
            const frontB = G.y.add(reachT).sub(reachT.mul(2.0).mul(float(1.0).sub(qB.mul(qB))));
            const tb = mix(t, tBlaze, step(frontB, y).mul(step(SHED.split, tBlaze))).toVar();
            const natural = smoothstep(G.w.add(I.z.mul(1 - PEEL.erode)), G.w.add(I.z), u.time);
            const killed = clamp(u.time.sub(I.y).div(PEEL.kill), 0.0, 1.0);
            const e = max(natural, killed).mul(1.12).sub(0.02);
            const keep = smoothstep(e.sub(0.08), e, grain.mul(0.9).add(0.05)).toVar();
            const cover = inBand.mul(inArc).mul(bared).mul(keep).mul(I.x)
                .toVar();
            // The ring ripens from First Skin into its row's own colours, cell after cell.
            // (Its cells part along ragged, slanted lines: SHED.slant.)
            const fj = f.add(fibre.sub(0.5).mul(0.035)).add(y.sub(G.y).mul(SHED.slant));
            const seg = clamp(floor(fj.mul(10.0)), 0.0, 9.0).toVar();
            const hi = step(4.5, seg);
            const packed = mix(H.x, H.y, hi);
            const kk = seg.sub(hi.mul(5.0));
            const cellCode = mod(floor(packed.add(0.5).div(exp2(kk.mul(3.0)))), 8.0);
            const cellAge = u.palette.element(int(floor(cellCode.add(0.5))).add(PALETTE_ROWS.pieceAge)).w;
            const rip = smoothstep(0.0, 1.0, tb.sub(SHED.ripen).sub(seg.mul(SHED.cell)).div(SHED.ripenFor)).toVar();
            If(cover.greaterThan(0.002).and(G.w.greaterThan(best)), () => {
                best.assign(G.w);
                k.assign(cover);
                age.assign(cellAge.mul(rip).add(max(t.sub(SHED.ripen + SHED.ripenFor), 0.0).mul(PEEL.ripen)));
                since.assign(max(tb.sub(SHED.bare), 0.0));
                hard.assign(0.0);
                flushK.assign(0.0);
                blaze.assign(smoothstep(SHED.bare - 0.04, SHED.bare + 0.03, tb).mul(float(1.0).sub(rip)).mul(I.x));
                spun.assign(0.0);
                inside.assign(edge.negate());
                // (An older ring's or band's rim and cream stay under the newer ring: never a chain
                // of beads along the seam.)
                rim.mulAssign(float(1.0).sub(cover));
                cream.mulAssign(float(1.0).sub(cover));
            });
            const reach = smoothstep(front.sub(0.08), front, y).mul(keep).mul(inArc);
            const outside = smoothstep(0.0, aaY, edge).mul(float(1.0).sub(smoothstep(PEEL.rim * 0.35, PEEL.rim, edge)));
            rim.assign(max(rim, outside.mul(reach).mul(I.x)));
            const inner = smoothstep(-PEEL.cream * 1.8, -PEEL.cream * 0.4, edge).mul(inBand)
                .mul(smoothstep(0.35, 0.7, fibre));
            cream.assign(max(cream, inner.mul(bared).mul(keep).mul(inArc).mul(I.x)));
            const flash = float(1.0).sub(smoothstep(SHED.split * 0.5, SHED.split + 0.08, tBlaze))
                .mul(step(0.0, tBlaze));
            const line = float(1.0).sub(smoothstep(0.0, aaY.mul(1.5).add(0.006), abs(y.sub(G.y.add(G.z.mul(wobU)))))).mul(inArc);
            split.assign(max(split, line.mul(flash).mul(I.x)));
            const under = smoothstep(front.sub(0.12), front.sub(0.01), y).mul(float(1.0).sub(bared)).mul(inBand).mul(inArc);
            lifting.assign(max(lifting, under.mul(step(SHED.split * 0.5, t)).mul(float(1.0).sub(p).mul(6.0).min(1.0))));
        });
    });
    // The Unwinding's helices: a strip spiralling down the trunk from its top (HELIX).
    Loop({
        start: int(0), end: u.helixCount, type: 'int', condition: '<', name: 'hl',
    }, ({ hl }) => {
        const base = hl.mul(2).add(EVENT_ROWS.helices);
        const Hx = u.events.element(base).toVar();
        const Hy = u.events.element(base.add(1)).toVar();
        // (Its whole height: turns × pitch below its top.)
        If(abs(Hx.x.sub(code)).lessThan(0.5).and(y.lessThan(Hx.y.add(0.5))).and(y.greaterThan(Hx.y.sub(Hx.z.mul(Hy.x)).sub(0.5))), () => {
            const t = u.time.sub(Hx.w).toVar();
            const around = rbWrapPi(theta.sub(Hy.y)).add(Math.PI).div(TAU_TSL);
            // The turn whose strip runs nearest this point, and how far along the helix that is.
            const turnK = floor(Hx.y.sub(y).div(Hy.x).sub(around).add(0.5));
            const s = around.add(turnK).toVar();
            const dy = abs(y.sub(Hx.y.sub(Hy.x.mul(s)))).toVar();
            const reveal = clamp(t.sub(HELIX.start).div(HELIX.unwind), 0.0, 1.0);
            const reached = Hx.z.mul(reveal.mul(reveal.mul(-1.0).add(2.0)));
            const edge = dy.sub(Hy.z.mul(0.5)).add(tear.mul(0.4)).toVar();
            const inStrip = float(1.0).sub(smoothstep(aaY.negate(), aaY, edge)).toVar();
            const along = smoothstep(-0.02, 0.0, s).mul(float(1.0).sub(smoothstep(reached.sub(0.02), reached, s)));
            const healed = clamp(u.time.sub(Hy.w).div(HELIX.heal), 0.0, 1.0);
            const keep = smoothstep(healed.mul(1.12).sub(0.1), healed.mul(1.12).sub(0.02), grain.mul(0.9).add(0.05));
            const cover = inStrip.mul(along).mul(keep).toVar();
            If(cover.greaterThan(0.002).and(Hx.w.greaterThan(best)), () => {
                best.assign(Hx.w);
                k.assign(cover);
                age.assign(smoothstep(0.0, HELIX.ripen, t.sub(HELIX.start)).mul(0.12));
                since.assign(t);
                hard.assign(0.0);
                flushK.assign(0.0);
                blaze.assign(float(1.0).sub(smoothstep(0.2, HELIX.blaze, t.sub(HELIX.start).sub(s.mul(HELIX.unwind).div(max(Hx.z, 1.0))))));
                spun.assign(1.0);
                inside.assign(edge.negate());
            });
            const outside = smoothstep(0.0, aaY, edge).mul(float(1.0).sub(smoothstep(PEEL.rim * 0.35, PEEL.rim, edge)));
            rim.assign(max(rim, outside.mul(along).mul(keep)));
            const inner = smoothstep(-PEEL.cream * 1.8, -PEEL.cream * 0.4, edge).mul(inStrip);
            cream.assign(max(cream, inner.mul(along).mul(keep)));
        });
    });
    Loop({
        start: int(0), end: u.knockCount, type: 'int', condition: '<', name: 'kl',
    }, ({ kl }) => {
        const K = u.events.element(kl.add(EVENT_ROWS.knocks)).toVar();
        If(abs(K.x.sub(code)).lessThan(0.5), () => {
            const t = u.time.sub(K.z);
            const front = K.y.add(t.mul(KNOCK.speed));
            // (Round the side it was struck on, its lane: never a ring of light round the whole bole.)
            const L = select(code.lessThan(1.5), u.laneA, u.laneB);
            const off = abs(rbWrapPi(theta.sub(L.x.add(L.y).mul(0.5)))).toVar();
            const side = float(1.0).sub(smoothstep(KNOCK.side[0], KNOCK.side[1], off));
            // (A chevron running up: its front lags toward its sides, crisp ahead, a tail behind.)
            const ahead = y.sub(front.sub(off.mul(off).mul(KNOCK.bend))).toVar();
            const band = float(1.0).sub(smoothstep(0.0, KNOCK.half, ahead)).mul(smoothstep(-KNOCK.tail, 0.0, ahead))
                .mul(side);
            const fade = float(1.0).sub(smoothstep(KNOCK.life * 0.45, KNOCK.life, t)).mul(step(0.0, t));
            knock.assign(max(knock, band.mul(fade).mul(K.w)));
        });
    });
    return {
        k, age, since, hard, rim, cream, split, lifting, knock, blaze, flushK, inside, spun,
    };
}

/**
 * The Great Moult at a world point (§6.5, MOULT; every trunk, near and far): `stripped` (0 … 1,
 * above the front sweeping down the frame: the bark stands in First Skin), `ripen` (0 … 1: how far
 * its colour has climbed back), `wet`, and the creak's lift of every old lip. `flame` is a 0 … 1
 * noise read that makes the returning colour climb in fingers. Inline (reads the event table: the
 * base front's start, how much the moult shows, and the latest front's start).
 *
 * A second four-line clear never restarts it: its front sweeps down again from the top, and above
 * that front the colour climbs back from it (First Skin again where it had ripened), below it
 * still from the first; what stands stripped stays stripped. With one front the two are the same.
 */
export function rbMoult(u, P, flame) {
    const M = u.events.element(EVENT_ROWS.moult).toVar();
    const t = u.time.sub(M.x).toVar();
    const tLate = u.time.sub(M.w).toVar();
    const on = clamp(M.y, 0.0, 1.0).mul(step(0.0, t)).toVar();
    const flat = max(length(P.xz.sub(u.camPos.xz)), 0.5).toVar();
    const el = atan(P.y.sub(u.camPos.y), flat).mul(180 / Math.PI).toVar();
    const rank = flat.div(35.0).toVar();
    const jag = flame.sub(0.5).mul(6.0).toVar();
    // (The front is torn, never a ruled line, and narrow: a broad blend would sweep a rainbow of
    // every age across the trunks.)
    const frontAt = (since) => {
        const pf = clamp(since.sub(MOULT.creak).sub(rank.mul(MOULT.rankDelay)).div(MOULT.front), 0.0, 1.0);
        const ease = pf.mul(pf).mul(float(3.0).sub(pf.mul(2.0)));
        return mix(float(MOULT.from), float(MOULT.to), ease).add(jag);
    };
    // (Both the front and the colour's climb back are a hard choice per pixel: a blend of ages would
    // pass through every colour of the ramp, a rainbow fringe along them.)
    const stripped = step(frontAt(t), el).mul(on).toVar();
    const again = step(frontAt(tLate), el).mul(step(0.0, tLate));
    const delay = el.sub(MOULT.to).div(MOULT.from - MOULT.to).mul(MOULT.span).add(flame.mul(MOULT.flame))
        .toVar();
    const ripenBy = (since) => step(0.0, since.sub(MOULT.ripenAt).sub(rank.mul(MOULT.rankRipen)).sub(delay));
    const ripen = mix(ripenBy(t), ripenBy(tLate), again).toVar();
    const creak = smoothstep(0.0, 0.15, tLate).mul(float(1.0).sub(smoothstep(0.15, MOULT.creak, tLate).mul(0.7)))
        .mul(float(1.0).sub(smoothstep(1.0, 2.5, tLate))).mul(on);
    return {
        stripped, ripen, wet: stripped.mul(float(1.0).sub(ripen)), creak,
    };
}

/**
 * A peel band's own colour (the piece's: the ramp at its age at full chroma, a touch richer), wet:
 * darker and deeper while its gloss lasts (§4.2 step 7).
 */
export function rbBandAlbedo(u, age, gloss) {
    const c = u.ramp(clamp(age, 0.0, 1.0));
    // (Near the bark's own chroma: a band belongs to the tree, never a sticker beside the card.)
    const rich = mix(vec3(rbLuma(c)), c, 0.9);
    return max(rich, vec3(0.0)).mul(BARK_ALBEDO).mul(float(1.0).sub(gloss.mul(0.12)));
}

/**
 * The painted bark (§4.2, as the bark notes amend it): ragged vertical ribbons of younger bark
 * (lime, emerald, ember, rust; rarely ruby, teal, cobalt, violet) in a cool slate matrix of old
 * bark with a few pale old-skin islands, lit by the sun, the sky and the mist's warm bounce, then
 * seen through the air.
 *
 *  1. Bark space: s around (atlas tiles; kRep a trunk), v up (14 m tiles).
 *  2. The atlas gives this texel's region, the one across its nearest edge and the signed edge
 *     distance. Where the texel's neighbours agree on the edge (ATLAS_CONSISTENT), the linear
 *     distance (torn along the grain on the fine draw) decides the side, and the pixel blends the
 *     two barks by how much of it each covers (analytic edge anti-aliasing); near a triple
 *     junction the nearest texel's region stands.
 *  3. Each patch's age runs on its group's clock (rbPatchAge); a patch that has just wrapped
 *     shows its fresh skin from the rim inward, and a patch about to shed lifts its lip. The
 *     matrix is old slate drifting between blue-, green- and purple-grey, maroon in places. A
 *     patch is older in its centre and fresher at its rim.
 *  4. Colour at the ambient chroma, a value jitter per patch, fresh bark flat satin; the matrix
 *     smooth weathered skin (broad value drift, faint mottling, a few flecks) with its islands
 *     paler; striation and rare fine cracks (detail tiers); hairline seams; where an old edge
 *     lifts (detail tiers), a lighter lip on the old side and its shadow line on the young.
 *  5. Fine detail fades to the group's mean colour as the pixel footprint grows (no confetti).
 *  6. Light: the sun (a broad placeholder for the canopy's light, neutral on old bark so the
 *     slate stays cool), sky fill (thinner below the eye, cooler over it), the mist's warm bounce
 *     (rbBounce: lifted below the eye on the shade side, dimmed above it) and the floor's warm
 *     glaze on the near satin below the eye (rbGlaze), a satin sheen toward grazing angles, and
 *     (fine) the sun's specular; down in the mist, the vapour's diffuse light instead (rbDrown),
 *     and up under the canopy its shade, then the crowns' leaves it dissolves into.
 *
 * @param {object} u     the shared uniforms (with textures)
 * @param {object} at    { P: world position, N: base normal (no flutes), bark: vec4 (s, v, θ, y),
 *                       inst: vec4 (code, group, seed, kRep), flute: vec2 (count, phase),
 *                       limb: vec2 (1 on a limb, how far into its melt into the leaves), optional }
 * @param {object} opts  { atlasSize, detail: striation and rim lift, fine: the torn edge and
 *                       the specular, canopyFade: metres below the canopy a trunk dissolves
 *                       into it over, billows: octaves of the mist top a foot sinks into,
 *                       lite: the canopy's Low and Minimal path }
 * @returns {object} vec3 node (scene-linear HDR, through the air)
 */
export function rbBark(u, at, {
    atlasSize = 512,
    detail = true,
    fine = true,
    canopyFade = CANOPY_SHADE,
    billows = 2,
    fleckLod = 'pixel',
    pools = false,
    lite = false,
    events = false,
} = {}) {
    const TW = BARK_TILE.around;
    // Interpolated coordinates are clamped (MSAA can extrapolate a varying past a strip's end).
    const kRep = floor(at.inst.w.add(0.5)).toVar();
    const s = clamp(at.bark.x, 0.0, kRep.add(1.0)).toVar();
    const v = clamp(at.bark.y, -64.0, 64.0).toVar();
    const theta = clamp(at.bark.z, 0.0, Math.PI * 2).toVar();
    const yM = clamp(at.bark.w, -20.0, 400.0).toVar();
    const group = floor(at.inst.y.add(0.5)).toVar();
    const seed = floor(at.inst.z.add(0.5)).toVar();
    const st = vec2(s, v);

    // ── 5. How much fine detail a pixel can hold (metres of bark per pixel) ──
    const footprint = max(fwidth(s).mul(TW), fwidth(yM)).toVar();
    const detailK = float(1.0).sub(smoothstep(0.05, 0.25, footprint)).toVar();

    // Coarse grain (2.4 m × 10 m tile): tint and value drift (r, 1.2 × 5 m; g, 0.6 × 2.5 m),
    // the reveal's ragged front (b, 15 × 60 cm), flecks (a).
    const coarseN = u.fbm(vec2(s.mul(2.0).add(seed.mul(0.37)), yM.div(10.0).add(seed.mul(0.21)))).toVar();
    // Fine grain (0.8 m × 4.8 m tile): tears, lip curl and mottling (b, 5 × 30 cm), fine cracks
    // (a, 2.5 × 15 cm). The tile divides the atlas's, so nothing seams where it repeats. Read
    // only where something uses it.
    const fineN = fine || detail ? u.fbm(vec2(s.mul(6.0), yM.div(4.8))).toVar() : null;
    // Isotropic grain (BARK_ISO square tile, detail tiers): the worn bark's mottle (b, 10 cm cells),
    // its tiny pale flecks (a, 5 cm) and the broad ripple of its relief (g 40 cm, r 80 cm).
    const isoN = detail ? u.fbm(vec2(s.mul(TW / BARK_ISO), yM.div(BARK_ISO))).toVar() : null;

    // ── 2. The patch atlas ──
    const ids = u.atlasIds(st).toVar();
    const byte = (x) => floor(x.mul(255.0).add(0.5));
    const edgeOf = (g) => g.mul(255.0).sub(128.0).mul(PATCH_EDGE_RANGE / 127);
    const R = byte(ids.r).toVar();
    const B = byte(ids.b).toVar();
    const Araw = byte(ids.a);
    const agree = step(ATLAS_CONSISTENT - 0.5, Araw).toVar();
    const A = Araw.sub(agree.mul(ATLAS_CONSISTENT));
    const phiN = edgeOf(ids.g).toVar();
    const codeR = floor(A.add(0.5).div(9.0)).toVar();
    const codeB = A.sub(codeR.mul(9.0)).toVar();
    let phiL = edgeOf(u.atlasEdge(st).g).toVar();
    if (fine) {
        // The edge tears along the grain: the signed distance (one sense on both sides) is pushed
        // up to BARK_TEAR metres either way by the grain noise, fraying the outline into slivers.
        // Band-limited: where a pixel covers more than a few millimetres the tear fades, so its
        // islands never shrink below a pixel or two. Scaled by how steeply the distance runs per
        // metre of bark, so a pixel's tear is the same few centimetres on any edge.
        const tear = fineN.b.mul(0.85).add(fineN.a.mul(0.15)).sub(0.5);
        const tearK = float(1.0).sub(smoothstep(0.003, 0.007, footprint));
        const slopeK = clamp(fwidth(phiL).div(max(footprint, 1e-5)), 0.05, 1.0);
        phiL = phiL.add(tear.mul(2.0 * BARK_TEAR).mul(tearK).mul(slopeK)).toVar();
    }
    // No farther than a texel's diagonal (plus the tear) from an edge, and away from a junction,
    // the nearest texel knows the pair of regions; elsewhere its own region stands.
    const tau = Math.hypot(TW / atlasSize, BARK_TILE.up / atlasSize) + (fine ? BARK_TEAR : 0);
    const nearAny = step(abs(phiN), float(tau)).toVar();
    const nearEdge = nearAny.mul(agree).toVar();
    const side = mix(min(R, B), max(R, B), step(0.0, phiL));
    const region = floor(mix(R, side, nearEdge).add(0.5)).toVar();
    const swapped = step(0.5, abs(region.sub(R)));
    const other = mix(B, R, swapped).toVar();
    const cRegion = mix(codeR, codeB, swapped).toVar();
    const cOther = mix(codeB, codeR, swapped).toVar();
    // How much of the pixel the region covers: from ½ on the edge to 1 a pixel inside it. Near a
    // junction (no side flip) only a texel that sits on its edge blends toward the region across
    // it: a doubtful distance can soften the edge itself, never dot the patch beside it.
    const fwL = max(fwidth(phiL), 1e-5);
    const toward = step(other, region).mul(2.0).sub(1.0);
    const onEdge = step(abs(phiN), float(0.5 * Math.hypot(TW / atlasSize, BARK_TILE.up / atlasSize)));
    const blend = max(nearEdge, onEdge.mul(nearAny));
    const cover = mix(float(1.0), clamp(phiL.mul(toward).div(fwL).add(0.5), 0.0, 1.0), blend).toVar();
    // The distance to the edge (seams, lips, the older centre, a new skin's reveal): the linear
    // read wherever the neighbours agree on it, so it runs smoothly across texels.
    const dEdge = max(mix(abs(phiN), abs(phiL), agree), abs(phiN).sub(tau)).toVar();

    // ── 3. Ages ──
    // A patch that wraps over the tile seam belongs to the tile it is centred in.
    const tileOf = (code) => {
        const ds = floor(code.add(0.5).div(3.0));
        const dv = code.sub(ds.mul(3.0));
        return vec2(mod(floor(s).add(ds).sub(1.0).add(kRep), kRep), floor(v).add(dv).sub(1.0));
    };
    const pick4 = (q) => mix(mix(q.x, q.y, step(0.5, group)), mix(q.z, q.w, step(2.5, group)), step(1.5, group));
    const clock = pick4(u.groupClock).toVar();
    const bias = pick4(u.ageBias).toVar();
    const cycle = vec2(pick4(vec4(...GROUP_CYCLE.lifeScale)), pick4(vec4(...GROUP_CYCLE.share))).toVar();
    const turn = pick4(vec4(...GROUP_CYCLE.turn)).toVar();
    const tR = tileOf(cRegion).toVar();
    const tO = tileOf(cOther).toVar();
    // Each ribbon's place in its tile's cycle (the palette's phase rows, four to a row), turned
    // by its group's GROUP_CYCLE.turn.
    const placeOf = (id) => {
        const k = max(id.sub(ATLAS_ISLANDS + 1), 0.0);
        const row = floor(k.add(0.5).div(4.0));
        const c = k.sub(row.mul(4.0));
        const r = u.palette.element(int(row).add(PALETTE_ROWS.phases));
        return mix(mix(r.x, r.y, step(0.5, c)), mix(r.z, r.w, step(2.5, c)), step(1.5, c)).add(turn);
    };
    const lifeR = rbPatchAge(vec3(region, tR.x, tR.y), seed, clock, bias, cycle, placeOf(region)).toVar();
    const lifeO = rbPatchAge(vec3(other, tO.x, tO.y), seed, clock, bias, cycle, placeOf(other)).toVar();
    const patchR = step(ATLAS_ISLANDS + 0.5, region).toVar();
    const patchO = step(ATLAS_ISLANDS + 0.5, other).toVar();
    const islandR = step(0.5, region).sub(patchR).toVar();
    const islandO = step(0.5, other).sub(patchO).toVar();
    // The matrix: old slate wandering a little; its islands a touch older (their lips lift over
    // it). (Its maroon comes only from real old patches: a soft weathering toward it read as a
    // stain among the crisp torn edges.)
    const matrixAge = float(MATRIX_AGE).add(coarseN.r.sub(0.5).mul(0.06)).toVar();
    // Just wrapped: the old skin still covers the patch, and the fresh one shows from the rim
    // inward along a ragged front. The two are blended as colours (below), never through the
    // ramp between them; the lips go on as the old skin's until it has gone.
    const lastAge = AGE_PHASE_STOPS[AGE_PHASE_STOPS.length - 1][1];
    const front = clamp(lifeR.y.div(PATCH_REVEAL), 0.0, 1.0).mul(PATCH_EDGE_RANGE + 0.16);
    const ragged = dEdge.add(coarseN.b.mul(0.14).mul(smoothstep(0.0, 0.05, dEdge)));
    const shown = mix(float(1.0), float(1.0).sub(smoothstep(front.sub(0.012), front, ragged)), patchR).toVar();
    const aR = mix(matrixAge.add(islandR.mul(0.01)), lifeR.x, patchR).toVar();
    const aO = mix(matrixAge.add(islandO.mul(0.01)), lifeO.x, patchO).toVar();
    // The board's marks (the near draw only): the peel lanes stand in old bark (rust, maroon,
    // slate, a few ages per patch) so every band the board peels reads against them; the bands,
    // their rims and the knocks come from the event table (rbBarkEvents).
    let ev = null;
    if (events) {
        const code = floor(at.inst.x.add(0.5)).toVar();
        const rag = (fineN ? fineN.b : coarseN.b).toVar();
        // (The fibres at a torn end: narrow across the grain, long along it.)
        // (Two scales, so a torn end never repeats like pinking shears.)
        const fibre = mix(u.fbm(vec2(s.mul(9.0), yM.div(1.6))).b, u.fbm(vec2(s.mul(23.0).add(0.37), yM.div(3.1))).a, 0.5);
        ev = rbBarkEvents(u, {
            code, theta, y: at.P.y, rag, grain: coarseN.r, fibre, fwT: fwidth(theta), fwY: fwidth(at.P.y),
        });
        const lane = rbLaneOld(u, code, theta, coarseN.b).toVar();
        const laneAge = (id, tile) => float(PEEL.laneAge)
            .add(rbHash31(vec3(id.add(seed.mul(0.29)), tile.x.add(4.1), tile.y.mul(0.83))).mul(PEEL.laneSpread));
        aR.assign(mix(aR, max(aR, laneAge(region, tR)), lane));
        aO.assign(mix(aO, max(aO, laneAge(other, tO)), lane));
    }
    // The Great Moult: above its front the bark stands in First Skin, its colour then climbing
    // back through the ramp to its own age (every trunk: near and far draw alike).
    const moult = rbMoult(u, at.P, coarseN.g);
    // (The patches moult; the slate matrix between them stays, so the grove reads as rainbow bark
    // turned lime, never bamboo. Three limes: each patch's own fresh age.)
    const limeR = rbHash31(vec3(region.add(seed.mul(0.41)), tR.x.add(1.7), tR.y)).mul(0.08);
    const limeO = rbHash31(vec3(other.add(seed.mul(0.41)), tO.x.add(1.7), tO.y)).mul(0.08);
    aR.assign(mix(aR, mix(limeR, aR, moult.ripen), moult.stripped.mul(step(ATLAS_ISLANDS + 0.5, region))));
    aO.assign(mix(aO, mix(limeO, aO, moult.ripen), moult.stripped.mul(step(ATLAS_ISLANDS + 0.5, other))));

    // Inside a patch: older toward its centre (a smooth gradient off the rim, nothing noisy:
    // between ember and rust a small step of age is a large step of value, and past the rust a
    // maroon rim round a slate centre would read as a stain, so the gradient fades there).
    const inner = smoothstep(0.0, 0.2, dEdge).mul(mix(0.03, 0.006, smoothstep(0.78, 0.86, aR)));
    // And its colour drifts a little across it (BARK_PATCH_VALUE.drift of age over the coarse
    // grain's broad band: an ember strip warms toward rust in places, a lime one toward olive).
    const driftAge = coarseN.g.sub(0.5).mul(BARK_PATCH_VALUE.drift).mul(float(1.0).sub(smoothstep(0.84, 0.9, aR)));
    const aLoc = clamp(aR.add(patchR.mul(inner.add(driftAge))), 0.0, 1.0).toVar();
    // The skin a pixel shows: the new one where it has been revealed, else the old (its
    // weathering, its light and its lips follow it, so nothing jumps at the wrap).
    // (A moulted patch shows its new skin whole: no old skin still covering it.)
    shown.assign(max(shown, moult.stripped));
    const aSkin = mix(float(lastAge), aLoc, shown).toVar();

    // ── 4. Colour ──
    // The ambient bark at an age (barkAlbedo's twin): the ambient chroma (fresh bark nearer the
    // ramp's own), fresh bark dimmed in value only, the rare accents muted and a little darker.
    const { from: accentFrom, to: accentTo, ramp: accentRamp } = BARK_ACCENT;
    const barkOf = (age) => {
        const c = u.ramp(age);
        const accent = smoothstep(accentFrom - accentRamp, accentFrom, age)
            .sub(smoothstep(accentTo, accentTo + accentRamp, age));
        const young = float(1.0).sub(smoothstep(BARK_FRESH_DIM.from, BARK_FRESH_DIM.to, age));
        const fresh = young.mul(BARK_FRESH_DIM.k - 1).add(1.0);
        const k = fresh.mul(accent.mul(BARK_ACCENT.dim - 1).add(1.0)).mul(BARK_ALBEDO);
        const chroma = float(BARK_CHROMA).add(young.mul(BARK_FRESH_DIM.chroma - BARK_CHROMA))
            .sub(accent.mul(BARK_ACCENT.mute));
        return mix(vec3(rbLuma(c)), c, chroma).mul(k);
    };
    // Old slate drifts in hue between blue-, green- and purple-grey (coarse r and g).
    const t1 = coarseN.r.sub(0.5).mul(2.0);
    const t2 = coarseN.g.sub(0.5).mul(2.0);
    const tint = vec3(
        t1.mul(0.08).add(1.0),
        t2.mul(0.05).sub(t1.mul(0.03)).add(1.0),
        float(1.0).sub(t1.mul(0.09)).sub(t2.mul(0.03)).add(0.03),
    ).toVar();
    const hashOf = (id, tile) => {
        const at3 = vec3(id.add(seed.mul(0.173)), tile.x.mul(1.37).add(3.1), tile.y.mul(0.71).add(9.7));
        return rbHash31(at3);
    };
    // Neighbouring patches differ in value as much as in hue; the islands are paler.
    const valueOf = (patch, island, h) => patch.mul(h.sub(0.5).mul(0.3)).add(island.mul(ISLAND_LIFT)).add(1.0);
    // Weathering belongs to the slate (past the maroon): ember and rust stay clean and warm.
    const oldOf = (age) => smoothstep(0.86, 0.95, age);
    // The matrix wears it fully; an old patch only faintly (it has not been out as long): broad
    // soft tonal zones over metres, a few small pale flecks, faint mottling.
    const drift = coarseN.g.sub(0.5).mul(0.3).add(coarseN.r.sub(0.5).mul(0.14));
    const flecks = smoothstep(0.86, 0.93, coarseN.a).mul(0.12);
    const weathered = (oldK, patch) => {
        const w = oldK.mul(patch.mul(-0.65).add(1.0));
        return mix(vec3(1.0), tint, oldK).mul(drift.add(flecks).mul(w).add(1.0));
    };
    const hR = hashOf(region, tR).toVar();
    const valueR = valueOf(patchR, islandR, hR).toVar();
    const col = mix(vec3(...barkAlbedo(lastAge)), barkOf(aLoc), shown).mul(valueR).toVar();
    const old = oldOf(aSkin).toVar();
    // Texture is allocated by age (the bark notes' #4): the slate matrix wears it fully, an old
    // patch BARK_WORN.patch of it, younger bark only a trace (BARK_PATCH_VALUE.grain).
    const worn = old.mul(patchR.mul(BARK_WORN.patch - 1).add(1.0)).toVar();
    const grainK = mix(float(BARK_PATCH_VALUE.grain), float(1.0), worn).toVar();
    col.mulAssign(weathered(old, patchR));
    if (isoN) {
        // The worn bark's mottle, both ways alike, and its tiny lighter flecks; on younger bark only
        // a very slight value noise (BARK_PATCH_VALUE.iso, the same cells).
        const motK = mix(float(BARK_PATCH_VALUE.iso), float(BARK_WORN.mottle), worn);
        const mot = isoN.b.sub(0.5).mul(motK).add(isoN.a.sub(0.5).mul(grainK.mul(BARK_WORN.mottleFine)));
        const specks = smoothstep(BARK_WORN.specks[0], BARK_WORN.specks[1], isoN.a).mul(BARK_WORN.speck);
        col.mulAssign(mot.add(specks.mul(worn)).mul(detailK).add(1.0));
    }
    // Inside a younger patch the value is never flat (BARK_PATCH_VALUE): fresher (lighter) toward
    // one end, its own way up or down the trunk, and toward one edge, and a low mottle across it;
    // its rim a touch fresher still.
    const P = BARK_PATCH_VALUE;
    const along = sin(yM.mul(P.wave).add(hR.mul(TAU_TSL))).mul(P.end);
    const across = sin(s.mul(P.acrossCycles * TAU_TSL).add(hR.mul(5.1))).mul(P.across);
    const mottle = coarseN.g.sub(0.5).mul(P.mottle).add(coarseN.r.sub(0.5).mul(P.mottle * 0.5));
    const rimLight = float(1.0).sub(smoothstep(0.0, P.rimWidth, dEdge)).mul(P.rim);
    col.mulAssign(patchR.mul(float(1.0).sub(worn)).mul(along.add(across).add(mottle).add(rimLight)).add(1.0));
    // Broad faint streaks along the grain, on worn bark (BARK_WORN.streaks).
    if (fineN) col.mulAssign(fineN.r.sub(0.5).mul(grainK.mul(BARK_WORN.streaks)).mul(detailK).add(1.0));
    // Young bark is streaked too, as the photographs show it: long fibrous bands of value along
    // the grain (BARK_STREAKS), never a flat fill; a little more toward a patch's own drift.
    const streakN = u.fbm(vec2(s.mul(BARK_STREAKS.across), yM.div(BARK_STREAKS.along))).toVar();
    const fresh = patchR.mul(float(1.0).sub(worn));
    col.mulAssign(streakN.b.sub(0.5).mul(BARK_STREAKS.value).add(streakN.a.sub(0.5).mul(BARK_STREAKS.fine)).mul(fresh)
        .mul(detailK)
        .add(1.0));
    // Striation (detail tiers): fine, faint and long (8 and 4 mm × 30 and 15 cm, filtered through
    // its mips); its ridges tilt the bark's normal too (below).
    const grainAt = (ds) => u.fbm(vec2(s.mul(18.0).add(ds), yM.div(9.6))).a;
    const grain = detail ? grainAt(0.0).toVar() : null;
    if (detail) {
        // In old bark a few fine cracks, which only close views draw (narrower than a pixel they
        // would only twinkle).
        const crackW = max(fwidth(fineN.a), 0.004);
        const crackK = worn.mul(float(1.0).sub(smoothstep(0.004, 0.01, footprint)));
        const crackDark = float(1.0).sub(smoothstep(crackW.negate().add(0.035), crackW.add(0.035), fineN.a));
        const crackPale = smoothstep(crackW.negate().add(0.94), crackW.add(0.94), fineN.a);
        const lines = grain.sub(0.5).mul(grainK.mul(BARK_WORN.lines))
            .add(crackPale.mul(0.05).sub(crackDark.mul(0.12)).mul(crackK));
        col.mulAssign(lines.mul(detailK).add(1.0));
    }
    // Long, narrower windows through the outer skin. Bend the grain over
    // knots in the old layer, then expose a second age of the same ramp.
    // The field repeats an integer number of times around a trunk and
    // contracts to its mean before its ridges become sub-pixel.
    if (fine) {
        const fibre = u.fbm(vec2(s.mul(3).add(coarseN.g.mul(0.22))
            .add(coarseN.b.mul(0.048)), yM.div(11).add(seed.mul(0.093)))).toVar();
        const cut = fibre.g.mul(0.7).add(fibre.r.mul(0.3)).add(fineN.b.sub(0.5).mul(0.065)).toVar();
        const aa = max(fwidth(cut), 0.009).toVar();
        const lipAt = float(0.51).add(patchR.mul(0.064)).add(coarseN.r.sub(0.5).mul(0.13));
        const cutD = cut.sub(lipAt).toVar();
        const windowK = smoothstep(aa.negate(), aa, cutD);
        const ridge = float(1).sub(smoothstep(0.0, aa.mul(1.7).add(0.014), abs(cutD)));
        const age = clamp(fibre.r.mul(0.46).add(coarseN.r.mul(0.48)).add(hR.mul(0.36))
            .sub(0.29)
            .add(sin(clock.mul(0.062).add(seed)).mul(0.097)), 0.065, 0.81);
        const hidden = u.ramp(age).mul(fibre.b.mul(0.51).add(0.46)).mul(streakN.b.mul(0.5).add(0.73));
        const reveal = detailK.mul(float(1).sub(moult.stripped.mul(float(1).sub(moult.ripen))));
        col.assign(mix(col, hidden, windowK.mul(reveal).mul(old.mul(0.31).add(0.57))));
        const glancing = smoothstep(-0.02, 0.02, cutD).mul(0.83).sub(0.4);
        col.mulAssign(ridge.mul(glancing).mul(reveal).add(1));
        const fibres = streakN.g.sub(0.5).mul(0.35).add(fineN.a.sub(0.5).mul(0.28));
        col.mulAssign(fibres.mul(detailK).add(1).mul(float(1).sub(u.night.mul(0.31).mul(float(1).sub(old)))));
    }
    // The bark across the edge, cheaply (its age, value and weathering): the pixel's other share.
    const colO = barkOf(aO).mul(valueOf(patchO, islandO, hashOf(other, tO))).mul(weathered(oldOf(aO), patchO));
    col.assign(mix(colO, col, cover));
    // A hairline seam on every edge.
    const fw = fwidth(dEdge).toVar();
    const seamW = 0.0025;
    const seam = rbBand(dEdge, float(seamW), fw).toVar();
    col.mulAssign(float(1.0).sub(seam.mul(0.2).mul(detailK)));
    // Where an old edge lifts (detail tiers): its lip, turned up to the light (it catches the sun
    // and the sky, below), and its shadow on the younger bark, a dark line that deepens to a crack
    // where the lip has curled furthest (the sun cannot reach into it either).
    const lipK = float(0.0).toVar();
    const shadowK = float(0.0).toVar();
    if (detail) {
        // A patch about to shed lifts all the way over its last seconds.
        const older = step(aO, aSkin);
        const curl = fineN.b.toVar();
        const build = clamp(float(1.0).sub(min(lifeR.z, lifeO.z).div(PATCH_BUILD)), 0.0, 1.0);
        const lift = max(max(smoothstep(0.8, 0.97, max(aSkin, aO)).mul(curl.mul(0.6).add(0.4)), build), moult.creak.mul(curl.mul(0.5).add(0.5))).toVar();
        const lipW = lift.mul(0.023).add(0.015 + seamW).toVar();
        const lip = rbBand(dEdge, lipW, fw).sub(seam).mul(older).mul(lift);
        // A lip narrower than a pixel and a half is not drawn (it would only be a hairline).
        const lipPx = smoothstep(1.0, 2.0, lipW.div(max(footprint, 1e-5)));
        lipK.assign(lip.mul(detailK).mul(detailK).mul(lipPx));
        col.mulAssign(lipK.mul(BARK_LIGHT.lip).add(1.0));
        const reach = lift.mul(0.056).add(0.03);
        const shadow = float(1.0).sub(smoothstep(0.0, reach, dEdge.sub(seamW)))
            .mul(float(1.0).sub(older)).mul(lift);
        const depth = smoothstep(0.6, 0.9, curl).mul(0.35).add(0.45);
        shadowK.assign(shadow.mul(depth).mul(detailK));
        col.mulAssign(float(1.0).sub(shadowK));
    }
    const mean = u.palette.element(int(group).add(PALETTE_ROWS.groupMean)).xyz;
    const albedo = mix(mean, col, detailK).toVar();
    // A peel band: the piece's own colour, wet, framed by its torn rim; the light below sees it as
    // fresh satin (young, glossy), never as the old bark it replaced.
    // The Sunshower's wet (u.wet): the colours deepen and glisten (§4.2 step 7).
    albedo.assign(mix(vec3(rbLuma(albedo)), albedo, u.wet.mul(RAIN.chroma).add(1.0)).max(vec3(0.0))
        .mul(float(1.0).sub(u.wet.mul(RAIN.darken))));
    if (!fine) {
        // (Every far trunk its own tone, lighter or darker, warmer or cooler, hashed from its seed:
        // the ranks never read as one colonnade of one material. BARK_TONE.)
        const tv = rbHash21(vec2(seed, 5.3));
        const tw = rbHash21(vec2(seed, 8.1)).sub(0.5).mul(2.0);
        albedo.mulAssign(vec3(1.0).add(vec3(...BARK_TONE.warm).mul(tw)).mul(mix(float(1.0 - BARK_TONE.value), float(1.0 + BARK_TONE.value), tv)));
    }
    let skinLit = aSkin;
    let oldLit = old;
    const gloss = ev ? exp(ev.since.div(-PEEL.glossTau)).mul(ev.k).toVar() : null;
    if (ev) {
        // (Fresh satin, never a flat fill: faint streaks along the grain, a slow drift of value.)
        const streak = coarseN.g.sub(0.5).mul(0.14).add(fineN ? fineN.r.sub(0.5).mul(0.2) : 0.0).add(1.0);
        // (Its colour drifts a little along it, as a ribbon's does, and darkens toward its torn edge:
        // the fresh skin is a little recessed where the old bark tore from it.)
        const sway = coarseN.g.sub(0.5).mul(0.1);
        const margin = mix(float(0.74), float(1.0), smoothstep(0.0, 0.08, ev.inside));
        // (Bared bright, a band settles to PEEL.settle of its chroma over PEEL.settleFor seconds: it
        // belongs to the tree, never a paint chip beside the card.)
        const band = rbBandAlbedo(u, ev.age.add(sway), gloss).toVar();
        const settled = mix(float(1.0), float(PEEL.settle), smoothstep(PEEL.settleFor[0], PEEL.settleFor[1], ev.since));
        band.assign(mix(vec3(rbLuma(band)), band, settled));
        albedo.assign(mix(albedo, band.mul(streak).mul(margin), ev.k));
        albedo.mulAssign(float(1.0).sub(ev.rim.mul(0.4)).sub(ev.lifting.mul(0.45)));
        // (Only where it resolves: thinner than a pixel, a cream edge reads as an outline.)
        albedo.assign(mix(albedo, vec3(...CAMBIUM_CREAM).mul(BARK_ALBEDO), ev.cream.mul(fine ? 0.45 : 0.0)));
        skinLit = mix(aSkin, ev.age, ev.k).toVar();
        oldLit = old.mul(float(1.0).sub(ev.k)).toVar();
        lipK.mulAssign(float(1.0).sub(ev.k));
        shadowK.mulAssign(float(1.0).sub(ev.k));
    }

    // ── 6. Light ──
    const { P: Pw } = at;
    // The flutes tilt the normal round the trunk (∂r/∂θ over r); a slow irregular bulge too; and
    // on the detail tiers the worn bark's own relief (BARK_RELIEF): the striation's ridges (the
    // slope of their height round the trunk, from a second tap) and a broad ripple both ways
    // alike, so a fleck breaks up on the slate and lies whole on fresh satin.
    const around = vec3(sin(theta).negate(), 0.0, cos(theta));
    const fluteArg = at.flute.x.mul(theta).add(at.flute.y).add(yM.mul(TRUNK_FLUTE.twist));
    let slope = sin(fluteArg).mul(at.flute.x).mul(-TRUNK_FLUTE.amp).add(coarseN.g.sub(0.5).mul(0.12));
    let rise = float(0.0);
    let ridge = float(0.0);
    if (detail) {
        const R0 = BARK_RELIEF;
        const relief = detailK.mul(float(1.0).sub(shadowK));
        const rise0 = grainAt(R0.step / u.tex.fbm.image.width).sub(grain).mul(R0.grain);
        ridge = clamp(rise0, -R0.grainMax, R0.grainMax).mul(worn).mul(relief);
        const ripple = mix(float(R0.young), float(1.0), worn).mul(2 * R0.rippleMax).mul(relief);
        slope = slope.add(isoN.g.sub(0.5).mul(ripple));
        rise = isoN.r.sub(0.5).mul(ripple);
    }
    // The broad normal (flutes, bulge, ripple) takes the fill and the sheen; the striation's ridges
    // only break up the direct light (the flecks and their glints): in the diffuse light of the
    // shade, ridges a few millimetres wide would only draw bright hairlines out of the sheen.
    const N = normalize(at.N.sub(around.mul(slope)).add(vec3(0.0, rise, 0.0))).toVar();
    const V = normalize(cameraPosition.sub(Pw)).toVar();
    const L = u.sunDir;
    // (And only where the bark is well turned to the sun: toward the terminator a ridge's small
    // tilt is a large share of the light, and the striation would draw long bright hairlines.)
    const Nd = detail
        ? normalize(N.sub(around.mul(ridge.mul(smoothstep(BARK_RELIEF.lit[0], BARK_RELIEF.lit[1], dot(N, L)))))).toVar()
        : N;
    // A lifted lip faces up and out: it takes the light as if turned toward the sky.
    const ndlLip = max(dot(normalize(Nd.add(vec3(0.0, BARK_LIGHT.lipTurn, 0.0))), L), 0.0);
    const ndl = mix(max(dot(Nd, L), 0.0), ndlLip, lipK).mul(float(1.0).sub(shadowK)).toVar();
    // The canopy's light: sunflecks (rbFleck), melting into their mean where a pinhole's image
    // spans only a few pixels (far bark: a crawling fleck a pixel wide would only twinkle) and,
    // past the near trunks, with distance (BARK_LIGHT.fleckFar).
    const dist = length(cameraPosition.sub(Pw)).toVar();
    const near = exp(max(max(dist.sub(BARK_LIGHT.fleckFar[0]), 0.0).div(-BARK_LIGHT.fleckFar[1]), -30.0)).toVar();
    const penPx = max(u.canopyY.sub(Pw.y), 0.0).div(max(L.y, 0.2)).mul(FLECK.disc).div(max(footprint, 1e-4));
    const sharp = smoothstep(BARK_LIGHT.fleckPx[0], BARK_LIGHT.fleckPx[1], penPx).mul(near).toVar();
    const fl = float(0.0).toVar();
    If(sharp.greaterThan(0.001), () => {
        fl.assign(rbFleck(u, Pw, { lod: fleckLod, pools, rimSoft: fine ? FLECK_SPOTS.nearSoft : 1 }));
    });
    // How much of this is a fleck's body (its gain, BARK_LIGHT.fleck, is the flecks' own: never the
    // dapple between them, nor their mean where they melt).
    const body = smoothstep(BARK_LIGHT.fleckBody[0], BARK_LIGHT.fleckBody[1], fl).toVar();
    // The sun's side never falls dark between flecks (BARK_LIGHT.sunFloor).
    const F0 = BARK_LIGHT.sunFloor;
    const floorK = mix(float(F0.k[0]), float(F0.k[1]), smoothstep(F0.dist[0], F0.dist[1], dist))
        .mul(smoothstep(F0.ndl[0], F0.ndl[1], ndl));
    // Toward the terminator a fleck would be drawn out into a bar: there its contrast melts into the
    // mean (BARK_LIGHT.graze); only bark turned to the sun shows whole flecks.
    const square = smoothstep(BARK_LIGHT.terminator * 0.4, BARK_LIGHT.terminator * BARK_LIGHT.graze, ndl);
    body.mulAssign(sharp.mul(square));
    fl.assign(mix(u.fleckMean, fl, sharp.mul(square)).mul(u.fleckLight));
    const glow = max(u.fleckMean.mul(floorK).mul(u.fleckLight).sub(fl), 0.0);
    // The sun's light, cream-gold; on old slate richer still (BARK_LIGHT.slateSun).
    const sun = mix(u.sunCol, vec3(rbLuma(u.sunCol)), oldLit.mul(-BARK_LIGHT.slateSun)).toVar();
    // (Faded in over the terminator: a fleck stretched along a grazing surface would draw a bar.)
    const ndlSun = ndl.mul(smoothstep(0.0, BARK_LIGHT.terminator, ndl)).toVar();
    const glowCol = mix(vec3(rbLuma(u.sunCol)), u.sunCol, F0.warm);
    // (The soft, broad pinhole images of the low storeys take it; up in the Limb Storey the small
    // crisp flecks are bright enough as they are, and gained they would run together.)
    const lowFlecks = smoothstep(FLECK.sharpenLod[1], FLECK.sharpenLod[0], u.fleckLod);
    const fleckGain = mix(float(BARK_LIGHT.fleck[0]), float(BARK_LIGHT.fleck[1]), oldLit);
    const fleckK = mix(float(1.0), fleckGain, body.mul(lowFlecks));
    const direct = sun.mul(fl.mul(fleckK)).add(glowCol.mul(glow)).mul(ndlSun);
    // Fill (§2.4): the sky through the canopy from above, cool (thinner below the eye, cooler over
    // it: rbSkyFill), less blue on young bark so its colours survive the shade; and the broad,
    // warm light of the bright forward-scattering haze on the sun's side, reaching round past the
    // terminator, so the lit side of a trunk reads against its shade side even between flecks.
    const young = float(1.0).sub(oldLit).toVar();
    const groove = smoothstep(0.3, 1.0, cos(fluteArg).negate()).mul(BARK_LIGHT.groove);
    const ao = smoothstep(0.0, 0.05, dEdge).mul(0.15).add(0.85).mul(float(1.0).sub(groove));
    const sunSide = dot(N.xz, normalize(L.xz)).mul(0.5).add(0.5).toVar();
    const shadeAtSky = u.col.hazeShade.mul(rbLuma(u.col.sky).div(max(rbLuma(u.col.hazeShade), 1e-4)));
    const skyBlue = mix(u.col.sky, shadeAtSky, mix(float(BARK_LIGHT.blue), float(BARK_LIGHT.slateBlue), oldLit));
    const skyCol = skyBlue.mul(rbSkyFill(u, Pw.y));
    const open = mix(float(BARK_LIGHT.skyOpen[0]), float(1.0), smoothstep(0.0, BARK_LIGHT.skyOpen[1], sunSide));
    const skyFill = mix(skyCol, vec3(rbLuma(skyCol)), young.mul(BARK_LIGHT.youngSky))
        .mul(N.y.mul(0.2).add(BARK_LIGHT.sky)).mul(open);
    const inHaze = smoothstep(AIR_CLEAR * BARK_LIGHT.hazeNear[0], AIR_CLEAR * BARK_LIGHT.hazeNear[1], dist).toVar();
    const hazeFrom = mix(float(BARK_LIGHT.hazeFrom[0]), float(BARK_LIGHT.hazeFrom[1]), inHaze);
    const hazeFill = u.col.hazeSun.mul(smoothstep(hazeFrom, 1.0, sunSide))
        .mul(mix(float(BARK_LIGHT.haze[0]), float(BARK_LIGHT.haze[1]), inHaze));
    // (A far trunk's side turned from the sun falls toward the shade: GROVE_RIM.shade.)
    const ambient = fine
        ? skyFill.add(hazeFill).mul(ao)
        : skyFill.add(hazeFill).mul(ao).mul(mix(float(GROVE_RIM.shade), float(1.0), smoothstep(0.15, 0.75, sunSide)));
    // Bounce (§2.4): warm light up from the mist top, fading with height above it, strongest on
    // bark that faces down toward it, and (BOUNCE) on the shade side below the eye.
    const facing = max(float(0.3).sub(N.y), 0.0).mul(0.55).add(0.45);
    const away = float(1.0).sub(smoothstep(0.3, 0.7, sunSide));
    const below = rbBelowEye(u, Pw.y);
    const nearBelow = float(1.0).sub(smoothstep(BARK_LIGHT.footNear[0], BARK_LIGHT.footNear[1], dist));
    const shadeBelow = away.mul(below).mul(below).mul(nearBelow).toVar();
    const bounceK = mix(float(BARK_LIGHT.bounce[0]), float(BARK_LIGHT.bounce[1]), shadeBelow);
    const bounce = rbBounce(u, Pw.y, facing, away).mul(bounceK);
    // In the shade coloured bark keeps its colour: the indirect light lifts its chroma.
    const vivid = float(1.0).sub(smoothstep(BARK_LIGHT.vividTo[0], BARK_LIGHT.vividTo[1], skinLit));
    const rich = mix(vec3(rbLuma(albedo)), albedo, vivid.mul(BARK_LIGHT.shadeChroma).add(1.0));
    const rough = mix(0.25, 0.75, smoothstep(0.1, 0.9, skinLit)).toVar();
    // (A freshly bared band is wet: glossy while its gloss lasts; so is the moulted grove.)
    if (gloss) rough.assign(mix(rough, float(0.12), gloss));
    rough.assign(mix(rough, float(0.15), max(moult.wet, u.wet.mul(0.6))));
    // (The cosine is held off zero: on a coarse grid the interpolated normal grazes at the very
    // silhouette before the facet does, and an unbounded Fresnel there dots the outline with sky.)
    const F = rbSchlick(max(dot(N, V), 0.15), float(BARK_SHEEN.f0)).toVar();
    // The wet satin sheen: what the bark mirrors, the blue air, bright and cream toward the sun
    // (the haze's forward scatter), a reflection that looks down seeing the mist's luminous top;
    // a strip down the sun's side (the Elder's card-facing face mirrors the bright air on the
    // right), and on the shade side only BARK_SHEEN.shade of it.
    const Rv = reflect(V.negate(), N).toVar();
    const forward = rbHgMix(dot(Rv, L), float(0.6));
    const air = mix(u.col.hazeShade, u.col.hazeSun, clamp(dot(Rv, L).mul(0.5).add(0.5), 0.0, 1.0))
        .mul(forward.mul(BARK_SHEEN.glow).add(1.0));
    const floorGlow = mix(u.col.mistTop, u.col.underglow, 0.5).mul(SHEEN_FLOOR);
    const sky = mix(air, floorGlow, smoothstep(0.0, -0.45, Rv.y).mul(float(1.0).sub(rbMistInside(u))));
    const strip = mix(float(fine ? BARK_SHEEN.shade : GROVE_RIM.shadeSheen), float(1.0), smoothstep(0.3, 0.85, sunSide));
    const sheenRaw = sky.mul(F.mul(u.sheenK).mul(float(1.0).sub(rough)).mul(strip).mul(BARK_SHEEN.k))
        .mul(max(float(1.0).sub(fl.mul(smoothstep(0.0, 0.15, ndl)).mul(BARK_SHEEN.fleck)), 0.0))
        .mul(near.mul(0.6).add(0.4))
        .toVar();
    // (A hard drop's knock runs up the trunk as a band of gloss.)
    if (ev) sheenRaw.mulAssign(ev.knock.mul(0.8).add(1.0));
    sheenRaw.mulAssign(u.wet.mul(RAIN.sheen).add(1.0));
    const sheen = sheenRaw.mul(min(float(1.0), float(BARK_SHEEN.most).div(max(rbMax3(sheenRaw), 1e-4))));
    // (The floor's glaze is the near satin's: on a far trunk, a pixel of mean bark, it fades.)
    const glazeK = mix(float(BARK_LIGHT.glaze[0]), float(BARK_LIGHT.glaze[1]), shadeBelow);
    const glaze = rbGlaze(u, Pw.y, away).mul(detailK.mul(0.75).add(0.25)).mul(glazeK);
    // (A fleck and its glints never burn the bark's colour out: their light rolled off on its
    // brightest channel, hue kept, FLECK_SHOULDER; in a pearly zone the mist above takes a share.)
    // (Low-chroma bark, slate and husk, takes the sun's gold in its light: FLECK_SHOULDER.gold.)
    const aMax = rbMax3(albedo);
    const aChroma = aMax.sub(min(albedo.x, min(albedo.y, albedo.z))).div(max(aMax, 1e-3));
    const goldK = float(1.0).sub(aChroma).mul(FLECK_SHOULDER.gold);
    const sunAlbedo = mix(albedo, vec3(...FLECK_GOLD_HUE).mul(rbLuma(albedo)), goldK);
    let sunTerm = sunAlbedo.mul(direct);
    if (fine) {
        // The wet bark's specular (GGX-lite × Schlick, as products): the sun's glints in the flecks.
        const H = normalize(L.add(V));
        const ndh = max(dot(Nd, H), 0.0);
        const a2 = rough.mul(rough).mul(rough).mul(rough);
        const dd = ndh.mul(ndh).mul(a2.sub(1.0)).add(1.0);
        const D = a2.div(dd.mul(dd).mul(Math.PI).add(1e-4));
        sunTerm = sunTerm.add(sun.mul(fl.mul(ndlSun).mul(min(D, BARK_SHEEN.glintMax)).mul(F).mul(BARK_SHEEN.glint)));
    }
    const veiledSun = float(1.0).sub(u.pearl.mul(FLECK_SHOULDER.pearl));
    let sunlitBark = rbRollOff(sunTerm.mul(veiledSun), {
        knee: float(FLECK_SHOULDER.knee).div(u.exposure),
        peak: float(FLECK_SHOULDER.peak).div(u.exposure),
    });
    if (fine) {
        // (Inside a fleck, after its shoulder, the leaves' finer pinholes: FLECK_SPOTS.inner. The
        // shoulder would flatten them back into a plateau.)
        const I = FLECK_SPOTS.inner;
        const dC = max(u.canopyY.sub(Pw.y), 0.0).div(max(L.y, 0.2));
        // (Laid on the bark itself, arc metres round by metres up, the spots I.stretch times taller
        // than wide as sunlight on an upright trunk is, drifting with the canopy's wind: the canopy
        // plane's lattice cast onto a trunk's flank would stand them as tall slats.)
        const cellM = max(dC.mul(FLECK.disc), 0.05).mul(FLECK_SPOTS.cell / I.scale);
        const lat = vec2(s.mul(TW), yM.div(I.stretch)).div(cellM).add(u.wind.mul(GAP_MASK.tile).div(cellM))
            .toVar();
        const crowd = mix(float(I.crowd[0]), float(I.crowd[1]), smoothstep(0.3, 0.7, u.fbm(lat.mul(I.crowdScale)).g))
            .toVar();
        const big = rbSpots(lat.mul(I.big[0]), vec3(float(I.big[1]), float(I.big[2]), crowd.mul(I.big[3])));
        const small = rbSpots(lat.mul(I.small[0]).add(vec2(13.7, 5.1)), vec3(float(I.small[1]), float(I.small[2]), crowd));
        const flN = fl.div(max(u.fleckLight, 1e-4));
        const pinholes = mix(float(I.light[0]), float(I.light[1]), max(big, small.mul(I.small[3])));
        // (On the flecks' own light only, from their faint rim in: the sun side's glow between
        // them stays even.)
        const flLight = fl.mul(fleckK);
        const share = flLight.div(flLight.add(glow).add(1e-4));
        const inFleck = smoothstep(I.from[0], I.from[1], flN);
        sunlitBark = sunlitBark.mul(mix(float(1.0), pinholes, inFleck.mul(lowFlecks).mul(share)));
    }
    const lit = sunlitBark.add(rich.mul(ambient.add(bounce))).add(sheen)
        .add(glaze)
        .toVar();
    if (!fine) {
        // A far trunk's sun side: the sunlit haze wrapping round its edge (GROVE_RIM).
        const G = GROVE_RIM;
        const e = float(1.0).sub(clamp(dot(N, V), 0.0, 1.0));
        const edge = exp(log(max(e, 1e-4)).mul(G.edge));
        const toSun = smoothstep(G.side[0], G.side[1], sunSide);
        const behind = rbHgMix(dot(V.negate(), L), float(G.g));
        lit.addAssign(u.col.hazeSun.mul(edge.mul(toSun).mul(behind).mul(G.k)));
    }
    if (fine) {
        // The Sunshower's water runs down the near bark (u.wet): narrow threads along the grain,
        // wandering a little, each beaded with drops sliding down it, mirroring the bright air down
        // the sun's side and glinting in the flecks (RAIN.rivulet).
        const RV = RAIN.rivulet;
        const column = theta.mul(RV.around / TAU_TSL).toVar();
        const h = rbHash21(vec2(floor(column), seed.add(17.3))).toVar();
        const wander = sin(yM.mul(RV.wander[0]).add(h.mul(TAU_TSL))).mul(RV.wander[1])
            .add(sin(yM.mul(RV.wander[0] * 2.9).add(h.mul(17.0))).mul(RV.wander[1] * 0.45));
        const off = abs(fract(column).sub(0.5).sub(wander));
        const aa = max(fwidth(column), 1e-4).toVar();
        const thread = float(1.0).sub(smoothstep(float(RV.width * 0.5).sub(aa), aa.add(RV.width * 0.5), off))
            .mul(min(float(RV.width).div(aa), 1.0));
        const beads = smoothstep(0.55, 0.92, fract(yM.mul(RV.beads).add(u.time.mul(RV.slide)).add(h.mul(7.0))));
        // (Broken into runs a few metres long: water finds its way down, never a ruled line.)
        const runs = smoothstep(RV.runs[1], RV.runs[1] + 0.25, sin(yM.mul(RV.runs[0]).add(h.mul(31.0))));
        const rivulet = thread.mul(step(h, RV.share)).mul(beads.mul(0.85).add(0.15)).mul(runs).mul(u.wet)
            .mul(strip)
            .toVar();
        lit.addAssign(sky.mul(RV.mirror).add(sun.mul(fl.mul(ndlSun)).mul(RV.glint)).mul(rivulet));
    }
    if (ev) {
        // A band just bared flushes with its own colour (wet cambium catching the light), then
        // stands PEEL.lift brighter for a few seconds; the split is a hairline of Fleck Gold; a
        // knock brightens the band it passes. Event light rides the iris (§6.0).
        const flush = ev.flushK.mul(ev.k);
        const lift = exp(ev.since.div(-PEEL.liftTau)).mul(PEEL.lift).mul(ev.k);
        lit.mulAssign(lift.add(ev.knock.mul(KNOCK.lift)).add(1.0));
        lit.addAssign(u.ramp(clamp(ev.age, 0.0, 1.0)).mul(flush).mul(u.iris));
        // (A ring just bared blazes First Skin, its light capped through the iris: SHED. Wet skin
        // glistening along the grain, sap bright in its streaks and deep between them, fuller
        // toward its heart than at its torn edges: never a flat band of light.)
        const sapN = fineN ? fineN.b.mul(0.6).add(coarseN.g.mul(0.4)) : coarseN.g;
        const sap = smoothstep(BLAZE_SAP.grain[0], BLAZE_SAP.grain[1], sapN).toVar();
        const heart = smoothstep(0.0, BLAZE_SAP.heart, ev.inside).mul(1.0 - BLAZE_SAP.edge).add(BLAZE_SAP.edge);
        // (A twist's helix blazes gold, the sun caught in the strip as it unwinds: its own light,
        // never the lime of a cleared row's ring.)
        const skin = mix(u.ramp(float(0.0)), vec3(...FLECK_GOLD), ev.spun.mul(BLAZE_SAP.twist)).toVar();
        const blazeCol = mix(skin.mul(BLAZE_SAP.deep), mix(skin, vec3(...FLECK_GOLD), BLAZE_SAP.gold)
            .mul(BLAZE_SAP.bright), sap);
        lit.addAssign(blazeCol.mul(heart).mul(ev.blaze.mul(ev.k).mul(SHED.blazeLight * 0.55)).mul(u.iris));
        lit.addAssign(vec3(...FLECK_GOLD).mul(ev.split.mul(1.6)).mul(u.iris));
        lit.addAssign(albedo.mul(u.sunCol).mul(ev.knock.mul(KNOCK.light)).mul(max(ndl, 0.2)).mul(u.iris));
    }
    // Down in the mist it has lost its sun, its sky and its bounce to the vapour's light (rbDrown).
    lit.assign(mix(lit, albedo.mul(u.col.mistTop).mul(MIST_DROWN_LIGHT), rbDrown(u, Pw.y)));
    // Up under the canopy the bark stands in the crowns' shade… (over a band that shrinks as the eye
    // nears the canopy, CANOPY_FADE_NEAR: seen from just under it, a long band would leave the
    // trunks' whole upper length a pale pole of leaves)
    const band = clamp(u.canopyY.sub(u.camPos.y).div(CANOPY_FADE_NEAR.ref), CANOPY_FADE_NEAR.least, 1.0)
        .mul(canopyFade)
        .mul(rbMistInside(u).mul(CANOPY_FADE_NEAR.mist - 1).add(1.0))
        .toVar();
    const shadeFrom = u.canopyY.sub(max(band.mul(2.0), CANOPY_TOP.shade));
    lit.mulAssign(float(1.0).sub(smoothstep(shadeFrom, u.canopyY, Pw.y).mul(0.5)));
    // (A limb up in the crowns, deeper in their shade: a dark line, LIMB_SHADE.)
    const limbAt = at.limb || null;
    if (limbAt) {
        const shaded = limbAt.x.mul(smoothstep(u.canopyY.sub(LIMB_SHADE.from), u.canopyY.sub(LIMB_SHADE.to), Pw.y));
        const grey = vec3(rbLuma(lit));
        lit.assign(mix(lit, mix(grey, lit, LIMB_SHADE.chroma).mul(LIMB_SHADE.light), shaded));
    }
    const airAlong = {};
    const seen = rbAir(u, lit, Pw, null, { billows, share: airAlong, roots: true }).toVar();
    if (!fine) {
        // (Every far trunk stands its own depth in the haze, some clearer, some fainter, hashed from
        // its seed (BARK_TONE.haze), above the mist, where the air is the haze's own: the ranks
        // never read as one colonnade of equal ghosts.)
        const hazeK = mix(float(BARK_TONE.haze[0]), float(BARK_TONE.haze[1]), rbHash21(vec2(seed, 11.7)));
        const aboveMist = smoothstep(u.tide, u.tide.add(BARK_TONE.over), Pw.y);
        seen.assign(mix(lit, seen, mix(float(1.0), hazeK, aboveMist)));
    }
    if (u.lace) {
        // …and over its last metres it dissolves into the canopy the backdrop paints along this very
        // ray (a limb over the last of its length too, LIMB_INTO): into the crowns' leaves, then over
        // the last of its tube into the canopy openings and all (CANOPY_TOP), so a trunk or a limb
        // enters the lace without a line and its tube ends in the pixel painted round it.
        const nearTop = smoothstep(u.canopyY.sub(band), u.canopyY.sub(0.5), Pw.y);
        const into = (limbAt ? max(nearTop, limbAt.y) : nearTop).toVar();
        // (The openings come in over the whole band, so a tube against a gap fades toward the gap's
        // own light, never into a column of leaves standing in front of the sky.)
        const topK = smoothstep(u.canopyY.sub(band), u.canopyY.sub(0.05), Pw.y);
        // (A trunk ends in its own crown: its openings come in only CANOPY_TOP.trunkOpen of the way, so
        // its top melts into leaves, never sawn off under a gap; a limb's tip takes the canopy whole.)
        const solid = float(1.0).sub(limbAt ? max(topK, limbAt.y) : topK.mul(CANOPY_TOP.trunkOpen)).toVar();
        const ray = Pw.sub(cameraPosition).normalize().toVar();
        // (Without the masses' relief: this top is mostly hidden behind the storeys below.)
        If(into.greaterThan(0.001), () => {
            seen.assign(mix(seen, rbCanopy(u, ray, null, {
                solid, lite, lowerStorey: false, relief: false,
            }), into));
        });
        if (!lite) {
            // …and where it rises past the storeys under the canopy, their leaves hang in front of it
            // (rbStoreys: the very leaves the backdrop paints beside it, through the same air along
            // the same ray), so it climbs into the crowns, never through them.
            If(Pw.y.greaterThan(u.canopyY.sub(CANOPY_UNDER.drop)), () => {
                seen.assign(rbStoreys(u, ray, airAlong, seen, { beyondY: Pw.y }));
            });
        }
    }
    return seen;
}

// ── Materials, geometry and textures ────────────────────────────────────────────

/**
 * A premultiplied "over" material: `vec4(emission, 0)` adds, `vec4(rgb·a, a)` occludes.
 * Nothing here writes depth; `depthTest` lets the trunks hide what is behind them.
 */
export function rbFxMaterial(name, { depthTest = true, side = THREE.DoubleSide } = {}) {
    const m = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest,
        side,
    });
    m.name = name;
    m.fog = false;
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor;
    m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.forceSinglePass = true;
    return m;
}

/** The mesh wrapper every part returns. */
export function rbPart(name, geometry, material, renderOrder = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = renderOrder;
    return { mesh, material, geometry };
}

/** A full-screen pass material for a QuadMesh (no depth). */
export function rbPassMaterial(name, node) {
    const material = new THREE.NodeMaterial();
    material.name = name;
    material.depthTest = false;
    material.depthWrite = false;
    material.fragmentNode = node;
    return material;
}

/**
 * A 2D DataTexture over a CPU bake (never a file). `filter` 'nearest' (ids), 'linear' or
 * 'mipmap' (with a CPU chain); `wrap` 'repeat' or 'clamp'; `channels` 4 (RGBA8) or 1 (R8).
 * The same typed array may back two textures (the patch atlas's nearest and linear views).
 */
export function createRainbarkTexture(data, width, height, {
    name = 'rainbark-bake', filter = 'linear', wrap = 'repeat', channels = 4, mipmaps = null,
} = {}) {
    const format = [null, THREE.RedFormat, THREE.RGFormat, null, THREE.RGBAFormat][channels] || THREE.RGBAFormat;
    const tex = new THREE.DataTexture(data, width, height, format, THREE.UnsignedByteType);
    const wrapMode = wrap === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapS = wrapMode;
    tex.wrapT = wrapMode;
    if (filter === 'nearest') {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
    } else if (filter === 'mipmap') {
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.mipmaps = mipmaps || buildMips(data, width, channels);
    } else {
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearFilter;
    }
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.unpackAlignment = 1;
    tex.name = name;
    tex.needsUpdate = true;
    return tex;
}
