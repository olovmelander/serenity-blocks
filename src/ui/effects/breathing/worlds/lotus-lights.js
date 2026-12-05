/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Heart Glow's floating lights: fireflies hovering low over the pond, each with its image in the
 * water under it.
 *
 * The stage's motes cannot be mirrored (they live in the lens's own space), so these are placed on
 * the painted pond instead (lotus-pond.js): each light has a place on the water and a height above
 * it, is drawn where the pond's perspective puts it, and takes that depth's parallax, so the lights
 * slide over the water as the camera breathes. Far lights are small and clear, near ones large and
 * soft. The image is the same light mirrored about its own foot on the water, drawn out downward,
 * broken by the swell and hidden under the lily pads.
 *
 * They breathe: every light lifts a little and glows fuller as the lungs fill, and each swells and
 * fades on its own slow beat (tens of seconds), never a blink.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, exp, float, mix, sin, uv, vec2, vec3,
} from 'three/tsl';
import { fadeOut, softStep, unlayer } from '../stage/breath-tsl.js';
import {
    WATERLINE, lookDownNode, pondPlane, screenPoint,
} from './lotus-pond.js';

/** The camera's distance from the hero plane (breath-world-host.js). */
const CAMERA_DISTANCE = 6;

/**
 * Where the lights hover: spread over the screen's width at every depth, thinner near the lens,
 * and never inside the flower's own column of air.
 */
function placeLights(count, random) {
    const place = new Float32Array(count * 4);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        let across = 0;
        let depth = 1;
        for (let attempt = 0; attempt < 12; attempt++) {
            // More of them far out, where the pond is wide; a few close to the lens.
            depth = 0.42 + 4.6 * random() ** 1.7;
            across = (random() * 2 - 1) * 1.7;
            const nearFlower = Math.abs(across) < 0.62 && depth > 0.55 && depth < 1.7;
            if (!nearFlower) break;
        }
        const height = (0.06 + 0.4 * random() ** 1.5) * Math.min(1.4, 0.6 + depth * 0.4);
        place.set([across * depth, depth, height, 0.7 + 0.6 * random()], i * 4);
        seeds.set([random(), random(), random(), random()], i * 4);
    }
    return { place, seeds };
}

/**
 * @param {object} u breath uniforms
 * @param {object} options
 * @param {number} options.count lights at full quality
 * @param {number[]} options.colorA linear RGB @param {number[]} options.colorB linear RGB
 * @param {number} [options.gain] brightness @param {number} [options.size] a light's size at the flower's depth
 * @param {Function} options.padField the pond's lily pads (they hide the images)
 * @param {any} [options.amount] a node that scales the lights' brightness (the world's airs)
 * @param {number} [options.scale] the tier's share of the count
 * @param {() => number} options.random
 */
export function createPondLights(u, {
    count: fullCount, colorA, colorB, gain = 1, size = 0.066, padField, amount = float(1), scale = 1, random,
}) {
    const count = Math.max(1, Math.round(fullCount * scale));
    const { place, seeds } = placeLights(count, random);

    const build = (mirror) => {
        const material = new THREE.SpriteNodeMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        });
        const at = attribute('aPlace', 'vec4');
        const seed = attribute('aSeed', 'vec4');
        const t = u.time;
        // Each keeps to its own patch of air, looping lazily through it.
        const depth = at.y.mul(sin(t.mul(seed.z.mul(0.05).add(0.05)).add(seed.x.mul(30))).mul(0.05).add(1)).toVar();
        const x = at.x.add(sin(t.mul(seed.x.mul(0.09).add(0.09)).add(seed.y.mul(40))).mul(0.17))
            .add(sin(t.mul(0.043).add(seed.z.mul(20))).mul(0.11));
        const lift = at.z.mul(sin(t.mul(seed.w.mul(0.13).add(0.15)).add(seed.x.mul(17))).mul(0.22).add(1))
            .add(u.breathSoft.mul(0.07));
        const slope = lookDownNode(u);
        const foot = vec2(x.div(depth), slope.add(WATERLINE).sub(slope.div(depth)));
        const rise = lift.div(depth);
        const q = foot.add(vec2(0, mirror ? rise.negate() : rise));
        // The pond's own parallax at this depth, then onto the hero plane the camera looks at.
        const onScreen = unlayer(q, u, float(1).div(depth).min(2.5));
        const flat = onScreen.div(u.zoom).add(u.pan);
        // Behind the flower or in front of it: pushed along the view ray so the petals hide what is
        // behind them, with the position and size kept as the eye sees them.
        const z = float(1).sub(depth).mul(1.2).clamp(-2.4, 0.9)
            .toVar();
        const lensZ = float(CAMERA_DISTANCE).div(u.zoom);
        const lens = vec2(u.pan.x, u.pan.y.sub(u.focus.div(u.zoom)));
        const shrink = lensZ.sub(z).div(lensZ).toVar();
        material.positionNode = vec3(lens.add(flat.sub(lens).mul(shrink)), z);
        const across = at.w.mul(size).div(depth).max(u.px.mul(4.5)).mul(shrink)
            .toVar();
        // The image is drawn out downward by the swell.
        material.scaleNode = mirror ? vec2(across.mul(1.15), across.mul(2.6)) : across;

        // (Inside a Fn: the pads are walked in a shader loop, which needs a function to live in.)
        material.colorNode = Fn(() => {
            const r = uv().sub(0.5).length().mul(2)
                .toVar();
            const r2 = r.mul(r).toVar();
            // Close to the lens a light is out of focus: a broad soft glow instead of a point in a halo.
            const near = fadeOut(0.55, 1.3, at.y);
            const sharp = exp(r2.mul(-26)).add(exp(r2.mul(-5.5)).mul(0.2));
            const soft = exp(r2.mul(-5)).mul(0.42);
            const glow = mix(sharp, soft, near).mul(fadeOut(0.7, 1.0, r));
            // Its own slow beat, and the breath under all of them.
            const beat = sin(t.mul(seed.z.mul(0.3).add(0.24)).add(seed.x.mul(50))).mul(0.3).add(0.7);
            const tone = mix(vec3(...colorA), vec3(...colorB), seed.y);
            const light = tone.mul(glow).mul(beat).mul(u.breathSoft.mul(0.5).add(0.7)).mul(mix(1, 0.55, u.calm))
                .mul(amount)
                .mul(gain)
                .toVar();
            if (mirror) {
                // Only on the water, never under a pad, in slow horizontal dashes.
                const p = screenPoint(u).toVar();
                const pond = pondPlane(p, u);
                const water = softStep(0, pond.below, u);
                const dashes = sin(p.y.mul(150).add(sin(p.x.mul(9).add(t.mul(0.3))).mul(1.6)).add(t.mul(0.7)))
                    .mul(0.3).add(0.7);
                light.mulAssign(water.mul(dashes).mul(0.5));
                light.mulAssign(float(1).sub(padField(pond.plane, pond.planePx, false).cover));
            }
            return light;
        })();
        material.opacityNode = float(1);
        const sprite = new THREE.Sprite(material);
        // Every Sprite shares one geometry, and the host disposes a world's geometries when it leaves.
        sprite.geometry = sprite.geometry.clone();
        sprite.geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 4));
        sprite.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
        sprite.count = count;
        sprite.frustumCulled = false;
        sprite.renderOrder = mirror ? 8 : 15;
        return sprite;
    };

    return { objects: [build(true), build(false)] };
}
