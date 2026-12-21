/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/** Three reusable showers: a luminous lunar shell, fast ejecta, and distant embers. */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cos, dot, exp, float, max, mix, normalize,
    positionGeometry, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';

const SLOT_COUNT = 3;
const LIFETIME = 6.8;
const TAU = Math.PI * 2;
/** A cue this soon after the youngest shower thickens it instead of throwing a new one. */
const FEED_WINDOW = 0.45;
/** Only a shower this faint (strength under its fall) may give up its slot to a new one. */
const SPENT = 0.14;
/** The strongest a fed shower burns. */
const MAX_STRENGTH = 1.5;
/** A shower's embers fall as exp(-EMBER_FALL · age) (the fragment's fade). */
const EMBER_FALL = 0.42;

function createGeometry(count, random) {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    geometry.index = quad.index.clone();
    geometry.setAttribute('position', quad.attributes.position.clone());
    geometry.setAttribute('uv', quad.attributes.uv.clone());
    quad.dispose();
    const flight = new Float32Array(count * 4);
    const scatter = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        const o = i * 4;
        // Stratification guarantees all emission angles, including at Minimal quality.
        flight[o] = ((i + random()) / count) * TAU;
        flight[o + 1] = random();
        flight[o + 2] = random();
        flight[o + 3] = random() * TAU;
        // A low-discrepancy screen field avoids clumps and covers all four corners.
        scatter[o] = (i * 0.754877666 + random() * 0.08) % 1;
        scatter[o + 1] = (i * 0.569840291 + random() * 0.08) % 1;
        scatter[o + 2] = random();
        // Interleave all populations so even low tiers retain a complete corona.
        const population = i % 10;
        scatter[o + 3] = Number(population >= 5) + Number(population >= 8);
    }
    geometry.setAttribute('aBurstFlight', new THREE.InstancedBufferAttribute(flight, 4));
    geometry.setAttribute('aBurstScatter', new THREE.InstancedBufferAttribute(scatter, 4));
    geometry.instanceCount = count;
    return geometry;
}

