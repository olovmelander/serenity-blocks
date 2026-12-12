/**
 * Verdant Hills — the light, air, wind and clouds of a bright day on the downs.
 *
 * Materials stay unlit node materials and call into this rig, so both renderer backends
 * shade identically. One static shadow map of the home hill says where the oak shades the
 * grass; one cloud field says everything else: `cloudDensity()` is what the sky marches
 * through, and `cloudShadow()` projects the same field down the sun's rays, so the shadows
 * that drift over the hills are the shadows of the clouds above them. `haze()` lays the
 * same aerial perspective over every surface, `wind()` moves bark and leaves together, and
 * `meadowWind()` rolls gusts through the grass — the steady bands of the breeze, the rings
 * that spread from the foot of the board, and the fronts (up to three at once) that cross the
 * valley when the game asks for them. Hot play raises a gale on top of the wind dial and thins
 * the cumulus a little (`update()`: `gale`, `coverShift`, from verdant-hills-surge.js).
 *
 * The day's weather turns by the clock (verdant-hills-moods.js): `setMood()` lays a weather's
 * colours, haze, cloud cover and exposure on the rig, and play builds on whichever it is. The sun
 * never moves, so the oak's static shadow map stays true in every weather.
 */
import * as THREE from 'three/webgpu';
import {
    cameraPosition, dot, exp, float, length, max, mix, normalize, positionWorld, pow, saturate, shadow, sin,
    smoothstep, texture, texture3D, uniform, uniformArray, vec2, vec3,
} from 'three/tsl';
import { redrawStaticShadow } from '../shared/static-shadow-draws.js';
import { bakeVerdantHillsCloudVolume } from './verdant-hills-cloud-volume.js';
import {
    VERDANT_HILLS_MOODS, VERDANT_HILLS_MOOD_COLOURS, createVerdantHillsMood, verdantHillsMoodAt,
} from './verdant-hills-moods.js';
import { VerdantHillsRings } from './verdant-hills-rings.js';

export const VERDANT_HILLS_SUN_AZIMUTH_DEGREES = 30;
export const VERDANT_HILLS_SUN_ELEVATION_DEGREES = 36;
const SUN_AZIMUTH = THREE.MathUtils.degToRad(VERDANT_HILLS_SUN_AZIMUTH_DEGREES);
const SUN_ELEVATION = THREE.MathUtils.degToRad(VERDANT_HILLS_SUN_ELEVATION_DEGREES);
const TAU = Math.PI * 2;
/** How fast a gust ring crosses the grass, metres a second. */
export const VERDANT_HILLS_WAVE_SPEED = 10;
const WAVE_LIFE = 4.4;
/** How fast the meadow's bloom runs out through the flowers (metres a second), and how long it lives. */
export const VERDANT_HILLS_BLOOM_SPEED = 10;
const BLOOM_LIFE = 12;
/** The cumulus deck: flat bases at one height, tops wherever the field is thickest. */
export const VERDANT_HILLS_CLOUD_BASE = 1150;
export const VERDANT_HILLS_CLOUD_TOP = 2350;
/** One tile of the cloud field, in metres. */
export const VERDANT_HILLS_CLOUD_TILE = 12500;
/** The height at which a point's sun ray is taken to meet the deck. */
const CLOUD_SHADOW_HEIGHT = 1500;
export const VERDANT_HILLS_CLOUD_SIZE = 256;
const CLOUD_TEXTURE_SIZE = VERDANT_HILLS_CLOUD_SIZE;
/** The seed of the cloud field the theme ships and starts from. */
export const VERDANT_HILLS_CLOUD_SEED = 1456;
/** Version of the baked cloud field's encoding; the loader refuses a file written for another. */
export const VERDANT_HILLS_CLOUD_SCHEMA = 1;
/** How many times the finest billows repeat across one tile of the cumulus's lobes. */
const CLOUD_FINE = 3;
/** How far the clouds travel in a second at rest, metres. */
const CLOUD_DRIFT = 11;
/** How much of the haze the strongest wind of a fever clears from the valley. */
const CLEARED_HAZE = 0.4;
/**
 * The morning's mist: a layer lying in the valley, densest at the water and thinning by a factor
 * of e every MIST_DEPTH metres above MIST_LEVEL (its density per metre there, at full mist). The
 * lens stands some forty-seven metres over it, so the home hill, the mill's hill and the far
 * ridges stand out of the mist and only the valley floor is under it.
 */
const MIST_LEVEL = 16;
const MIST_DEPTH = 9;
const MIST_DENSITY = 0.0075;
/** The weather a session opens in (the kite day), whose colours the rig is built with. */
const FIRST_MOOD = VERDANT_HILLS_MOODS[0];
const AFTERGLOW = VERDANT_HILLS_MOODS.find((weather) => weather.name === 'afterglow');
/** The share of the sky under cloud on a fair day. */
const CLOUD_COVER = FIRST_MOOD.cover;
/** Where the field stands when a session starts: the home hill in the sun, a shadow on its way. */
export const VERDANT_HILLS_CLOUD_START = Object.freeze([0.25, 0.8125]);

/**
 * Unit vector from the scene toward the sun: high, ahead and to the right, out of the top
 * of the frame. The oak stands on the left, so its shadow falls away from the lens.
 */
export const VERDANT_HILLS_SUN_DIRECTION = Object.freeze(new THREE.Vector3(
    Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
    Math.sin(SUN_ELEVATION),
    -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
));
/** The wind blows out over the valley, away from the lens and to the right. */
export const VERDANT_HILLS_WIND_DIRECTION = Object.freeze(new THREE.Vector3(0.5, 0, -0.866));

