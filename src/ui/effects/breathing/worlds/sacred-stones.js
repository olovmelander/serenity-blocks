/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Sacred Geometry's standing stones: what gives the violet space its depth.
 *
 * Two rings of obelisks stand on the floor round the gate. The near ring's eight stand on the
 * eight bindus of the inscription's great circle and turn with it, so over a minute or two a
 * stone drifts in from the edge of the frame, grows small as it passes behind the gate and
 * leaves on the other side; the far ring's fourteen stand well out toward the horizon and turn
 * the other way. Both are drawn in the floor's own perspective, so they slide past each other and
 * past the haze as the camera breathes: size, overlap and parallax say how far the floor goes.
 *
 * Each is a carved stone standing in the temple's light. Two of its four faces show, meeting at an
 * arris: the face turned to the crystal takes its warm light (most level with the crystal, least
 * at the crown), with a fine bright line down the edge nearest it; the other face keeps a breath
 * of the void's colour. Its courses of masonry show as faint joints across the lit face, each block
 * a little its own tone. Its gilded cap catches the light and carries a small glint that swells
 * with the breath. Its foot stands in the floor's low haze, and it is mirrored in the polish about
 * its foot. The far ones stand farther from the crystal, so they are dimmer, and more air lies
 * between them and the eye, so they are hazier: their colour melts toward the air's.
 *
 * They are painted in the backdrop (no mesh, no pipeline). Everything that is the same for every
 * pixel of a stone is worked out on the CPU each frame: where it is on screen as a linear map from
 * the backdrop point, how much it fades, how hazy it is. The stones that can be seen are packed at
 * the front of one small table, nearest first, and a pixel tests each with two multiply-adds before
 * it does anything else: most of the screen is near no stone and pays only that.
 */
import { MathUtils, Vector4 } from 'three/webgpu';
import {
    If, Loop, dot, exp, float, floor, fract, min, mix, select, smoothstep, uniform, uniformArray, vec2, vec3,
} from 'three/tsl';
import { fadeOut, hash21 } from '../stage/breath-tsl.js';

const TAU = Math.PI * 2;
/**
 * The rings, near to far. count; radius, tall, foot and shoulder (half-widths) in the
 * inscription's units (the floor's, before the gate's scale); turn: radians a second; angle: where
 * the first stone stands at time 0; light: how much of the crystal's light reaches it (the far ring
 * stands nearly twice as far from it). The near ring's radius, turn and angle are the great
 * circle's and its bindus' (sacred-floor.js), so each stone stands on one.
 */
export const RINGS = Object.freeze([
    {
        count: 8, radius: 2.95, tall: 2.15, foot: 0.2, shoulder: 0.125, turn: 0.007, angle: -0.26, light: 1,
    },
    {
        count: 14, radius: 5.6, tall: 1.7, foot: 0.17, shoulder: 0.11, turn: -0.004, angle: 0.4, light: 0.42,
    },
]);
/** A stone nearer the lens than this (floor units of depth) is not drawn: it would cross the frame as a wall. */
export const NEAR = 0.62;
/** How far round its tip a stone's glint reaches, in its own units. Elsewhere nothing of it lies off the stone. */
const GLINT = 0.22;
/** The height of a course of masonry, in the stone's units. */
const COURSE = 0.43;
/** How high the crystal stands above the floor, in the stones' units (it lights them most there). */
const CRYSTAL_UP = 0.75;

/**
 * Where on screen a stone stands, as numbers the shader reads: the backdrop point p maps to the
 * stone's own units (across its axis, up from its foot) by `across = p.x * a + bx`,
 * `height = p.y * a + by`. The painted camera (sacred.js) puts a floor point at depth D, `x` across,
 * at `size = focal / D` of the gate's scale, `horizon - eye * size` high, seen through the breathing
 * camera as a layer of depth `min(size, 2.2)` (stage/breath-tsl.js `layer`). Writes into `out`
 * (a, bx, by) and returns it.
 */
export function stoneMap(x, depth, {
    focal, scale, horizon, eye, zoom, panX, panY,
}, out) {
    const size = focal / depth;
    const k = Math.min(size, 2.2);
    const reach = size * scale;
    out.a = 1 / ((1 + (zoom - 1) * k) * reach);
    out.bx = (panX * k - x * size) / reach;
    out.by = (panY * k - horizon + eye * size) / reach;
    return out;
}

/**
 * @param {object} u breath uniforms
 * @param {{far?: boolean}} [options] far: also the far ring (the lighter tiers leave it out: its
 *   stones are a few pixels tall on a phone)
 * @returns {{place: Function, draw: Function}}
 */
