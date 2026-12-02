/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Heart Glow's breathing guide: an orb of light that circles the lotus once with every breath.
 *
 * Its path is a ring standing on the water around the flower, leaning back a little. The orb
 * touches the water in front of the lotus when the lungs are empty, climbs the left side as they
 * fill, stands over the open flower when they are full and comes down the right side as they
 * empty: its height above the water IS the lung fill, the side it is on says in or out, and a tail
 * of light fades along the path behind it, so one glance tells where the breath is and which way it
 * is going. The whole ring shows as a faint thread, so the way ahead is promised.
 *
 * The orb belongs to the pond: its light falls on the petals it passes (lotus-flower.js), it lies
 * mirrored in the water with a pool of light at its foot, and each time it touches the water a
 * ring runs out from the touch (lotus.js paints those from the uniforms kept here).
 *
 * Nothing here runs on the scene clock: the orb follows the breath alone, so it keeps moving under
 * reduced motion and stands still through a hold.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, exp, float, fract, mix, smoothstep, uniform, uv, vec3,
} from 'three/tsl';
import { fadeOut } from '../stage/breath-tsl.js';
import { lookDown, pondPoint } from './lotus-pond.js';

const TAU = Math.PI * 2;
/** The camera's distance from the hero plane (breath-world-host.js). */
const CAMERA_DISTANCE = 6;
/**
 * The ring, in the pond's own frame at the flower's foot (x to the right, y up off the water, z
 * along the water toward the viewer): half width, how high the orb climbs (half), how far off the
 * water it stays at the bottom, how far in front of the flower the ring's middle stands, and how
 * far its foot leans toward the viewer.
 */
export const GUIDE_RING = Object.freeze({
    reach: 0.76, rise: 0.43, skim: 0.035, forward: 0.16, lean: 0.24,
});
/** Segments along the thread. */
const THREAD_STEPS = 192;
/** The thread's width (the ribbon carries a soft line and its glow). */
const THREAD_WIDTH = 0.17;
/** The furthest a ring from the orb's touch runs out on the water (plane units). */
const TOUCH_REACH = 1.55;
/** The fastest the orb turns to catch up with a breath restarted under it (radians a second). */
const CATCH_UP = 2.4;

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * Where on its ring the orb is for a breath, as an angle: 0 on the water (lungs empty), π over the
 * flower (lungs full); filling on the way up the left side, emptying on the way down the right.
 * @param {number} breath lung fill 0..1 @param {number} phase 0 in, 1 held full, 2 out, 3 resting empty
 */
export function guideAngle(breath, phase) {
    const climb = Math.acos(1 - 2 * clamp01(breath));
    return phase < 1.5 ? climb : TAU - climb;
}

/**
 * The ring's point at `angle`, in the pond's frame. Its height off the water is the lung fill.
 * @param {number} angle @param {THREE.Vector3} out @param {number} [reach]
 * @param {number} [tall] how much taller the ring stands (a tall screen looks further down onto it)
 */
export function guidePoint(angle, out, reach = GUIDE_RING.reach, tall = 1) {
    const c = Math.cos(angle);
    return out.set(
        -reach * Math.sin(angle),
        (GUIDE_RING.skim + GUIDE_RING.rise * (1 - c)) * tall,
        GUIDE_RING.forward + GUIDE_RING.lean * c,
    );
}