function hashCell(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 1, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise on a lattice of `cells` (0..1). */
function tileValue(u, v, cells, seed) {
    const fx = u * cells;
    const fy = v * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
    const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const at = (x, y) => hashCell(((x % cells) + cells) % cells, ((y % cells) + cells) % cells, seed);
    const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
    const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
    return top * (1 - sy) + bottom * sy;
}

/** Tileable cellular noise: 1 at a cell's feature point, falling to 0 between them. */
function tileCells(u, v, cells, seed) {
    const fx = u * cells;
    const fy = v * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    let nearest = 9;
    for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
            const cx = x0 + dx;
            const cy = y0 + dy;
            const wx = ((cx % cells) + cells) % cells;
            const wy = ((cy % cells) + cells) % cells;
            const px = cx + 0.15 + 0.7 * hashCell(wx, wy, seed);
            const py = cy + 0.15 + 0.7 * hashCell(wx, wy, seed + 71);
            const d = (px - fx) * (px - fx) + (py - fy) * (py - fy);
            if (d < nearest) nearest = d;
        }
    }
    return Math.max(0, 1 - Math.sqrt(nearest) * 1.15);
}

/** Four channels of tileable value noise at rising frequencies. */
function createNoiseTexture(seed, size = 128) {
    const data = new Uint8Array(size * size * 4);
    [4, 8, 16, 32].forEach((cells, channel) => {
        for (let y = 0; y < size; y += 1) {
            for (let x = 0; x < size; x += 1) {
                data[(y * size + x) * 4 + channel] = Math.round(
                    tileValue(x / size, y / size, cells, seed + channel * 17) * 255,
                );
            }
        }
    });
    const noise = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    noise.wrapS = THREE.RepeatWrapping;
    noise.wrapT = THREE.RepeatWrapping;
    noise.magFilter = THREE.LinearFilter;
    noise.minFilter = THREE.LinearMipmapLinearFilter;
    noise.generateMipmaps = true;
    noise.colorSpace = THREE.NoColorSpace;
    noise.name = 'VerdantHillsValueNoise';
    noise.needsUpdate = true;
    return noise;
}

/**
 * Tileable domes: a smooth rounded mound over every cell's feature point, summed where
 * they overlap. Unlike a cellular distance this has no point at its top and no crease
 * between neighbours, which is what lets a heap of them read as cumulus.
 */
function tileDomes(u, v, cells, seed, reach = 0.78) {
    const fx = u * cells;
    const fy = v * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    let sum = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
            const cx = x0 + dx;
            const cy = y0 + dy;
            const wx = ((cx % cells) + cells) % cells;
            const wy = ((cy % cells) + cells) % cells;
            const px = cx + 0.12 + 0.76 * hashCell(wx, wy, seed);
            const py = cy + 0.12 + 0.76 * hashCell(wx, wy, seed + 71);
            // Some mounds are large, some small, a few absent.
            const size = reach * (0.3 + 0.95 * hashCell(wx, wy, seed + 143) ** 1.5);
            const d = ((px - fx) * (px - fx) + (py - fy) * (py - fy)) / (size * size);
            if (d < 1) sum += (1 - d) * (1 - d) * (0.55 + 0.45 * hashCell(wx, wy, seed + 211));
        }
    }
    return sum;
}

/**
 * The cloud field. R = how high the cumulus heaps (0..1, rounded mounds on mounds);
 * G = the billows that carve its flanks; B = finer billows; A opaque, so the baked copy
 * decodes like any picture. `edges[i]` is the height below which `i / 255` of the sky lies,
 * so a threshold can be chosen that leaves a given share of the sky under cloud. The theme
 * ships this function's result baked (scripts/verdant-hills/bake-land.mjs) and calls it
 * only when that file is not at hand.
 */
export function createVerdantHillsCloudData(seed = 7, size = CLOUD_TEXTURE_SIZE) {
    const data = new Uint8Array(size * size * 4);
    const field = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
            const u = x / size;
            const v = y / size;
            // The day's weather: broad swells in which the heaps gather and between which the sky is clear.
            const broad = tileValue(u, v, 2, seed) * 0.6 + tileValue(u, v, 5, seed + 1) * 0.4;
            const mass = tileDomes(u, v, 7, seed + 3);
            const turrets = tileDomes(u, v, 17, seed + 4, 0.7);
            const knobs = tileDomes(u, v, 37, seed + 12, 0.66);
            const puffs = tileDomes(u, v, 13, seed + 21, 0.6);
            // Turrets stand on the masses, knobs on the turrets: a cauliflower, not a scatter.
            // Small puffs of their own drift in the clear air between the great heaps.
            const heap = mass * (0.62 + turrets * 0.5 + turrets * knobs * 0.3) * (0.3 + broad * 1.2)
                + puffs * (0.2 + knobs * 0.1) * (1.1 - broad);
            field[y * size + x] = heap;
            const billow = 1 - (tileCells(u, v, 7, seed + 5) * 0.52 + tileCells(u, v, 15, seed + 6) * 0.3
                + tileCells(u, v, 31, seed + 7) * 0.18);
            const fine = 1 - (tileCells(u, v, 19, seed + 8) * 0.55 + tileCells(u, v, 41, seed + 9) * 0.45);
            const offset = (y * size + x) * 4;
            data[offset + 1] = Math.round(THREE.MathUtils.clamp(billow, 0, 1) * 255);
            data[offset + 2] = Math.round(THREE.MathUtils.clamp(fine, 0, 1) * 255);
            data[offset + 3] = 255;
        }
    }
    // Scale to the tall heaps of the day, not to the one freak where three mounds met.
    const highest = Float32Array.from(field).sort()[Math.floor(field.length * 0.996)] || 1;
    const counts = new Uint32Array(256);
    for (let i = 0; i < field.length; i += 1) {
        const level = Math.round(Math.min(1, field[i] / highest) * 255);
        data[i * 4] = level;
        counts[level] += 1;
    }
    // The height at each share of the sky, read off the cumulative histogram.
    const edges = new Float32Array(256);
    let below = 0;
    let level = 0;
    for (let i = 0; i < 256; i += 1) {
        const share = (i / 255) * field.length;
        while (level < 255 && below + counts[level] < share) {
            below += counts[level];
            level += 1;
        }
        edges[i] = level / 255;
    }
    return { data, edges };
}