function createSlot(scene, geometry, shared, index) {
    const state = {
        age: LIFETIME,
        serial: -1,
        ageNode: uniform(LIFETIME),
        strength: uniform(0),
        /** Where the strength is heading: a fed shower brightens over a few frames, not at once. */
        target: 0,
        origin: uniform(new THREE.Vector2()),
        radius: uniform(0),
        phase: uniform(0),
        /** How hot play ran when it was thrown: hotter showers fly further and burn rosier. */
        heat: uniform(0),
    };
    const flight = attribute('aBurstFlight', 'vec4');
    const scatter = attribute('aBurstScatter', 'vec4');
    const glitter = step(1.5, scatter.w);
    const fast = step(0.5, scatter.w).mul(float(1).sub(glitter));
    const delay = mix(scatter.z.mul(0.04), scatter.z.mul(0.36).add(0.065), glitter);
    const localAge = max(state.ageNode.sub(delay), 0);
    // Keep a comparable illuminated area when the tier puts more sparks on
    // the same shell. In a narrow frame their projected density also rises.
    const grainScale = Math.min(1.22, Math.max(0.57, Math.sqrt(510 / Math.max(1, geometry.instanceCount))));
    const crowding = shared.aspect ? shared.aspect.mul(0.34).add(0.4).clamp(0.5, 1) : float(1);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
    });
    material.name = `blood-moon-fullscreen-burst-${index}`;
    material.vertexNode = Fn(() => {
        const age = localAge.toVar();
        const bend = sin(flight.w).mul(0.19).add(0.14);
        const angle = flight.x.add(state.phase).add(age.mul(bend)).toVar();
        const direction = vec2(cos(angle), sin(angle)).toVar();
        const tangent = vec2(direction.y.negate(), direction.x);
        // Half the embers form a dense, bright shell before peeling away. The
        // launch slows into orbiting embers instead of accelerating off-screen.
        // Fast ejecta still carry the bloom across the surrounding space.
        const settled = smoothstep(0.3, 1.8, age).toVar();
        const shellTime = age.div(age.mul(0.48).add(1)).toVar();
        const shellTravel = shellTime.mul(flight.y.mul(0.1).add(0.035))
            .add(shellTime.mul(shellTime).mul(0.032));
        const fastTravel = age.mul(flight.y.pow(1.5).mul(1.5).add(0.28))
            .div(age.mul(0.48).add(1));
        const travel = mix(shellTravel, fastTravel, fast).mul(state.heat.mul(0.55).add(1));
        const launchRadius = state.radius.mul(flight.y.mul(0.13).add(1.035));
        // Four lobes shear into loose curling sprays. Each shell keeps its
        // own bearing when a later perfect clear ignites the same particles.
        const lobe = sin(flight.x.mul(4).add(flight.y.mul(1.65))).mul(0.43).add(1);
        // Bounded eddies use the existing per-particle phase. They build after
        // the initial flash and keep the fading cloud moving without a solver.
        const eddy = vec2(
            sin(age.mul(0.83).add(flight.w)).sub(sin(flight.w)),
            cos(age.mul(0.67).add(flight.w)).sub(cos(flight.w)),
        ).mul(settled).mul(flight.y.mul(0.012).add(0.018)).toVar();
        const ejecta = state.origin.add(direction.mul(launchRadius.add(travel.mul(lobe)))
            .add(tangent.mul(eddy.x)).add(direction.mul(eddy.y.mul(0.5)))
            .div(vec2(shared.aspect, 1)));
        const seedPosition = scatter.xy.add(vec2(state.phase.mul(0.137), state.phase.mul(0.219))).fract();
        const screenDirection = normalize(seedPosition.sub(state.origin).mul(vec2(shared.aspect, 1))
            .add(vec2(0.0001, 0.0002)));
        const drift = screenDirection.mul(shellTime.mul(flight.y.mul(0.024).add(0.008)))
            .add(vec2(screenDirection.y.negate(), screenDirection.x)
                .mul(eddy.x)).add(vec2(eddy.y.mul(0.45), eddy.y));
        const distant = seedPosition.add(drift.div(vec2(shared.aspect, 1)));
        const center = mix(ejecta, distant, glitter);
        const axis = normalize(mix(direction.add(tangent.mul(age.mul(bend))), screenDirection, glitter));
        const normal = vec2(axis.y.negate(), axis.x);
        // Long streaks brake to round drifting coals.
        const shortRadius = mix(flight.z.mul(5.5).add(2.7), flight.z.mul(3.6).add(2.3), glitter)
            .mul(float(1).sub(settled.mul(0.16))).mul(grainScale);
        const longRadius = shortRadius.add(fast.mul(flight.y.mul(15).add(1)).mul(float(1).sub(settled)));
        const offset = axis.mul(positionGeometry.x.mul(longRadius))
            .add(normal.mul(positionGeometry.y.mul(shortRadius)));
        return vec4(center.mul(2).sub(1).add(offset.mul(2).div(shared.viewport)), 0.72, 1);
    })();
    material.colorNode = Fn(() => {
        const p = uv().sub(0.5).mul(2).toVar();
        const distanceSquared = dot(p, p).toVar();
        const core = exp(distanceSquared.mul(-68)).toVar();
        const ember = exp(distanceSquared.mul(-15));
        const halo = exp(distanceSquared.mul(-4.8))
            .mul(float(1).sub(smoothstep(0.65, 1, distanceSquared)));
        const appear = smoothstep(delay, delay.add(0.065), state.ageNode);
        const fade = appear.mul(exp(localAge.mul(mix(float(-0.42), float(-0.27), glitter))))
            .mul(float(1).sub(smoothstep(4.7, LIFETIME, state.ageNode)));
        const twinkle = sin(localAge.mul(8).add(flight.w)).mul(0.15).add(0.85);
        const crimson = mix(vec3(1.5, 0.019, 0.04), vec3(2.4, 0.47, 0.08), flight.z);
        const pearl = mix(vec3(0.46, 0.71, 1.4), vec3(1.9, 1.27, 0.58), flight.y);
        const colour = mix(crimson, pearl, shared.diamond || float(0));
        const roseGlint = vec3(3.7, 1.7, 1.02).mul(core)
            .mul(mix(float(0.22), float(1.1), smoothstep(0.65, 0.95, flight.z)))
            .mul(state.heat.mul(0.45).add(1));
        return colour.mul(ember.mul(0.62).add(halo.mul(0.15)))
            .add(roseGlint).mul(fade).mul(twinkle)
            .mul(state.strength)
            .mul(crowding)
            .mul(shared.eventFlash || 1);
    })();
    material.opacityNode = float(1);
    const object = new THREE.Mesh(geometry, material);
    object.name = `blood-moon-burst-${index}`;
    object.frustumCulled = false;
    object.renderOrder = 5;
    object.visible = false;
    object.matrixAutoUpdate = false;
    object.updateMatrix();
    scene.add(object);
    state.object = object;
    return state;
}

/**
 * Three fixed slots preserve overlapping clears without allocating particles or
 * materials in gameplay. Calls between updates merge into one strongest shower.
 * A shower is never cut off while it still burns: a cue right after the youngest
 * one (a cascade's waves) thickens it, a free or spent slot takes a new one, and
 * when every slot still burns the youngest is fed instead. `objects` exposes the
 * dormant meshes for the owner's compile/warmup lifecycle.
 */
