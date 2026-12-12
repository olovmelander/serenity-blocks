/**
 * Forest — the floor of the old wood.
 *
 * The land is one analytic height function: a plateau of old trees, cut by a ride that runs
 * from the eye toward the moon, dips where the mist gathers and then falls away into a
 * valley; and a knoll on the right where a tree once fell. The same function places every
 * tree, fern and stone. The floor is moss, needle litter and granite; moonlight lies
 * on it in patches cut by the shadow map, dew sparkles where it does, and the forest's own
 * light (see ForestLight.glow) runs across it. As a combo wakes the forest, threads of
 * foxfire light up through the moss.
 */
import * as THREE from 'three/webgpu';
import {
    abs, cameraPosition, color, dot, length, mix, normalWorld, normalize, positionWorld, pow, reflect, saturate, sin,
    smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { forestRide } from './forest-plan.js';
import { FOREST_SLICE_MS, forestSlice, forestVertexNormalsSteps } from './forest-slices.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

export const FOREST_BOUNDS = Object.freeze({
    minX: -260, maxX: 260, minZ: -380, maxZ: 40,
});
/** Where the foxfire threads spread from: the foot of the board, out in the glade. */
export const FOREST_HEARTH = Object.freeze({ x: 0, z: -4 });

/** The mossy knoll on the right where an old spruce fell. */
export const FOREST_KNOLL = Object.freeze({ x: 12.5, z: -13 });

const { smoothstep: ramp } = THREE.MathUtils;

/**
 * 0 on the ride's floor, 1 up on the plateau where the old trees stand. The opening widens
 * with distance, so beyond the glade it becomes the whole valley.
 */
export function forestPlateau(x, z) {
    const { s, d } = forestRide(x, z);
    const along = Math.max(0, s);
    return ramp(Math.abs(d), 8 + along * 0.05, 28 + along * 0.32);
}

/** Height of the ground. */
export function forestGroundHeight(x, z) {
    const { s, d } = forestRide(x, z);
    const roll = 0.28 * Math.sin(x * 0.071 + z * 0.043 + 0.6) + 0.19 * Math.sin(x * 0.13 - z * 0.097 + 2.1)
        + 0.07 * Math.sin(x * 0.41 + z * 0.33);
    // The ride dips a little where the mist gathers, then falls away into the valley.
    const hollow = -0.55 * Math.exp(-((((s - 27) / 17) ** 2) + ((d / 9) ** 2)));
    const knoll = 1.05 * Math.exp(-((((x - FOREST_KNOLL.x) / 6.5) ** 2) + (((z - FOREST_KNOLL.z) / 7.5) ** 2)));
    const plateau = forestPlateau(x, z);
    const rise = Math.min(9, 0.045 * Math.max(0, s - 36));
    const valley = 16 * ramp(s, 66, 210);
    return roll + hollow + knoll + plateau * rise - (1 - plateau) * valley;
}

/** Grid lines that are close together around the camera and widen with distance. */
function gridLines(min, max, denseMin, denseMax, denseStep, growth) {
    const lines = [];
    for (let value = denseMin; value <= denseMax + 1e-6; value += denseStep) lines.push(value);
    let step = denseStep;
    for (let value = denseMax; value < max;) {
        step *= growth;
        value = Math.min(max, value + step);
        lines.push(value);
    }
    step = denseStep;
    for (let value = denseMin; value > min;) {
        step *= growth;
        value = Math.max(min, value - step);
        lines.unshift(value);
    }
    return lines;
}

export class ForestTerrain {
    constructor({ light, tier }) {
        this.light = light;
        this.tier = tier;
        this.group = new THREE.Group();
        this.group.name = 'ForestFloor';
        this.owned = [];
        // How far the foxfire has spread from the hearth, in metres.
        this.uThreads = uniform(0);
    }

    height(x, z) {
        return forestGroundHeight(x, z);
    }

    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The floor as steps for the world's breathing build, a time slice a step: its heights, its
     * triangles, its normals, its material (one 13-22 ms piece of a first visit's build before).
     */
    * buildSteps() {
        const clock = stepClock(FOREST_SLICE_MS);
        const {
            minX, maxX, minZ, maxZ,
        } = FOREST_BOUNDS;
        const xs = gridLines(minX, maxX, -32, 32, 0.5, 1.1);
        const zs = gridLines(minZ, maxZ, -42, 20, 0.5, 1.1);
        const positions = new Float32Array(xs.length * zs.length * 3);
        for (let row = 0; row < zs.length; row += 1) {
            yield* forestSlice(clock, 'floor');
            for (let column = 0; column < xs.length; column += 1) {
                positions.set(
                    [xs[column], forestGroundHeight(xs[column], zs[row]), zs[row]],
                    (row * xs.length + column) * 3,
                );
            }
        }
        const indices = [];
        for (let row = 0; row < zs.length - 1; row += 1) {
            yield* forestSlice(clock, 'floor');
            for (let column = 0; column < xs.length - 1; column += 1) {
                const a = row * xs.length + column;
                const b = a + 1;
                const c = a + xs.length;
                indices.push(a, c, b, b, c, c + 1);
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setIndex(indices);
        // computeVertexNormals(), summed a slice at a time.
        const normals = yield* forestVertexNormalsSteps(positions, geometry.index.array, clock);
        const normal = new THREE.BufferAttribute(normals, 3);
        geometry.setAttribute('normal', normal);
        // (As computeVertexNormals leaves it.)
        normal.needsUpdate = true;
        geometry.computeBoundingSphere();
        yield* forestSlice(clock, 'floor');
        const material = this.createMaterial();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'ForestGround';
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        this.group.add(mesh);
        this.owned.push(geometry, material);
        this.mesh = mesh;
    }

    createMaterial() {
        const { light } = this;
        const material = new THREE.MeshBasicNodeMaterial({ fog: false });
        material.name = 'ForestGroundMaterial';
        const world = positionWorld;
        const coarse = light.noise(world.xz.mul(0.023));
        const fine = light.noise(world.xz.mul(0.29));
        const fleck = light.noise(world.xz.mul(1.9).add(fine.rg.mul(0.5)));
        // Forest floor: deep feather moss, drifts of needle litter, grey granite showing through.
        const moss = mix(color(0x071410), color(0x225333), fine.g.mul(0.6).add(coarse.b.mul(0.4)));
        const litter = mix(color(0x0a1013), color(0x333424), fleck.r);
        const floor = mix(moss, litter, smoothstep(0.5, 0.76, fleck.g.mul(0.5).add(coarse.r.mul(0.5))));
        const granite = mix(color(0x26282c), color(0x5b6068), fine.a).mul(fleck.b.mul(0.4).add(0.75));
        const smooth = normalize(normalWorld);
        const bare = smoothstep(0.62, 0.8, coarse.g.mul(0.6).add(fine.b.mul(0.3)).add(smooth.y.oneMinus().mul(1.6)));
        const hummock = light.noise(world.xz.mul(0.63).add(fine.rg.mul(0.33)));
        const speckle = smoothstep(0.18, 0.81, hummock.a.mul(0.51).add(fleck.g.mul(0.49)));
        const albedo = mix(floor, granite, bare).mul(speckle.mul(1.12).add(0.37));

        const normal = normalize(smooth.add(vec3(fine.r.sub(0.5), 0, fine.g.sub(0.5)).mul(0.6)));
        const view = normalize(cameraPosition.sub(world));
        const moon = light.moonlight();
        const facing = saturate(dot(normal, light.uMoonDir)).mul(1.7).add(0.03);
        // Dew: a soft sheen toward the moon, and single drops that flash as the eye moves.
        const mirror = saturate(dot(reflect(view.negate(), normal), light.uMoonDir));
        const sheen = pow(mirror, 14).mul(fleck.a.mul(0.6).add(0.25));
        const drops = light.noise(world.xz.mul(7.3));
        const wink = sin(light.uTime.mul(drops.g.mul(2.4).add(0.8)).add(drops.r.mul(40))).mul(0.5).add(0.5);
        const sparkle = smoothstep(0.83, 0.93, drops.b).mul(wink.pow2()).mul(pow(mirror, 2).mul(0.9).add(0.1))
            .mul(bare.oneMinus());
        const glow = light.glow(world);
        const cool = light.night(albedo);
        let lit = cool.mul(light.moonColour()).mul(facing).mul(moon)
            .add(light.moonColour().mul(sheen.mul(0.03).add(sparkle.mul(0.45))).mul(moon))
            .add(cool.mul(light.ambient(normal)).mul(1.15))
            // Moss is dark, but damp: it throws back more of a light held close to it.
            .add(albedo.mul(1.34).add(0.003).mul(glow).mul(speckle.mul(0.88).add(0.39)));
        if (this.tier.pulses > 0) {
            // Foxfire: threads of cold light branching through the moss, spreading from the
            // foot of the board as the forest wakes and pulsing slowly outward.
            const away = length(world.xz.sub(vec2(FOREST_HEARTH.x, FOREST_HEARTH.z)));
            const strand = abs(light.noise(world.xz.mul(0.085).add(fine.rg.mul(0.05))).g.sub(0.5));
            const twig = abs(light.noise(world.xz.mul(0.31).add(coarse.rg.mul(0.2))).b.sub(0.5));
            const thread = smoothstep(0.0, 0.017, strand).oneMinus().mul(0.9)
                .add(smoothstep(0.0, 0.014, twig).oneMinus().mul(0.5)
                    .mul(smoothstep(0.02, 0.16, strand).oneMinus()));
            const reached = smoothstep(this.uThreads.sub(7), this.uThreads, away).oneMinus()
                .mul(smoothstep(0.0, 0.5, this.uThreads));
            const travel = sin(away.mul(0.9).sub(light.uTime.mul(2.2))).mul(0.5).add(0.5);
            // (A combo wakes it slowly; three lines light it at once, and far brighter, for a moment.)
            const foxfire = vec3(0.1, 1.0, 0.62).mul(thread).mul(reached).mul(travel.mul(0.7).add(0.3))
                .mul(light.awake().mul(0.9).add(0.1).add(light.uFoxfire.mul(2.2)))
                .mul(bare.oneMinus());
            lit = lit.add(foxfire.mul(0.34));
        }
        // fragmentNode, not colorNode: the ground casts into the shadow map it reads.
        material.fragmentNode = vec4(light.haze(lit, { world, glow }), 1);
        return material;
    }

    /**
     * How far the foxfire threads have spread through the moss: `frame.wake` 0..1 (a combo's), or
     * the air's `life` on a night the wood burns by itself, whichever reaches further.
     */
    update(frame = {}, air = null) {
        const wake = Number.isFinite(frame.wake) ? THREE.MathUtils.clamp(frame.wake, 0, 1) : 0;
        const life = Number.isFinite(air?.life) ? THREE.MathUtils.clamp((air.life - 0.35) / 0.65, 0, 1) : 0;
        // (Three lines light it for a moment too: the foxfire runs out as far as a clouded night's.)
        const lit = Number.isFinite(frame.foxfire) ? THREE.MathUtils.clamp(frame.foxfire, 0, 1) : 0;
        const spread = Math.max(wake, life * 0.8, lit * 0.8);
        this.uThreads.value = spread <= 0 ? 0 : 6 + spread * 46;
    }

    dispose() {
        this.owned.forEach((resource) => resource.dispose());
        this.owned.length = 0;
        this.group.removeFromParent();
        this.group.clear();
    }
}