/** How a cloud field must be sampled, whether it was baked or made on the spot. */
export function prepareVerdantHillsClouds(field) {
    const map = field;
    map.flipY = false;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.colorSpace = THREE.NoColorSpace;
    map.name = 'VerdantHillsCloudField';
    map.needsUpdate = true;
    return map;
}

function createCloudTexture(seed) {
    const { data, edges } = createVerdantHillsCloudData(seed);
    const map = new THREE.DataTexture(data, CLOUD_TEXTURE_SIZE, CLOUD_TEXTURE_SIZE, THREE.RGBAFormat);
    return { texture: prepareVerdantHillsClouds(map), edges };
}

/** The cumulus's 3D noise (verdant-hills-cloud-volume.js) as a tileable, linearly filtered volume. */
function createCloudVolume({ data, size }) {
    const volume = new THREE.Data3DTexture(data, size, size, size);
    volume.format = THREE.RGBAFormat;
    volume.type = THREE.UnsignedByteType;
    volume.minFilter = THREE.LinearFilter;
    volume.magFilter = THREE.LinearFilter;
    volume.wrapS = THREE.RepeatWrapping;
    volume.wrapT = THREE.RepeatWrapping;
    volume.wrapR = THREE.RepeatWrapping;
    volume.generateMipmaps = false;
    volume.colorSpace = THREE.NoColorSpace;
    volume.unpackAlignment = 1;
    volume.name = 'VerdantHillsCloudVolume';
    volume.needsUpdate = true;
    return volume;
}

export class VerdantHillsLight {
    /** `clouds` is the baked cloud field ({ texture, edges }); without it one is made here. */
    constructor({ tier, rng = Math.random, clouds = null }) {
        this.tier = tier;
        const seed = Math.floor(rng() * 4096);
        this.uTime = uniform(0);
        this.uSunDir = uniform(VERDANT_HILLS_SUN_DIRECTION.clone());
        // Every colour of the day is a weather's (verdant-hills-moods.js) and starts at the kite day's.
        const colour = (key) => uniform(new THREE.Color(...FIRST_MOOD[key]));
        this.uSunColor = colour('sun');
        this.uSkyLight = colour('skyLight');
        this.uBounce = colour('bounce');
        // A washed summer sky: deep blue overhead, milk at the rim, and a glow toward the sun.
        this.uZenith = colour('zenith');
        this.uSkyMid = colour('skyMid');
        this.uHorizon = colour('horizon');
        this.uHorizonSun = colour('horizonSun');
        // Shaded air is the blue of distance; sunlit air is added by the shafts between the
        // clouds where the tier has them, and by this analytic glow where it does not.
        this.uHazeCool = colour('hazeCool');
        this.uHazeWarm = colour('hazeWarm');
        // A cumulus's own shade, from its flat base (which sees only the dim ground) up its tower,
        // and the high cirrus.
        this.uCloudBase = colour('cloudBase');
        this.uCloudTop = colour('cloudTop');
        this.uCirrus = colour('cirrus');
        this.uHazeSun = uniform(tier.shafts > 0 ? 0.3 : 1);
        this.uHaze = uniform(FIRST_MOOD.haze);
        // What only some weathers have: mist in the valley, the night coming on (the stars and the
        // fireflies read it), and the sun's shafts standing in the air between the clouds.
        this.uMist = uniform(FIRST_MOOD.mist);
        this.uNight = uniform(FIRST_MOOD.night);
        this.uBeams = uniform(FIRST_MOOD.beams);
        this.uGroundLevel = uniform(20);
        // Wind: a steady breeze up the valley, gusts that roll through the grass in bands,
        // and a travelling front. `uWindClock` runs faster the harder it blows.
        this.uWindDir = uniform(VERDANT_HILLS_WIND_DIRECTION.clone());
        this.uWind = uniform(0.34);
        this.uGust = uniform(0);
        this.uWindClock = uniform(0);
        this.uFront = uniform(new THREE.Vector4(0, 0, 26, 0)); // along the wind, strength, width
        // The other fronts still crossing (the newest is uFront), in the same terms.
        this.uFront2 = uniform(new THREE.Vector4(0, 0, 26, 0));
        this.uFront3 = uniform(new THREE.Vector4(0, 0, 26, 0));
        // Gameplay envelopes shared by every material.
        this.uWarmth = uniform(0);
        this.uGlow = uniform(0);
        this.uShimmer = uniform(0);
        // The clouds: how much of the sky they cover, where the field has drifted to, and
        // the gap the game can open in them (ground x, z, radius, strength).
        this.uCloudCover = uniform(CLOUD_COVER);
        // The cumulus's skin (cloudDensity(), all in metres): how soft it is, how far its lobes and
        // its finest billows push it in and out, how far in from a heap's margin the field's rise
        // counts for, and how wide one tile of the lobes' volume is.
        this.uCloudSoft = uniform(64);
        this.uCloudCarve = uniform(980);
        this.uCloudFine = uniform(265);
        this.uCloudReach = uniform(1570);
        this.uCloudLobe = uniform(1890);
        // The field's height at that share of the sky, and the span from there to its highest heap.
        this.uCloudEdge = uniform(0.5);
        this.uCloudSpan = uniform(0.5);
        this.uCloudOffset = uniform(new THREE.Vector2(VERDANT_HILLS_CLOUD_START[0], VERDANT_HILLS_CLOUD_START[1]));
        this.uSunPool = uniform(new THREE.Vector4(0, 0, 400, 0));
        // The meadow's bloom: a wave that runs out through its flowers from a place on the hill
        // (x, z, its age in seconds, its strength), and the colour it flushes them.
        this.uBloomWave = uniform(new THREE.Vector4(0, 0, 0, 0));
        this.uBloomTone = uniform(new THREE.Color(1, 0.82, 0.3));
        this.cloudSpeed = 1;
        // How far hot play has thinned the cumulus (a share of the sky, eased; see update()), and
        // how much of the haze the rising wind has cleared (0..1, eased), from the haze it found.
        this.coverShift = 0;
        this.clearAir = 0;
        this.hazeRest = null;
        // The weather the day stands in (setMood): its colours and numbers, how far round the
        // weathers it is, and the exposure it asks of the lens against rest. A playground knob
        // may pin the haze or the cover over every weather.
        this.mood = createVerdantHillsMood();
        this.moodPhase = 0;
        this.exposureScale = FIRST_MOOD.exposure;
        this.pinned = { haze: null, cover: null };
        // The clock at the last frame: the breeze eases by the time between two of them.
        this.windTime = 0;
        // Gusts that spread through the grass from the foot of the board.
        this.waves = new VerdantHillsRings(tier.waves, WAVE_LIFE);
        this.uWaves = uniformArray(this.waves.rings);
        this.noiseTexture = createNoiseTexture(seed);
        // The clouds are the same every day (their start is tuned to this field); only the
        // grain of everything else follows the generator.
        this.ownsClouds = !(clouds?.texture && clouds.edges?.length === 256);
        const field = this.ownsClouds ? createCloudTexture(VERDANT_HILLS_CLOUD_SEED) : clouds;
        this.cloudTexture = field.texture;
        this.cloudEdges = field.edges;
        // What rounds the heaps in three dimensions; only the march reads it.
        this.cloudVolume = tier.cloudSteps > 0 ? createCloudVolume(bakeVerdantHillsCloudVolume()) : null;
        this.setCloudCover(CLOUD_COVER);

        this.sun = new THREE.DirectionalLight(0xffffff, 1);
        this.sun.name = 'VerdantHillsSun';
        this.sun.castShadow = true;
        const { shadow: sunShadow } = this.sun;
        sunShadow.mapSize.set(tier.shadowMap[0], tier.shadowMap[1]);
        // A coarser map needs more bias, or the boughs shade themselves in stripes.
        sunShadow.bias = -0.0012 * (2048 / tier.shadowMap[0]) ** 1.5;
        sunShadow.normalBias = 0;
        sunShadow.radius = 2.4;
        // Nothing that casts moves under a fixed sun, so the map is drawn once.
        sunShadow.autoUpdate = false;
        sunShadow.needsUpdate = true;
        this.shadowNode = shadow(this.sun);
        this.shadowFrames = 0;
        this.shadowDraws = 0;
    }