export function createStandingStones(u, { far = true } = {}) {
    const rings = far ? RINGS : RINGS.slice(0, 1);
    const firsts = [];
    const stones = rings.reduce((sum, ring) => { firsts.push(sum); return sum + ring.count; }, 0);
    // Two rows a stone: (a, bx, by, opacity), (edge toward the crystal -1..1, front 0..1, haze 0..1, id).
    const rows = Array.from({ length: stones * 2 }, () => new Vector4(0, 0, 0, 0));
    const table = uniformArray(rows, 'vec4');
    const counts = rings.map(() => uniform(0, 'int'));
    // Scratch for the CPU (allocated once).
    const depths = new Float64Array(stones);
    const order = new Int32Array(stones);
    const map = { a: 0, bx: 0, by: 0 };
    const view = {
        focal: 1, scale: 1, horizon: 0, eye: 0.21, zoom: 1, panX: 0, panY: 0,
    };

    /**
     * Stand the stones where they are at `time`. `layout`: the gate's (sacred.js layoutFor);
     * `frame`: the host's (ext, zoom, pan). Each ring's stones that can be seen are packed at the
     * front of its rows, nearest first, and its count says how many. Allocates nothing.
     */
    function place(time, layout, { ext, zoom, pan }) {
        const tall = MathUtils.smoothstep(ext.y, 1.0, 1.7);
        view.eye = 0.21 + 0.06 * tall;
        view.horizon = layout.floor + view.eye;
        view.focal = 0.75 + 0.3 * Math.max(0, ext.y - 1);
        view.scale = layout.scale;
        view.zoom = zoom;
        view.panX = pan.x;
        view.panY = pan.y;
        for (let r = 0; r < rings.length; r++) {
            const ring = rings[r];
            const first = firsts[r];
            const radius = ring.radius * layout.scale;
            // Depths first, then the ring's stones in order of depth (insertion sort: a dozen at most).
            let live = 0;
            for (let k = 0; k < ring.count; k++) {
                const angle = (k / ring.count) * TAU + time * ring.turn + ring.angle;
                const depth = view.focal + Math.sin(angle) * radius;
                depths[first + k] = depth;
                if (depth <= NEAR) continue;
                let at = live++;
                while (at > 0 && depths[first + order[first + at - 1]] > depth) {
                    order[first + at] = order[first + at - 1];
                    at--;
                }
                order[first + at] = k;
            }
            let shown = 0;
            for (let n = 0; n < live; n++) {
                const k = order[first + n];
                const angle = (k / ring.count) * TAU + time * ring.turn + ring.angle;
                const x = Math.cos(angle) * radius;
                const depth = depths[first + k];
                stoneMap(x, depth, view, map);
                // Off the screen's sides altogether (with the reach of its glint): leave it out.
                const left = (-GLINT - map.bx) / map.a;
                const right = (GLINT - map.bx) / map.a;
                if (right < -ext.x || left > ext.x) continue;
                // It fades in as it leaves the lens, and the air between it and the eye hazes it.
                const near = MathUtils.smoothstep(depth, NEAR, NEAR + 0.45);
                const haze = Math.min(0.9, Math.max(0, 1 - Math.exp(-(depth - 1.1) * 0.42)));
                const row = (first + shown) * 2;
                rows[row].set(map.a, map.bx, map.by, near * (1 - haze * 0.3));
                rows[row + 1].set(-x / radius, Math.max(0, Math.sin(angle)), haze, k + r * 17);
                shown++;
            }
            counts[r].value = shown;
        }
    }

    /**
     * The stones at backdrop point `p`, composited nearest first. Returns, for the stones and for
     * their reflections, how much of what lies behind them they hide (0..1) and the light they put
     * in its place: { cover, colour, mirrorCover, mirrorColour } (linear RGB).
     * `glow`: the breath's light; `gold`, `whiteGold`: the mood's light; `cool`: the void's colour, on
     * the faces turned away; `stone`: the bare stone; `air`: the colour the haze gives things far
     * off; `mist`: the floor's low haze, round their feet; `lamps`: how brightly their caps burn.
     * `flankGain`, `rimGain` (numbers): how much of the crystal's light the lit face and the bright
     * line down its edge take (a mood against a bright sky keeps the face dark and the line warm).
     */
    function draw(p, {
        glow, gold, whiteGold, cool, stone, air, mist, lamps, flankGain = 0.05, rimGain = 0.14,
    }) {
        // Transmittance of what lies behind, and the light put in its place.
        const pass = float(1).toVar();
        const colour = vec3(0).toVar();
        const mirrorPass = float(1).toVar();
        const mirrorColour = vec3(0).toVar();
        rings.forEach((ring, r) => {
            const first = firsts[r];
            const outer = r > 0;
            Loop(counts[r], ({ i }) => {
                const at = i.add(first).mul(2).toVar();
                const onScreen = table.element(at).toVar();
                const across = p.x.mul(onScreen.x).add(onScreen.y).toVar();
                const height = p.y.mul(onScreen.x).add(onScreen.z).toVar();
                const up = height.abs().toVar();
                // A pixel, in the stone's own units.
                const pixel = u.px.mul(onScreen.x).toVar();
                // Only on the stone (or its mirror), or near its tip, is there anything to draw: most
                // of the screen stops here.
                const room = select(up.greaterThan(ring.tall - GLINT), float(GLINT), pixel.mul(2).add(ring.foot));
                If(across.abs().lessThan(room).and(up.lessThan(ring.tall + GLINT)), () => {
                    const look = table.element(at.add(1)).toVar();
                    const rise = up.div(ring.tall).toVar();
                    // A shaft tapering to its shoulder, then a pyramidion to the apex.
                    // (Above the apex the width goes below zero, so nothing is covered there.)
                    const outline = min(
                        mix(float(ring.foot), float(ring.shoulder), rise.div(0.9).min(1)),
                        float(1).sub(rise).div(0.1).mul(ring.shoulder),
                    ).toVar();
                    const half = outline.max(1e-3).toVar();
                    const edge = pixel.mul(1.3);
                    const cover = smoothstep(edge.negate(), edge, outline.sub(across.abs())).toVar();
                    // Across the stone: +1 at the edge nearest the crystal, -1 at the far edge. The two
                    // faces that show meet at an arris a little off its middle.
                    const toward = across.div(half).clamp(-1, 1).mul(look.x).toVar();
                    const lit = smoothstep(-0.12, 0.12, toward.add(0.3)).toVar();
                    // The crystal stands low beside it: its light is strongest level with it and fades
                    // up the shaft. Across the lit face it is strongest at the edge nearest the crystal
                    // (a stone beyond the crystal turns its front to it too). The cap is gilded: it
                    // catches the light whatever its height.
                    const level = up.sub(CRYSTAL_UP).toVar();
                    const reach = float(1).div(level.mul(level).add(1)).toVar();
                    const cap = smoothstep(0.885, 0.915, rise).toVar();
                    const spread = smoothstep(-0.3, 1, toward).toVar();
                    const flank = lit.mul(spread.mul(spread).mul(0.85).add(0.15)).add(look.y.mul(0.35)).toVar();
                    let face = mix(flank.mul(reach), lit.mul(1.1).add(look.y.mul(0.3)), cap);
                    // A fine line of light down the edge nearest the crystal, a few pixels wide.
                    const width = pixel.div(half).mul(2.2).max(0.07).toVar();
                    const rim = exp(float(1).sub(toward).div(width).negate()).mul(lit).mul(mix(reach, float(1), cap));
                    // A small glint at the cap's point that swells with the breath.
                    const tip = vec2(across, up.sub(ring.tall)).toVar();
                    const tip2 = dot(tip, tip).toVar();
                    const glint = exp(tip2.div(0.02 ** 2).negate()).mul(1.2)
                        .add(float(0.1).div(tip2.div(0.05 ** 2).add(1)).mul(fadeOut(0.08, GLINT, tip2.sqrt())));
                    if (!outer) {
                        // Courses of masonry: a faint joint between blocks, each block its own tone
                        // (gone where a course is too few pixels tall to show one).
                        const course = up.div(COURSE).toVar();
                        const joint = fract(course).sub(0.5).abs()
                            .mul(COURSE)
                            .toVar();
                        const fine = smoothstep(8, 16, float(COURSE).div(pixel));
                        const gap = float(COURSE * 0.5).sub(joint).div(pixel.mul(1.2).max(0.006));
                        const groove = exp(gap.mul(gap).negate());
                        const tone = hash21(vec2(floor(course), look.w)).mul(0.3).add(0.85);
                        const blocks = tone.mul(float(1).sub(groove.mul(0.4)));
                        face = face.mul(mix(float(1), blocks, fine.mul(float(1).sub(cap))));
                    }
                    // The air between it and the eye: far off, a stone's colour, its light with it,
                    // melts toward the air's. The far ring stands farther from the crystal: dimmer.
                    const haze = look.z.mul(0.8).toVar();
                    const clear = float(1).sub(haze).toVar();
                    // The violet sky lights both faces from above, the shadowed one the more.
                    const sky = smoothstep(0.25, 1, rise).mul(0.006).add(0.0025).mul(float(1).sub(lit.mul(0.5)));
                    const light = gold.mul(face.mul(flankGain).add(rim.mul(rimGain))).mul(ring.light)
                        .add(cool.mul(sky))
                        .mul(clear)
                        .add(whiteGold.mul(glint).mul(lamps.mul(0.6)).mul(float(1).sub(haze.mul(0.6))))
                        .mul(glow)
                        .toVar();
                    // Its foot stands in the floor's low haze.
                    const foot = exp(up.div(0.32).negate()).toVar();
                    const body = mix(stone.add(mist.mul(foot.mul(0.9))), air, haze).add(light).toVar();
                    const opacity = cover.mul(onScreen.w).toVar();
                    // Standing (above its foot) or mirrored (below it, fading down the polish).
                    const standing = smoothstep(pixel.negate(), pixel, height).toVar();
                    const shown = opacity.mul(standing).toVar();
                    colour.addAssign(body.mul(shown).mul(pass));
                    pass.mulAssign(float(1).sub(shown));
                    const mirrored = opacity.mul(float(1).sub(standing)).mul(exp(up.mul(-0.55))).toVar();
                    mirrorColour.addAssign(light.add(mist.mul(foot.mul(0.5))).mul(mirrored).mul(mirrorPass));
                    mirrorPass.mulAssign(float(1).sub(mirrored));
                });
            });
        });
        return {
            cover: float(1).sub(pass), colour, mirrorCover: float(1).sub(mirrorPass), mirrorColour,
        };
    }

    return { place, draw };
}
