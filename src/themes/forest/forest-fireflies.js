/**
 * Forest — drawing the fireflies.
 *
 * Two instanced, additive draws over ForestFireflySim's typed arrays. The first is the
 * fireflies themselves: soft points of light that turn to face the camera. The second is
 * what a long exposure sees: the path each one has just flown, laid behind it as a fine
 * ribbon, lit only where the firefly was flashing at the time, so a slow wanderer leaves a
 * dotted arc and a spark thrown from the board leaves a streak. The trail needs no history
 * buffer: an ambient firefly's path and flash are closed-form in time, so the vertex shader
 * simply works them out again a little earlier for each point along the ribbon.
 */
import * as THREE from 'three/webgpu';
import {
    cameraPosition, cos, cross, exp, float, fract, instancedBufferAttribute, instancedDynamicBufferAttribute,
    length, mix, normalize, positionGeometry, pow, saturate, sin, smoothstep, uniform, uv, varying, vec3,
} from 'three/tsl';
import {
    FOREST_CHORUS, FOREST_SYNC_PHASE_PER_METRE, ForestFireflySim,
} from './forest-firefly-sim.js';
import { FOREST_FIREFLY_COLOUR, FOREST_FIREFLY_HOT } from './forest-light.js';
import { forestFigure } from './forest-figures.js';

const TAU = Math.PI * 2;
const RESERVE_SHARE = 0.56;
const SPARK_TRAIL_SECONDS = 0.2;
/**
 * The lens: a firefly nearer than FOCUS metres is out of focus, a soft disc up to
 * 1 + DEFOCUS_GROWTH times as wide; its light is spread over the disc (divided by the growth
 * to the power DEFOCUS_SPREAD, a little under 2 so a near one still reads), never brighter.
 */
const FOCUS = 4.2;
const DEFOCUS_NEAR = 1.2;
const DEFOCUS_GROWTH = 2.6;
const DEFOCUS_SPREAD = 2;
/** A firefly this near the lens is let go altogether (a disc the size of a hand across the card). */
const LENS_CLEAR = [0.7, 1.7];
/** Seconds of flight an ambient firefly's trail holds at rest, and how much a waking wood adds. */
const TRAIL_REST = 0.31;
const TRAIL_WAKE = 0.78;

/** 0 in focus, 1 at the nearest a firefly comes to the lens (TSL, shared by lights and trails). */
function defocusAt(range) {
    const d = saturate(float(FOCUS).sub(range).div(FOCUS - DEFOCUS_NEAR));
    return d.mul(d);
}

/** TSL twin of forestFireflyWander(). */
function wander(seed, t) {
    const phase = seed.mul(TAU);
    const time = t.mul(fract(seed.mul(13.7)).mul(0.9).add(0.7));
    return vec3(
        sin(time.mul(0.31).add(phase)).mul(1.3).add(sin(time.mul(0.83).add(phase.mul(3))).mul(0.34))
            .add(sin(time.mul(1.9).add(phase.mul(5.3))).mul(0.12)),
        sin(time.mul(0.47).add(phase.mul(1.9))).mul(0.5).add(sin(time.mul(1.31).add(phase.mul(4.1))).mul(0.16)),
        cos(time.mul(0.27).add(phase.mul(1.3))).mul(1.3).add(cos(time.mul(0.71).add(phase.mul(2.7))).mul(0.3)),
    );
}

/** TSL twin of forestChorusSwell(). */
function swell(phase) {
    return pow(cos(phase.sub(0.2).mul(TAU)).mul(0.5).add(0.5), 6);
}

function signal(phase) {
    return exp(phase.sub(0.14).div(0.055).pow2().negate())
        .add(exp(phase.sub(0.33).div(0.09).pow2().negate()).mul(0.34));
}