    /** Aim the shadow camera so its box holds the home hill: the oak, the wall and the lens. */
    frameShadows({
        centre = new THREE.Vector3(8, 58, -22), halfWidth = 62, halfHeight = 52, depth = 260,
    } = {}) {
        const { sun } = this;
        sun.position.copy(centre).addScaledVector(VERDANT_HILLS_SUN_DIRECTION, depth * 0.5);
        sun.target.position.copy(centre);
        const { camera } = sun.shadow;
        camera.left = -halfWidth;
        camera.right = halfWidth;
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.near = 1;
        camera.far = depth;
        camera.updateProjectionMatrix();
        sun.updateMatrixWorld(true);
        sun.target.updateMatrixWorld(true);
        sun.shadow.needsUpdate = true;
        this.shadowFrames = 0;
        this.shadowDraws = 0;
    }

    addTo(group) {
        group.add(this.sun, this.sun.target);
    }

    noise(coordinate) {
        return texture(this.noiseTexture, coordinate);
    }

    // -- clouds -------------------------------------------------------------------------
    /** Where a point's sun ray meets the cloud deck (metres, xz). */
    sunFoot(world) {
        const reach = float(CLOUD_SHADOW_HEIGHT).sub(world.y).div(this.uSunDir.y);
        return world.xz.add(this.uSunDir.xz.mul(reach));
    }

    /** How open the gap in the clouds is along a point's sun ray (0..1). */
    sunGap(world) {
        const pool = this.uSunPool;
        const centre = pool.xy.add(this.uSunDir.xz.mul(float(CLOUD_SHADOW_HEIGHT).sub(this.uGroundLevel)
            .div(this.uSunDir.y)));
        const away = this.sunFoot(world).sub(centre).div(pool.z);
        return exp(dot(away, away).negate()).mul(pool.w);
    }

    /** The cloud field over a ground coordinate, blurred to `level` mips. */
    cloudField(xz, level = 0) {
        const at = xz.div(VERDANT_HILLS_CLOUD_TILE).add(this.uCloudOffset);
        return level > 0 ? texture(this.cloudTexture, at).level(level) : texture(this.cloudTexture, at);
    }

    /** 1 where the sun reaches a point between the clouds, less under one, more in the game's pool of light. */
    cloudShadow(world = positionWorld) {
        const field = this.cloudField(this.sunFoot(world), 1.5).r;
        const under = smoothstep(-0.03, 0.2, field.sub(this.uCloudEdge).div(this.uCloudSpan));
        // Where the game has opened the clouds the sun comes down harder than anywhere else.
        const gap = this.sunGap(world);
        // While its pool of light crosses the valley, the rest of the land stands a little in shade.
        const dimmed = under.mul(0.86).oneMinus().mul(this.uSunPool.w.mul(0.5).oneMinus());
        return mix(dimmed, float(2.3), saturate(gap));
    }

    /**
     * Density of the cumulus at a point (0..1). The field says where a heap stands and how tall
     * it grows: flat-based, highest where the field is thickest. Its skin is the volume's: round
     * lobes in all three directions carve the heap's margins and top, and finer billows carve the
     * lobes, so it heaps up as a cauliflower does. (Carved by flat noise stood on end, every
     * billow was a column and the heaps read as tents, shark fins and stacks of slabs.)
     */
    cloudDensity(point, options = {}) {
        return this.cloudSample(point, options).density;
    }

