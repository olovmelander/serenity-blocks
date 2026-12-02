/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Heart Glow's breathing guide: an orb of light that circles the lotus once with every breath.
 *
 * Its path is a ring standing on the water around the flower, leaning back a little. The orb
 * touches the water in front of the lotus when the lungs are empty, climbs the left side as they
 * fill, stands over the open flower when they are full and comes down the right side as they
 * empty: its height above the water IS the lung fill, the side it is on says in or out, and a
 * comet's tail of light fades behind it, so one glance tells where the breath is and which way it
 * is going. The orb is a soft pearl of light in a glow (a lantern spirit, not a spark). The way
 * ahead is only hinted, by a faint drift of motes a little clearer for the rest of the phase; the
 * ring itself is never drawn whole.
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
    Fn, If, exp, float, floor, fract, mix, sin, smoothstep, step, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { fadeOut, hash21 } from '../stage/breath-tsl.js';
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
/** Segments along the path's ribbon. */
const THREAD_STEPS = 192;
/** The ribbon's half width (world units): room for the tail's soft glow where it is widest. */
const THREAD_HALF = 0.1;
/** Motes along the way ahead: cells per turn of the ring (some cells stay empty). */
const MOTES = 44;
/** How fast the motes drift on along the path, in cells a second (the orb itself does about 4.4). */
const MOTE_DRIFT = 0.22;
/** The time the way ahead takes to show itself after the breath turns (seconds). */
const REVEAL = 1.6;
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

/**
 * The path: a ribbon along the ring, lying in the ring's own plane (it faces the viewer). Its `uv`
 * is (across 0..1, turn 0..1); `length` is the ring's length in world units.
 */
function threadGeometry() {
    const positions = new Float32Array((THREAD_STEPS + 1) * 6);
    const uvs = new Float32Array((THREAD_STEPS + 1) * 4);
    const indices = [];
    const centre = new THREE.Vector3(0, GUIDE_RING.skim + GUIDE_RING.rise, GUIDE_RING.forward);
    const at = new THREE.Vector3();
    const last = new THREE.Vector3();
    const out = new THREE.Vector3();
    let length = 0;
    for (let i = 0; i <= THREAD_STEPS; i++) {
        const turn = i / THREAD_STEPS;
        guidePoint(turn * TAU, at);
        if (i > 0) length += at.distanceTo(last);
        last.copy(at);
        out.copy(at).sub(centre).normalize().multiplyScalar(THREAD_HALF);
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
    return { geometry, length };
}

/**
 * The path's light. Behind the orb a comet's tail of light, brightest and widest just behind it,
 * narrowing and fading to nothing a third of the way round (gold near the orb, rose further back).
 * Ahead of it the way is only hinted: a faint drift of motes, a little clearer for the rest of the
 * phase (up to the top, or down to the water), and the far side of the ring dark, so nothing
 * shows uniformly round the whole ring. `shade`: the same light as the water shows it.
 */
function threadMaterial(u, state, look, ringLength, shade = null) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    material.colorNode = Fn(() => {
        // Clamped: under MSAA a thin ribbon's coordinates are extrapolated past its edges.
        const across = uv().x.mul(2).sub(1).clamp(-1, 1).toVar();
        const off = across.mul(THREAD_HALF).toVar();
        const off2 = off.mul(off).toVar();
        const turn = uv().y.saturate().toVar();
        // How far behind the orb this point of the ring is, in turns (0 at the orb, towards 1 ahead of it).
        const behind = fract(state.turn.sub(turn)).toVar();
        const before = float(1).sub(behind).toVar();
        // The tail. A little of the orb's light runs ahead of it too (inside its glow), so the tail has
        // no hard front: light comes to a place on the ring over most of a second, never at once.
        // (It gathers over the first few hundredths of a turn, inside the orb's glow: a place on the
        // ring takes the orb's light and then the tail's, not both in one step.)
        const fresh = exp(behind.mul(-6.5)).mul(fadeOut(0.14, 0.34, behind)).mul(smoothstep(-0.004, 0.03, behind))
            .toVar();
        const lead = exp(before.mul(-48)).mul(0.6).toVar();
        const tail = fresh.add(lead).min(1).toVar();
        // Wide and soft at the head, a fine strand at the end: (sigma, world units).
        const width = mix(float(0.0045), float(0.015), tail).toVar();
        const strand = exp(off2.div(width.mul(width)).mul(-0.5)).toVar();
        const veil = exp(off2.div(width.mul(width)).mul(-0.5 / 9)).mul(0.15).mul(fadeOut(0.7, 1.0, across.abs()));
        const tone = mix(vec3(...look.gold), vec3(...look.rose), smoothstep(0.02, 0.3, behind));
        const light = tone.mul(tail.mul(strand.add(veil)).mul(0.5)).toVar();

        // The way ahead: motes adrift along it, each a tiny soft point, a few to a hand's width, some
        // cells empty, each with its own place, size and slow glimmer; they drift on along the path
        // far slower than the orb comes. The rest of this phase shows a little clearer (it eases in
        // as each phase begins), the next phase barely, and the far side not at all.
        const phaseRest = fadeOut(state.left.sub(0.05), state.left.add(0.01), before).mul(state.reveal);
        const ahead = phaseRest.mul(0.7).add(fadeOut(0.2, 0.55, before).mul(0.3))
            .mul(smoothstep(0.02, 0.07, before))
            .toVar();
        If(ahead.greaterThan(0.001).and(off.abs().lessThan(0.056)), () => {
            const drift = fract(u.time.mul(MOTE_DRIFT / MOTES)).toVar();
            const cell = fract(turn.sub(drift)).mul(MOTES).toVar();
            const id = floor(cell).toVar();
            const pick = hash21(vec2(id, 3.1)).toVar();
            const place = hash21(vec2(id, 7.7)).toVar();
            const side = hash21(vec2(id, 1.3)).toVar();
            // (Kept within its cell, so the wrap of the ring's seam never cuts a mote.) Scattered about
            // the path rather than strung on it: a drift, not a dotted line.
            const along = fract(cell).sub(place.mul(0.5).add(0.25)).mul(ringLength / MOTES);
            const aside = off.sub(side.sub(0.5).mul(0.06));
            const size = pick.mul(0.004).add(0.003);
            const point = exp(along.mul(along).add(aside.mul(aside)).div(size.mul(size)).negate());
            const glimmer = sin(u.time.mul(place.mul(0.3).add(0.35)).add(side.mul(TAU))).mul(0.4).add(0.6);
            const motes = point.mul(step(0.42, pick)).mul(glimmer).mul(pick.mul(0.6).add(0.4));
            // And a shimmer: the path itself, barely there, in soft patches that drift along with the motes.
            // (Whole numbers of waves round the ring: no seam where its turn wraps.)
            const wave = turn.sub(drift).mul(TAU).toVar();
            const waves = sin(wave.mul(7)).add(sin(wave.mul(11).add(1.3))).add(sin(wave.mul(17).add(2.1)));
            const patches = smoothstep(0.35, 0.95, waves.mul(1 / 6).add(0.5));
            const shimmer = exp(off2.mul(-1 / (2 * 0.009 * 0.009))).mul(patches).mul(0.028);
            light.addAssign(vec3(...look.thread).mul(motes.mul(0.45).add(shimmer).mul(ahead)));
        });
        light.mulAssign(state.glow);
        if (!shade) return light;
        // Most of the ring is dark at any moment: the water's image (which reads the pads) is made only
        // where there is light to show.
        const image = vec3(0).toVar();
        If(light.x.add(light.y).greaterThan(2e-4), () => {
            image.assign(shade(light).mul(0.6));
        });
        return image;
    })();
    material.opacityNode = float(1);
    return material;
}