export class ForestFireflies {
    constructor({
        light, tier, rng = Math.random, homes = null, groundHeight = () => 0, hearth = { x: 0, z: 0 },
    }) {
        this.light = light;
        this.tier = tier;
        this.rng = rng;
        this.homes = homes;
        this.groundHeight = groundHeight;
        this.hearth = hearth;
        this.group = new THREE.Group();
        this.group.name = 'ForestFireflies';
        this.owned = [];
        this.uSimTime = uniform(0);
        this.uBeat = uniform(0);
        this.uBeatRate = uniform(0.3);
        this.uSync = uniform(0);
        // How bright the chorus's shared flash burns (hot play raises it; the sim's twin).
        this.uChorus = uniform(FOREST_CHORUS);
        // How much of the chorus's broad swell rolls through the wood with it (a fever's heartbeat).
        this.uPulse = uniform(0);
        // Seconds of flight an ambient firefly's trail holds; a waking forest draws longer ones.
        this.uTrail = uniform(TRAIL_REST);
        this.uPresence = uniform(0);
    }

    /** TSL twin of forestFireflyFlash(), `back` seconds ago. */
    flash(seed, away, back) {
        const t = this.uSimTime.sub(back);
        const own = fract(t.div(seed.mul(4.2).add(2.6)).add(seed.mul(7.13)));
        const shared = fract(this.uBeat.sub(this.uBeatRate.mul(back)).sub(away.mul(FOREST_SYNC_PHASE_PER_METRE))
            .add(seed.mul(0.05)));
        const joined = saturate(this.uSync.sub(fract(seed.mul(5.3)).mul(0.8)).div(0.2));
        return mix(signal(own), signal(shared).mul(this.uChorus).add(swell(shared).mul(this.uPulse)), joined);
    }

    build() {
        const count = this.tier.fireflies;
        this.sim = new ForestFireflySim({
            count,
            reserve: Math.round(count * RESERVE_SHARE),
            rng: this.rng,
            homes: this.homes,
            groundHeight: this.groundHeight,
            hearth: this.hearth,
        });
        const { sim } = this;
        this.homesAttribute = new THREE.InstancedBufferAttribute(sim.outHome, 4);
        this.places = new THREE.InstancedBufferAttribute(sim.outPlace, 4);
        this.velocities = new THREE.InstancedBufferAttribute(sim.outVelocity, 4);
        this.glows = new THREE.InstancedBufferAttribute(sim.outGlow, 4);
        this.buildLights(count);
        this.buildShade();
        if (this.tier.trail > 0) this.buildTrails(count);
        return this;
    }

    // A soft pocket of blue mist between the rising spores and the animal's
    // lights. Sized to the actual animal, so even the antlers read against a shaft.
    buildShade() {
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        material.name = 'ForestFigureMist';
        const uv0 = uv().sub(0.5);
        const falloff = smoothstep(0.09, 0.5, length(uv0)).oneMinus();
        const mist = this.light.noise(uv().add(this.uSimTime.mul(0.014)));
        material.colorNode = vec3(0.004, 0.016, 0.039).mul(mist.r.add(0.6));
        material.opacityNode = falloff.mul(this.uPresence).mul(mist.g.mul(0.17).add(0.74));
        this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
        this.shade.name = 'ForestFigureMist';
        this.shade.renderOrder = 39;
        this.shade.visible = false;
        this.group.add(this.shade);
        this.owned.push(this.shade.geometry, material);
    }

    shadeFigure(cue, anchor, camera) {
        if (!this.shade) return;
        this.uPresence.value = cue && anchor ? cue.presence : 0;
        this.shade.visible = this.uPresence.value > 0;
        if (!this.shade.visible) return;
        const { bounds, scale } = forestFigure(cue.kind);
        const x = (bounds.minX + bounds.maxX) * 0.5 * scale;
        const height = bounds.maxY * scale;
        this.shade.quaternion.copy(camera.quaternion);
        const { facing } = anchor;
        this.shade.position.set(anchor.x + facing.x * x, anchor.y + height * 0.5, anchor.z + facing.z * x);
        this.shade.scale.set((bounds.maxX - bounds.minX) * scale * 2.45 + 1, height * 2.1 + 1, 1);
    }