    /**
     * The heap a point lies in, before its skin is carved: how far inside it the point is (`heap`,
     * metres, negative outside), the heap's `top` and the point's height over the flat base
     * (`above`, metres), and where it stands in the field (`at`, tiles). The march asks this first
     * to learn how far it may step before a cloud could begin.
     */
    cloudHeap(point) {
        const span = VERDANT_HILLS_CLOUD_TOP - VERDANT_HILLS_CLOUD_BASE;
        const above = point.y.sub(VERDANT_HILLS_CLOUD_BASE);
        // Explicit mip levels throughout: the march samples inside loops and branches.
        const at = point.xz.div(VERDANT_HILLS_CLOUD_TILE).add(this.uCloudOffset);
        const gap = this.sunGap(point).mul(0.5);
        const rise = (level) => texture(this.cloudTexture, at).level(level).r.sub(gap).sub(this.uCloudEdge)
            .div(this.uCloudSpan);
        // How tall the heap grows, from the field blurred to the size of its heaps: one broad dome
        // over each. (Read sharp, the square root of every mound in the field was a paraboloid, and
        // the heaps read as cones with a spire on each mound.)
        const top = saturate(rise(3.2)).sqrt().mul(0.78).add(0.2)
            .mul(span);
        // How far inside the heap a point is: below its top and in from its margin (where the
        // field rises through the threshold), the two met in a rounded shoulder.
        const below = top.sub(above);
        const within = rise(0).max(-0.4).mul(this.uCloudReach);
        const k = float(355);
        const blend = saturate(k.sub(below.sub(within).abs()).div(k));
        const heap = below.min(within).sub(blend.mul(blend).mul(k).mul(0.25));
        return {
            heap, top, above, at,
        };
    }

    /** How far out (metres) the lobes and billows can push a heap's skin past cloudHeap()'s `heap`. */
    cloudMargin() {
        return this.uCloudCarve.mul(0.45).add(this.uCloudFine.mul(0.5));
    }

    /**
     * The cumulus at a point: its `density` (cloudDensity()), how far up its own heap the point
     * stands (`rise`, 0 at the flat base, 1 at the heap's top) and whether it lies on the crown of
     * a lobe or in a crease (`crown`, about 0..1): both say how much of the sky's light reaches
     * it. `heap` is the point's cloudHeap() when the caller has it already.
     */
    cloudSample(point, { detail = true, range = null, heap: known = null } = {}) {
        const span = VERDANT_HILLS_CLOUD_TOP - VERDANT_HILLS_CLOUD_BASE;
        const {
            top, above, at, heap: inside,
        } = known || this.cloudHeap(point);
        // The lobes, in the field's frame so they ride with their cloud, push that skin out over
        // the heart of each and in between them: a heap of balls on balls.
        const lobe = this.uCloudLobe;
        // An updraught rolls the billows up through the moving deck. The shear grows
        // with height. Use distance travelled, so a change of wind never jumps the skin.
        const drift = this.uCloudOffset.y.sub(VERDANT_HILLS_CLOUD_START[1]);
        const q = vec3(
            at.x.mul(VERDANT_HILLS_CLOUD_TILE).div(lobe).sub(above.mul(0.00015)),
            point.y.div(lobe).sub(drift.mul(1.86)),
            at.y.mul(VERDANT_HILLS_CLOUD_TILE).div(lobe),
        );
        const cells = texture3D(this.cloudVolume, q).level(0);
        const lobes = mix(cells.r, cells.g, 0.28);
        let heap = inside.add(lobes.sub(0.55).mul(this.uCloudCarve));
        // On the skin, a high reading is the crown of a lobe and a low one the crease between two.
        let crown = lobes;
        if (detail) {
            const detailAt = q.mul(CLOUD_FINE).add(vec3(drift.mul(3.2).add(0.31), 0.17, 0.53));
            const fine = texture3D(this.cloudVolume, detailAt).level(0).b;
            // Below a far sample's footprint the finest billows are only grain.
            const near = range ? saturate(range.div(14000)).oneMinus() : float(1);
            heap = heap.add(fine.sub(0.5).mul(this.uCloudFine).mul(near));
            crown = crown.add(fine.sub(0.5).mul(near).mul(0.35));
        }
        // A broken skirt below each updraught. Roll the shoulders into the base as
        // well as the top, so the bottom silhouette never ends in a square corner.
        const base = above.sub(crown.oneMinus().mul(200).add(30));
        const tuck = saturate(heap.sub(base).abs().div(265)).oneMinus();
        heap = heap.min(base).sub(tuck.mul(tuck).mul(66));
        // A far cloud's skin is softer, or the march's stride shows in it.
        const soft = range ? this.uCloudSoft.add(range.mul(0.006)) : this.uCloudSoft.mul(2);
        return {
            density: saturate(heap.div(soft)).mul(saturate(float(span).sub(above).div(80))),
            rise: saturate(above.div(top)),
            crown,
        };
    }

    // -- light --------------------------------------------------------------------------
    /** 1 where the sun reaches the fragment, 0 in shadow: the oak's shade and the clouds'. */
    sunlight(world = positionWorld) {
        return float(this.shadowNode).mul(this.cloudShadow(world));
    }

    /** Sky radiance seen along a unit direction (no disc, no cloud). */
    sky(direction) {
        const sunward = saturate(dot(direction, this.uSunDir));
        const overhead = saturate(direction.y);
        const flat = normalize(vec2(direction.x, direction.z).add(vec2(0.0001, 0)));
        const sunFlat = normalize(vec2(this.uSunDir.x, this.uSunDir.z));
        const toward = dot(flat, sunFlat).mul(0.5).add(0.5);
        const upper = mix(this.uZenith, this.uSkyMid, pow(overhead.oneMinus(), 2.4));
        const rim = mix(this.uHorizon, this.uHorizonSun, pow(toward, 2.2));
        const glow = this.uSunColor.mul(pow(sunward, 6).mul(0.011).add(pow(sunward, 40).mul(0.06)));
        return mix(upper, rim, pow(overhead.oneMinus(), 14)).add(glow).mul(this.uWarmth.mul(0.05).add(1));
    }

