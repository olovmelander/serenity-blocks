/**
 * Sakura Twilight — the garden's showpieces: what each kind of play has that no other has.
 *
 * SakuraChoreography selects one foreground effect for a placement. A hard
 * drop lifts a crown of spray. An empty twist draws one curl and a clearing
 * twist draws two intertwined strands. Four lines open two flowers of petals
 * in the margins. Back-to-back clears light the torii and its reflection.
 * A perfect clear carries the star fox from its constellation to the gate.
 *
 * The vertex shaders read fixed instance buffers and launch times. The
 * wind and flowers use the same pool, ordered so that drawing a short prefix
 * also cuts the vertex work. The resting draws keep their pipelines warm.
 */
import * as THREE from 'three/webgpu';
import {
    cameraPosition, cos, cross, exp, float, fract, instancedBufferAttribute, int, length, max, mix, normalize,
    positionGeometry, positionLocal, positionWorld, pow, saturate, sin, smoothstep, uniform, uniformArray, uv, vec2,
    vec3, vec4,
} from 'three/tsl';
import { SAKURA_TORII, SAKURA_VIEWS } from './sakura-composition.js';
import { SAKURA_CONSTELLATIONS } from './sakura-sky.js';
import { SAKURA_WATER_LEVEL, sakuraTerrainHeight } from './sakura-terrain.js';

const TAU = Math.PI * 2;
const FLOWER_LIMIT = 320;

/** A small seeded generator of its own (mulberry32): the showpieces take none of the garden's chances. */
function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

/** Crowns of spray that can stand on the lake at once. */
export const SAKURA_SPLASH_SLOTS = 6;
const SPLASH_DROPS = 16;
/** A crown has fallen back by then (its last drop lands inside a second). */
export const SAKURA_SPLASH_SECONDS = 1.25;
/** Helices that can turn beside the board at once. */
export const SAKURA_HELIX_SLOTS = 3;
const HELIX_PETALS = 54;
export const SAKURA_HELIX_SECONDS = 2.7;
/** The star fox: its sparks, how long it is in the sky and how long its light lingers at the gate. */
const SPIRIT_SPARKS = 110;
export const SAKURA_SPIRIT_FLIGHT = 2.9;
export const SAKURA_SPIRIT_SECONDS = 7.5;
/** The box the blizzard streams through, about the eye: x, y, z as [low, high] in metres. */
const BLIZZARD_BOX = Object.freeze({ x: [-30, 30], y: [0.4, 15], z: [-36, 9] });
/** The gate's light: how wide and tall its shaft stands (metres, before the gate's own scale). */
const GATE_SHAFT = Object.freeze({ width: 13, height: 52 });

/** Offset of a camera-facing sprite vertex around `centre` (TSL); `size` may be a vec2. */
function billboard(centre, sizeX, sizeY = sizeX) {
    const toEye = normalize(cameraPosition.sub(centre));
    const right = normalize(cross(vec3(0, 1, 0), toEye));
    const up = cross(toEye, right);
    return centre.add(right.mul(positionGeometry.x.mul(sizeX))).add(up.mul(positionGeometry.y.mul(sizeY)));
}

function skyDirection(azimuth, elevation, target = new THREE.Vector3()) {
    const a = THREE.MathUtils.degToRad(azimuth);
    const e = THREE.MathUtils.degToRad(elevation);
    return target.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Where the gate stands and how tall (its crossbeam is some 7.6 m up at scale 1). */
export function sakuraGatePlace() {
    const { x, z, scale } = SAKURA_TORII;
    const foot = Math.max(SAKURA_WATER_LEVEL, sakuraTerrainHeight(x, z));
    return {
        x, z, foot, top: foot + 7.6 * scale, scale,
    };
}

/** How far round from the Fox the star fox may swing on its way down (degrees), in order of choice. */
const SPIRIT_SWINGS = Object.freeze([-10, -6, -2, 2, 6, 10, 14]);
const UP = new THREE.Vector3(0, 1, 0);

/** The share (0..1) of a curve that falls inside a framing ({ view, aspect }), a little in from its edges. */
function shareSeen(from, over, to, frame) {
    const { view } = frame;
    const eye = new THREE.Vector3(view.position[0], view.position[1], view.position[2]);
    const forward = new THREE.Vector3(view.target[0], view.target[1], view.target[2]).sub(eye).normalize();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward);
    const tanV = Math.tan(THREE.MathUtils.degToRad(view.fov * 0.5));
    const tanH = tanV * frame.aspect;
    const point = new THREE.Vector3();
    // Keep space for the outstretched legs and brush on narrow screens.
    const inset = frame.aspect < 0.85 ? 0.69 : 0.86;
    const samples = 40;
    let seen = 0;
    for (let step = 0; step <= samples; step += 1) {
        const t = step / samples;
        const one = 1 - t;
        point.copy(from).multiplyScalar(one * one).addScaledVector(over, 2 * one * t).addScaledVector(to, t * t)
            .sub(eye);
        const depth = point.dot(forward);
        if (depth > 1 && Math.abs(point.dot(right)) < depth * tanH * inset
            && Math.abs(point.dot(up)) < depth * tanV * 0.96) seen += 1;
    }
    return seen / (samples + 1);
}

