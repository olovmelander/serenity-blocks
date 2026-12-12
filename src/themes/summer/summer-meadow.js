/**
 * Summer — the meadow.
 *
 * Tens of thousands of grass clumps and wildflowers between the camera and the shore, all
 * of them geometry, none of them moved by the CPU. Each plant carries its root and a turn
 * as instance data; the vertex shader stands it up, bends it in the wind the light rig
 * describes, and swells its flower heads when a gust from the board passes through. The
 * flowers grow in drifts, the way a real meadow sorts itself, and thin out with distance
 * into the flecks the ground itself carries.
 *
 * Both flower levels of detail and every kind share one material, and so do the two grass
 * levels: instance data lives on the geometry, not in the node graph.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cameraPosition, color, dot, mix, normalGeometry, normalize, positionGeometry, positionWorld, pow,
    saturate, smoothstep, step, uv, varying, vec3,
} from 'three/tsl';
import { SUMMER_VIEWS, summerEye } from './summer-composition.js';
import { SUMMER_FLOWERS, createSummerFlowerGeometry, createSummerGrassGeometry } from './summer-flowers.js';
import {
    SUMMER_CREST, SUMMER_PLACES, SUMMER_SLICE_MS, summerGroundHeight, summerMaypoleDistance, summerPathDistance,
    summerShores, summerSlice,
} from './summer-terrain.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

const NEAR_VARIANTS = 2;
/** Steps of depth nearestFirst() sorts the plants into: 256 to each doubling of the distance. */
const DEPTH_STEPS = 2048;
const { smoothstep: ramp } = THREE.MathUtils;