    /** Aerial perspective: distance fades a colour into lit air, most in the low damp air. */
    haze(colour, { world = positionWorld, strength = 1 } = {}) {
        const offset = world.sub(cameraPosition);
        const range = length(offset);
        const direction = offset.div(max(range, 0.001));
        const low = exp(max(world.y.sub(this.uGroundLevel), 0).mul(-0.0024));
        const amount = exp(range.mul(this.uHaze).mul(low.mul(0.58).add(0.83)).negate()).oneMinus();
        const sunward = saturate(dot(direction, this.uSunDir));
        const air = this.uHazeCool.mul(vec3(0.79, 0.93, 1)).add(this.uHazeWarm.mul(pow(sunward, 3).mul(this.uHazeSun)
            .add(this.uWarmth.mul(0.04))));
        const hazed = mix(colour, air, saturate(amount.mul(strength)));
        // Mist in the valley: an exponential layer, integrated along the line of sight in closed
        // form (the mean of e^-h between the lens's height and the point's, times the range).
        // Bounded: the exponent of a point far below the lens would run away on a tall screen.
        const climb = world.y.sub(cameraPosition.y).div(MIST_DEPTH).clamp(-8, 30);
        const steep = climb.abs().max(0.02).mul(climb.sign().add(0.5).sign());
        const mean = exp(steep.negate()).oneMinus().div(steep);
        const over = exp(cameraPosition.y.sub(MIST_LEVEL).div(MIST_DEPTH).clamp(-2, 30).negate());
        const depth = range.mul(this.uMist).mul(MIST_DENSITY).mul(over).mul(mean);
        const mist = exp(depth.min(12).negate()).oneMinus().mul(0.94);
        // Sunlit mist is the warm white of the morning, a little brighter toward the sun.
        const milk = mix(this.uHazeCool, this.uHazeWarm, pow(sunward, 2).mul(0.25).add(0.55)).mul(1.06);
        return mix(hazed, milk, mist.mul(saturate(strength)));
    }

    /** Hemisphere ambient: blue sky from above, the green of the grass from below. */
    ambient(normal) {
        return mix(this.uBounce, this.uSkyLight, normal.y.mul(0.5).add(0.5));
    }

    // -- wind ---------------------------------------------------------------------------
    /** How hard the breeze is blowing over a ground coordinate right now (0..1): cat's-paws. */
    windBand(xz) {
        const t = this.uWindClock;
        const direction = vec2(this.uWindDir.x, this.uWindDir.z);
        const along = dot(xz, direction);
        const cross = xz.x.mul(direction.y).sub(xz.y.mul(direction.x));
        // Bands travelling downwind, long across it, their fronts bent so no two look alike.
        const bend = sin(cross.mul(0.031).add(along.mul(0.007))).mul(1.3)
            .add(sin(cross.mul(0.0083).sub(1.9)).mul(2.1));
        const band = sin(along.mul(0.085).sub(t.mul(0.62)).add(bend))
            .add(sin(along.mul(0.19).sub(t.mul(1.05)).sub(cross.mul(0.047)).add(1.7)).mul(0.6))
            .add(sin(along.mul(0.043).sub(t.mul(0.33)).add(bend.mul(0.6)).add(4.1)).mul(0.8))
            .div(2.4);
        return smoothstep(-0.25, 0.85, band);
    }

    /** The fronts that cross the valley: how strongly they are passing over a ground coordinate. */
    windFront(xz) {
        const along = dot(xz, vec2(this.uWindDir.x, this.uWindDir.z));
        const bell = (front) => exp(along.sub(front.x).div(front.z).pow2().negate()).mul(front.y);
        return bell(this.uFront).add(bell(this.uFront2)).add(bell(this.uFront3));
    }

    /**
     * World-space wind offset for a point on a tree. `sway` is how far the wind may carry
     * the point (0 at the trunk, 1 at twig tips); `phase` keeps each limb out of step.
     */
    wind({
        world, base, height, treePhase, sway, phase,
    }) {
        const t = this.uTime;
        const along = world.x.mul(this.uWindDir.x).add(world.z.mul(this.uWindDir.z));
        const swell = sin(along.mul(0.04).sub(this.uWindClock.mul(0.8)).add(world.x.mul(0.017))).mul(0.5).add(0.5);
        const force = this.uWind.add(this.uGust.mul(swell.mul(0.7).add(0.65))).add(this.windFront(world.xz));
        const lift = saturate(world.y.sub(base.y).div(height));
        const lean = lift.mul(lift).mul(height).mul(0.011).mul(force)
            .mul(sin(t.mul(0.5).add(treePhase.mul(TAU))).mul(0.35).add(0.75));
        const limb = sway.mul(sway).mul(force).mul(
            sin(t.mul(1.3).add(phase.mul(TAU)).add(along.mul(0.19))).mul(0.3)
                .add(sin(t.mul(2.4).add(phase.mul(15.1))).mul(0.1)),
        );
        const bob = sway.mul(force).mul(sin(t.mul(1.7).add(phase.mul(9.4)))).mul(0.16);
        const push = lean.add(limb);
        return vec3(this.uWindDir.x.mul(push), bob.sub(limb.abs().mul(0.2)), this.uWindDir.z.mul(push));
    }

    /**
     * What the air is doing at a root in the grass: `push` is the horizontal shove in
     * metres for a point one metre up a stem (scale by height squared), `gust` says how
     * hard the passing band is blowing (0..1), `bloom` how strongly a ring from the board
     * is passing through right now and `front` how much of the valley's front is on it.
     */
    meadowWind(root, phase) {
        const t = this.uTime;
        const direction = vec2(this.uWindDir.x, this.uWindDir.z);
        const along = root.x.mul(direction.x).add(root.z.mul(direction.y));
        const gust = this.windBand(root.xz);
        const front = this.windFront(root.xz);
        const force = this.uWind.mul(gust.mul(1.3).add(0.28)).add(this.uGust.mul(gust.add(0.5))).add(front);
        const flutter = sin(t.mul(phase.mul(1.7).add(2.2)).add(phase.mul(40)).add(along.mul(0.6))).mul(0.34)
            .add(sin(t.mul(5.3).add(phase.mul(91))).mul(0.12)).add(0.8);
        let push = direction.mul(force.mul(flutter));
        let bloom = float(0);
        for (let i = 0; i < this.waves.count; i += 1) {
            const wave = this.uWaves.element(i); // x, z, age, strength
            const offset = root.xz.sub(wave.xy);
            const distance = length(offset).add(0.001);
            const reach = distance.sub(wave.z.mul(VERDANT_HILLS_WAVE_SPEED));
            const packet = exp(reach.div(wave.z.mul(0.55).add(1.1)).pow2().negate());
            const amplitude = packet.mul(wave.w).mul(exp(wave.z.mul(-0.5))).div(distance.mul(0.03).add(1)).min(1.2);
            push = push.add(offset.div(distance).mul(amplitude.mul(1.3)));
            bloom = bloom.add(amplitude);
        }
        return {
            push, gust: saturate(force.mul(0.9)), band: gust, bloom: saturate(bloom), front: saturate(front),
        };
    }