/**
 * The star fox's way down, as the three points of a curve: out of the Fox among the stars, over
 * the mountain's shoulder, and into the gate. `eye` is where the garden is seen from. Given a
 * framing (`{ view, aspect }`: a narrow window, the portrait view) it swings the way that keeps
 * the flight inside that frame; without one, the way the wide landscape framing shows it best.
 */
export function sakuraSpiritPath(eye = SAKURA_VIEWS.landscape.position, frame = null) {
    const fox = SAKURA_CONSTELLATIONS.find((figure) => figure.name === 'The Fox') || SAKURA_CONSTELLATIONS[0];
    const origin = new THREE.Vector3(eye[0], eye[1], eye[2]);
    const from = skyDirection(fox.at[0], fox.at[1]).multiplyScalar(620).add(origin);
    const gate = sakuraGatePlace();
    const to = new THREE.Vector3(gate.x, gate.foot + (gate.top - gate.foot) * 0.55, gate.z);
    // It swings out over the mountain's left flank before it stoops on the gate: the Fox, the
    // summit and the gate stand almost in one line from the eye, and a straight fall would run
    // down the board's edge behind the foxfire.
    const swing = (degrees) => skyDirection(fox.at[0] + degrees, fox.at[1] - 8).multiplyScalar(300).add(origin);
    let over = swing(SPIRIT_SWINGS[0]);
    const framed = frame?.view && Number.isFinite(frame.aspect) && frame.aspect > 0;
    if (framed) {
        // A narrow window has no sky that far left: the first swing that keeps the flight in the
        // frame, else the one that shows the most of it.
        let best = -1;
        for (let index = 0; index < SPIRIT_SWINGS.length && best < 0.95; index += 1) {
            const candidate = swing(SPIRIT_SWINGS[index]);
            const share = shareSeen(from, candidate, to, frame);
            if (share > best + 1e-9) {
                best = share;
                over = candidate;
            }
        }
    }
    return { from, over, to };
}

export class SakuraShowpieces {
    /**
     * @param {object} o
     * @param {object} o.light  the garden's light rig
     * @param {object} o.tier   the quality tier (its `blizzard` is how many petals stream)
     * @param {object} [o.blossoms] the flower pack (its `petal_far` is the blizzard's petal)
     * @param {() => number} [o.rng] its own chances (seeded: the garden's sequence is left alone)
     */
    constructor({
        light, tier, blossoms = null, rng = mulberry32(0x5a6b),
    }) {
        this.light = light;
        this.tier = tier;
        this.blossoms = blossoms;
        this.rng = rng;
        this.group = new THREE.Group();
        this.group.name = 'SakuraShowpieces';
        this.owned = [];
        // Crowns of spray: x, z, birth, strength.
        this.splashData = Array.from({ length: SAKURA_SPLASH_SLOTS }, () => new THREE.Vector4(0, 0, -1000, 0));
        this.uSplash = uniformArray(this.splashData, 'vec4');
        // Helices: x, foot y, z, birth; and strength, which way it turns, how tall.
        this.helixData = Array.from({ length: SAKURA_HELIX_SLOTS }, () => new THREE.Vector4(0, 0, 0, -1000));
        this.helixLook = Array.from({ length: SAKURA_HELIX_SLOTS }, () => new THREE.Vector4(0, 1, 5, 0));
        this.uHelix = uniformArray(this.helixData, 'vec4');
        this.uHelixLook = uniformArray(this.helixLook, 'vec4');
        // The blizzard: how much of it is in the air (0..1) and how far the wind has carried it.
        this.uBlizzard = uniform(0);
        this.uBloom = uniform(new THREE.Vector4());
        this.uWest = uniform(new THREE.Vector4());
        this.uEast = uniform(new THREE.Vector4());
        this.uCarried = uniform(0);
        this.carriedAt = Number.NaN;
        // The gate's light (0 dark .. 1.6) and the star fox (birth, power).
        this.uGate = uniform(0);
        this.uSpirit = uniform(new THREE.Vector2(-1000, 0));
        /** The star fox before this one (when it set out, its power): its light at the gate burns on. */
        this.embers = new THREE.Vector2(-1000, 0);
        this.path = sakuraSpiritPath();
        // (The curve is three uniforms: each framing has its own: setView().)
        this.uPath = {
            from: uniform(this.path.from.clone()), over: uniform(this.path.over.clone()), to: uniform(this.path.to.clone()),
        };
        this.gate = sakuraGatePlace();
        this.arrived = true;
        /** Called once as the star fox goes through the gate: (x, z, power). */
        this.onArrive = null;
    }

    own(resource) {
        this.owned.push(resource);
        return resource;
    }

