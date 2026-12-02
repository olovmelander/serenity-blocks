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
 * A stone is dark against the haze. The face it turns to the crystal takes the crystal's gold,
 * its apex carries a small lamp that swells with the breath, and the far ones dissolve into the
 * air. Each is mirrored in the floor about its own foot. They are painted in the backdrop (no
 * mesh, no pipeline): their places are worked out on the CPU each frame and read from one small
 * table, so a pixel does no trigonometry for them.
 */
import { Vector4 } from 'three/webgpu';
import {
    If, Loop, dot, exp, float, max, min, mix, smoothstep, step, uniformArray, vec2, vec3,
} from 'three/tsl';
import { fadeOut, layer } from '../stage/breath-tsl.js';

const TAU = Math.PI * 2;
/**
 * The rings, near to far. count; radius, tall, foot and shoulder (half-widths) in the
 * inscription's units (the floor's, before the gate's scale); turn: radians a second; angle: where
 * the first stone stands at time 0. The near ring's radius, turn and angle are the great circle's
 * and its bindus' (sacred-floor.js), so each stone stands on one.
 */
const RINGS = [
    {
        count: 8, radius: 2.95, tall: 2.15, foot: 0.2, shoulder: 0.125, turn: 0.007, angle: -0.26,
    },
    {
        count: 14, radius: 5.6, tall: 1.7, foot: 0.17, shoulder: 0.11, turn: -0.004, angle: 0.4,
    },
];
/** A stone nearer the lens than this (floor units of depth) is not drawn: it would cross the frame as a wall. */
const NEAR = 0.62;

/**
 * @param {object} u breath uniforms
 * @param {{far?: boolean}} [options] far: also the far ring (the lighter tiers leave it out: its
 *   stones are a few pixels tall on a phone, and every stone is a turn of a loop at every pixel)
 * @returns {{place: Function, draw: Function}}
 */