    /**
     * How strongly the meadow's bloom holds a root (0..1): nothing until the wave reaches it,
     * full as it passes, and fading over the next couple of seconds.
     */
    meadowBloom(root) {
        const wave = this.uBloomWave;
        const away = length(root.xz.sub(wave.xy));
        const passed = wave.z.mul(VERDANT_HILLS_BLOOM_SPEED).sub(away);
        const since = passed.max(0).div(VERDANT_HILLS_BLOOM_SPEED);
        return smoothstep(0, 2.4, passed).mul(exp(since.mul(-0.38))).mul(wave.w).mul(smoothstep(90, 45, away));
    }

    /** Send a wave of bloom out through the meadow from (x, z), in a colour (a THREE.Color). */
    startBloom(x, z, strength = 1, colour = null) {
        if (!Number.isFinite(x) || !Number.isFinite(z) || !(strength > 0)) return;
        this.uBloomWave.value.set(x, z, 0, Math.min(1, strength));
        if (colour) this.uBloomTone.value.copy(colour);
    }

    /**
     * Turn the day to `phase` weathers in (see verdant-hills-moods.js): every colour of the rig
     * takes the weather's, melted between the two it lies between, and the haze, the cloud cover
     * and the exposure follow. Uniform values only; nothing is rebuilt. Call it before update(),
     * which draws the cover and lets play clear the haze from the weather's own.
     * @param {number} phase
     * @param {number} [dusk] How far the light has turned toward evening at the end of a run.
     */
    setMood(phase, dusk = 0) {
        this.moodPhase = Number.isFinite(phase) ? phase : 0;
        const mood = verdantHillsMoodAt(this.moodPhase, this.mood);
        if (dusk > 0) {
            // Change the light on the existing clouds without moving or rebuilding them.
            for (const key of VERDANT_HILLS_MOOD_COLOURS) {
                for (let c = 0; c < 3; c += 1) mood[key][c] += (AFTERGLOW[key][c] - mood[key][c]) * dusk;
            }
            mood.night += (1 - mood.night) * dusk;
            mood.beams *= 1 - dusk;
            mood.bow *= 1 - dusk;
        }
        const paint = (node, rgb) => node.value.setRGB(rgb[0], rgb[1], rgb[2]);
        paint(this.uSunColor, mood.sun);
        paint(this.uSkyLight, mood.skyLight);
        paint(this.uBounce, mood.bounce);
        paint(this.uZenith, mood.zenith);
        paint(this.uSkyMid, mood.skyMid);
        paint(this.uHorizon, mood.horizon);
        paint(this.uHorizonSun, mood.horizonSun);
        paint(this.uHazeCool, mood.hazeCool);
        paint(this.uHazeWarm, mood.hazeWarm);
        paint(this.uCloudBase, mood.cloudBase);
        paint(this.uCloudTop, mood.cloudTop);
        paint(this.uCirrus, mood.cirrus);
        const { pinned } = this;
        const haze = Number.isFinite(pinned.haze) ? pinned.haze : mood.haze;
        // While play is clearing the air it clears it from the weather's haze.
        if (this.hazeRest !== null) this.hazeRest = haze;
        else this.uHaze.value = haze;
        this.uCloudCover.value = Number.isFinite(pinned.cover) ? pinned.cover : mood.cover;
        this.exposureScale = mood.exposure;
        this.uMist.value = mood.mist;
        this.uNight.value = mood.night;
        this.uBeams.value = mood.beams;
    }