    /**
     * The framing the garden is seen through (a view of sakura-composition.js and the window's
     * aspect): the star fox's flight is laid through that frame's open sky. A fox already in the
     * air keeps its course.
     */
    setView(view, aspect) {
        if (!view || !Number.isFinite(aspect) || !(aspect > 0)) return;
        const now = this.light.uTime.value;
        const age = now - this.uSpirit.value.x;
        if (age >= 0 && age < SAKURA_SPIRIT_FLIGHT + 1.2) return;
        this.path = sakuraSpiritPath(view.position, { view, aspect });
        this.uPath.from.value.copy(this.path.from);
        this.uPath.over.value.copy(this.path.over);
        this.uPath.to.value.copy(this.path.to);
    }

    build(petalGeometry = null) {
        this.quad = this.own(new THREE.PlaneGeometry(1, 1));
        this.buildSplash();
        this.buildHelix();
        this.buildBlizzard(petalGeometry);
        this.buildGate();
        this.buildSpirit();
        return this;
    }

    lightMaterial(name) {
        const material = this.own(new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        }));
        material.name = name;
        return material;
    }

    /** Spray standing up where a hard-dropped piece went into the lake. */
    buildSplash() {
        const { light } = this;
        const perSlot = SPLASH_DROPS + 1;
        const count = SAKURA_SPLASH_SLOTS * perSlot;
        const data = new Float32Array(count * 4); // slot, two chances, kind (0 a drop, 1 the spout)
        for (let i = 0; i < count; i += 1) {
            const drop = i % perSlot;
            data.set([Math.floor(i / perSlot), this.rng(), this.rng(), drop === SPLASH_DROPS ? 1 : 0], i * 4);
        }
        const part = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const material = this.lightMaterial('SakuraSplash');
        const slot = this.uSplash.element(int(part.x.add(0.5)));
        const age = light.uTime.sub(slot.z);
        const strength = slot.w;
        const live = max(age, 0).sign().mul(max(float(SAKURA_SPLASH_SECONDS).sub(age), 0).sign());
        // A drop leaves the water on a throw of its own and falls back: a crown, then rain.
        const angle = part.y.mul(TAU);
        const out = part.z.mul(1.2).add(0.45).mul(strength.mul(0.9).add(0.5));
        const throwUp = fract(part.y.mul(7.31)).mul(2.6).add(2.3).mul(strength.sqrt());
        const height = throwUp.mul(age).sub(age.mul(age).mul(4.9));
        const flying = max(height, 0).sign();
        const drop = vec3(
            slot.x.add(cos(angle).mul(out).mul(age)),
            float(SAKURA_WATER_LEVEL + 0.04).add(max(height, 0)),
            slot.y.add(sin(angle).mul(out).mul(age)),
        );
        // The spout in the middle stands up at once and sinks back within half a second.
        const stand = sin(saturate(age.div(0.5)).mul(Math.PI)).mul(strength.mul(1.5).add(0.6));
        const spout = vec3(slot.x, float(SAKURA_WATER_LEVEL).add(stand.mul(0.5)), slot.y);
        const kind = part.w;
        const dropSize = fract(part.z.mul(13.7)).mul(0.12).add(0.1).mul(strength.mul(0.6).add(0.7))
            .mul(flying);
        const centre = mix(drop, spout, kind);
        material.positionNode = billboard(
            centre,
            mix(dropSize, strength.mul(0.3).add(0.3), kind).mul(live).mul(light.uFeature.w),
            mix(dropSize, stand.add(0.05), kind).mul(live),
        );
        const st = uv().sub(0.5);
        const reach = length(st).mul(2);
        const bead = exp(reach.mul(reach).mul(-7)).mul(saturate(float(1).sub(reach)));
        const column = exp(st.x.mul(st.x).mul(-26)).mul(saturate(float(1).sub(st.y.abs().mul(2)))).mul(0.7);
        const fade = saturate(float(1).sub(age.div(SAKURA_SPLASH_SECONDS)));
        // Water in moonlight, with a blush of the ring's rose in it.
        material.colorNode = light.uMoonColor.mul(1.5).add(vec3(0.5, 0.26, 0.4))
            .mul(mix(bead, column, kind)).mul(fade.mul(0.7).add(0.3))
            .mul(live)
            .mul(strength.mul(0.5).add(0.6));
        const mesh = new THREE.InstancedMesh(this.quad, material, count);
        mesh.name = 'SakuraSplash';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 24;
        this.splashMesh = mesh;
        this.group.add(mesh);
    }

    /**
     * A crown of spray at world (x, z) on the lake; `strength` 0..1 is how far the piece fell. It
     * takes a slot whose crown has fallen back, else the one with the least time left.
     */
    splash(x, z, strength = 0.6) {
        if (!(strength > 0) || ![x, z, strength].every(Number.isFinite)) return false;
        const now = this.light.uTime.value;
        let chosen = 0;
        let least = Infinity;
        for (let index = 0; index < SAKURA_SPLASH_SLOTS; index += 1) {
            const age = now - this.splashData[index].z;
            const left = age >= SAKURA_SPLASH_SECONDS || age < 0 ? 0 : 1 - age / SAKURA_SPLASH_SECONDS;
            if (left < least) {
                least = left;
                chosen = index;
            }
        }
        this.splashData[chosen].set(x, z, now, Math.min(1, Math.max(0.15, strength)));
        return true;
    }

    /** The twist's double helix of lit petals. */
    buildHelix() {
        const { light } = this;
        const count = SAKURA_HELIX_SLOTS * HELIX_PETALS;
        const data = new Float32Array(count * 4); // slot, how far up its strand, which strand, a chance
        const perStrand = HELIX_PETALS / 2;
        for (let i = 0; i < count; i += 1) {
            const within = i % HELIX_PETALS;
            data.set([
                Math.floor(i / HELIX_PETALS), ((within % perStrand) + 0.5) / perStrand, within < perStrand ? 0 : 1,
                this.rng(),
            ], i * 4);
        }
        const part = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const material = this.lightMaterial('SakuraHelix');
        const index = int(part.x.add(0.5));
        const slot = this.uHelix.element(index);
        const look = this.uHelixLook.element(index);
        const age = light.uTime.sub(slot.w);
        const live = max(age, 0).sign().mul(max(float(SAKURA_HELIX_SECONDS).sub(age), 0).sign());
        const along = part.y;
        // It winds itself up from the ground, turns as one, then opens out and lets go.
        const double = smoothstep(2.2, 3.8, look.z);
        const grown = smoothstep(0, double.mul(0.36).add(0.24), age);
        const opened = smoothstep(1.35, 2.5, age);
        const shown = saturate(grown.mul(1.04).sub(along.mul(0.98)).mul(14))
            .mul(mix(float(1), double, part.z));
        const angle = part.z.mul(Math.PI).add(along.mul(TAU).mul(double.mul(1.25).add(1.05))).add(age.mul(4.6))
            .mul(look.y);
        const radius = along.mul(0.7).add(0.38).mul(grown.mul(0.35).add(0.65)).mul(opened.mul(1.8).add(1));
        const centre = vec3(
            slot.x.add(cos(angle).mul(radius)),
            slot.y.add(along.mul(look.z).mul(grown.mul(0.7).add(0.3))).add(opened.mul(along).mul(1.4)),
            // (Flattened toward the eye, so it reads as a helix from where the game stands.)
            slot.z.add(sin(angle).mul(radius).mul(0.55)),
        );
        const fade = opened.oneMinus().mul(light.uFeature.x);
        const size = part.w.mul(0.14).add(0.29).mul(shown).mul(fade.mul(0.6).add(0.4))
            .mul(look.x)
            .mul(live);
        material.positionNode = billboard(centre, size.mul(light.clearance(centre)));
        // A petal of light: a pointed oval turned its own way, in a halo.
        const st = uv().sub(0.5);
        const turn = part.w.mul(TAU).add(age.mul(part.w.mul(4).add(2)));
        const turned = vec2(
            st.x.mul(cos(turn)).sub(st.y.mul(sin(turn))),
            st.x.mul(sin(turn)).add(st.y.mul(cos(turn))),
        );
        const reach = length(st).mul(2);
        const blade = exp(turned.x.mul(turned.x).mul(30).add(turned.y.mul(turned.y).mul(120)).negate());
        const halo = exp(reach.mul(reach).mul(-5)).mul(0.16);
        const glint = sin(light.uTime.mul(part.w.mul(9).add(7)).add(part.w.mul(53))).mul(0.2).add(0.8);
        // Rose at its foot, gold-white at its head.
        const colour = mix(vec3(1.9, 0.5, 0.95), vec3(2.3, 1.55, 1.2), along);
        material.colorNode = colour.mul(blade.add(halo)).mul(saturate(float(1).sub(reach)))
            .mul(shown).mul(fade)
            .mul(glint)
            .mul(live)
            .mul(look.x);
        const mesh = new THREE.InstancedMesh(this.quad, material, count);
        mesh.name = 'SakuraHelix';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 29;
        this.helixMesh = mesh;
        this.group.add(mesh);
    }

    /**
     * Wind a helix up at world (x, y, z) (its foot); `side` is which way it turns (the side of the
     * board the twist was on), `height` how tall it stands.
     */
    helix(x, y, z, side = 1, strength = 1, height = 5) {
        if (!(strength > 0) || ![x, y, z, strength, height].every(Number.isFinite)) return false;
        const now = this.light.uTime.value;
        let chosen = 0;
        let oldest = -Infinity;
        for (let index = 0; index < SAKURA_HELIX_SLOTS; index += 1) {
            const age = now - this.helixData[index].w;
            const spent = age >= SAKURA_HELIX_SECONDS || age < 0 ? Infinity : age;
            if (spent > oldest) {
                oldest = spent;
                chosen = index;
            }
        }
        this.helixData[chosen].set(x, y, z, now);
        this.helixLook[chosen].set(
            Math.min(1.3, Math.max(0.3, strength)),
            side < 0 ? -1 : 1,
            Math.max(2, height),
            0,
        );
        return true;
    }

    // Place the two flowers just outside the measured card. Make room for a
    // second, smaller flower in the opposite quarter without crossing the well.
    setMargins(stage, point) {
        const { board } = stage;
        const place = (node, x, y, room, scale) => {
            stage.point(x, y, 11, point);
            const radius = Math.max(0, Math.min(1.58, stage.halfWidth(11) * (room - 0.045) * 0.57));
            node.value.set(point.x, point.y, point.z, radius * scale);
        };
        place(this.uWest, board.x0 * 0.67, 0.38, board.x0, 1);
        const east = 1 - (1 - board.x1) * 0.65;
        const under = stage.hud?.x0 < east && stage.hud.x1 > east ? stage.hud.y1 + 0.157 : 0;
        place(this.uEast, east, Math.min(0.82, Math.max(0.57, under)), 1 - board.x1, 0.76);
    }

    /** The weather and the four-line blossom share the same pool. */
    buildBlizzard(petalGeometry) {
        const { light } = this;
        const count = Math.max(0, Math.round(this.tier.blizzard || 0));
        const petal = petalGeometry || this.blossoms?.meshes?.petal_far || this.blossoms?.meshes?.petal;
        if (!count || !petal) return;
        const homes = new Float32Array(count * 4); // where in the box it starts, and its chance
        const looks = new Float32Array(count * 4); // its rank, its size, its tone, how it tumbles
        // Every ten instances add one point to each lobe of both flowers.
        // Bake the outline once, so the vertex shader only turns and scales it.
        const outlines = new Float32Array(count * 4);
        const steps = Math.max(1, Math.floor(Math.min(count, FLOWER_LIMIT) / 10));
        for (let i = 0; i < count; i += 1) {
            const turn = ((Math.floor(i / 10) + 0.5) / steps) * TAU;
            const tip = Math.cos(turn);
            const reach = 0.535 + 0.46 * tip - 0.135 * Math.exp((tip - 1) * 29);
            const width = Math.sin(turn) * (0.32 + 0.105 * tip);
            outlines.set([reach, width, ((Math.floor(i / 2) % 5) * TAU) / 5, turn], i * 4);
            homes.set([this.rng(), this.rng(), this.rng(), this.rng()], i * 4);
            looks.set([(i + 0.5) / count, 0.15 + this.rng() * 0.13, this.rng(), this.rng()], i * 4);
        }
        const outline = instancedBufferAttribute(new THREE.InstancedBufferAttribute(outlines, 4));
        const home = instancedBufferAttribute(new THREE.InstancedBufferAttribute(homes, 4));
        const look = instancedBufferAttribute(new THREE.InstancedBufferAttribute(looks, 4));
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
        material.name = 'SakuraPetalBlizzard';
        const t = light.uTime;
        const box = BLIZZARD_BOX;
        const span = [box.x[1] - box.x[0], box.y[1] - box.y[0], box.z[1] - box.z[0]];
        const seed = home.w;
        // Each petal rides the wind across the box and comes round; it sinks, side-slipping.
        const fall = seed.mul(0.7).add(0.75);
        const slip = sin(t.mul(seed.mul(1.6).add(1.1)).add(seed.mul(41)));
        const ride = light.uWindDir.mul(this.uCarried.mul(seed.mul(0.5).add(0.75)));
        const x = fract(home.x.add(ride.x.div(span[0])).add(slip.mul(0.012))).mul(span[0]).add(box.x[0]);
        const y = fract(home.y.sub(t.mul(fall).div(span[1]))).mul(span[1]).add(box.y[0]);
        const z = fract(home.z.add(ride.z.div(span[2])).add(slip.mul(0.008))).mul(span[2]).add(box.z[0]);
        const drift = vec3(x, y.add(slip.mul(0.25)), z);
        // Trace a notched corolla with a loose brush of individual petals. Open
        // west first, hold the shape for one beat, then let the wind take it.
        const bloom = this.uBloom.y.sign();
        const rank = look.x.mul(count);
        const east = rank.floor().mod(2);
        const focus = mix(this.uWest, this.uEast, east);
        const age = this.uBloom.x.sub(east.mul(0.15));
        const open = smoothstep(0.03, 0.73, age);
        const free = smoothstep(1.02, 2.45, age.add(seed.mul(0.22)));
        const along = outline.x;
        const across = outline.y;
        const angle = outline.z
            .add(this.uBloom.z)
            .add(age.mul(0.41).sub(open.oneMinus().mul(1.55)).add(free.mul(seed.mul(1.5))).mul(this.uBloom.w));
        const spread = vec3(
            cos(angle).mul(along).sub(sin(angle).mul(across)),
            sin(angle).mul(along).add(cos(angle).mul(across)),
            seed.sub(0.5).mul(0.2),
        ).mul(seed.mul(0.055).add(0.91)).mul(open.mul(0.77).add(0.23).add(free.mul(0.52)));
        const carry = vec3(seed.mul(1.65), look.z.mul(1.8).sub(0.4), seed).mul(free.mul(this.uBloom.w));
        const centre = mix(drift, focus.xyz.add(spread.add(carry).mul(focus.w)), bloom);
        // More of them as the blizzard thickens; each grows in rather than appearing.
        const shown = saturate(this.uBlizzard.sub(look.x.mul(0.94)).mul(9));
        // (None right at the lens, none where the box comes round, none at the ground.)
        const near = smoothstep(1.5, 6, length(centre.sub(cameraPosition)));
        const inside = smoothstep(box.x[0], box.x[0] + 4, x).mul(smoothstep(box.x[1] - 4, box.x[1], x).oneMinus())
            .mul(smoothstep(box.y[0], box.y[0] + 1.2, y)).mul(smoothstep(box.y[1] - 2, box.y[1], y).oneMinus())
            .mul(smoothstep(box.z[0], box.z[0] + 5, z));
        const brush = look.y.mul(0.42).mul(focus.w).mul(open).mul(this.uBloom.y);
        const size = mix(look.y.mul(shown).mul(near).mul(inside), brush, bloom).mul(light.clearance(centre));
        // It tumbles about two axes as it goes.
        const traced = bloom.mul(free.oneMinus());
        // The flowering petals turn in cue time. Blending a long-running
        // game clock into the roll would spin them faster with each level.
        const tumble = mix(t, age.mul(this.uBloom.w), bloom);
        const roll = mix(tumble.mul(look.w.mul(3.4).add(2.2)).add(seed.mul(TAU)), angle.add(outline.w), traced);
        const pitch = tumble.mul(look.w.mul(2.1).add(1.3)).add(seed.mul(17)).mul(traced.oneMinus());
        const local = positionGeometry.sub(vec3(0, traced.mul(0.47), 0)).mul(size);
        const rolled = vec3(
            local.x.mul(cos(roll)).sub(local.y.mul(sin(roll))),
            local.x.mul(sin(roll)).add(local.y.mul(cos(roll))),
            local.z,
        );
        const tipped = vec3(
            rolled.x,
            rolled.y.mul(cos(pitch)).sub(rolled.z.mul(sin(pitch))),
            rolled.y.mul(sin(pitch)).add(rolled.z.mul(cos(pitch))),
        );
        material.positionNode = positionLocal.sub(positionGeometry).add(tipped).add(centre);
        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        const petalColour = mix(vec3(1.0, 0.86, 0.9), vec3(1.0, 0.56, 0.72), look.z);
        // Lit like a petal in the air, without the shadow map: the sky, the moon behind it, and the
        // blossom's own glow when the garden answers the game.
        const through = pow(saturate(view.dot(light.uMoonDir).negate()), 3);
        const lit = petalColour.mul(light.ambient(vec3(0, 1, 0)).mul(1.7)
            .add(light.uMoonColor.mul(through.mul(0.9).add(0.2)))
            .add(vec3(1.0, 0.5, 0.7).mul(light.uGlow.mul(0.45))));
        const ribbon = mix(vec3(2.4, 1.33, 0.44), vec3(1.45, 0.16, 0.61), smoothstep(0.1, 0.65, along))
            .add(vec3(0.5, 0.85, 0.82).mul(look.z.pow2()));
        material.colorNode = vec4(mix(light.haze(lit, { world }), ribbon, bloom), 1);
        const mesh = new THREE.InstancedMesh(petal, material, count);
        mesh.name = 'SakuraPetalBlizzard';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = false;
        this.blizzardMesh = mesh;
        this.group.add(mesh);
    }

    /** The light that stands in the gate, and the glow at its feet. */
    buildGate() {
        const { light, gate } = this;
        const geometry = this.own(new THREE.PlaneGeometry(1, 1));
        const material = this.lightMaterial('SakuraGateLight');
        const width = GATE_SHAFT.width * gate.scale;
        const height = GATE_SHAFT.height * gate.scale;
        const foot = vec3(gate.x, gate.foot, gate.z);
        // The shaft turns to the eye about its own upright, and stands on the water.
        const toEye = normalize(vec3(cameraPosition.x.sub(gate.x), 0, cameraPosition.z.sub(gate.z)));
        const right = cross(vec3(0, 1, 0), toEye);
        const power = this.uGate;
        // (Dark, the shaft is folded onto its foot: nothing of it is shaded.)
        const lit = max(power.sub(0.004), 0).sign();
        material.positionNode = foot
            .add(right.mul(positionGeometry.x.mul(width).mul(lit)))
            .add(vec3(0, 1, 0).mul(positionGeometry.y.add(0.5).mul(height).mul(lit)));
        const st = uv();
        const across = st.x.sub(0.5).mul(2);
        const rise = st.y;
        const t = light.uTime;
        // A core the width of the gate inside a soft sheath; brightest in the gate itself and
        // thinning into the sky; the light climbs.
        const sweep = sin(rise.mul(12).sub(t.mul(2))).mul(rise).mul(0.21);
        const ray = across.sub(sweep).abs();
        const strands = exp(ray.sub(rise.mul(0.23).add(0.09)).pow2().mul(-920));
        const core = exp(ray.mul(ray).mul(-86)).add(exp(across.mul(across).mul(-9)).mul(0.28))
            .add(strands.mul(0.44));
        const stand = pow(saturate(rise.oneMinus()), 2.4).mul(smoothstep(0.0, 0.03, rise))
            .mul(smoothstep(0.0, 0.5, power.sub(rise.mul(0.9))));
        const climb = light.noise(vec2(across.mul(0.11).add(0.3), rise.mul(1.4).sub(t.mul(0.33)))).g.mul(0.7).add(0.55);
        const colour = mix(vec3(2.0, 0.95, 0.28), vec3(0.55, 1.24, 2.4), smoothstep(0.02, 0.5, rise));
        material.colorNode = colour.mul(core).mul(stand).mul(climb).mul(power)
            .mul(0.5)
            .mul(saturate(float(1).sub(across.abs())));
        const shaft = new THREE.Mesh(geometry, material);
        shaft.name = 'SakuraGateLight';
        shaft.frustumCulled = false;
        shaft.matrixAutoUpdate = false;
        shaft.renderOrder = 21;
        this.gateMesh = shaft;
        this.group.add(shaft);
        // And a low warm glow about the gate's feet, on the water.
        const pool = this.lightMaterial('SakuraGateGlow');
        pool.positionNode = billboard(vec3(gate.x, gate.foot + 2.4 * gate.scale, gate.z), lit.mul(15 * gate.scale));
        const reach = length(uv().sub(0.5)).mul(2);
        pool.colorNode = vec3(2.0, 0.8, 0.5).mul(exp(reach.mul(reach).mul(-4.5))).mul(saturate(float(1).sub(reach)))
            .mul(power)
            .mul(0.16);
        const glow = new THREE.Mesh(geometry, pool);
        glow.name = 'SakuraGateGlow';
        glow.frustumCulled = false;
        glow.matrixAutoUpdate = false;
        glow.renderOrder = 21;
        this.gateGlow = glow;
        this.group.add(glow);
    }

    /** The star fox: a head of cold fire and the sparks it trails, on its way down to the gate. */
    buildSpirit() {
        const { light } = this;
        const data = new Float32Array(SPIRIT_SPARKS * 2); // how far behind the head (0 the head), a chance
        for (let i = 0; i < SPIRIT_SPARKS; i += 1) data.set([i / (SPIRIT_SPARKS - 1), this.rng()], i * 2);
        const part = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 2));
        const material = this.lightMaterial('SakuraStarFox');
        const t = light.uTime;
        const age = t.sub(this.uSpirit.x);
        const power = this.uSpirit.y.mul(light.uFeature.z);
        const live = max(age, 0).sign().mul(max(float(SAKURA_SPIRIT_FLIGHT + 1.2).sub(age), 0).sign());
        // The head eases out of the stars, gathers speed and stoops on the gate.
        const flown = saturate(age.div(SAKURA_SPIRIT_FLIGHT));
        const head = flown.mul(flown).mul(float(3).sub(flown.mul(2)));
        const behind = part.x;
        // Each spark is where the head was a little earlier; the trail shortens as it arrives.
        const at = saturate(head.sub(behind.mul(0.42).mul(float(1).sub(head.mul(0.55)))));
        const a = this.uPath.from;
        const b = this.uPath.over;
        const c = this.uPath.to;
        const one = at.oneMinus();
        const point = a.mul(one.mul(one)).add(b.mul(one.mul(at).mul(2))).add(c.mul(at.mul(at)));
        const far = length(point.sub(cameraPosition));
        // The sparks shake loose of the line the further behind they are.
        const shake = vec3(
            sin(part.y.mul(TAU).add(t.mul(part.y.mul(5).add(3)))),
            sin(part.y.mul(31).add(t.mul(part.y.mul(4).add(2.5)))),
            sin(part.y.mul(57).add(t.mul(3.3))),
        ).mul(behind.mul(far).mul(0.02));
        // Three strands of the brush trail the fox's turn.
        const curl = part.y.mul(3).floor().mul(TAU / 3).add(behind.mul(5))
            .add(t.mul(2));
        const fan = sin(behind.mul(Math.PI)).mul(far).mul(0.014);
        const centre = point.add(shake.mul(0.61)).add(vec3(cos(curl), sin(curl), 0).mul(fan));
        // Seen sizes: the head a degree and a half across, the sparks dwindling behind it.
        const begun = max(head.sub(behind.mul(0.02)), 0).sign();
        const gone = smoothstep(SAKURA_SPIRIT_FLIGHT, SAKURA_SPIRIT_FLIGHT + 1.0, age).oneMinus();
        const seen = mix(float(0.052), part.y.mul(0.02).add(0.011), smoothstep(0.0, 0.05, behind))
            .mul(float(1).sub(behind.mul(0.55))).mul(power.mul(0.4).add(0.6));
        material.positionNode = billboard(centre, far.mul(seen).mul(live).mul(begun).mul(gone));
        const reach = length(uv().sub(0.5)).mul(2);
        const spark = exp(reach.mul(reach).mul(-16)).add(exp(reach.mul(-4)).mul(0.2))
            .mul(saturate(float(1).sub(reach)));
        const flicker = sin(t.mul(part.y.mul(17).add(11)).add(part.y.mul(91))).mul(0.3).add(0.7);
        // Cold fire at its head, rose and then gold down the trail.
        const colour = mix(
            mix(vec3(1.3, 1.9, 2.6), vec3(2.2, 0.8, 1.3), smoothstep(0.0, 0.35, behind)),
            vec3(2.0, 1.3, 0.6),
            smoothstep(0.4, 1.0, behind),
        );
        material.colorNode = colour.mul(spark).mul(flicker).mul(float(1).sub(behind.mul(0.75)))
            .mul(live)
            .mul(gone)
            .mul(power);
        const mesh = new THREE.InstancedMesh(this.quad, material, SPIRIT_SPARKS);
        mesh.name = 'SakuraStarFox';
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 31;
        this.spiritMesh = mesh;
        this.group.add(mesh);
    }

    /**
     * Send the star fox down through the gate. One at a time: a second during the flight is
     * refused. One that sets out while the gate still burns from the last leaves that light to
     * burn down by itself (`embers`).
     */
    spirit(power = 1) {
        // (A power that is no number at all is refused; any other is held to what can be seen.)
        const asked = Number(power);
        if (Number.isNaN(asked)) return false;
        const now = this.light.uTime.value;
        const age = now - this.uSpirit.value.x;
        if (age >= 0 && age < SAKURA_SPIRIT_FLIGHT) return false;
        this.embers.copy(this.uSpirit.value);
        this.uSpirit.value.set(now, Math.min(1.3, Math.max(0.4, asked)));
        this.arrived = false;
        return true;
    }

    /** How brightly the star fox has left the gate burning, `age` seconds after it set out. */
    static afterglow(age) {
        if (!(age >= SAKURA_SPIRIT_FLIGHT - 0.15) || age >= SAKURA_SPIRIT_SECONDS) return 0;
        const since = age - (SAKURA_SPIRIT_FLIGHT - 0.15);
        const rise = Math.min(1, since / 0.3);
        return rise * rise * (3 - 2 * rise) * Math.exp(-Math.max(0, since - 0.3) / 1.7)
            * Math.min(1, (SAKURA_SPIRIT_SECONDS - age) / 1.2);
    }

    reset() {
        this.splashData.forEach((slot) => slot.set(0, 0, -1000, 0));
        this.helixData.forEach((slot) => slot.set(0, 0, 0, -1000));
        this.uSpirit.value.set(-1000, 0);
        this.embers.set(-1000, 0);
        this.uGate.value = 0;
        this.uBlizzard.value = 0;
        this.uBloom.value.set(0, 0, 0, 0);
        this.arrived = true;
        this.carriedAt = Number.NaN;
    }

    /**
     * The frame's showpieces. `frame` is the reactions' frame: `blizzard` (the four-line storm),
     * `corona` (back-to-backs in a row: the gate's light), `fever`; `stream` is how much of the
     * blizzard the air itself keeps going (the petal wind's weather).
     */
    update(time, dt, frame = {}, stream = 0) {
        const clamp = (value, top = 1) => (Number.isFinite(value) ? Math.max(0, Math.min(top, value)) : 0);
        const { light } = this;
        // The blizzard rides the wind: how far it has been carried is the wind's own sum, so a
        // change of wind never jumps a petal.
        const now = light.uTime.value;
        const step = now - this.carriedAt;
        this.carriedAt = now;
        const speed = 1.2 + light.uWind.value * 9 + light.uGust.value * 2.5;
        if (step > 0 && step <= 0.5) this.uCarried.value += step * speed;
        else if (step !== 0) this.uCarried.value = now * (1.2 + 0.24 * 9);
        const motion = Number.isFinite(frame.motion) ? clamp(frame.motion) : 1;
        this.uBlizzard.value = clamp(Math.max(clamp(stream), clamp(frame.blizzard), 0.22 * clamp(frame.fever)))
            * (0.45 + 0.55 * motion);
        const flower = frame.lead === 'quad' ? clamp(frame.blizzard) * (0.45 + 0.55 * motion) : 0;
        this.uBloom.value.set(frame.age || 0, flower, 1.14 + (frame.event?.seed ?? 0.5) * 0.72, motion);
        if (this.blizzardMesh && Object.hasOwn(frame, 'lead')) {
            // The rank attribute orders the instances. Leave the unused suffix out
            // of both vertex shading and rasterisation, retaining a warm draw.
            const budget = flower > 0 ? FLOWER_LIMIT : Math.ceil((this.uBlizzard.value * this.tier.blizzard) / 0.94);
            this.blizzardMesh.count = Math.min(this.tier.blizzard, Math.max(1, budget));
        }
        // The gate: back-to-backs light it, and the star fox leaves it blazing.
        const spiritAge = now - this.uSpirit.value.x;
        const blaze = Math.max(
            SakuraShowpieces.afterglow(spiritAge) * this.uSpirit.value.y,
            SakuraShowpieces.afterglow(now - this.embers.x) * this.embers.y,
        );
        const arrival = blaze * 1.6 * light.uFeature.value.z;
        this.uGate.value = Math.min(1.6, Math.max(clamp(frame.corona, 1.6) * 0.72, arrival));
        if (!this.arrived && spiritAge >= SAKURA_SPIRIT_FLIGHT) {
            this.arrived = true;
            if (light.uFeature.value.z > 0) this.onArrive?.(this.gate.x, this.gate.z, this.uSpirit.value.y);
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
