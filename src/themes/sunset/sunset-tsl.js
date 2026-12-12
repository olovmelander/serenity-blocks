/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Sunset — shared TSL: the sky of the hour as a function of a direction.
 *
 * The whole distance is ONE function, `skyColour(dir, …)`: the air's three bands in the hour's
 * colours, the sun and the moon with their glows, the stars and the Milky Way, the high cirrus,
 * the long bars of cloud low over the sea and the cloud deck that runs in over the eye's head.
 * The dome draws it along the view ray; the sea calls it again along its mirror ray (with fewer
 * layers: moving water smears what it mirrors). Nothing is rendered twice and nothing is loaded.
 *
 * The cloud deck is drawn in relief: a few slices of one noise field at rising heights, composed
 * from the lowest up as the eye meets them. A slice further up is seen a little further off, so
 * toward the horizon the sides and tops of the clouds come into view over their bases. By day
 * the tops take the light; with the sun on the horizon the bases do (`fire`), and the tops stand
 * dark against them.
 *
 * These builders read uniforms and a texture, so they are inline (called inside a material's
 * Fn), never laid-out functions.
 */
import * as THREE from 'three/webgpu';
import {
    If, abs, atan, clamp, cos, dot, exp, float, floor, fract, length, log2, max, min, mix, normalize, sin, smoothstep,
    sqrt, step, texture, vec2, vec3, vec4,
} from 'three/tsl';
import { bakeSeaNoise, bakeSkyNoise } from './sunset-core.js';
import { HOUR_COLOURS } from './sunset-hours.js';

/**
 * The look's numbers, in one place. The playground can override any of them from the URL
 * (`P.<name>=<value>`) before the world is built; the theme ships these.
 */
export const TUNE = {
    // The air: how fast the horizon's band and the belt over it fall away with height.
    horizonFall: 12.5,
    beltFall: 4.1,
    // How narrowly the sun's colour hangs round it along the horizon (1 - cos of the bearing).
    horizonLobe: 4.5,
    midLobe: 3.8,
    // The sun: its wide glow, its tight one.
    bloomTight: 24,
    aureoleTight: 300,
    // The cloud deck.
    deckCurve: 0.105, // softens the horizon: the deck's plane is dir.xz / (dir.y + deckCurve)
    deckAlong: 0.046, // noise tiles per deck height, along the street
    deckAcross: 0.098, // …and across it
    deckThick: 0.14, // the deck's thickness, as a share of its height
    deckTaper: 0.13, // how much a cloud narrows toward its top
    deckBase: 0.86, // the density a clear sky needs before a cloud forms…
    deckCover: 0.66, // …and how far full cover lowers it
    deckPatch: 0.72, // how strongly the large patches open and close the deck
    deckSoft: 0.15, // the softness of a cloud's edge
    deckEmboss: 6.5, // how hard the light models a cloud's side
    deckSlot: [0.078, 0.29], // the clear slot over the horizon: the deck fades in between these heights
    deckFog: 0.15, // the air between the eye and a far cloud
    // The bars of cloud low over the sea.
    barBearing: 0.36,
    barHeight: 6.2,
    barCover: [0.55, 0.77],
    barSpan: [0.008, 0.025, 0.065, 0.17],
    // Crepuscular rays: their strength, how far round the sun they reach, how many there are.
    rays: 0.75,
    rayReach: 9,
    rayCount: 0.55,
    // The towers of cloud that stand along the horizon in some weathers.
    towerSpan: 1.03, // noise tiles per radian of bearing (and of height)
    towerTop: 0.28, // the tallest head, as dir.y
    towerBase: [0.004, 0.018], // their flat bases: they fade in between these heights
    towerGate: [13, 4.5], // degrees from where a body sets or rises: the towers sink away toward it
    towerDrift: [0.0016, 0.0009], // how fast the heads and their feet drift along (tiles a second)
    towerBoil: 0.0012, // how fast the heads boil upward (tiles a second)
    barDrift: [0.0011, 0.0004], // the bars: along the horizon, and through the field
    deckEvolve: 0.0016, // how fast the deck's clouds form and melt (tiles of its broad field a second)
    // Cirrus.
    cirrusCurve: 0.24,
    cirrusScale: [0.06, 0.2], // along the streets, across them
    cirrusCover: [0.5, 0.86],
    cirrusWarp: 5, // how far a slow warp bends the streaks, across them (deck units)
    cirrusPatch: [0.36, 0.72], // the drifts the cirrus comes in: where the slow mask lets it be
    // The sea.
    glint: 0.053, // the sun's road: overall strength
    glintFloor: 0.0009, // the smallest slope variance a pixel is given (the sharpest glint)
    sparkle: 7.5, // the diamonds in the roads: how bright a spark twinkles…
    sparkleShare: 0.24, // …and the share of a road's light that is sparks, not an even sheen
    hazeReach: 2600, // metres: the air over the sea
    roughLift: 0.47, // how far unresolved roughness lifts the sea's mirror ray (a share of its slope)
    ripple: [0.12, 0.17, 0.14], // slope of the three ripple layers
    rippleTile: [23, 6.1, 1.7], // metres a tile of each layer spans
    chop: 0.56, // the wind's chop: a gain on every train's steepness (CHOP_ROWS in sunset-core.js)
    chopWarpTile: 140, // metres a tile of the warp that bends the chop's crests spans
};

/** Apply overrides (numbers, or comma lists for the array entries) to TUNE. */
export function tune(overrides) {
    if (!overrides) return;
    Object.keys(overrides).forEach((key) => {
        if (!(key in TUNE)) return;
        const current = TUNE[key];
        const raw = overrides[key];
        if (Array.isArray(current)) {
            const list = String(raw).split(',').map(Number);
            if (list.length === current.length && list.every(Number.isFinite)) TUNE[key] = list;
        } else if (Number.isFinite(Number(raw))) {
            TUNE[key] = Number(raw);
        }
    });
}