    update(time, frame = {}) {
        this.uTime.value = Number.isFinite(time) ? Math.max(0, time) : this.uTime.value;
        const clamp01 = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        const dial = clamp01(frame.wind);
        // The breeze follows the dial over the same time whatever the frame rate. A clock that
        // stands still or runs back (a capture, a replay) counts as one frame. A dying wind
        // (game over) lets the grass stand.
        const passed = this.uTime.value - this.windTime;
        this.windTime = this.uTime.value;
        // Hot play raises a gale past the dial (verdant-hills-surge.js).
        const gale = clamp01(frame.gale);
        const target = (frame.settled === true ? 0.1 : 0.34) + dial * 0.5 + gale * 0.14;
        const ease = 1 - Math.exp(-3.7 * (passed > 0 ? Math.min(passed, 0.1) : 1 / 60));
        this.uWind.value += (target - this.uWind.value) * ease;
        this.uGust.value = clamp01(frame.gust) * 1.5;
        this.uWarmth.value = clamp01(frame.warmth);
        this.uGlow.value = clamp01(frame.glow);
        this.uShimmer.value = clamp01(frame.shimmer);
        // The cumulus thins as a fever burns: eased, and drawn between the field's own levels so
        // the clouds shrink smoothly instead of in steps.
        const shift = Number.isFinite(frame.coverShift) ? THREE.MathUtils.clamp(frame.coverShift, -0.2, 0.2) : 0;
        this.coverShift += (shift - this.coverShift) * ease;
        if (Math.abs(this.coverShift) < 1e-4) {
            this.coverShift = 0;
            this.setCloudCover(this.uCloudCover.value);
        } else this.shiftCloudCover(this.uCloudCover.value, this.coverShift);
        this.cloudSpeed = (frame.settled === true ? 0.35 : 1) + dial * 2.4 + clamp01(frame.gust) * 1.2 + gale * 0.8;
        // The rising wind clears the air: less haze over the far hills, and less of it lit between
        // the clouds, so a hot valley stays sharp and green. The haze it found is what it returns to.
        const clearing = clamp01(frame.clearAir);
        if (clearing > 0 || this.hazeRest !== null) {
            if (this.hazeRest === null) this.hazeRest = this.uHaze.value;
            this.clearAir += (clearing - this.clearAir) * ease;
            if (clearing === 0 && this.clearAir < 1e-4) {
                this.uHaze.value = this.hazeRest;
                this.hazeRest = null;
                this.clearAir = 0;
            } else this.uHaze.value = this.hazeRest * (1 - CLEARED_HAZE * this.clearAir);
        }
        const lay = (slot, front) => {
            if (front && Number.isFinite(front.along)) {
                slot.set(front.along, clamp01(front.strength) * 2.2, front.width || 26, 0);
            } else slot.y = 0;
        };
        lay(this.uFront.value, frame.front);
        const others = Array.isArray(frame.fronts) ? frame.fronts : null;
        lay(this.uFront2.value, others?.[0]);
        lay(this.uFront3.value, others?.[1]);
        if (frame.pool && Number.isFinite(frame.pool.x)) {
            this.uSunPool.value.set(frame.pool.x, frame.pool.z, frame.pool.radius || 400, clamp01(frame.pool.strength));
        } else this.uSunPool.value.w = 0;
        // Pipelines may still be compiling when the first shadow map is drawn; redraw it
        // over its first draws (shared/static-shadow-draws.js) so no late tree is missing from the static map.
        this.shadowFrames += 1;
        redrawStaticShadow(this, this.sun.shadow, this.shadowFrames === 45 || this.shadowFrames === 150);
    }

    /**
     * Draw the clouds at `cover` moved by `shift`, without changing the cover itself: the field's
     * threshold read between two of its levels, so a cover that drifts moves the clouds' edges
     * smoothly.
     */
    shiftCloudCover(cover, shift) {
        const base = Number.isFinite(cover) ? cover : CLOUD_COVER;
        const share = THREE.MathUtils.clamp(base + shift, 0.02, 0.9);
        this.uCloudCover.value = THREE.MathUtils.clamp(base, 0.02, 0.9);
        const at = (1 - share) * 255;
        const low = Math.floor(at);
        const high = Math.min(255, low + 1);
        const edge = this.cloudEdges[low] + (this.cloudEdges[high] - this.cloudEdges[low]) * (at - low);
        this.uCloudEdge.value = edge;
        this.uCloudSpan.value = Math.max(0.08, 1 - edge);
    }

    /** Choose the share of the sky that lies under cloud (0..1). */
    setCloudCover(cover) {
        const share = THREE.MathUtils.clamp(Number.isFinite(cover) ? cover : 0.3, 0.02, 0.9);
        this.uCloudCover.value = share;
        const edge = this.cloudEdges[Math.round((1 - share) * 255)];
        this.uCloudEdge.value = edge;
        this.uCloudSpan.value = Math.max(0.08, 1 - edge);
    }

    /** Age the gusts in the grass and let the clouds and the wind's bands travel. */
    step(dt) {
        if (!(dt > 0)) return;
        this.waves.update(dt);
        const bloom = this.uBloomWave.value;
        if (bloom.w > 0) {
            bloom.z += dt;
            if (bloom.z >= BLOOM_LIFE) bloom.w = 0;
        }
        this.uWindClock.value += dt * (0.75 + this.uWind.value * 1.1 + this.uGust.value * 0.5);
        const travel = (dt * CLOUD_DRIFT * this.cloudSpeed) / VERDANT_HILLS_CLOUD_TILE;
        const offset = this.uCloudOffset.value;
        // The field slides against the wind's direction so the clouds travel with it. It is
        // never wrapped: the cirrus reads it at a fraction of its rate, and a session of
        // hours moves it by tens of tiles, far inside what a float holds.
        offset.x -= this.uWindDir.value.x * travel;
        offset.y -= this.uWindDir.value.z * travel;
    }

    /** How far the clouds have ridden down the wind since the session began, metres (x, z into `out`). */
    cloudTravel(out = { x: 0, z: 0 }) {
        const offset = this.uCloudOffset.value;
        const target = out;
        target.x = (VERDANT_HILLS_CLOUD_START[0] - offset.x) * VERDANT_HILLS_CLOUD_TILE;
        target.z = (VERDANT_HILLS_CLOUD_START[1] - offset.y) * VERDANT_HILLS_CLOUD_TILE;
        return target;
    }

    /** Put the clouds and the wind back where a session starts (a replay must begin from one place). */
    rewind() {
        this.uWindClock.value = 0;
        this.uCloudOffset.value.set(VERDANT_HILLS_CLOUD_START[0], VERDANT_HILLS_CLOUD_START[1]);
        this.uWind.value = 0.34;
        this.windTime = 0;
        this.cloudSpeed = 1;
        this.coverShift = 0;
        this.setCloudCover(this.uCloudCover.value);
        if (this.hazeRest !== null) this.uHaze.value = this.hazeRest;
        this.hazeRest = null;
        this.clearAir = 0;
        this.reset();
    }

    reset() {
        this.waves.reset();
        this.uBloomWave.value.set(0, 0, 0, 0);
        this.uSunPool.value.w = 0;
        this.uFront.value.y = 0;
        this.uFront2.value.y = 0;
        this.uFront3.value.y = 0;
    }

    dispose() {
        this.noiseTexture.dispose();
        // A baked field belongs to the asset pack, which outlives a rebuild.
        if (this.ownsClouds) this.cloudTexture.dispose();
        this.cloudVolume?.dispose();
        this.shadowNode.dispose?.();
        this.sun.shadow.dispose();
        this.sun.removeFromParent();
        this.sun.target.removeFromParent();
        this.sun.dispose();
    }
}
