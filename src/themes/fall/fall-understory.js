/**
 * Fall — the forest floor's small things.
 *
 * Thousands of real leaves lie on the carpet (the same Blender leaf meshes that grow on
 * the trees), with dry grass, copper ferns, mossy stones and a few glowing mushrooms at
 * the roots of the old trees. Everything is instanced and lit by the shared light rig.
 */
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    attribute, cameraPosition, color, dot, float, instancedBufferAttribute, mix, normalize, normalWorld,
    positionGeometry, positionLocal, positionWorld, pow, saturate, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import {
    BIRCH, MAPLE, OAK, leafColour, ramp,
} from './fall-leaf-colour.js';
import { FALL_FEATURE_TREES, FALL_VIEWS } from './fall-composition.js';
import { createFallCapGlow, createFallMushrooms, layoutFallMushrooms } from './fall-mushrooms.js';
import { fallWorldTier } from './fall-airs.js';
import { FALL_SLICE_MS, fallSlice } from './fall-slices.js';
import { fallLeafLayer, fallPathDistance, fallTerrainHeight } from './fall-terrain.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
function triangle(arrays, a, b, c) {
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    [a, b, c].forEach((point) => {
        arrays.position.push(point.x, point.y, point.z);
        arrays.normal.push(normal.x, normal.y, normal.z);
    });
}

function toGeometry(arrays) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(arrays.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normal, 3));
    geometry.computeBoundingSphere();
    return geometry;
}

/**
 * A tuft of dry blades: thin ribbons in three segments that arch outward and taper to a point.
 */
function grassGeometry(rng) {
    const arrays = { position: [], normal: [] };
    const blades = 14;
    for (let blade = 0; blade < blades; blade += 1) {
        const angle = (blade / blades) * TAU + rng() * 0.6;
        const height = 0.26 + rng() ** 0.8 * 0.6;
        const width = 0.007 + rng() * 0.008;
        const arch = 0.24 + rng() * 0.62;
        const lean = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
        const across = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
        const root = lean.clone().multiplyScalar(0.06 * rng());
        const at = (t) => root.clone().addScaledVector(lean, height * arch * t * t).setY(height * (t - 0.12 * t * t));
        const rows = [0, 0.4, 0.75].map((t) => {
            const centre = at(t);
            const half = width * (1 - t * 0.7);
            return [centre.clone().addScaledVector(across, half), centre.clone().addScaledVector(across, -half)];
        });
        const tip = at(1);
        for (let row = 0; row < rows.length - 1; row += 1) {
            const [a, b] = rows[row];
            const [c, d] = rows[row + 1];
            triangle(arrays, a, b, c);
            triangle(arrays, b, d, c);
        }
        triangle(arrays, rows[2][0], rows[2][1], tip);
        // Alternating oat kernels on the longest panicles, in the same instanced tuft.
        if (height > 0.72 && blade % 2 === 0) {
            for (let k = 0; k < 6; k++) {
                const base = at(0.78 + k * 0.038);
                const seed = base.clone().addScaledVector(across, k % 2 ? 0.029 : -0.029)
                    .addScaledVector(lean, 0.059).addScaledVector(UP, 0.057);
                triangle(arrays, base, seed, base.clone().addScaledVector(UP, 0.027));
            }
        }
    }
    return toGeometry(arrays);
}

/** Arching fern fronds with paired pinnae. */
function fernGeometry() {
    const arrays = { position: [], normal: [] };
    for (let frond = 0; frond < 7; frond += 1) {
        const yaw = (frond / 7) * TAU + (frond % 2) * 0.3;
        const turn = (point) => point.applyAxisAngle(UP, yaw);
        for (let i = 1; i < 9; i += 1) {
            const t = i / 9;
            const spine = new THREE.Vector3(t * 0.95, Math.sin(t * Math.PI * 0.8) * 0.62, 0);
            const reach = Math.sin(t * Math.PI) * 0.26 + 0.03;
            [-1, 1].forEach((side) => {
                triangle(
                    arrays,
                    turn(spine.clone().add(new THREE.Vector3(-0.035, -0.02, 0))),
                    turn(spine.clone().add(new THREE.Vector3(0.11, 0.0, side * reach))),
                    turn(spine.clone().add(new THREE.Vector3(0.05, 0.03, side * reach * 0.5))),
                );
            });
        }
    }
    return toGeometry(arrays);
}