/** The thread: a ribbon along the ring, lying in the ring's own plane (it faces the viewer). */
function threadGeometry() {
    const positions = new Float32Array((THREAD_STEPS + 1) * 6);
    const uvs = new Float32Array((THREAD_STEPS + 1) * 4);
    const indices = [];
    const centre = new THREE.Vector3(0, GUIDE_RING.skim + GUIDE_RING.rise, GUIDE_RING.forward);
    const at = new THREE.Vector3();
    const out = new THREE.Vector3();
    for (let i = 0; i <= THREAD_STEPS; i++) {
        const turn = i / THREAD_STEPS;
        guidePoint(turn * TAU, at);
        out.copy(at).sub(centre).normalize().multiplyScalar(THREAD_WIDTH * 0.5);
        positions.set([at.x - out.x, at.y - out.y, at.z - out.z, at.x + out.x, at.y + out.y, at.z + out.z], i * 6);
        uvs.set([0, turn, 1, turn], i * 4);
        if (i < THREAD_STEPS) {
            const a = i * 2;
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
}

/**
 * The thread's light: a faint line all the way round, and the orb's tail along it, bright just
 * behind the orb and fading over half the ring, gold near the orb and rose further back.
 * `image`: the same thread as the water shows it (dimmer, and `shade` breaks and hides it).
 */
function threadMaterial(state, look, shade = null) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    material.colorNode = Fn(() => {
        // Clamped: under MSAA a thin ribbon's coordinates are extrapolated past its edges.
        const across = uv().x.mul(2).sub(1).clamp(-1, 1).toVar();
        const turn = uv().y.saturate();
        // How far behind the orb this point of the ring is, in turns (0 at the orb, towards 1 ahead of it).
        const behind = fract(state.turn.sub(turn)).toVar();
        const tail = exp(behind.mul(-9)).mul(0.62).add(exp(behind.mul(-2.6)).mul(0.2));
        // A little of the orb's light runs ahead of it too, so the tail has no hard front: light comes
        // to a place on the ring over most of a second, never at once.
        const before = float(1).sub(behind).toVar();
        const lit = tail.add(exp(before.mul(-17)).mul(0.82)).toVar();
        // The way still to go in this phase (up to the top, or down to the water) shows a little
        // clearer than the rest of the ring: how much of the breath is left reads from it.
        const promised = fadeOut(state.left.sub(0.03), state.left.add(0.03), before).mul(0.028).add(0.011);
        // A fine line in a wide, faint aura: seen from the corner of the eye it is the aura that reads.
        const a2 = across.mul(across).toVar();
        const line = exp(a2.mul(-140)).add(exp(a2.mul(-14)).mul(0.14)).add(exp(a2.mul(-3)).mul(0.035))
            .mul(fadeOut(0.8, 1.0, across.abs()));
        const tone = mix(vec3(...look.gold), vec3(...look.rose), smoothstep(0.02, 0.4, behind));
        const light = tone.mul(lit.mul(0.6)).add(vec3(...look.thread).mul(promised)).mul(line).mul(state.glow)
            .toVar();
        return shade ? shade(light).mul(0.6) : light;
    })();
    material.opacityNode = float(1);
    return material;
}

/** The orb: a small warm core in a soft halo. Never a hard disc, never a flash. */
function orbSprite(state, look) {
    const material = new THREE.SpriteNodeMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const r = uv().sub(0.5).length().mul(2)
        .toVar();
    const r2 = r.mul(r).toVar();
    // A small bright pearl in a wide, faint halo. A moving light pulls at the eye by how much light
    // moves with it, and a wide low glow is seen from the corner of the eye without pulling at all:
    // so the pearl is kept small and the halo soft, and the tail behind (which only brightens and
    // fades in place) carries the rest.
    const core = exp(r2.mul(-240));
    const pearl = exp(r2.mul(-70)).mul(0.2);
    const halo = exp(r2.mul(-4.6)).mul(0.085).mul(fadeOut(0.7, 1.0, r));
    // The core stays under the light shafts' threshold (lotus.js): a pearl, never a lamp that streaks.
    material.colorNode = vec3(...look.core).mul(core.mul(0.76))
        .add(vec3(...look.gold).mul(pearl))
        .add(vec3(...look.rose).mul(halo))
        .mul(state.glow);
    material.opacityNode = float(1);
    const sprite = new THREE.Sprite(material);
    // Every Sprite shares one geometry, and the host disposes a world's geometries when it leaves.
    sprite.geometry = sprite.geometry.clone();
    sprite.frustumCulled = false;
    sprite.renderOrder = 14;
    return sprite;
}

/**
 * @param {object} u breath uniforms
 * @param {object} options
 * @param {number} options.waterline the flower's foot (hero units)
 * @param {{core: number[], gold: number[], rose: number[], thread: number[], gain?: number}} options.look
 *   the orb's colours in this mood (linear RGB) and its brightness
 * @param {(color: any) => any} [options.shadeImage] how the pond shows a mirrored thing (lotus-flower.js)
 * @param {{orb: any, orbMirror: any, orbGlow: any}} [options.lamp] the flower's light bundle: the orb is
 *   written into it as a light (its place in world space, mirrored under the water, its brightness)
 */
export function createGuide(u, {
    waterline, look, shadeImage = null, lamp = null,
}) {
    const state = {
        /** Where on the ring the orb is, in turns (0 on the water, 0.5 over the flower). */
        turn: uniform(0),
        /** The orb's brightness: a little fuller with the lungs. */
        glow: uniform(1),
        /** How much of the ring is left in this phase, in turns (to the top, or back to the water). */
        left: uniform(0.5),
    };
    /** What the painted pond needs to know of the orb (lotus.js). */
    const pond = {
        /** The orb and its mirror image on screen (backdrop space, the camera as it stands). */
        at: uniform(new THREE.Vector2(0, waterline)),
        image: uniform(new THREE.Vector2(0, waterline)),
        /** The water under the orb (plane x, depth) and the orb's height above it. */
        foot: uniform(new THREE.Vector3(0, 1, 0)),
        /** The ring from its last touch: where it started (plane x, depth), its radius and its strength. */
        touch: uniform(new THREE.Vector4(0, 1, 0, 0)),
    };
    const geometry = threadGeometry();
    const thread = new THREE.Mesh(geometry, threadMaterial(state, look));
    const threadImage = new THREE.Mesh(geometry, threadMaterial(state, look, shadeImage || ((c) => c.mul(0.3))));
    const ring = new THREE.Group();
    const ringImage = new THREE.Group();
    ring.add(thread);
    ringImage.add(threadImage);
    [thread, threadImage].forEach((mesh, index) => {
        mesh.frustumCulled = false;
        mesh.renderOrder = index === 0 ? 13 : 7;
    });
    [ring, ringImage].forEach((group) => {
        group.position.set(0, waterline, 0);
        group.matrixAutoUpdate = true;
    });
    const orb = orbSprite(state, look);
    const gain = look.gain ?? 1;

    const local = new THREE.Vector3();
    const world = new THREE.Vector3();
    const plane = { x: 0, y: 1 };
    const screen = { x: 0, y: 0 };
    let angle = 0;
    let started = false;

    /** A point of the pond's frame in world space (the frame tilts toward the viewer by `elevation`). */
    function toWorld(x, y, z, cosE, sinE, out) {
        return out.set(x, waterline + y * cosE - z * sinE, y * sinE + z * cosE);
    }

    /** A world point on screen, in backdrop space, through the breathing camera. */
    function toScreen(point, focus, zoom, pan, out) {
        const k = CAMERA_DISTANCE / (CAMERA_DISTANCE / zoom - point.z);
        out.x = (point.x - pan.x) * k;
        out.y = (point.y - pan.y + focus / zoom) * k - focus;
        return out;
    }

    /**
     * @param {{breath: number, phase: number, delta: number, ext: {x: number, y: number}, zoom: number,
     *   pan: {x: number, y: number}, focus: number, calm?: number}} frame
     */
    function update({
        breath, phase, delta, ext, zoom, pan, focus,
    }) {
        const target = guideAngle(breath, phase);
        if (!started || !(delta > 0)) {
            angle = target;
            started = true;
        } else {
            // The orb follows the breath closely, and glides (the short way round, at no more than a
            // few times its own pace) if the breath is ever restarted under it, instead of jumping.
            let gap = (target - angle) % TAU;
            if (gap > Math.PI) gap -= TAU;
            if (gap < -Math.PI) gap += TAU;
            const most = delta * CATCH_UP;
            const step = Math.min(most, Math.max(-most, gap * (1 - Math.exp(-delta * 12))));
            angle = (angle + step + TAU) % TAU;
        }
        const elevation = Math.asin(Math.min(lookDown(ext.y), 0.95));
        const cosE = Math.cos(elevation);
        const sinE = Math.sin(elevation);
        // On a narrow screen the ring draws in so the orb never leaves the frame.
        const narrow = Math.min(1, (ext.x * 0.8) / GUIDE_RING.reach);
        // A tall screen looks further down onto the pond, which flattens the ring: it stands taller
        // there, so the orb still clears the open flower at the top of the breath.
        const tall = 1 + (ext.y - 1) * 0.32;
        ring.rotation.set(elevation, 0, 0);
        ring.scale.set(narrow, tall, 1);
        ringImage.rotation.set(elevation, 0, 0);
        ringImage.scale.set(narrow, -tall, 1);

        guidePoint(angle, local, GUIDE_RING.reach * narrow, tall);
        const fill = (1 - Math.cos(angle)) * 0.5;
        state.turn.value = angle / TAU;
        state.left.value = (angle < Math.PI ? Math.PI - angle : TAU - angle) / TAU;
        state.glow.value = gain * (0.9 + 0.12 * fill);

        toWorld(local.x, local.y, local.z, cosE, sinE, world);
        orb.position.copy(world);
        orb.scale.setScalar(0.46 + 0.08 * fill);
        if (lamp) {
            lamp.orb.value.copy(world);
            lamp.orbGlow.value = state.glow.value;
        }
        toScreen(world, focus, zoom, pan, screen);
        pond.at.value.set(screen.x, screen.y);
        // The water under the orb: where its light pools, and what its image is mirrored about.
        toWorld(local.x, 0, local.z, cosE, sinE, world);
        toScreen(world, focus, zoom, pan, screen);
        pondPoint(screen.x, screen.y, ext.y, zoom, pan, plane);
        pond.foot.value.set(plane.x, plane.y, local.y);
        toWorld(local.x, -local.y, local.z, cosE, sinE, world);
        if (lamp) lamp.orbMirror.value.copy(world);
        toScreen(world, focus, zoom, pan, screen);
        pond.image.value.set(screen.x, screen.y);

        // The ring from the last touch: it leaves the foot of the ring as the orb lifts off and runs
        // out for the whole breath, fading; by the next touch it is gone.
        guidePoint(0, local, GUIDE_RING.reach * narrow, tall);
        toWorld(local.x, 0, local.z, cosE, sinE, world);
        toScreen(world, focus, zoom, pan, screen);
        pondPoint(screen.x, screen.y, ext.y, zoom, pan, plane);
        const age = angle / TAU;
        const fade = (1 - age) * (1 - age) * Math.min(1, age / 0.05);
        pond.touch.value.set(plane.x, plane.y, TOUCH_REACH * age ** 0.82, fade);
    }

    return {
        objects: [ring, ringImage, orb],
        pond,
        update,
        dispose() {
            geometry.dispose();
        },
    };
}