function noiseTexture(data, size, name) {
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.colorSpace = THREE.NoColorSpace;
    map.needsUpdate = true;
    map.name = name;
    return map;
}

/** The sky's noise field as a texture (see bakeSkyNoise). */
export function createSkyNoise(size) {
    return noiseTexture(bakeSkyNoise(size), size, 'sunset-sky-noise');
}

/** The water's noise field as a texture, and the slope variance its bytes carry. */
export function createSeaNoise(size) {
    const { data, variance } = bakeSeaNoise(size);
    return { map: noiseTexture(data, size, 'sunset-sea-noise'), variance };
}

/**
 * The hour's colours as nodes: one uniform row each (sunset-hours.js HOUR_COLOURS), which the
 * world rewrites as the hour turns. `rows` is a uniformArray of vec4.
 */
export function createLight(rows) {
    return Object.freeze(Object.fromEntries(HOUR_COLOURS.map((name, i) => [name, rows.element(i).xyz])));
}

const hash21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const hash22 = (p) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
const hash33 = (p) => fract(sin(vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6)),
)).mul(43758.5453));

/**
 * The air alone: the hour's three bands along a direction (its height taken as given, so the sea
 * can ask for the colour of the horizon it fades into). No sun, no cloud.
 */
export function skyBase(dir, U) {
    const { light } = U;
    const up = max(dir.y, 0.0);
    const level = normalize(vec3(dir.x, 0.0, dir.z).add(vec3(0.0, 0.0, 1e-4)));
    const sunLevel = normalize(vec3(U.sun.x, 0.0, U.sun.z).add(vec3(0.0, 0.0, 1e-4)));
    const around = dot(level, sunLevel).sub(1.0);
    const toward = clamp(dot(dir, U.sun).mul(0.5).add(0.5), 0.0, 1.0);
    const zenith = mix(light.zenithFar, light.zenithSun, toward);
    // A shell of rose light above the gold belt. Its height and tint breathe over
    // several minutes and the same shell colours the water and the cliffs.
    const pink = U.rose.mul(U.fire).mul(U.moonKey.oneMinus());
    const mid = mix(light.midFar, light.midSun, exp(around.mul(TUNE.midLobe)))
        .mul(mix(vec3(1.0), vec3(1.3, 0.68, 1.5), pink));
    const horizon = mix(light.horizonFar, light.horizonSun, exp(around.mul(TUNE.horizonLobe)));
    const h1 = exp(up.mul(-TUNE.horizonFall));
    const h2 = exp(up.mul(pink.mul(1.15).sub(TUNE.beltFall)));
    return zenith.add(mid.sub(zenith).mul(h2)).add(horizon.sub(mid).mul(h1));
}

/**
 * The air over the far sea along a direction: the horizon band seen level, the sun's and the
 * moon's wide glows in it. The sea fades into this with distance, and the dome draws it under
 * the horizon, so the two meet without a seam.
 */
export function horizonHaze(dir, U) {
    const { light } = U;
    const level = normalize(vec3(dir.x, 0.0, dir.z));
    const away = min(dot(level, U.sun).sub(1.0), 0.0);
    const awayMoon = min(dot(level, U.moon).sub(1.0), 0.0);
    return skyBase(level, U)
        .add(exp(away.mul(TUNE.bloomTight)).mul(light.sunBloom))
        .add(exp(awayMoon.mul(34.0)).mul(light.moonGlow).mul(U.moonUp))
        .add(U.horizonGlow.xyz.mul(U.horizonGlow.w));
}

/** The moon's seas as seen with the naked eye, north up: [x, y, half-width, half-height, depth]. */
const MARIA = [
    [-0.32, 0.38, 0.28, 0.24, 1.0], // Imbrium
    [0.18, 0.4, 0.17, 0.16, 1.0], // Serenitatis
    [0.36, 0.1, 0.2, 0.17, 1.0], // Tranquillitatis
    [0.66, 0.28, 0.1, 0.12, 1.0], // Crisium
    [0.55, -0.12, 0.13, 0.17, 0.9], // Fecunditatis
    [0.36, -0.3, 0.1, 0.1, 0.8], // Nectaris
    [-0.62, 0.05, 0.22, 0.44, 0.85], // Oceanus Procellarum
    [-0.36, -0.16, 0.18, 0.15, 0.65], // Cognitum
    [-0.14, -0.36, 0.17, 0.14, 0.85], // Nubium
    [-0.5, -0.42, 0.1, 0.1, 0.9], // Humorum
    [0.0, 0.72, 0.4, 0.07, 0.8], // Frigoris
    [0.0, 0.18, 0.12, 0.09, 0.75], // Vaporum, Medii
];

/**
 * A body's disc: vec3(how much of the pixel it covers, 0 at its heart to 1 at its limb, height on
 * it). Its limb is `edge` of its radius wide (a pixel and a half: a crisp limb at any lens).
 */
function discOf(dir, body, right, upAxis, size, squash, wobble, edge) {
    const u = dot(dir, right).add(wobble);
    const v = dot(dir, upAxis).div(squash);
    const r = length(vec2(u, v)).div(size);
    const inFront = step(0.0, dot(dir, body));
    return vec3(float(1.0).sub(smoothstep(float(1.0).sub(edge), float(1.0).add(edge), r)).mul(inFront), r, v.div(size));
}

/**
 * The sky along a unit direction (dir.y >= 0), scene-linear, in the hour's light.
 *
 * @param {object} dir     vec3 node
 * @param {object} U       the world's uniforms (sunset-world.js)
 * @param {object} noise   the sky's noise texture
 * @param {object} o
 * @param {number} o.slices    slices the cloud deck is drawn in (0: no deck)
 * @param {boolean} o.fine     the deck's torn edges
 * @param {boolean} o.cirrus   the high cloud
 * @param {boolean} o.bars     the bars low over the sea
 * @param {boolean} o.discs    the sun's and the moon's own discs (off for a mirror image: the
 *                             sea draws their roads itself)
 * @param {boolean} o.stars    the stars
 * @param {boolean} o.milky    the Milky Way
 * @param {boolean} [o.rays]   crepuscular rays fanning from the sun across its glow
 * @param {boolean} [o.towers] the towers of cloud along the horizon (the weather's)
 */