export function createStandingStones(u, { far = true } = {}) {
    const rings = far ? RINGS : RINGS.slice(0, 1);
    const stones = rings.reduce((sum, ring) => sum + ring.count, 0);
    const rows = Array.from({ length: stones }, () => new Vector4(0, -1, 0, 0));
    const table = uniformArray(rows, 'vec4');

    /**
     * Stand the stones where they are at `time`: each row is (x across the floor, depth from the
     * lens, which of its edges faces the crystal -1..1, how squarely its front faces it 0..1), in
     * floor units. `scale` is the gate's against its reference, `focal` the gate's depth. Allocates
     * nothing.
     */
    function place(time, scale, focal) {
        let index = 0;
        for (let r = 0; r < rings.length; r++) {
            const ring = rings[r];
            const radius = ring.radius * scale;
            for (let k = 0; k < ring.count; k++) {
                const angle = (k / ring.count) * TAU + time * ring.turn + ring.angle;
                const x = Math.cos(angle) * radius;
                const away = Math.sin(angle) * radius;
                rows[index].set(x, focal + away, -x / radius, Math.max(0, away) / radius);
                index++;
            }
        }
    }

    /**
     * The stones at screen point `p`. Returns what they hide and what they add, apart for the
     * stones themselves and for their reflections: { shade, light, mirrorShade, mirrorLight }
     * (shade 0..1: how much of what lies behind a stone covers; light: linear RGB to add).
     * `horizon`, `eye`, `focal`, `scale`: the floor's camera (sacred.js); `glow`: the breath's
     * light; `gold`, `whiteGold`: the mood's light; `cool`: the void's colour, on the faces turned away;
     * `lamps`: how brightly their lamps burn in this air.
     */
    function draw(p, {
        horizon, eye, focal, scale, glow, gold, whiteGold, cool, lamps,
    }) {
        const shade = float(0).toVar();
        const light = vec3(0).toVar();
        const mirrorShade = float(0).toVar();
        const mirrorLight = vec3(0).toVar();
        let first = 0;
        rings.forEach((ring) => {
            const start = first;
            first += ring.count;
            Loop(ring.count, ({ i }) => {
                const stone = table.element(i.add(start)).toVar();
                If(stone.y.greaterThan(NEAR), () => {
                    // Its size on screen per floor unit, and this pixel in its own depth's layer.
                    const size = focal.div(stone.y).toVar();
                    const q = layer(p, u, size.min(2.2)).toVar();
                    const reach = size.mul(scale).toVar();
                    // From its axis, and above its foot (below it: its reflection), in the inscription's units.
                    const across = q.x.sub(stone.x.mul(size)).div(reach).toVar();
                    const height = q.y.sub(horizon.sub(eye.mul(size))).div(reach).toVar();
                    const up = height.abs().toVar();
                    // Farther from it than its lamp's glow reaches, it adds nothing.
                    If(across.abs().lessThan(0.5).and(up.lessThan(ring.tall + 0.5)), () => {
                        const rise = up.div(ring.tall).toVar();
                        // A shaft tapering to its shoulder, then a pyramidion to the apex.
                        const half = min(
                            mix(float(ring.foot), float(ring.shoulder), rise.div(0.9).min(1)),
                            float(1).sub(rise).div(0.1).mul(ring.shoulder),
                        ).max(0).toVar();
                        const edge = u.px.div(reach).mul(1.3).toVar();
                        const cover = smoothstep(edge.negate(), edge, half.sub(across.abs())).toVar();
                        // It dissolves into the air with distance, and fades out as it nears the lens.
                        const near = smoothstep(NEAR, NEAR + 0.45, stone.y).toVar();
                        const solid = exp(stone.y.mul(-0.16)).mul(near).toVar();
                        // The edge it turns to the crystal takes the gold; so does its front, when
                        // it stands beyond the crystal.
                        // Two of its four faces show, meeting at an arris a little off its middle: the
                        // one turned to the crystal takes the gold (most at its edge), the other keeps a
                        // breath of the void's colour.
                        const side = across.div(half.max(1e-3)).clamp(-1, 1).toVar();
                        const turned = smoothstep(-0.06, 0.06, side.mul(stone.z).add(0.3)).toVar();
                        // (A bright line down the edge that faces the crystal, a soft wash behind it, and
                        // its own lamp's light coming a little way down the shaft.)
                        const face = turned.mul(exp(float(1).sub(side.mul(stone.z)).mul(-5)).mul(1.3).add(0.14))
                            .add(stone.w.mul(0.35))
                            .add(exp(float(ring.tall).sub(up).max(0).mul(-2.6)).mul(0.5))
                            .toVar();
                        const apex = vec2(across, up.sub(ring.tall)).toVar();
                        const r2 = dot(apex, apex).toVar();
                        const lamp = exp(r2.div(0.022 ** 2).negate()).mul(1.5)
                            .add(float(0.22).div(r2.div(0.06 ** 2).add(1)).mul(fadeOut(0.2, 0.5, r2.sqrt())));
                        const lit = gold.mul(face.mul(cover).mul(0.075))
                            .add(cool.mul(cover).mul(float(1.6).sub(turned)).mul(0.008))
                            .add(whiteGold.mul(lamp).mul(lamps.mul(0.55)))
                            .mul(glow)
                            .mul(solid.mul(0.75).add(0.25))
                            .mul(near)
                            .toVar();
                        const standing = step(0, height).toVar();
                        shade.assign(max(shade, cover.mul(solid).mul(standing)));
                        light.addAssign(lit.mul(standing));
                        const mirrored = float(1).sub(standing).mul(exp(up.mul(-0.55))).toVar();
                        mirrorShade.assign(max(mirrorShade, cover.mul(solid).mul(mirrored)));
                        mirrorLight.addAssign(lit.mul(mirrored));
                    });
                });
            });
        });
        return {
            shade, light, mirrorShade, mirrorLight,
        };
    }

    return { place, draw };
}