function rockGeometry() {
    // The polyhedron family is not indexed: weld it first, or every face shades flat.
    const source = new THREE.IcosahedronGeometry(1, 3);
    source.deleteAttribute('normal');
    source.deleteAttribute('uv');
    const geometry = mergeVertices(source, 1e-5);
    source.dispose();
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
        const x = positions.getX(i);
        const y = positions.getY(i);
        const z = positions.getZ(i);
        const lump = 1 + Math.sin(x * 4.1 + y * 2.7) * 0.12 + Math.sin(z * 5.3 - x * 3.1) * 0.09
            + Math.sin(y * 7.9 + z * 3.3) * 0.05 + Math.sin(x * 11.3 - z * 9.1 + y * 5.7) * 0.025;
        // A flatter base under a rounder, weathered top.
        const squash = y < 0 ? 0.5 : 0.66;
        positions.setXYZ(i, x * lump, y * lump * squash, z * lump);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
}

export class FallUnderstory {
    constructor({
        light, foliage, tier, rng = Math.random, quality = 'High', trees = null,
    }) {
        this.light = light;
        this.foliage = foliage;
        this.tier = tier;
        this.rng = rng;
        // What this pass's own things scale by (fall-airs.js), and the great trees' bark for the brackets.
        this.worldTier = fallWorldTier(quality);
        this.trees = trees;
        this.group = new THREE.Group();
        this.group.name = 'FallUnderstory';
        this.owned = [];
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
     * The understory as steps for the world's breathing build, a time slice a step: the litter, the
     * dry grass and ferns, the stones, the caps (one 10-18 ms step of a first visit before).
     */
    * buildSteps() {
        const clock = stepClock(FALL_SLICE_MS);
        yield* this.litterSteps(clock);
        yield* this.plantsSteps(clock);
        yield* this.stonesSteps(clock);
        yield* fallSlice(clock, 'understory');
        this.buildMushrooms();
    }

    /** Ground shading shared by everything that lies or grows on the floor. */
    shade(surface, normal, { translucent = 0 } = {}) {
        const { light } = this;
        // (Rain darkens whatever lies or grows on the floor: FallLight.uWet.)
        const albedo = surface.mul(float(1).sub(light.uWet.mul(0.24)));
        const world = positionWorld;
        const view = normalize(cameraPosition.sub(world));
        const sun = light.sunlight();
        const facing = saturate(dot(normal, light.uSunDir)).mul(2.4).add(0.06);
        const through = pow(saturate(dot(view, light.uSunDir).negate()), 3).mul(translucent);
        const lit = albedo.mul(light.uSunColor).mul(facing.add(through)).mul(sun)
            .add(albedo.mul(light.ambient(normal)).mul(1.15));
        return light.haze(light.events.onFloor(lit, { world }), { world });
    }

    scatter(count, options, place) {
        return drainSteps(this.scatterSteps(count, options, place, stepClock(FALL_SLICE_MS)));
    }

    /** scatter(), a time slice a step. */
    * scatterSteps(count, {
        near = 14, far = -70, spread = 34, pathClear = 0, bias = 1.8,
    }, place, clock) {
        const { rng } = this;
        let placed = 0;
        for (let attempt = 0; placed < count && attempt < count * 6; attempt += 1) {
            if ((attempt & 63) === 0) yield* fallSlice(clock, 'understory');
            const z = near - (rng() ** bias) * (near - far);
            const x = (rng() * 2 - 1) * (spread + Math.max(0, -z) * 0.5);
            if (fallPathDistance(x, z) >= pathClear) {
                place(placed, x, fallTerrainHeight(x, z), z);
                placed += 1;
            }
        }
        return placed;
    }

    buildLitter() {
        drainSteps(this.litterSteps(stepClock(FALL_SLICE_MS)));
    }

    /** The fallen leaves, a kind at a time, a time slice a step. */
    * litterSteps(clock) {
        const { light, rng } = this;
        const kinds = [
            {
                mesh: 'leaf_maple', share: 0.3, range: [15, 1], size: [0.2, 0.36],
            },
            {
                mesh: 'leaf_maple_far', share: 0.42, range: [3, -62], size: [0.24, 0.44],
            },
            {
                mesh: 'leaf_oak', share: 0.14, range: [14, -40], size: [0.18, 0.3],
            },
            {
                mesh: 'leaf_birch', share: 0.14, range: [14, -40], size: [0.12, 0.2],
            },
        ];
        const dummy = new THREE.Object3D();
        for (const kind of kinds) {
            yield* fallSlice(clock, 'litter');
            const geometry = this.foliage.meshes[kind.mesh];
            const count = Math.max(1, Math.round(this.tier.litter * kind.share));
            if (geometry) {
                const data = new Float32Array(count * 4); // tone, species, phase, lift
                const look = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
                const paint = attribute('color', 'vec4');
                const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
                material.name = `FallLitter ${kind.mesh}`;
                const stir = light.uWind.add(light.uGust.mul(1.4));
                const lift = sin(light.uTime.mul(look.z.mul(2).add(2.4)).add(look.z.mul(41)))
                    .mul(paint.r).mul(look.w).mul(stir.mul(0.06).add(0.004));
                material.positionNode = positionLocal.add(vec3(0, lift, 0)).add(light.events.hop(positionLocal, look.w));
                const tone = saturate(look.x.add(paint.r.sub(0.5).mul(0.12)));
                const leaf = mix(
                    mix(ramp(MAPLE, tone), ramp(OAK, tone), saturate(look.y)),
                    ramp(BIRCH, tone),
                    saturate(look.y.sub(1)),
                );
                // Fallen leaves dull and darken; a few stay bright where they landed last.
                const dyed = kind.mesh === 'leaf_maple_far' ? leaf : leafColour(leaf, look.z);
                const albedo = dyed.mul(look.w.mul(0.54).add(0.39)).mul(paint.b);
                material.colorNode = this.shade(albedo, normalize(normalWorld.add(vec3(0, 0.6, 0))), { translucent: 0.2 });
                const mesh = new THREE.InstancedMesh(geometry, material, count);
                mesh.name = `FallLitter ${kind.mesh}`;
                const species = {
                    leaf_maple: 0, leaf_maple_far: 0, leaf_oak: 1, leaf_birch: 2,
                }[kind.mesh];
                const options = { near: kind.range[0], far: kind.range[1], spread: kind.mesh === 'leaf_maple' ? 16 : 30 };
                mesh.count = yield* this.scatterSteps(count, options, (index, x, y, z) => {
                    dummy.position.set(x, y + 0.03 + rng() * 0.035, z);
                    dummy.rotation.set(-Math.PI / 2 + (rng() - 0.5) * 0.5, 0, rng() * TAU, 'YXZ');
                    dummy.rotation.y = rng() * TAU;
                    dummy.scale.setScalar(kind.size[0] + rng() * (kind.size[1] - kind.size[0]));
                    dummy.updateMatrix();
                    mesh.setMatrixAt(index, dummy.matrix);
                    data.set([rng(), species, rng(), 0.35 + rng() * 0.65], index * 4);
                }, clock);
                mesh.instanceMatrix.needsUpdate = true;
                mesh.frustumCulled = false;
                mesh.matrixAutoUpdate = false;
                this.group.add(mesh);
            }
        }
    }

    buildPlants() {
        drainSteps(this.plantsSteps(stepClock(FALL_SLICE_MS)));
    }

    /** The dry grass and the copper ferns, a time slice a step. */
    * plantsSteps(clock) {
        const { light, rng } = this;
        const dummy = new THREE.Object3D();
        const fractHash = (position) => sin(position.x.mul(1.71).add(position.z.mul(2.37))).mul(0.5).add(0.5);
        const plantMaterial = (name, base, tip, { tints = null } = {}) => {
            const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }));
            material.name = name;
            const height = saturate(positionGeometry.y.div(0.9));
            const phase = fractHash(positionLocal);
            const force = light.uWind.add(light.uGust.mul(1.3));
            const sway = sin(light.uTime.mul(1.3).add(phase.mul(TAU))).mul(height.mul(height)).mul(force).mul(0.16);
            material.positionNode = positionLocal.add(vec3(light.uWindDir.x.mul(sway), 0, light.uWindDir.z.mul(sway)))
                .add(light.events.bow(positionLocal, height));
            let tipColour = color(tip);
            if (tints) {
                // Each tuft dried at its own pace: straw, rust, or still a little green. The
                // tuft's own place (world position less the blade's offset) picks which.
                const root = positionWorld.sub(positionGeometry);
                const kind = fractHash(root.mul(vec3(3.1, 0, 2.3)));
                tipColour = mix(
                    mix(color(tints[0]), color(tip), smoothstep(0.15, 0.35, kind)),
                    color(tints[1]),
                    smoothstep(0.72, 0.9, kind),
                );
            }
            // Roots sit dark in the litter; the sun comes through the thin tips.
            const albedo = mix(color(base).mul(0.55), tipColour, height.pow(0.7));
            material.colorNode = this.shade(albedo, vec3(0, 1, 0), { translucent: height.mul(1.13).add(0.23) });
            return material;
        };
        const grass = grassGeometry(rng);
        const grassMaterial = plantMaterial('FallDryGrass', 0x442314, 0xe6b659, { tints: [0x98944c, 0xbd5724] });
        yield* this.tuftsSteps(clock, dummy, 'FallDryGrass', grass, grassMaterial, this.tier.grass, {
            near: 15, far: -64, spread: 30, pathClear: 2.6,
        }, [0.55, 1.2]);
        const ferns = fernGeometry();
        const fernMaterial = plantMaterial('FallCopperFerns', 0x3c2a10, 0xb4701c);
        yield* this.tuftsSteps(clock, dummy, 'FallCopperFerns', ferns, fernMaterial, this.tier.ferns, {
            near: 13, far: -44, spread: 26, pathClear: 3.4, bias: 1.3,
        }, [0.55, 1.05]);
    }

    /** One kind of plant scattered over the floor, a time slice a step. */
    * tuftsSteps(clock, dummy, name, geometry, material, count, options, scale) {
        const { rng } = this;
        const mesh = new THREE.InstancedMesh(this.own(geometry), material, Math.max(1, count));
        mesh.name = name;
        mesh.count = yield* this.scatterSteps(count, options, (index, x, y, z) => {
            dummy.position.set(x, y - 0.02, z);
            dummy.rotation.set(0, rng() * TAU, 0);
            dummy.scale.setScalar(scale[0] + rng() * (scale[1] - scale[0]));
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
        }, clock);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
    }

    buildStones() {
        drainSteps(this.stonesSteps(stepClock(FALL_SLICE_MS)));
    }

    /** The mossy stones, a time slice a step. */
    * stonesSteps(clock) {
        const { light, rng } = this;
        const material = this.own(new THREE.MeshBasicNodeMaterial({ fog: false }));
        material.name = 'FallMossyStones';
        const world = positionWorld;
        const normal = normalize(normalWorld);
        const grain = light.noise(world.xz.mul(0.9).add(world.y));
        const speck = light.noise(world.xz.mul(4.3).add(world.y.mul(2.1)));
        // Weathered granite flecked with pale lichen; moss and a few fallen leaves on top.
        const stone = mix(color(0x2a2724), color(0x6e6a62), grain.r.mul(0.7).add(speck.b.mul(0.3)));
        const lichen = smoothstep(0.66, 0.74, speck.a).mul(0.7);
        const rock = mix(stone, color(0x9aa086), lichen);
        const moss = mix(color(0x1a280a), color(0x5a6a1c), grain.g.mul(0.6).add(speck.g.mul(0.4)));
        const cover = smoothstep(0.45, 0.85, normal.y.add(grain.b.mul(0.5)).sub(0.2));
        const fallen = fallLeafLayer(world.xz.mul(5.6).add(vec2(4096.5, 4096.25)), 47);
        const litterTint = mix(
            mix(color(0x7a1c0c), color(0xc07a14), smoothstep(0.3, 0.6, fallen.y)),
            color(0x5a3a1a),
            smoothstep(0.75, 0.9, fallen.y),
        ).mul(float(1).sub(fallen.w.mul(0.3)));
        // Only some cells hold a leaf, and only where the top is flat enough to keep one.
        const onTop = fallen.x.mul(smoothstep(0.62, 0.66, fallen.z.add(0.5))).mul(smoothstep(0.72, 0.92, normal.y));
        // Darker where the stone meets the ground and the litter is banked against it.
        const foot = smoothstep(-0.55, 0.15, positionGeometry.y).mul(0.6).add(0.4);
        const albedo = mix(mix(rock, moss, cover), litterTint, onTop).mul(foot);
        material.colorNode = this.shade(albedo, normal);
        const mesh = new THREE.InstancedMesh(this.own(rockGeometry()), material, Math.max(1, this.tier.rocks));
        mesh.name = 'FallMossyStones';
        const dummy = new THREE.Object3D();
        mesh.count = yield* this.scatterSteps(this.tier.rocks, {
            near: 12, far: -56, spread: 28, pathClear: 3, bias: 1.2,
        }, (index, x, y, z) => {
            const size = 0.22 + rng() ** 2 * 0.9;
            dummy.position.set(x, y - size * 0.22, z);
            dummy.rotation.set(rng() * 0.3, rng() * TAU, rng() * 0.3);
            dummy.scale.set(size * (0.9 + rng() * 0.5), size, size * (0.9 + rng() * 0.5));
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
        }, clock);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = false;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
    }

    /**
     * The mushrooms (fall-mushrooms.js): fly agarics, troops of lantern bonnets, honey tufts at the
     * root flares and brackets on the two great trunks, all one draw; and the pools of light the
     * lantern caps lay on the floor at dusk and at night. (The pale discs they replace drew seven
     * numbers a cap from the grove's generator: the same are drawn and let go, so everything built
     * after them stands where it stood.)
     */
    buildMushrooms() {
        const { light, rng } = this;
        const before = Math.max(4, Math.round(this.tier.wisps * 0.8));
        for (let i = 0; i < before * 7; i += 1) rng();
        const hosts = FALL_FEATURE_TREES.slice(0, 2);
        const layout = layoutFallMushrooms({
            count: this.worldTier.caps,
            hosts,
            trees: this.trees,
            groundHeight: fallTerrainHeight,
            pathDistance: fallPathDistance,
            eye: FALL_VIEWS.landscape.position,
        });
        this.capLayout = layout;
        const caps = createFallMushrooms({
            light, layout, shade: (albedo, normal, options) => this.shade(albedo, normal, options),
        });
        this.own(caps.geometry);
        this.own(caps.material);
        this.group.add(caps.mesh);
        const glow = createFallCapGlow({ light, pools: layout.pools, groundHeight: fallTerrainHeight });
        this.own(glow.geometry);
        this.own(glow.material);
        this.capGlow = glow.mesh;
        this.group.add(glow.mesh);
    }

    /** The pools of lantern light are drawn only while the small lights are out. */
    update() {
        if (this.capGlow) this.capGlow.visible = this.light.uGlim.value > 0.02;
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
