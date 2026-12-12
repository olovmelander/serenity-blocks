/**
 * Summer — the lake.
 *
 * A real planar mirror of the shores, the sky and everything in the air (three's
 * ReflectorNode), broken up the way still water is on a June evening: glassy in the lee of
 * the banks, ruffled where the breeze lays its cat's-paws, clear over the sand at your
 * feet. The lake also carries a small pool of analytic rings — every piece that locks,
 * every line that clears, a petal that lands and the odd rising fish sends one across the
 * water, bending the reflection as it goes.
 */
import * as THREE from 'three/webgpu';
import {
    cameraPosition, color, cos, dot, exp, float, floor, fract, length, mix, normalize, positionWorld, pow, reflect,
    reflector, saturate, screenUV, sin, smoothstep, texture, uniform, uniformArray, vec2, vec3,
} from 'three/tsl';
import { SummerRings } from './summer-rings.js';
import { SUMMER_MAP_BIAS, SUMMER_MAP_RANGE, summerLakeMapCoordinate } from './summer-terrain.js';

/** Everything the lake mirrors is on this layer as well as the default one. */
export const SUMMER_MIRROR_LAYER = 1;
export const SUMMER_RING_SPEED = 2.6;
const RING_WAVE_NUMBER = 5.2;
const RING_LIFE = 9;

export class SummerLake {
    constructor({
        light, tier, lakeMap, samples = 0,
    }) {
        this.light = light;
        this.tier = tier;
        this.lakeMap = lakeMap;
        /** Samples of the mirror's target: the scene pass's, so a mirrored material builds one pipeline. */
        this.samples = samples;
        this.group = new THREE.Group();
        this.group.name = 'SummerLake';
        // A ring fades as exp(-0.42 age) and thins as it widens (createMaterial): a full pool
        // gives up the one with the least left of it.
        this.ripples = new SummerRings(tier.ripples, RING_LIFE, 0.42, 0.09 * SUMMER_RING_SPEED);
        this.uShimmer = uniform(0);
        // Lead bird's place and heading. A zero heading leaves no wake.
        this.uLeader = uniform(new THREE.Vector4(0, 0, 0, 0));
        this.reflection = null;
        this.owned = [];
    }

    build({ mirror = true } = {}) {
        const geometry = new THREE.PlaneGeometry(1900, 700, 1, 1);
        geometry.rotateX(-Math.PI / 2);
        geometry.translate(0, 0, -300);
        if (mirror && this.tier.reflection > 0) {
            this.reflection = reflector({
                resolutionScale: this.tier.reflection, bounces: false, generateMipmaps: false, samples: this.samples,
            });
            this.reflection.target.rotateX(-Math.PI / 2);
            this.reflection.target.name = 'SummerLakeMirror';
            this.group.add(this.reflection.target);
        }
        const material = this.createMaterial();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'SummerWater';
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        this.mesh = mesh;
        this.group.add(mesh);
        this.owned.push(geometry, material);
        return this;
    }

    /** Mirror only what was tagged: the lake itself and anything left untagged stay out. */
    watch(camera) {
        if (!this.reflection || !camera) return;
        this.reflection.reflector.getVirtualCamera(camera).layers.set(SUMMER_MIRROR_LAYER);
    }