export function createBloodMoonBursts({
    scene, shared, count, random = Math.random,
}) {
    const particleCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 240));
    const geometry = createGeometry(particleCount, random);
    const slots = Array.from({ length: SLOT_COUNT }, (_, i) => createSlot(scene, geometry, shared, i));
    const objects = slots.map((slot) => slot.object);
    const pendingOrigin = new THREE.Vector2();
    let pendingRadius = 0;
    let pendingStrength = 0;
    let pendingHeat = 0;
    let serial = 0;
    let disposed = false;

    /** What is left of a shower's light. */
    const energy = (slot) => (slot.age >= LIFETIME ? 0 : slot.target * Math.exp(-slot.age * EMBER_FALL));
    const trigger = (strength = 1, heat = 0) => {
        if (disposed || particleCount === 0 || !Number.isFinite(strength) || strength <= 0) return;
        const bounded = Math.min(MAX_STRENGTH, strength);
        if (bounded >= pendingStrength) {
            pendingStrength = bounded;
            pendingOrigin.copy(shared.center.value);
            pendingRadius = shared.radius.value;
        }
        if (Number.isFinite(heat)) pendingHeat = Math.max(pendingHeat, Math.min(1, Math.max(0, heat)));
    };
    const update = (dt = 0) => {
        if (disposed) return;
        if (pendingStrength > 0) {
            let youngest = null;
            let free = null;
            let weakest = null;
            for (const candidate of slots) {
                if (candidate.age >= LIFETIME) {
                    free ??= candidate;
                    continue;
                }
                if (!youngest || candidate.age < youngest.age) youngest = candidate;
                if (!weakest || energy(candidate) < energy(weakest)) weakest = candidate;
            }
            let slot = null;
            if (youngest && youngest.age < FEED_WINDOW) slot = null;
            else if (free) slot = free;
            else if (weakest && energy(weakest) < SPENT) slot = weakest;
            if (slot) {
                slot.age = 0;
                slot.serial = serial++;
                slot.target = pendingStrength;
                slot.strength.value = pendingStrength;
                slot.heat.value = pendingHeat;
                slot.origin.value.copy(pendingOrigin);
                slot.radius.value = pendingRadius;
                slot.phase.value = (slot.serial * 2.39996323) % TAU;
                slot.object.visible = true;
            } else if (youngest) {
                // Every shower still burns: the youngest thickens and runs hotter.
                youngest.target = Math.min(MAX_STRENGTH, youngest.target + pendingStrength * 0.55);
                youngest.heat.value = Math.max(youngest.heat.value, pendingHeat);
            }
            pendingStrength = 0;
            pendingHeat = 0;
        }
        const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
        const ease = 1 - Math.exp(-delta * 14);
        for (const slot of slots) {
            if (slot.age >= LIFETIME) continue;
            slot.age = Math.min(LIFETIME, slot.age + delta);
            slot.ageNode.value = slot.age;
            slot.strength.value += (slot.target - slot.strength.value) * ease;
            slot.object.visible = slot.age < LIFETIME;
        }
    };
    const reset = () => {
        pendingStrength = 0;
        pendingHeat = 0;
        serial = 0;
        for (const slot of slots) {
            slot.age = LIFETIME;
            slot.serial = -1;
            slot.ageNode.value = LIFETIME;
            slot.strength.value = 0;
            slot.target = 0;
            slot.heat.value = 0;
            slot.object.visible = false;
        }
    };
    return {
        objects,
        trigger,
        update,
        reset,
        seek(age, strength = 1) {
            reset();
            trigger(strength);
            update(Number.isFinite(age) ? Math.max(0, age) : LIFETIME);
        },
        getDiagnostics() {
            const activeSlots = slots.filter((slot) => slot.age < LIFETIME).length;
            return {
                activeSlots,
                activeParticles: activeSlots * particleCount,
                particlesPerSlot: particleCount,
                capacity: SLOT_COUNT,
                lifetime: LIFETIME,
                pendingStrength,
                slots: slots.map((slot) => ({
                    age: slot.age,
                    strength: slot.strength.value,
                    target: slot.target,
                    heat: slot.heat.value,
                    serial: slot.serial,
                    origin: { x: slot.origin.value.x, y: slot.origin.value.y },
                })),
            };
        },
        dispose() {
            if (disposed) return;
            reset();
            disposed = true;
            for (const object of objects) {
                scene.remove(object);
                object.material.dispose();
            }
            geometry.dispose();
        },
    };
}