export function skyColour(dir, U, noise, o) {
    const { light } = U;
    const up = max(dir.y, 0.0).toVar();
    const mu = dot(dir, U.sun).toVar();
    const toward = clamp(mu.mul(0.5).add(0.5), 0.0, 1.0).toVar();
    const t2 = toward.mul(toward).toVar();
    const t4 = t2.mul(t2).toVar();
    const base = skyBase(dir, U).toVar();

    // ── The sun's glows, and the moon's ──
    const away = min(mu.sub(1.0), 0.0);
    const sky = base.add(exp(away.mul(TUNE.bloomTight)).mul(light.sunBloom)).toVar();
    const muMoon = dot(dir, U.moon).toVar();
    const awayMoon = min(muMoon.sub(1.0), 0.0);
    const { moonUp } = U; // 0..1: how much of the moon is over the sea
    sky.addAssign(exp(awayMoon.mul(34.0)).mul(light.moonGlow).mul(moonUp));
    // A veil of high thin cloud (the weather's): the light spreads in it, wide round each body.
    sky.addAssign(light.sunBloom.mul(exp(away.mul(5.0)).mul(U.veil.mul(0.5))));
    sky.addAssign(light.moonGlow.mul(exp(awayMoon.mul(7.0)).mul(U.veil.mul(1.1)).mul(moonUp)));
    // The horizon lit from end to end (a new level: the day turning shows there first).
    sky.addAssign(U.horizonGlow.xyz.mul(exp(up.mul(-34.0)).mul(U.horizonGlow.w)));

    // ── Crepuscular rays: the shadows of clouds beyond the horizon fan out across the sun's own
    // glow, light and dark, from the disc or (after it has set) from under the sea. Read on a
    // circle round the sun (no seam), drifting slowly; only as strong as the sun's glow, so they
    // are there from the golden hour to the afterglow and gone at night. ──
    if (o.rays) {
        const around = atan(dot(dir, U.sunTop), dot(dir, U.sunRight));
        const ring = vec2(cos(around), sin(around)).mul(TUNE.rayCount).add(vec2(U.time.mul(0.004), 0.37));
        // Broad and soft (the smooth fBm), more light than shadow: a shadow band only dims the
        // glow a little, never below the sky behind it.
        // A blurred level of the noise: its fine octaves would rule hairlines down every ray.
        const beam = smoothstep(0.22, 0.79, texture(noise, ring).level(3.0).r)
            .mul(texture(noise, ring.mul(2.4)).level(2.5).b.mul(0.85).add(0.54)).sub(0.2);
        const fan = exp(away.mul(TUNE.rayReach)).mul(float(1.0).sub(exp(away.mul(TUNE.rayReach * 14))))
            .mul(smoothstep(0.0, 0.05, up));
        // Strongest once the sun is on or under the sea (the twilight's display); while it is up
        // its glare all but hides them.
        // (Four lines and the crown throw them wide: U.rayBurst.)
        const when = U.sunLow.mul(0.67).add(0.51).add(U.rayBurst.mul(0.82));
        const wide = exp(away.mul(TUNE.rayReach * 0.28)).mul(smoothstep(0.0, 0.05, up)).mul(U.rayBurst);
        sky.addAssign(light.sunBloom.mul(U.moonKey.oneMinus())
            .mul(beam.mul(fan.add(wide.mul(0.42))).mul(when).mul(TUNE.rays)));
    }
    if (o.discs) {
        // A pillar of light standing over the body the halo is round (three lines and more): the
        // light caught in the air straight above it, tall and narrow, widening as it climbs.
        const side = dot(dir, U.pulseRight).toVar();
        const lift = dir.y.sub(U.pulseDir.y).toVar();
        const girth = max(lift, 0.0).mul(0.05).add(0.011);
        const column = exp(side.mul(side).div(girth.mul(girth)).negate())
            .mul(exp(max(lift, 0.0).mul(-5.5))).mul(smoothstep(-0.03, 0.01, lift))
            .mul(step(0.0, dot(dir, U.pulseDir)));
        const pillarLight = mix(light.cloudRim.mul(1.1), light.moonGlint.mul(0.9), U.haloMoon);
        sky.addAssign(pillarLight.mul(column.mul(U.pillar)));
        sky.addAssign(exp(away.mul(TUNE.aureoleTight)).mul(light.sunAureole).mul(U.flare.mul(1.6).add(1.0)));
        sky.addAssign(exp(away.mul(TUNE.bloomTight * 2.5)).mul(light.sunBloom).mul(U.flare.mul(1.2)));
        sky.addAssign(exp(awayMoon.mul(700.0)).mul(light.moonGlow).mul(moonUp).mul(2.2));
    }

    // ── The discs, where they cover the sky: nothing behind them shows through ──
    const sunEdge = clamp(U.pixelAngle.mul(1.5).div(U.sunSize), 0.012, 0.08);
    const moonEdge = clamp(U.pixelAngle.mul(1.5).div(U.moonSize), 0.012, 0.08);
    // Low over a warm sea the air just above the water mirrors the sky: under a line a fifth of
    // a degree up the sun's image is turned over, so its lower limb comes down to meet a second
    // limb rising out of the horizon and the two join in a foot before the disc goes under.
    const mirage = U.sunLow.mul(0.0034);
    const sunLook = o.discs ? vec3(dir.x, abs(dir.y.sub(mirage)).add(mirage), dir.z) : dir;
    const sunD = discOf(sunLook, U.sun, U.sunRight, U.sunTop, U.sunSize, U.sunSquash, o.discs
        ? sin(dot(dir, U.sunTop).mul(1400.0).add(U.time.mul(2.3))).mul(0.00028).mul(U.sunLow)
        : float(0.0), sunEdge).toVar();
    const moonD = discOf(dir, U.moon, U.moonRight, U.moonTop, U.moonSize, U.moonSquash, float(0.0), moonEdge).toVar();
    const behindDiscs = o.discs ? float(1.0).sub(max(sunD.x.mul(U.sunUp), moonD.x.mul(moonUp))) : float(1.0);

    // ── Stars and the Milky Way: behind everything ──
    if (o.stars) {
        If(U.stars.greaterThan(0.001), () => {
        // The night sky turns with the hours about its pole, behind the eye and 35 degrees up, so
        // in front of the eye the stars come up on the right and go down on the left as the sun
        // and the moon do. `q` is the direction fixed to the sky.
            const c = cos(U.starTurn);
            const s = sin(U.starTurn);
            const axis = vec3(0.0, 0.5736, 0.8192);
            const q = dir.mul(c).add(axis.cross(dir).mul(s))
                .add(axis.mul(dot(axis, dir)).mul(float(1.0).sub(c))).toVar();
            const dark = U.stars.mul(smoothstep(0.012, 0.16, up)).mul(behindDiscs).mul(U.veil.mul(-0.6).add(1.0));
            // Stars on a 3D lattice: each cell holds one, put back on the sphere, so no part of the
            // sky has its stars stretched (a grid in latitude and longitude does that near its pole).
            // A star is a point: its image is a pixel and a half across whatever the lens, plus a
            // faint flare for the few bright ones. (Drawn a fixed share of its cell wide, the
            // brightest layer's stars were five-pixel discs.)
            const starLayer = (scale, power, gain, flare) => {
                const p = q.mul(scale);
                const cell = floor(p);
                const h = hash33(cell.add(256.0)).toVar();
                const star = normalize(cell.add(h.mul(0.56).add(0.22)));
                const off = q.sub(star).div(U.pixelAngle.mul(0.82));
                const d2 = dot(off, off).toVar();
                const bright = h.y.pow(power).mul(smoothstep(0.4, 0.5, h.x)).toVar();
                const twinkle = sin(U.time.mul(h.x.mul(2.3).add(0.8)).add(h.z.mul(40.0))).mul(0.26).add(0.74);
                const tint = mix(vec3(1.0, 0.78, 0.56), vec3(0.7, 0.83, 1.0), fract(h.z.mul(7.31)));
                const image = exp(d2.negate()).add(exp(d2.mul(-0.07)).mul(bright).mul(flare));
                return tint.mul(image.mul(bright).mul(twinkle).mul(gain));
            };
            // A few bright ones, some hundreds the eye can count, and a dust of faint ones.
            const stars = starLayer(30.0, 10.0, 3.6, 0.08).add(starLayer(80.0, 8.0, 1.0, 0.0))
                .add(starLayer(170.0, 8.0, 0.25, 0.0)).toVar();
            if (o.milky) {
            // A band of light along a great circle of the sky, clotted and split by dust: at
            // midnight it stands across the picture as below; the hours wheel it with the stars.
                const m = q;
                const pole = vec3(0.56, -0.628, -0.541);
                const off = dot(m, pole).toVar();
                const along = atan(dot(m, vec3(0.526, 0.773, -0.353)), dot(m, vec3(-0.64, 0.087, -0.763))).toVar();
                const core = exp(along.sub(0.35).pow2().mul(-2.2));
                const clot = texture(noise, vec2(along.mul(0.42), off.mul(1.6).add(0.31))).toVar();
                const lane = smoothstep(0.42, 0.78, texture(noise, vec2(along.mul(0.83).add(0.2), off.mul(2.4))).b);
                const width = core.mul(9.0).sub(17.0);
                const band = exp(off.mul(off).mul(width)).mul(clot.r.mul(1.1).add(0.25)).mul(core.mul(1.6).add(0.55))
                    .mul(float(1.0).sub(lane.mul(exp(off.mul(off).mul(-70.0))).mul(0.85)));
                const coreLight = exp(off.mul(off).mul(-90.0)).mul(clot.b).add(core.mul(0.4));
                const glow = mix(vec3(0.3, 0.36, 0.6), vec3(0.72, 0.56, 0.46), coreLight);
                sky.addAssign(glow.mul(band).mul(0.11).mul(dark));
                stars.mulAssign(band.mul(2.4).add(1.0));
            }
            sky.addAssign(stars.mul(dark));
        });
    }

    // ── The discs ──
    if (o.discs) {
        const limb = sqrt(max(float(1.0).sub(sunD.y.mul(sunD.y)), 0.0));
        // Its lower limb reddens as it comes down into the thick air (or climbs out of it).
        const ember = mix(vec3(1.0), vec3(1.0, 0.58, 0.26), U.sunLow.mul(smoothstep(-1.0, 0.6, sunD.z).oneMinus()));
        // It darkens toward its limb, blue most: a gold heart in a deeper rim. High in the sky
        // the rim is only a little warmer than the heart (a strong one ringed a white sun orange).
        const limbGain = U.sunLow.mul(0.72).add(0.28);
        const darkening = vec3(1.0).sub(vec3(0.3, 0.46, 0.7).mul(float(1.0).sub(limb)).mul(limbGain));
        const gold = mix(light.sunDisc, vec3(1.0, 0.73, 0.33), U.sunLow.mul(limb).mul(0.46));
        sky.addAssign(gold.mul(ember).mul(darkening).mul(U.sunPower).mul(sunD.x));
        // The green flash: for a breath the last of the upper limb burns green, a thin rim and a
        // sliver lifted clear of it (four lines, a perfect clear, while the sun is low).
        const rim = smoothstep(0.74, 0.96, sunD.y).mul(float(1.0).sub(smoothstep(1.0, 1.14, sunD.y)))
            .mul(smoothstep(0.25, 0.8, sunD.z));
        const sliver = exp(sunD.z.sub(1.2).div(0.07).pow2().negate())
            .mul(exp(dot(dir, U.sunRight).div(U.sunSize).div(0.5).pow2()
                .negate()));
        sky.assign(mix(sky, vec3(0.12, 3.8, 0.95), clamp(rim.add(sliver.mul(0.9)), 0.0, 1.0).mul(U.green)));

        // The moon: a sphere lit from the sun's side of it (a gibbous moon, its shadow on the
        // limb away from the sun, wherever the sun is), its seas and bright craters on a face
        // that turns as it crosses the sky. Light ADDED to the air in front of it: by day it is
        // a pale ghost, by night the brightest thing there.
        If(moonD.x.mul(moonUp).greaterThan(0.0), () => {
            const p = vec2(dot(dir, U.moonRight), dot(dir, U.moonTop).div(U.moonSquash)).div(U.moonSize).toVar();
            const sphere = vec3(p, sqrt(max(float(1.0).sub(dot(p, p)), 0.0))).toVar();
            const sunward = normalize(vec2(dot(U.sun, U.moonRight), dot(U.sun, U.moonTop)).add(vec2(1e-4, 0.0)))
                .toVar();
            const texels = noise.image?.width ?? 256;
            const lod = (scale) => max(log2(U.pixelAngle.mul(scale * texels).div(U.moonSize)), 0.0);
            // (U.moonPhase: the sine and cosine of tonight's phase angle, and the earth's light.)
            const ndl = dot(sphere, vec3(sunward.mul(U.moonPhase.x), U.moonPhase.y)).toVar();
            // Its face, turned.
            const ct = cos(U.moonTilt);
            const st = sin(U.moonTilt);
            const f = vec2(p.x.mul(ct).sub(p.y.mul(st)), p.x.mul(st).add(p.y.mul(ct))).toVar();
            const fSun = vec2(sunward.x.mul(ct).sub(sunward.y.mul(st)), sunward.x.mul(st).add(sunward.y.mul(ct)));
            let seas = float(0.0);
            MARIA.forEach(([x, y, w, h, depth]) => {
                const reach = f.x.sub(x).div(w).pow2().add(f.y.sub(y).div(h).pow2());
                seas = seas.add(exp(reach.negate()).mul(depth));
            });
            const ragged = texture(noise, f.mul(0.35).add(vec2(0.37, 0.61)), lod(0.35)).r.sub(0.5);
            const mare = smoothstep(0.31, 0.77, seas.add(ragged.mul(0.84))).toVar();
            // The highlands' fine mottle (a fine fBm: no cells, which read as spots).
            const mottle = texture(noise, f.mul(0.9).add(vec2(0.71, 0.27)), lod(0.9)).a;
            // Tycho and its rays, Copernicus, Kepler, Aristarchus: the bright marks of the full moon.
            const tycho = f.sub(vec2(-0.12, -0.68)).toVar();
            const tychoAt = length(tycho).toVar();
            const spoke = atan(tycho.y, tycho.x);
            const streak = texture(noise, vec2(cos(spoke), sin(spoke)).mul(0.8).add(vec2(0.31, 0.77)), float(0.0)).g;
            const rays = smoothstep(0.56, 0.84, streak).mul(exp(tychoAt.mul(-2.4)))
                .mul(smoothstep(0.03, 0.09, tychoAt));
            const spot = (x, y, tight) => exp(dot(f.sub(vec2(x, y)), f.sub(vec2(x, y))).mul(-tight));
            const craters = exp(tychoAt.mul(tychoAt).mul(-900.0)).add(spot(-0.3, 0.16, 1100.0).mul(0.8))
                .add(spot(-0.56, 0.13, 1800.0).mul(0.6)).add(spot(-0.7, 0.38, 2600.0));
            const albedo = float(1.0).sub(mare.mul(0.56)).add(mottle.sub(0.5).mul(0.2)).add(rays.mul(0.24))
                .add(craters.mul(0.45));
            const tint = mix(vec3(1.0, 0.98, 0.95), vec3(0.9, 0.93, 1.0), mare);
            // Relief: along the shadow's edge the craters cast shadows of their own.
            const bumpAt = f.mul(1.7).add(vec2(0.23, 0.41));
            const relief = texture(noise, bumpAt.add(fSun.mul(0.012)), lod(1.7)).a
                .sub(texture(noise, bumpAt, lod(1.7)).a).mul(7.0)
                .mul(float(1.0).sub(smoothstep(0.0, 0.35, ndl)));
            const shade = smoothstep(-0.03, 0.13, ndl).mul(clamp(ndl, 0.0, 1.0).mul(0.3).add(0.7))
                .mul(clamp(relief.add(1.0), 0.4, 1.6));
            // The world's own light on its night side, faint (plainer on a crescent).
            const earthshine = U.moonPhase.z;
            const moonLimb = sphere.z.mul(0.12).add(0.88);
            const moonLight = light.moonDisc.mul(tint).mul(albedo).mul(moonLimb).mul(shade.add(earthshine))
                .mul(U.moonPower);
            // The dark side occults the aureole too. Keep some warm foreground air at moonrise.
            const occult = moonD.x.mul(moonUp).mul(U.stars.mul(0.56).add(0.2));
            sky.assign(sky.mul(occult.oneMinus()).add(moonLight.mul(moonD.x).mul(moonUp)));
        });
    }

    // Keep an opening through the high layers around both discs. Low clouds can still
    // veil the light on the way down, especially in the squally weather.
    const opening = max(exp(away.mul(360.0)).mul(U.sunUp), exp(awayMoon.mul(370.0)).mul(moonUp));
    const through = opening.mul(0.86).oneMinus();

    // ── Cirrus: high, thin, the last to lose the light ──
    if (o.cirrus) {
        const plane = dir.xz.div(up.add(TUNE.cirrusCurve));
        const along = dot(plane, U.street);
        const across = dot(plane, vec2(U.street.y.negate(), U.street.x));
        // A slow warp bends the streaks and a slow mask gathers them into drifts: facing the place
        // they stream to, unbent streaks line up as a comb of ruled hairlines.
        const slow = texture(noise, vec2(along.mul(0.0045), across.mul(0.009)).add(U.drift.mul(0.08))
            .add(vec2(0.29, 0.63))).toVar();
        const bent = across.add(slow.r.sub(0.5).mul(TUNE.cirrusWarp));
        const at = vec2(along.mul(TUNE.cirrusScale[0]), bent.mul(TUNE.cirrusScale[1])).add(U.drift.mul(0.35));
        const fibre = texture(noise, at).b;
        const comb = texture(noise, at.mul(vec2(1.9, 2.3)).add(vec2(0.43, 0.17))).a;
        const drifts = smoothstep(TUNE.cirrusPatch[0], TUNE.cirrusPatch[1], slow.b);
        const veil = smoothstep(TUNE.cirrusCover[0], TUNE.cirrusCover[1], fibre.mul(0.78).add(comb.mul(0.22)))
            .mul(drifts).mul(smoothstep(0.03, 0.2, up)).mul(U.cover.mul(0.9).add(0.2))
            .mul(U.cirrus);
        const lit = light.cirrus.mul(toward.mul(0.55).add(0.45)).mul(U.skyFire.mul(0.45).add(1.0));
        sky.assign(mix(sky, lit, veil.mul(0.36).mul(through)));
    }

    // ── The towers of cloud along the horizon (some weathers): far heaps standing on flat
    // bases, lumpy heads, drawn in the plane of bearing and height. The key lights the side of
    // each head that faces it; toward a low light they stand dark with a burning edge; the air
    // between takes their feet. They stand back from the places the sky sets and rises. ──
    if (o.towers) {
        const level = normalize(vec3(dir.x, 0.0, dir.z).add(vec3(0.0, 0.0, 1e-4))).toVar();
        const brg = atan(dir.x, dir.z.negate()).toVar();
        // They are alive: the heads drift along the horizon with the wind, faster than the
        // feet they stand on, and boil upward, so a tower grows, leans and falls apart as it goes.
        // (Moved only with the deck, at this distance they stood still.)
        const u = brg.mul(TUNE.towerSpan).toVar();
        const v = dir.y.mul(TUNE.towerSpan).toVar();
        const clock = U.cloudClock;
        const uHead = u.add(clock.mul(TUNE.towerDrift[0])).toVar();
        const vHead = v.add(0.21).sub(clock.mul(TUNE.towerBoil)).toVar();
        const stand = texture(noise, vec2(u.add(clock.mul(TUNE.towerDrift[1])).mul(0.9), 0.37)).r;
        const baseUV = vec2(uHead, vHead).toVar();
        const curl = texture(noise, baseUV.mul(1.45).add(vec2(0.13, 0.6))).ba;
        const puff = baseUV.add(curl.sub(0.5).mul(0.032)).toVar();
        const head = texture(noise, puff).g.toVar();
        const torn = texture(noise, vec2(uHead.mul(2.6).add(clock.mul(TUNE.towerDrift[0] * 1.4)), vHead.mul(2.6))).a;
        // Toward the key, in this plane.
        const key = mix(U.sun, U.moon, U.moonKey);
        const keyLevel = normalize(vec3(key.x, 0.0, key.z).add(vec3(0.0, 0.0, 1e-4)));
        const turn = level.x.mul(keyLevel.z).sub(level.z.mul(keyLevel.x));
        const toKey = normalize(vec2(turn.negate(), key.y.sub(dir.y).mul(0.6)).add(vec2(1e-4, 0.0))).mul(0.02);
        const lee = texture(noise, puff.add(toKey)).g;
        const small = texture(noise, puff.mul(3.7).add(vec2(0.1, clock.mul(0.002)))).g.toVar();
        const gate = (bodyDir) => {
            const flat = normalize(vec3(bodyDir.x, 0.0, bodyDir.z).add(vec3(0.0, 0.0, 1e-4)));
            const [wide, tight] = TUNE.towerGate.map((degrees) => Math.cos(degrees * (Math.PI / 180)));
            return smoothstep(wide, tight, dot(level, flat));
        };
        const open = float(1.0).sub(max(gate(U.setDir), gate(U.riseDir)).mul(0.94));
        const bank = smoothstep(0.16, 0.5, U.cover).mul(0.67).mul(U.mackerel.mul(-0.45).add(1.0));
        const lines = smoothstep(0.23, 0.78, stand).mul(0.78).add(0.22).mul(max(U.towers, bank))
            .toVar();
        // Toward a gate the towers sink and thin away. (Masked at their outline instead, they
        // ended in straight walls standing either side of the sun.)
        const stoop = open.mul(0.75).add(0.25);
        const depth = lines.mul(0.77).add(head.sub(0.5).mul(0.49)).add(torn.sub(0.5).mul(0.12))
            .add(small.sub(0.5).mul(0.18))
            .sub(dir.y.div(stoop.mul(TUNE.towerTop)))
            .toVar();
        const body = smoothstep(-0.02, 0.065, depth).mul(smoothstep(TUNE.towerBase[0], TUNE.towerBase[1], dir.y))
            .mul(smoothstep(0.02, 0.2, lines))
            .mul(smoothstep(0.0, 0.85, open))
            .toVar();
        const facing = smoothstep(-0.15, 0.24, head.sub(lee).add(torn.sub(0.5).mul(0.22))
            .add(small.sub(0.5).mul(0.27)));
        const heart = smoothstep(0.08, 0.5, depth);
        const dim = heart.mul(0.58).add(0.2).mul(t4).mul(U.fire);
        const towerReach = clamp(t2.add(0.2).add(U.skyFire.mul(0.6)), 0.0, 1.0);
        const towerLit = mix(light.cirrus.mul(0.85), light.cloudLit, towerReach)
            .mul(U.skyFire.mul(0.6).add(1.0));
        const towerBody = mix(light.cloudShade, light.cloudDeep, heart.mul(0.7));
        const tower = mix(towerBody, towerLit, facing.mul(float(1.0).sub(heart.mul(0.45))).mul(float(1.0).sub(dim)))
            .toVar();
        // The lining, against the light, and the lightning that flickers inside a far head.
        const thinEdge = exp(max(depth, 0.0).mul(-11.0)).mul(facing.mul(0.7).add(0.28));
        tower.addAssign(light.cloudRim.mul(exp(away.mul(9.0)).mul(U.sunUp)
            .add(exp(awayMoon.mul(16.0)).mul(moonUp).mul(U.moonKey))).mul(thinEdge).mul(1.15));
        const strike = brg.sub(U.bolt.x).div(0.11);
        tower.addAssign(vec3(0.62, 0.74, 1.25).mul(exp(strike.mul(strike).negate()).mul(U.bolt.y)
            .mul(head.mul(1.4).add(0.3))));
        // Their feet stand in the air over the sea.
        const aired = mix(tower, base, exp(dir.y.mul(-28.0)).mul(0.7).add(0.14));
        sky.assign(mix(sky, aired, body.mul(0.95).mul(through)));
    }

    // ── The bars of cloud low over the sea ──
    if (o.bars) {
        const bearing = atan(dir.x, dir.z.negate());
        // They drift along the horizon and change as they go (a slow climb through the field).
        const at = vec2(
            bearing.mul(TUNE.barBearing).add(U.cloudClock.mul(TUNE.barDrift[0])),
            dir.y.mul(TUNE.barHeight).add(0.17).add(U.cloudClock.mul(TUNE.barDrift[1])),
        );
        const bar = texture(noise, at).b.toVar();
        const under = texture(noise, at.sub(vec2(0.0, 0.035))).b;
        const span = TUNE.barSpan;
        const bars = smoothstep(TUNE.barCover[0], TUNE.barCover[1], bar)
            .mul(smoothstep(span[0], span[1], dir.y))
            .mul(float(1.0).sub(smoothstep(span[2], span[3], dir.y)))
            .mul(U.cover.mul(0.8).add(0.35))
            .mul(U.bars);
        // Lit along its lower edge by a low sun; a dark body against the bright band behind it.
        const edge = clamp(bar.sub(under).mul(7.0).add(0.35), 0.0, 1.0).mul(U.fire);
        const lit = mix(light.cirrus, light.cloudLit, t4).mul(U.skyFire.mul(0.5).add(1.0));
        const body = mix(light.cloudShade, light.cloudDeep, smoothstep(0.62, 0.82, bar));
        const barColour = mix(body, lit, edge.mul(toward.mul(0.6).add(0.4)));
        sky.assign(mix(sky, mix(barColour, base, 0.22), bars.mul(0.72).mul(through)));
    }

    // ── The cloud deck, in relief ──
    if (o.slices > 0) {
        const n = o.slices;
        const range = float(1.0).div(up.add(TUNE.deckCurve)).toVar();
        const plane = dir.xz.mul(range).toVar();
        const { street } = U;
        const cross = vec2(street.y.negate(), street.x);
        const coords = (height) => vec2(dot(plane, street).mul(TUNE.deckAlong), dot(plane, cross).mul(TUNE.deckAcross))
            .mul(height).add(U.drift);
        const mid = coords(1.0 + TUNE.deckThick * 0.5).toVar();
        // Slow terms, read once: where there is cloud at all, and the field's broad shape. Each
        // creeps through the field on a way of its own, so clouds form and melt away as they
        // stream in, and the far deck, whose drift the distance all but hides, still lives.
        const evolve = U.cloudClock.mul(TUNE.deckEvolve);
        const patch = texture(noise, mid.mul(0.21).add(vec2(0.13, 0.57)).add(vec2(evolve.mul(0.3), evolve.mul(0.2)))).b;
        const broad = texture(noise, mid.mul(0.47).add(vec2(0.71, 0.29)).add(vec2(evolve, evolve.mul(-1.5)))).r;
        const coverHere = U.cover.add(patch.sub(0.5).mul(TUNE.deckPatch));
        const need = float(TUNE.deckBase).sub(coverHere.mul(TUNE.deckCover)).toVar();
        const torn = o.fine ? texture(noise, mid.mul(4.5).add(U.drift.mul(1.6))).a.sub(0.5).mul(0.19) : float(0.0);
        // A mackerel sky (the weather's): the field broken into small cells, row on row.
        const ripple = texture(noise, mid.mul(vec2(2.3, 4.1)).add(vec2(0.37, 0.11))).g.sub(0.5)
            .mul(U.mackerel.mul(0.85)).toVar();
        const field = (at) => texture(noise, at).g.mul(0.56).add(broad.mul(0.5)).add(torn).add(ripple);
        // The light's side of a cloud: the field is thinner toward the light there.
        const lee = field(mid.add(U.keyFlat.mul(0.011)));
        const here = field(mid).toVar();
        const facing = clamp(here.sub(lee).mul(TUNE.deckEmboss).add(0.5), 0.0, 1.0).toVar();
        // What the light gives: gold toward the sun, the high cloud's rose away from it.
        const fireReach = clamp(t2.mul(1.25).add(0.12).add(U.skyFire.mul(0.85)), 0.0, 1.0);
        const rose = smoothstep(0.1, 0.57, up).mul(U.fire).mul(U.rose.mul(0.45).add(0.55));
        const lit = mix(light.cirrus.mul(0.8), light.cloudLit, fireReach)
            .mul(mix(vec3(1.0), vec3(1.08, 0.45, 1.46), rose))
            .mul(U.skyFire.mul(0.72).add(1.0)).toVar();
        // Seen low and toward the light, a cloud shows its dark side; overhead, its lit base.
        const against = float(1.0).sub(smoothstep(0.03, 0.26, up)).mul(t4).mul(U.fire)
            .mul(0.85);
        const transmit = float(1.0).toVar();
        const cloud = vec3(0.0).toVar();
        for (let i = 0; i < n; i += 1) {
            const f = n > 1 ? i / (n - 1) : 0.5;
            const d = i === Math.floor((n - 1) / 2) && n % 2 === 1 ? here : field(coords(1.0 + TUNE.deckThick * f));
            const edge0 = need.add(TUNE.deckTaper * f * f);
            const a = smoothstep(edge0, edge0.add(TUNE.deckSoft), d).toVar();
            const heart = smoothstep(edge0.add(0.1), edge0.add(0.42), d);
            // By day a cloud's top takes the light; with the sun on the horizon its base does.
            const reach = mix(float(0.42 + 0.58 * f), float(1.0 - 0.72 * f), U.fire);
            const darkens = mix(float(1.0 - 0.5 * f), float(0.35 + 0.65 * f), U.fire);
            const body = mix(light.cloudShade, light.cloudDeep, heart.mul(darkens));
            const amount = facing.mul(reach).mul(float(1.0).sub(heart.mul(0.6))).mul(fireReach.mul(0.55).add(0.45))
                .mul(float(1.0).sub(against))
                .mul(U.skyFire.mul(0.5).add(1.0));
            const colour = mix(body, lit, amount);
            cloud.addAssign(colour.mul(a).mul(transmit));
            transmit.mulAssign(float(1.0).sub(a));
        }
        const cover = float(1.0).sub(transmit).toVar();
        // The lining: thin cloud seen against the sun (or the moon) burns.
        const thin = cover.mul(transmit).mul(4.0);
        const lining = light.cloudRim.mul(exp(away.mul(9.0)).mul(U.sunUp))
            .add(light.cloudRim.mul(exp(awayMoon.mul(16.0)).mul(moonUp).mul(U.moonKey)));
        // (A mackerel sky is all edges: lined as boldly as a broken deck, every cell was outlined.)
        cloud.addAssign(lining.mul(thin).mul(against.mul(0.9).add(0.3)).mul(U.mackerel.mul(-0.8).add(1.0)));
        // The air between: far cloud goes to the colour of the sky behind it, and the deck
        // leaves a clear slot over the horizon.
        const fog = float(1.0).sub(exp(range.mul(-TUNE.deckFog)));
        const slot = smoothstep(TUNE.deckSlot[0], TUNE.deckSlot[1], dir.y);
        const seen = cover.mul(slot).mul(float(1.0).sub(fog.mul(0.42))).mul(through);
        const behind = base.add(light.sunBloom.mul(exp(away.mul(TUNE.bloomTight))));
        const aired = mix(cloud.div(max(cover, 1e-3)), behind, fog.mul(0.62));
        sky.assign(mix(sky, aired, seen));
    }

    // ── A halo round the light (a clear): prismatic, red on its inner edge ──
    const toLight = dot(dir, U.pulseDir).toVar();
    const across = toLight.sub(U.pulse.x).div(U.pulse.y).toVar();
    const band = exp(across.mul(across).negate()).mul(U.pulse.z).toVar();
    const prism = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.42, 0.16), smoothstep(-1.2, 1.2, across));
    const haloLight = mix(light.cloudRim, light.moonGlint.mul(1.15), U.moonKey).mul(0.16).toVar();
    if (o.discs) {
        // Sun dogs (a back-to-back; held through a fever): two mock suns on the halo level with
        // the light, each trailing pale away from it. The sea mirrors the halo, not these.
        const beside = dir.y.sub(U.pulseDir.y).div(0.02);
        const tail = mix(float(1.4), float(0.22), step(across, 0.0));
        band.addAssign(exp(across.mul(across).mul(tail).add(beside.mul(beside)).negate()).mul(U.pulse.w).mul(4.5));
        // The great halo, 46 degrees out (a fever, a perfect clear): wide and faint.
        const far = toLight.sub(U.greatHalo.x).div(U.greatHalo.y);
        const prismFar = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.42, 0.16), smoothstep(-1.2, 1.2, far));
        sky.addAssign(prismFar.mul(exp(far.mul(far).negate()).mul(U.greatHalo.z)).mul(haloLight));
    }
    sky.addAssign(prism.mul(band).mul(haloLight));
    return sky;
}

/** The sun's road on rough water, per unit of the sun's light: the share of facets that mirror it. */
export function glintLobe(slope, variance, V, L) {
    const sum = L.add(V).toVar();
    const H = sum.div(max(length(sum), 1e-5)).toVar();
    const want = H.xz.negate().div(max(H.y, 0.08));
    const miss = want.sub(slope);
    const s2 = max(variance, TUNE.glintFloor);
    const share = exp(dot(miss, miss).div(s2.mul(-2.0))).div(s2.mul(6.2832));
    const h2 = max(H.y, 0.35).pow2();
    const geometry = float(1.0).div(max(V.y, 0.045).mul(4.0).mul(h2.mul(h2)));
    const cosine = clamp(dot(V, H), 0.0, 1.0);
    const m = float(1.0).sub(cosine);
    const m2 = m.mul(m);
    const fresnel = float(0.02).add(m2.mul(m2).mul(m).mul(0.98));
    return vec4(share.mul(geometry).mul(fresnel), exp(dot(miss, miss).div(s2.mul(-5.0))), 0.0, 0.0);
}

export { abs, hash21, hash22 };