    /** The per-instance nodes one material reads (each material needs its own). */
    instance() {
        const home = instancedBufferAttribute(this.homesAttribute); // home xyz, seed
        // Rewritten every frame: the dynamic helper keeps them flagged that way.
        const place = instancedDynamicBufferAttribute(this.places); // offset or position, size
        const velocity = instancedDynamicBufferAttribute(this.velocities); // xyz, kind
        const glow = instancedDynamicBufferAttribute(this.glows); // brightness, heat, away, trail
        const ambient = saturate(velocity.w).oneMinus();
        return {
            home, place, velocity, glow, ambient,
        };
    }

    colour(glow) {
        return mix(vec3(...FOREST_FIREFLY_COLOUR), vec3(...FOREST_FIREFLY_HOT), glow.y);
    }

    buildLights(count) {
        const {
            home, place, glow, ambient,
        } = this.instance();
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        });
        material.name = 'ForestFireflyLights';
        const centre = place.xyz.add(home.xyz.add(wander(home.w, this.uSimTime)).mul(ambient));
        const offset = cameraPosition.sub(centre);
        const range = length(offset);
        const toEye = offset.div(range.max(0.001));
        const right = normalize(cross(vec3(0, 1, 0), toEye));
        const up = cross(toEye, right);
        const stirred = this.light.stir(centre);
        // A reserve spark that is not alight has no size; it must not answer a passing wave.
        const alight = place.w.greaterThan(0.001);
        // Quiet the surrounding swarm as it gathers so the animal's outline reads at a glance.
        const bright = glow.x.add(stirred.mul(0.78)).mul(alight)
            .mul(mix(float(1.65), this.light.uWake.mul(-0.35).add(1).mul(this.uPresence.mul(-0.58).add(1)), glow.w));
        // A far firefly is kept a few pixels wide and dimmed instead, so it never flickers
        // in and out between pixels.
        // Out of focus near the lens.
        const defocus = defocusAt(range);
        const growth = defocus.mul(DEFOCUS_GROWTH).add(1);
        const size = place.w.mul(0.78).add(range.mul(0.0028)).mul(glow.w.mul(-0.22).add(1.22))
            .mul(bright.min(1.6).mul(0.3).add(0.8))
            .mul(alight)
            .mul(growth);
        material.positionNode = centre
            .add(right.mul(positionGeometry.x.mul(size)))
            .add(up.mul(positionGeometry.y.mul(size)));
        const light = varying(this.colour(glow).mul(bright).mul(exp(range.mul(-0.011)).mul(0.8).add(0.2))
            .div(pow(growth, DEFOCUS_SPREAD))
            // (One almost on the lens is let go: it would be a pale plate over the card.)
            .mul(saturate(range.sub(LENS_CLEAR[0]).div(LENS_CLEAR[1] - LENS_CLEAR[0]))));
        const blur = varying(defocus);
        const radius = length(uv().sub(0.5)).mul(2);
        const core = exp(radius.mul(radius).mul(-70));
        const halo = exp(radius.mul(-3.8)).mul(saturate(float(1).sub(radius)));
        // A defocused light is a disc: soft across, a little brighter toward its rim, a soft edge.
        const rimLift = saturate(radius.sub(0.45).div(0.5)).mul(0.3).add(0.7);
        const disc = smoothstep(1, 0.68, radius).mul(rimLift);
        material.colorNode = light.mul(1.52).add(vec3(0.54, 0.24, 0.12).mul(light.g).mul(core));
        material.opacityNode = mix(core.mul(1.23).add(halo.mul(0.68)), disc.mul(0.47), saturate(blur.mul(1.6)));
        const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
        mesh.name = 'ForestFireflyLights';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        mesh.renderOrder = 41;
        this.lights = mesh;
        this.group.add(mesh);
        this.owned.push(material, mesh.geometry);
    }

    buildTrails(count) {
        const {
            home, place, velocity, glow, ambient,
        } = this.instance();
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        });
        material.name = 'ForestFireflyTrails';
        // 0 at the firefly, 1 at the far end of its trail.
        const along = positionGeometry.y.add(0.5);
        // A wanderer's path curls, and a trail of few segments draws it as straight chords (wire,
        // at Low's three): its time span shrinks with its segment count, so every segment covers
        // a piece of flight short enough to be nearly straight. Six and up draw the full span.
        const curl = Math.min(1, this.tier.trail / 6);
        const span = mix(float(SPARK_TRAIL_SECONDS).mul(glow.w), this.uTrail.mul(curl), ambient);
        const back = along.mul(span);
        // Where the firefly was `seconds` ago: an ambient one on its closed-form path, a
        // spark by flying its present velocity backward.
        const earlier = (seconds) => place.xyz
            .add(home.xyz.add(wander(home.w, this.uSimTime.sub(seconds))).mul(ambient))
            .sub(velocity.xyz.mul(seconds).mul(ambient.oneMinus()));
        const centre = earlier(back);
        const ahead = earlier(back.sub(0.07));
        const offset = cameraPosition.sub(centre);
        const range = length(offset);
        const toEye = offset.div(range.max(0.001));
        const flight = ahead.sub(centre).add(vec3(0, 0.00002, 0));
        const across = normalize(cross(flight, toEye).add(vec3(0.00001, 0, 0)));
        const width = place.w.mul(0.17).add(range.mul(0.0011)).mul(along.mul(0.65).oneMinus());
        material.positionNode = centre.add(across.mul(positionGeometry.x.mul(width)));
        // An ambient firefly's trail is lit where it was flashing; a spark's simply fades.
        const then = this.flash(home.w, glow.z, back);
        const lit = mix(glow.x, then, ambient).mul(pow(along.oneMinus(), 1.9));
        // A firefly out of focus by the lens draws no sharp trail across its own blur.
        const light = varying(this.colour(glow).mul(lit).mul(exp(range.mul(-0.011)).mul(0.8).add(0.2))
            .mul(place.w.greaterThan(0.001))
            .mul(defocusAt(range).oneMinus()));
        const edge = saturate(float(1).sub(positionGeometry.x.abs().mul(2)));
        material.colorNode = light.mul(0.33).mul(this.uPresence.mul(-0.55).add(1));
        material.opacityNode = edge.mul(edge);
        const geometry = new THREE.PlaneGeometry(1, 1, 1, this.tier.trail);
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.name = 'ForestFireflyTrails';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        mesh.renderOrder = 40;
        this.trails = mesh;
        this.group.add(mesh);
        this.owned.push(material, geometry);
    }

    reset() {
        this.sim?.reset();
        this.markDirty();
    }

    markDirty() {
        if (!this.places) return;
        this.places.needsUpdate = true;
        this.glows.needsUpdate = true;
        this.velocities.needsUpdate = true;
    }

    update(dt, env = {}) {
        const { sim } = this;
        if (!sim) return;
        sim.step(dt, env);
        this.uSimTime.value = sim.time;
        this.uBeat.value = sim.beat;
        this.uBeatRate.value = Number.isFinite(env.beatRate) ? THREE.MathUtils.clamp(env.beatRate, 0, 3) : 0.3;
        this.uSync.value = sim.sync;
        this.uChorus.value = sim.chorus;
        this.uPulse.value = sim.pulse;
        // How awake play has made the wood (`trail`, when the air's own dance has raised `sync` past it).
        const woken = Number.isFinite(env.trail) ? env.trail : env.sync;
        const wake = Number.isFinite(woken) ? THREE.MathUtils.clamp(woken, 0, 1) : 0;
        // A fever's brighter chorus draws longer trails still.
        this.uTrail.value = TRAIL_REST + wake * TRAIL_WAKE + Math.max(0, sim.chorus - FOREST_CHORUS) * 1.2;
        sim.shed(this.light.field);
        this.markDirty();
    }

    dispose() {
        this.lights?.dispose();
        this.trails?.dispose();
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
        this.sim = null;
        this.lights = null;
        this.trails = null;
    }
}