function hash2(ix, iz, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed + 1, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1; decides where each kind of flower grows in drifts. */
export function summerPatchNoise(x, z, seed) {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const fx = x - x0;
    const fz = z - z0;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const top = hash2(x0, z0, seed) * (1 - sx) + hash2(x0 + 1, z0, seed) * sx;
    const bottom = hash2(x0, z0 + 1, seed) * (1 - sx) + hash2(x0 + 1, z0 + 1, seed) * sx;
    return top * (1 - sz) + bottom * sz;
}

/** How much of the meadow's growth a spot keeps: 0 on water and bare path, 1 in deep grass. */
export function summerMeadowCover(x, z) {
    const shore = summerShores(x, z).near;
    if (shore < 0.7) return 0;
    const path = 1 - ramp(summerPathDistance(x, z), 0.22, 0.7);
    return ramp(shore, 0.7, 2.4) * (1 - path * 0.94);
}

// Reuse part of the far meadow for cottage beds. The same seed gives the
// same meadow elsewhere, and all the beds share the existing flower draws.
function cottageBed(place, index) {
    const { x, z, yaw } = SUMMER_PLACES.cottage;
    const a = hash2(index, 1, 41);
    const b = hash2(index, 2, 41);
    const side = index % 4 === 0;
    const along = side ? -5.08 - a * 0.94 : (index % 2 ? -1 : 1) * (1.42 + a * 3.24);
    const out = side ? -2.6 + b * 6.28 : 3.24 + b * 1.21;
    place.x = x + along * Math.cos(yaw) + out * Math.sin(yaw);
    place.z = z - along * Math.sin(yaw) + out * Math.cos(yaw);
}

/** How strongly a spot belongs to the crest of tall flowers in front of the camera. */
function crestness(z) {
    return Math.exp(-(((z - SUMMER_CREST.z) / (SUMMER_CREST.width * 1.25)) ** 2));
}

export class SummerMeadow {
    constructor({ light, tier, rng = Math.random }) {
        this.light = light;
        this.tier = tier;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'SummerMeadow';
        this.owned = [];
        this.stats = {
            grass: 0, flowers: 0, grassTriangles: 0, flowerTriangles: 0,
        };
        /** Flower counts by kind, for diagnostics and tests. */
        this.census = Object.fromEntries(SUMMER_FLOWERS.map((flower) => [flower.id, 0]));
        const [x, y, z] = summerEye(SUMMER_VIEWS.landscape);
        this.eye = { x, y, z };
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The meadow in steps for the world's breathing build, a time slice a step: the near grass, the
     * far grass, the flowers (steps of 20-55 ms on a first visit before, the flowers the longest).
     */
    * buildSteps() {
        const clock = stepClock(SUMMER_SLICE_MS);
        yield* this.grassSteps(clock);
        yield* this.flowerSteps(clock);
    }

    /** Yield when the slice has run (asked every `every` turns of a loop). */
    * breathe(clock, turn = 0, every = 1) {
        if (turn % every === 0) yield* summerSlice(clock, 'meadow');
    }

    /** A random spot in front of the camera: `bias` > 1 crowds the picks toward the lens. */
    spot(nearest, farthest, bias) {
        const { rng, eye } = this;
        const depth = nearest + (farthest - nearest) * rng() ** bias;
        // Most of the growth is where a 16:9 screen looks; the rest serves wider ones.
        const spread = rng() < 0.8 ? 0.74 : 0.96;
        const angle = (rng() * 2 - 1) * spread;
        return { x: eye.x + Math.sin(angle) * depth, z: eye.z - Math.cos(angle) * depth, depth };
    }

    /**
     * The order to draw a list of plants in: nearest the lens first. A draw goes through its
     * instances in order, and the depth test then spares every sample a nearer plant has already
     * covered. Drawn as they were scattered, the meadow wrote each pixel of the multisampled frame
     * many times over. The picture is the same in any order.
     *
     * Sorted into steps of depth, even in its logarithm as the plants are spread (spot()): one
     * pass over the list, where a full sort of the far grass would hold the build past its slice.
     * @returns {Uint32Array} indices into the list's plants
     */
    nearestFirst(plants) {
        const count = plants.length / 7;
        const { eye } = this;
        const depth = new Uint16Array(count);
        const starts = new Uint32Array(DEPTH_STEPS + 1);
        for (let i = 0; i < count; i += 1) {
            const o = i * 7;
            const range = Math.hypot(plants[o] - eye.x, plants[o + 1] - eye.y, plants[o + 2] - eye.z);
            // (from half a metre out to 128: past the far shore)
            const at = Math.floor((Math.log2(Math.max(range, 0.5)) + 1) * (DEPTH_STEPS / 8));
            depth[i] = Math.min(DEPTH_STEPS - 1, at);
            starts[depth[i] + 1] += 1;
        }
        for (let s = 0; s < DEPTH_STEPS; s += 1) starts[s + 1] += starts[s];
        const order = new Uint32Array(count);
        for (let i = 0; i < count; i += 1) {
            order[starts[depth[i]]] = i;
            starts[depth[i]] += 1;
        }
        return order;
    }

    /** One draw of `geometry` for a list of plants (x, y, z, yaw, scale, phase, hue). */
    plant(geometry, material, plants, name) {
        return drainSteps(this.plantSteps(geometry, material, plants, name, stepClock(SUMMER_SLICE_MS)));
    }

    /** plant(), its instance data filled a time slice a step. */
    * plantSteps(geometry, material, plants, name, clock) {
        if (!plants.length) return null;
        const count = plants.length / 7;
        const roots = new Float32Array(count * 4);
        const turns = new Float32Array(count * 4);
        yield* this.breathe(clock);
        const order = this.nearestFirst(plants);
        for (let i = 0; i < count; i += 1) {
            yield* this.breathe(clock, i, 512);
            const o = order[i] * 7;
            roots.set([plants[o], plants[o + 1], plants[o + 2], plants[o + 5]], i * 4);
            turns.set([Math.cos(plants[o + 3]), Math.sin(plants[o + 3]), plants[o + 4], plants[o + 6]], i * 4);
        }
        // The vertex data is shared; only the instance data belongs to this draw.
        const instanced = this.own(new THREE.BufferGeometry());
        Object.entries(geometry.attributes).forEach(([key, value]) => instanced.setAttribute(key, value));
        instanced.setIndex(geometry.index);
        instanced.setAttribute('aRoot', new THREE.InstancedBufferAttribute(roots, 4));
        instanced.setAttribute('aTurn', new THREE.InstancedBufferAttribute(turns, 4));
        instanced.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 80);
        const mesh = new THREE.InstancedMesh(instanced, material, count);
        mesh.name = name;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        this.group.add(mesh);
        return mesh;
    }

    // -- grass --------------------------------------------------------------------------
    /** Stand a plant on its root, turned and scaled, and bend it in the wind. */
    stand(flex, swell = null) {
        const { light } = this;
        const root = attribute('aRoot', 'vec4'); // x, y, z, phase
        const turn = attribute('aTurn', 'vec4'); // cos, sin, scale, hue
        const paint = attribute('paint', 'vec4');
        const air = light.meadowWind(root.xyz, root.w);
        const shape = swell ? positionGeometry.add(swell(air)) : positionGeometry;
        const sized = shape.mul(turn.z);
        const stood = vec3(
            sized.x.mul(turn.x).sub(sized.z.mul(turn.y)),
            sized.y,
            sized.x.mul(turn.y).add(sized.z.mul(turn.x)),
        );
        const height = paint.x.mul(turn.z);
        // The lean is the same for a plant drawn larger than life: height squared, scaled once.
        const bend = air.push.mul(paint.x.mul(paint.x).mul(turn.z).mul(flex));
        // A stem that leans over also comes down a little.
        const droop = dot(bend, bend).mul(0.5).div(height.add(0.06));
        const normal = vec3(
            normalGeometry.x.mul(turn.x).sub(normalGeometry.z.mul(turn.y)),
            normalGeometry.y,
            normalGeometry.x.mul(turn.y).add(normalGeometry.z.mul(turn.x)),
        );
        return {
            root, turn, paint, air, normal, position: stood.add(root.xyz).add(vec3(bend.x, droop.negate(), bend.y)),
        };
    }

    createGrassMaterial() {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = 'SummerGrass';
        const plant = this.stand(1.08);
        material.positionNode = plant.position;
        const st = uv();
        const { root, paint } = plant;
        // (A level-up's wave lifts light off the grass as a gust ring does, only more of it.)
        const air = varying(
            vec3(plant.air.gust, plant.air.bloom.add(plant.air.wash.mul(1.6)), plant.air.front),
            'summerGrassAir',
        );
        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        const field = light.noise(root.xz.mul(0.021));
        const tuft = light.noise(root.xz.mul(0.13));
        // Dark at the root where blades shade each other, June green above, straw at the tips
        // of the clumps that have gone to seed.
        const base = mix(color(0x08281f), color(0x184d31), field.g);
        const tip = mix(color(0x297538), color(0x86a344), tuft.r.mul(0.6).add(st.x.mul(0.4)));
        let blade = mix(base, tip, smoothstep(0.04, 0.85, st.y));
        const dry = smoothstep(0.62, 0.92, field.r.mul(0.65).add(st.x.mul(0.35))).mul(st.y).mul(0.4);
        blade = mix(blade, color(0xa9a650), dry);
        // Seed heads: the purple-brown of timothy and meadow foxtail, on stalks still green.
        blade = mix(blade, color(0x4a6a1e), paint.w.mul(0.75));
        blade = mix(blade, mix(color(0x9a8a52), color(0x8f7a66), st.x), paint.y);
        // The side of the blade the eye sees (blades are two-sided): it is sunlit only where it
        // is turned to the sun. With the sun low behind the meadow that is the far side, so a
        // blade seen against the light is dark and the light comes through it instead.
        const normal = normalize(plant.normal);
        const seen = normal.mul(step(0, dot(normal, view)).mul(2).sub(1));
        // The clouds' shadow is read once at the root: a clump is far smaller than a cloud.
        const sun = light.sunlight({ cloud: varying(light.cloudLight(root.xz), 'summerGrassCloud') });
        const toSun = dot(seen, light.uSunDir);
        const facing = saturate(toSun).mul(1.05).add(0.12);
        // Looking up the light, every blade is a sliver of stained glass: brightest where the
        // sun is straight behind it, along its upper half.
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 3);
        const behind = saturate(toSun.negate());
        // (Saturated: with MSAA a root pixel extrapolates st.y below 0, which can take a channel
        // under 0, and its power NaN.)
        const glow = pow(saturate(blade), vec3(0.8)).mul(vec3(1.1, 1.08, 0.5))
            .mul(through.mul(behind.mul(0.7).add(0.45)).add(0.05))
            .mul(st.y.mul(st.y));
        // A blade the wind has laid over shows the sky on its back.
        const sheen = light.uSkyLight.mul(air.x.mul(saturate(st.y)).mul(0.095));
        const lit = blade.mul(facing).add(glow).mul(light.uSunColor).mul(sun)
            .mul(0.3)
            .add(blade.mul(light.ambient(vec3(0, 1, 0))).mul(st.y.mul(0.75).add(0.25)))
            .add(sheen.mul(sun.mul(0.6).add(0.4)))
            .mul(mix(vec3(0.46, 0.62, 0.81), vec3(1), smoothstep(0.24, 0.79, field.g)))
            // A ring from the board lifts light off the grass as it goes by.
            .add(blade.mul(vec3(1.5, 1.35, 0.7)).mul(air.y.mul(st.y).mul(0.3)));
        material.colorNode = light.haze(lit, { world });
        return material;
    }

    buildGrass() {
        drainSteps(this.grassSteps());
    }

    /** Grass clumps scattered over the meadow, a time slice a step. */
    * scatterGrassSteps(clock, wanted, nearest, farthest, bias, far) {
        const { rng } = this;
        const plants = [];
        for (let made = 0, attempt = 0; made < wanted && attempt < wanted * 6; attempt += 1) {
            yield* this.breathe(clock, attempt, 64);
            const place = this.spot(nearest, farthest, bias);
            const cover = summerMeadowCover(place.x, place.z);
            if (rng() < cover) {
                const mown = 1 - ramp(
                    summerMaypoleDistance(place.x, place.z),
                    SUMMER_PLACES.maypole.ring - 0.5,
                    SUMMER_PLACES.maypole.ring + 0.6,
                );
                const tall = 0.98 - crestness(place.z) * 0.16 - mown * 0.63;
                const scale = (0.78 + rng() * 0.5) * tall * (far ? 1 + place.depth * 0.022 : 1);
                plants.push(
                    place.x,
                    summerGroundHeight(place.x, place.z) - 0.02,
                    place.z,
                    rng() * Math.PI * 2,
                    scale,
                    rng(),
                    rng(),
                );
                made += 1;
            }
        }
        return plants;
    }

    * grassSteps(clock = stepClock(SUMMER_SLICE_MS)) {
        const { tier } = this;
        const material = this.createGrassMaterial();
        const near = this.own(createSummerGrassGeometry({ far: false, seed: 11 }));
        const far = this.own(createSummerGrassGeometry({ far: true, seed: 23 }));
        const nearPlants = yield* this.scatterGrassSteps(clock, tier.grassNear, 0.9, 11.5, 1.45, false);
        const farPlants = yield* this.scatterGrassSteps(clock, tier.grassFar, 9.5, 36, 1.22, true);
        yield* this.plantSteps(near, material, nearPlants, 'SummerGrass near', clock);
        yield* this.plantSteps(far, material, farPlants, 'SummerGrass far', clock);
        this.stats.grass = (nearPlants.length + farPlants.length) / 7;
        this.stats.grassTriangles = (nearPlants.length / 7) * (near.index.count / 3)
            + (farPlants.length / 7) * (far.index.count / 3);
    }

    // -- flowers ------------------------------------------------------------------------
    createFlowerMaterial() {
        const { light } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = 'SummerFlowers';
        const head = attribute('head', 'vec4'); // offset from the head's middle, flower kind
        const albedo = attribute('color', 'vec3');
        // A flower answers twice: every head swells as a ring from the board goes by, and
        // the kind the game has just called on swells and stays lit a moment longer.
        // A level-up's wave of bloom opens every head it passes, whatever its kind.
        const answer = (air) => saturate(air.bloom.mul(0.3)
            .add(light.speciesGlow(head.w).mul(air.bloom.mul(0.5).add(0.4)))
            .add(air.wash.mul(0.85)));
        const plant = this.stand(0.42, (air) => head.xyz.mul(answer(air).mul(0.42)));
        material.positionNode = plant.position;
        const { paint, turn } = plant;
        const air = varying(vec3(plant.air.gust, plant.air.bloom, answer(plant.air)), 'summerFlowerAir');
        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        const normal = normalize(plant.normal);
        const petal = smoothstep(0.55, 0.9, paint.y);
        // Variation between plants and across each petal. Roots pick up a cool
        // reflected green, the thin outer lip takes the light.
        const lip = smoothstep(0.52, 1, paint.z).mul(petal);
        const tone = albedo.max(0).mul(turn.w.mul(0.42).add(0.77))
            .mul(mix(vec3(0.78, 0.86, 0.95), vec3(1.16, 1.06, 1), lip));
        const sun = light.sunlight({ cloud: varying(light.cloudLight(plant.root.xz), 'summerFlowerCloud') });
        // As the grass: the face the eye sees is sunlit only where it is turned to the sun.
        const seen = normal.mul(step(0, dot(normal, view)).mul(2).sub(1));
        const toSun = dot(seen, light.uSunDir);
        const facing = saturate(toSun).mul(0.9).add(0.18);
        // Petals are thin: with the sun behind them they light up from inside, most of all
        // where the sun stands straight behind the petal.
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 2.2);
        const behind = saturate(toSun.negate());
        const lantern = pow(tone, vec3(0.85)).mul(through.mul(behind.mul(0.6).add(0.5)).add(0.1))
            .mul(petal.mul(0.75).add(0.25));
        // Low on the plant its neighbours shade it.
        const shade = smoothstep(0.08, 0.74, paint.x.mul(turn.z)).mul(0.68).add(0.32);
        const lit = tone.mul(facing).add(lantern).mul(light.uSunColor).mul(sun)
            .mul(lip.mul(0.16).add(0.195))
            .add(tone.mul(light.ambient(mix(normal, vec3(0, 1, 0), 0.6))).mul(0.9))
            .mul(shade)
            .add(tone.mul(mix(vec3(0.24, 0.22, 0.13), vec3(0.52, 0.48, 0.4), petal)).mul(air.z));
        material.colorNode = light.haze(lit, { world });
        return material;
    }

    buildFlowers() {
        drainSteps(this.flowerSteps());
    }

    /** The flowers, a time slice a step: scattered near and drawn kind by kind, then the far ones. */
    * flowerSteps(clock = stepClock(SUMMER_SLICE_MS)) {
        const { tier } = this;
        const material = this.createFlowerMaterial();
        /** Shared with the shore, which plants its water lilies with it. */
        this.flowerMaterial = material;
        const near = yield* this.scatterFlowerSteps(clock, tier.flowersNear, 1.25, 10.5, 1.3, false);
        yield* this.drawFlowerSteps(clock, material, near, false);
        const far = yield* this.scatterFlowerSteps(clock, tier.flowersFar, 9, 36, 1.16, true);
        yield* this.drawFlowerSteps(clock, material, far, true);
    }

    /** Flowers scattered over the meadow, a list per kind and variant, a time slice a step. */
    * scatterFlowerSteps(clock, wanted, nearest, farthest, bias, far) {
        const { rng } = this;
        const total = SUMMER_FLOWERS.reduce((sum, flower) => sum + flower.share, 0);
        /** Pick a kind for a spot: each grows in its own drifts, the tall ones on the crest. */
        const choose = (x, z, crest) => {
            let sum = 0;
            const weights = SUMMER_FLOWERS.map((flower, index) => {
                const [frequency, threshold] = flower.patch;
                const drift = ramp(
                    summerPatchNoise(x * frequency * 4, z * frequency * 4, index * 13 + 5),
                    threshold,
                    threshold + 0.26,
                );
                const weight = (flower.share / total) * (0.11 + drift * drift) * (1 + crest * flower.crest);
                sum += weight;
                return weight;
            });
            let pick = rng() * sum;
            for (let i = 0; i < weights.length; i += 1) {
                pick -= weights[i];
                if (pick <= 0) return i;
            }
            return weights.length - 1;
        };
        const lists = SUMMER_FLOWERS.map(() => Array.from({ length: far ? 1 : NEAR_VARIANTS }, () => []));
        for (let made = 0, attempt = 0; made < wanted && attempt < wanted * 8; attempt += 1) {
            yield* this.breathe(clock, attempt, 64);
            const place = this.spot(nearest, farthest, bias);
            const cover = summerMeadowCover(place.x, place.z);
            const mown = summerMaypoleDistance(place.x, place.z) < SUMMER_PLACES.maypole.ring + 0.2;
            if (!mown && rng() < cover) {
                const crest = crestness(place.z);
                const kind = choose(place.x, place.z, crest);
                const flower = SUMMER_FLOWERS[kind];
                // Low patches open sight lines to the swans and jetty. Let the flowers
                // nearest the viewer rise out of the grass in small, irregular drifts.
                const patch = summerPatchNoise(place.x * 0.63, place.z * 0.63, 23);
                const clump = 0.79 + 0.38 * ramp(patch, 0.26, 0.7);
                const garden = far && made < Math.min(380, wanted * 0.032);
                if (garden) cottageBed(place, made);
                const scale = (0.73 + rng() * 0.52) * clump * (flower.id === 'parsley' ? 0.73 : 1)
                    * (far ? 0.86 + place.depth * 0.007 : 1 + crest * 0.32) * (garden ? 1.17 : 1);
                const list = lists[kind][Math.floor(rng() * lists[kind].length) % lists[kind].length];
                list.push(
                    place.x,
                    summerGroundHeight(place.x, place.z) - 0.015,
                    place.z,
                    rng() * Math.PI * 2,
                    scale,
                    rng(),
                    rng(),
                );
                this.census[flower.id] += 1;
                made += 1;
            }
        }
        return lists;
    }

    /** One draw per kind and variant that has flowers, a time slice a step. */
    * drawFlowerSteps(clock, material, lists, far) {
        for (let kind = 0; kind < lists.length; kind += 1) {
            const variants = lists[kind];
            for (let variant = 0; variant < variants.length; variant += 1) {
                const plants = variants[variant];
                if (plants.length) {
                    yield* this.breathe(clock);
                    const { id } = SUMMER_FLOWERS[kind];
                    const geometry = this.own(createSummerFlowerGeometry(id, { far, variant }));
                    const name = `SummerFlower ${id}${far ? ' far' : ''} ${variant}`;
                    yield* this.plantSteps(geometry, material, plants, name, clock);
                    this.stats.flowers += plants.length / 7;
                    this.stats.flowerTriangles += (plants.length / 7) * (geometry.index.count / 3);
                }
            }
        }
    }

    dispose() {
        this.group.traverse((object) => {
            if (object.isInstancedMesh) object.dispose();
        });
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
    }
}