/**
 * The orb: a luminous pearl, a lantern spirit rather than a spark. A soft round body of light,
 * warmest at its heart, in a glow and a wide, faint halo. Never a hard disc, never a flash.
 */
function orbSprite(state, look) {
    const material = new THREE.SpriteNodeMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const r = uv().sub(0.5).length().mul(2)
        .toVar();
    const r2 = r.mul(r).toVar();
    // The pearl's body is a soft disc (its rim a few pixels deep), its heart a little brighter. The
    // body is kept under the light shafts' threshold (lotus.js): a pearl, never a lamp that streaks.
    const body = fadeOut(0.05, 0.12, r).toVar();
    const heart = exp(r2.mul(-1 / (0.045 * 0.045)));
    const glow = exp(r2.mul(-1 / (0.16 * 0.16))).mul(0.075);
    const halo = exp(r2.mul(-1 / (0.45 * 0.45))).mul(0.012).mul(fadeOut(0.72, 1.0, r));
    material.colorNode = mix(vec3(...look.gold), vec3(...look.core), heart).mul(body.mul(0.46).add(heart.mul(0.14)))
        .add(vec3(...look.gold).mul(glow))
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
        /** How far the rest of this phase has shown itself ahead of the orb (0..1, eased in as it turns). */
        reveal: uniform(1),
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
    const { geometry, length: ringLength } = threadGeometry();
    const thread = new THREE.Mesh(geometry, threadMaterial(u, state, look, ringLength));
    const threadImage = new THREE.Mesh(
        geometry,
        threadMaterial(u, state, look, ringLength, shadeImage || ((c) => c.mul(0.3))),
    );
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
    /** Which half of the ring the orb is on (true: rising), to ease the way ahead in as it turns. */
    let rising = true;
    let shown = 1;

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
            const move = Math.min(most, Math.max(-most, gap * (1 - Math.exp(-delta * 12))));
            angle = (angle + move + TAU) % TAU;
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
        // As the breath turns, the way down (or up) shows itself over a second and a half, never at once.
        const nowRising = angle < Math.PI;
        if (!(delta > 0)) shown = 1;
        else if (nowRising !== rising) shown = 0;
        else shown = Math.min(1, shown + delta / REVEAL);
        rising = nowRising;
        state.reveal.value = shown * shown * (3 - 2 * shown);

        toWorld(local.x, local.y, local.z, cosE, sinE, world);
        orb.position.copy(world);
        orb.scale.setScalar(0.62 + 0.06 * fill);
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
        /** The path's own uniforms (where the orb is, how much of the phase is left, how far it shows). */
        state,
        update,
        dispose() {
            geometry.dispose();
        },
    };
}