    createMaterial() {
        const { light } = this;
        const material = new THREE.MeshBasicNodeMaterial({ fog: false });
        material.name = 'SummerWaterMaterial';
        const world = positionWorld;
        const t = light.uTime;
        const map = texture(this.lakeMap, summerLakeMapCoordinate(world));
        const depth = map.r.mul(SUMMER_MAP_RANGE).sub(SUMMER_MAP_BIAS).negate();
        const toEye = cameraPosition.sub(world);
        const range = length(toEye);
        const view = toEye.div(range);

        // -- the surface ---------------------------------------------------------------
        const wind = vec2(light.uWindDir.x, light.uWindDir.z);
        const drift = wind.mul(t.mul(0.02));
        const swell = light.noise(world.xz.mul(0.011).sub(drift.mul(0.35)));
        const chop = light.noise(world.xz.mul(0.06).sub(drift));
        const ripple = light.noise(world.xz.mul(0.31).sub(drift.mul(2.6)).add(chop.rg.mul(0.3)));
        // Cat's-paws: patches the breeze has ruffled, sliding over glassy water.
        const paws = smoothstep(0.42, 0.7, light.noise(world.xz.mul(0.004).sub(drift.mul(0.12))).g.mul(0.7)
            .add(swell.b.mul(0.3)));
        const lee = smoothstep(0.02, 0.5, map.g);
        // A level-up's wave (the light rig keeps it): when it has crossed the meadow it runs on over
        // the water as a band of ruffled, sparkling lake.
        const wash = exp(range.sub(light.uWash.x).div(range.mul(0.1).add(3)).pow2().negate()).mul(light.uWash.y);
        // The weather lays the water flat as glass or sets the whole lake sparkling.
        const ruffle = paws.mul(0.75).add(0.14).mul(lee.mul(0.8).add(0.2)).mul(light.uRuffle)
            .add(light.uGust.mul(0.3))
            .add(wash.mul(1.6));
        const waves = swell.rg.sub(0.5).mul(0.054)
            .add(chop.gb.sub(0.5).mul(0.14))
            .add(ripple.ba.sub(0.5).mul(0.16))
            .mul(ruffle.add(light.uBreak.y.mul(0.18)));

        // -- rings ---------------------------------------------------------------------
        const rings = uniformArray(this.ripples.rings);
        let ringSlope = vec2(0, 0);
        let ringLight = float(0);
        for (let i = 0; i < this.ripples.count; i += 1) {
            const ring = rings.element(i); // x, z, age, strength
            const offset = world.xz.sub(ring.xy);
            const distance = length(offset).add(0.0001);
            const front = distance.sub(ring.z.mul(SUMMER_RING_SPEED));
            const packet = exp(front.div(ring.z.mul(0.5).add(0.55)).pow2().negate());
            const amplitude = packet.mul(ring.w).mul(exp(ring.z.mul(-0.42))).div(distance.mul(0.09).add(1));
            const phase = front.mul(RING_WAVE_NUMBER);
            ringSlope = ringSlope.add(offset.div(distance).mul(sin(phase).mul(amplitude).mul(0.44)));
            ringLight = ringLight.add(amplitude.mul(cos(phase).mul(0.5).add(0.5)));
        }
        // -- rain ----------------------------------------------------------------------
        // A sun shower dimples the water: a lattice of cells on the lake, each carrying one small
        // ring that opens and fades about once a second, out of step with its neighbours.
        if ((this.tier.sky ?? 2) >= 1) {
            const lattice = world.xz.mul(1.35).add(4096);
            const cell = floor(lattice);
            const dice = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
            const dice2 = fract(dice.mul(7.31).add(0.13));
            const away = fract(lattice).sub(vec2(dice, dice2).mul(0.5).add(0.25));
            const reach = length(away).add(0.0001);
            const age = fract(t.mul(dice2.mul(0.35).add(0.75)).add(dice.mul(7)));
            const crest = exp(reach.sub(age.mul(0.4)).mul(22).pow2().negate()).mul(age.oneMinus())
                .mul(light.uAir.y).mul(smoothstep(75, 10, range));
            ringSlope = ringSlope.add(away.div(reach).mul(crest.mul(0.5)));
            ringLight = ringLight.add(crest.mul(0.55));
        }
        // The cob parts the light in two. A pair of narrow, diverging crests
        // travel with the bird, even when the pool of event rings is busy.
        const fromBird = world.xz.sub(this.uLeader.xy);
        const abaft = dot(fromBird, this.uLeader.zw).negate();
        const lateral = dot(fromBird, vec2(this.uLeader.w, this.uLeader.z.negate())).abs();
        const wake = smoothstep(0, 0.65, abaft).mul(smoothstep(1, 6, abaft).oneMinus())
            .mul(exp(lateral.sub(abaft.mul(0.42)).sub(0.13).mul(5.5).pow2()
                .negate()));
        const slope = waves.add(ringSlope);
        const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));

        // -- what the water shows --------------------------------------------------------
        let mirrored;
        if (this.reflection) {
            // Reflections stretch down the screen far more than across it, and far water
            // averages its ripples into a blur rather than a wobble.
            const calm = float(1).div(range.mul(0.018).add(1));
            const bend = vec2(slope.x.mul(0.044), slope.y.mul(0.15)).mul(calm.mul(0.85).add(0.15))
                .clamp(-0.028, 0.028);
            mirrored = this.reflection.sample(screenUV.flipX().add(bend).clamp(0.002, 0.998)).rgb;
        } else mirrored = light.sky(reflect(view.negate(), normal));
        const facing = saturate(dot(normal, view));
        const fresnel = pow(facing.oneMinus(), 5).mul(0.94).add(0.06);
        const sunlit = light.sunlight();
        // Clear lake water over pale sand: the bed shows for a few paces, then deepens to
        // a cold green-blue.
        const bed = light.noise(world.xz.mul(0.9));
        const sand = mix(color(0x4a3f26), color(0xb9a36a), bed.g.mul(0.6).add(bed.a.mul(0.4)));
        const clear = exp(depth.max(0).mul(-1.05));
        const up = vec3(0, 1, 0);
        const body = sand.mul(clear).mul(light.uSunColor.mul(sunlit).mul(0.3).add(light.ambient(up).mul(1.25)))
            .add(color(0x096476).mul(clear.oneMinus()).mul(light.ambient(up)).mul(1.1));
        // The sun's own glitter, crisper than the mirror can hold it.
        const micro = normalize(vec3(waves.x.mul(-2.4).sub(ringSlope.x), 1, waves.y.mul(-2.4).sub(ringSlope.y)));
        const glitter = pow(saturate(dot(micro, normalize(view.add(light.uSunDir)))), 600).mul(sunlit);
        // The sun's path proper: a column of separate sparks on the ripples, each a facet of
        // the fine ripple that tilts to the sun for a moment and winks out. A hashed lattice on
        // the water (about 0.35 m cells), each cell a spark if its own random tilt meets the
        // path's: the column widens and thins out away from the reflected sun, like the real one.
        const toSunFlat = normalize(vec2(light.uSunDir.x, light.uSunDir.z));
        const across = vec2(toSunFlat.y.negate(), toSunFlat.x);
        // Project facets in the resting lens's angular coordinates. In particular
        // the rows must not collapse with distance along the sun's reflection.
        const offset = world.xz.sub(cameraPosition.xz);
        const horizontal = length(offset).max(0.1);
        const spotUv = vec2(dot(offset, across), cameraPosition.y).div(horizontal)
            .mul(vec2(195, 338)).add(4096);
        const cell = floor(spotUv);
        const seed = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
        const seed2 = fract(seed.mul(7.31).add(0.13));
        const local = fract(spotUv).sub(vec2(seed, seed2).mul(0.45).add(0.275));
        const spot = exp(dot(local, local).mul(-36));
        const halfway = view.add(light.uSunDir);
        const spread = ruffle.mul(0.073).add(0.065);
        const tilt = dot(halfway.xz, halfway.xz).div(halfway.y.mul(spread).pow2().max(0.00001));
        const odds = exp(tilt.mul(-0.43));
        const wink = sin(t.mul(seed2.mul(2.4).add(1.7)).add(seed.mul(30))).mul(0.5).add(0.5);
        const sparks = spot.mul(smoothstep(0.97, 1.17, seed.add(odds.mul(0.73))).mul(odds))
            .mul(wink.pow2()).mul(sunlit).mul(light.uBreak.y.add(0.54))
            .mul(smoothstep(90, 180, range).oneMinus());
        const surface = mix(body, mirrored.mul(vec3(0.88, 0.97, 1.06)), fresnel)
            .add(light.uSkyLight.mul(wake).mul(0.74))
            .add(light.uSunColor.mul(glitter.add(sparks.mul(3.2))).mul(this.uShimmer.mul(1.2).add(1.25))
                .mul(wash.mul(2.2).add(1)))
            // The breath of wind itself lifts a pale light off the water as it passes.
            .add(light.uSkyLight.add(light.uSunColor.mul(0.12)).mul(wash.mul(0.3)))
            // Rings carry a thread of light on their crests.
            .add(vec3(1.5, 1.24, 0.72).mul(ringLight).mul(light.uGlow.mul(0.5).add(0.2)));
        // The waterline is soft: the last finger of water barely tints the sand under it.
        const shallow = float(1).sub(smoothstep(0.0, 0.14, depth));
        const wetSand = sand.mul(0.6).mul(light.uSunColor.mul(sunlit).mul(0.4).add(light.ambient(up).mul(1.2)));
        material.colorNode = light.haze(mix(surface, wetSand, shallow.mul(0.8)), { world });
        return material;
    }

    /** Age the rings; `worn` (SummerWorld.wear) carries the shimmer with play's floor under it. */
    update(dt, frame = {}, worn = null, leader = null) {
        if (leader) this.uLeader.value.copy(leader);
        else this.uLeader.value.set(0, 0, 0, 0);
        this.ripples.update(dt);
        const source = worn && Number.isFinite(worn.shimmer) ? worn.shimmer : frame.shimmer;
        const shimmer = Number.isFinite(source) ? THREE.MathUtils.clamp(source, 0, 1) : 0;
        this.uShimmer.value = shimmer;
    }

    reset() {
        this.ripples.reset();
    }

    dispose() {
        this.reflection?.dispose?.();
        this.reflection = null;
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
        this.mesh = null;
    }
}
