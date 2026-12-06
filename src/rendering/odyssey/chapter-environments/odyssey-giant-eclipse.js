/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview THE GIANT COMES OUT OF THE EARTH'S SHADOW (2026-12-06,
 * docs/ODYSSEY_INTO_SPACE_2026-10.md section 11).
 *
 * Olov, of the giant, the galaxy and the hole: they "just pops up in front of the eyes from
 * nowhere". The giant faded up as a see-through ghost at its place, the stars showing through
 * it at half way. It has one place and may not drift (section 10), so it arrives by LIGHT instead:
 * it was there all along, in the Earth's shadow, and the shadow slides off it.
 *
 * One number, `out` (0 = deep in the shadow, 1 = out of it; the chapter's `giantOut`), plays:
 *  - THERE: it becomes a solid body while it is still black (black on black: the stars behind it
 *    go out, nothing else shows). From then on nothing is seen through it.
 *  - FOUND: the little light the Earth's air bends into its shadow comes up, deep copper, a
 *    blood moon: enough for the eye to find a great dark globe and its rings.
 *  - THE EDGE: the shadow's soft, slightly curved edge crosses rings, globe, air and moons as ONE
 *    line (the same function of a point in the giant's own neighbourhood), an ember penumbra just
 *    inside it and plain light behind it. The shadow withdraws toward the Earth; the side away
 *    from the Earth is lit first.
 * At out = 1 every term here is exactly 1 (or 0 for the copper), so the giant is the picture it
 * was: the run into the hole, chapter 7 and every headless caller see it whole.
 *
 * The shadow is a far body's: a cylinder along the light, so its edge is a line across the giant
 * that holds its direction. Nothing here reads the camera, and nothing moves.
 */
import * as THREE from 'three/webgpu';
import {
    clamp,
    dot,
    exp,
    length,
    max,
    min,
    mix,
    modelWorldMatrix,
    oneMinus,
    positionWorld,
    smoothstep,
    uniform,
    vec3,
    vec4,
} from 'three/tsl';
import { GIANT_RINGS } from './odyssey-ringed-giant.js';

/**
 * The arrival's shape. `there`, `found` and `sweep` are windows of `out`; lengths are in giant
 * radii; colours are shares of the giant's own light (scene-linear).
 */
export const GIANT_ECLIPSE = Object.freeze({
    // A solid body, still black.
    there: Object.freeze([0, 0.08]),
    // The shadow's own copper light and the sky's light on it come up.
    found: Object.freeze([0.05, 0.24]),
    // The shadow's edge crosses it.
    sweep: Object.freeze([0.25, 1]),
    // How much the edge lingers over the globe, the middle of its travel (0 = a steady edge; at 1
    // it would stand still there).
    linger: 0.38,
    // The soft edge's width.
    penumbra: 0.62,
    // The shadow's radius: how much its edge curves across the rings.
    shadowRadius: 5.5,
    // The air shell's reach (odyssey-ringed-giant.tsl.js draws it to 1.06).
    air: 1.06,
    // Inside the shadow: the light the Earth's air bends in, brightest just inside the edge and
    // deepening to a dark red over `depth` giant radii.
    edgeGlow: Object.freeze([0.125, 0.052, 0.017]),
    deepGlow: Object.freeze([0.034, 0.008, 0.0032]),
    depth: 1.5,
    // The rings are ice: they take that light brighter than the cloud tops, a copper thread.
    ringGlow: 2.4,
    // The penumbra's own colour: the first direct light is an ember, then gold, then plain.
    ember: Object.freeze([1.0, 0.36, 0.12]),
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth01 = (v) => {
    const t = clamp01(v);
    return t * t * (3 - (2 * t));
};
const windowOf = (v, [from, to]) => smooth01((v - from) / (to - from));

/**
 * How far the shadow's edge has to travel across a giant whose ring plane stands `axisDotPole`
 * (cosine) to the edge's direction of travel: where the edge starts (everything in the shadow),
 * where it ends (everything in the light), and the half-span `top` it crosses.
 * @param {number} [axisDotPole] the travel axis . the giant's pole (both unit)
 * @returns {{ top: number, from: number, to: number }}
 */
export function giantEclipseReach(axisDotPole = 0) {
    const c = clamp01(Math.abs(Number.isFinite(axisDotPole) ? axisDotPole : 0));
    const rim = GIANT_RINGS.to * Math.sqrt(1 - (c * c));
    const top = Math.max(GIANT_ECLIPSE.air, rim);
    // Where the edge first touches anything. It curves (giantEclipseLight's `sag`), so the first
    // point of the rings it reaches is out along the edge: at most this far up its travel (a point
    // of the rim `x` along the travel lies no more than sqrt(to^2 - x^2) along the edge, and the sum
    // grows with x). The moons take a straight edge, the globe and its air are round.
    const curved = rim + (((GIANT_RINGS.to * GIANT_RINGS.to) - (rim * rim)) / (2 * GIANT_ECLIPSE.shadowRadius));
    return { top, from: Math.max(top, curved) + 0.02, to: -top - GIANT_ECLIPSE.penumbra };
}

/**
 * The arrival at `out`: how much of the giant is there (its opacity), how much of the shadow's own
 * light is up, where the edge stands along its travel (giant radii from the giant's centre, the
 * shadow below it) and the share of the giant already in the light.
 * @param {number} out 0..1 (anything else: whole)
 * @param {{ top: number, from: number, to: number }} [reach]
 * @returns {{ there: number, found: number, edge: number, lit: number }}
 */
export function giantEclipseAt(out, reach = giantEclipseReach()) {
    const o = Number.isFinite(out) ? clamp01(out) : 1;
    const t = clamp01((o - GIANT_ECLIPSE.sweep[0]) / (GIANT_ECLIPSE.sweep[1] - GIANT_ECLIPSE.sweep[0]));
    // Quick over the rings' far reaches, slow across the globe: the middle of the travel.
    const s = t + ((Math.sin(t * Math.PI * 2) / (Math.PI * 2)) * GIANT_ECLIPSE.linger);
    const edge = reach.from + ((reach.to - reach.from) * s);
    return {
        there: windowOf(o, GIANT_ECLIPSE.there),
        found: windowOf(o, GIANT_ECLIPSE.found),
        edge,
        lit: clamp01((reach.top - edge) / (2 * reach.top)),
    };
}

/**
 * How much of the light reaches a point (0 in the shadow, 1 out of it): giantEclipseLight's
 * `light`, in JavaScript, for the tests.
 * @param {number} along the point along the edge's travel (giant radii from the centre)
 * @param {number} across the point along the edge
 * @param {number} edge where the edge stands (giantEclipseAt)
 * @param {number} span the half-span the edge crosses (giantEclipseReach's `top`)
 * @param {boolean} [curved] false for the moons, which take a straight edge
 * @returns {number}
 */
export function giantEclipseLightAt(along, across, edge, span, curved = true) {
    const a = Math.min(span, Math.max(-span, along));
    const sag = curved
        ? Math.min(across * across, GIANT_RINGS.to * GIANT_RINGS.to) / (2 * GIANT_ECLIPSE.shadowRadius)
        : 0;
    return smooth01((a - edge + sag) / GIANT_ECLIPSE.penumbra);
}

/**
 * The shadow's uniforms, whole (out of the shadow) until the chapter plays them.
 * @returns {{ uEclipse: *, uEclipseAxis: *, uEclipseAcross: * }}
 */
export function createGiantEclipseUniforms() {
    const reach = giantEclipseReach();
    const whole = giantEclipseAt(1, reach);
    return {
        // (edge, found, lit, the half-span the edge crosses)
        uEclipse: uniform(new THREE.Vector4(whole.edge, whole.found, whole.lit, reach.top)),
        // The edge's direction of travel and the direction along the edge (world, unit).
        uEclipseAxis: uniform(new THREE.Vector3(0, 1, 0)),
        uEclipseAcross: uniform(new THREE.Vector3(1, 0, 0)),
    };
}

const _axis = new THREE.Vector3();
const _across = new THREE.Vector3();
const _light = new THREE.Vector3();

/**
 * Point the shadow: its edge travels along `away` (the direction away from the body that casts
 * it) made square to the light, since a far body's shadow lies along the light.
 * @param {{ uEclipseAxis: *, uEclipseAcross: * }} u
 * @param {THREE.Vector3} away world, toward the side lit first
 * @param {THREE.Vector3} light world, toward the light
 * @param {THREE.Vector3} pole world, the giant's pole
 * @returns {{ top: number, from: number, to: number }} the reach for this pose
 */
export function aimGiantEclipse(u, away, light, pole) {
    _light.copy(light).normalize();
    _axis.copy(away).addScaledVector(_light, -away.dot(_light));
    // (The light straight along `away`: any direction square to it will do.)
    if (_axis.lengthSq() < 1e-6) _axis.set(1, 0, 0).addScaledVector(_light, -_light.x);
    _axis.normalize();
    _across.crossVectors(_light, _axis).normalize();
    u.uEclipseAxis.value.copy(_axis);
    u.uEclipseAcross.value.copy(_across);
    return giantEclipseReach(_axis.dot(pole));
}

const vec3Of = (rgb) => vec3(rgb[0], rgb[1], rgb[2]);

/**
 * The shadow at a point of the giant's neighbourhood: what its light is multiplied by.
 * @param {{ uEclipse: *, uEclipseAxis: *, uEclipseAcross: * }} u
 * @param {number} radius the giant's radius in its mesh's own units
 * @param {*} [at] the point, world space, from the giant's centre (default: this fragment)
 * @param {number} [glow] how much brighter than the cloud tops this takes the shadow's copper
 * @param {boolean} [curved] false for the moons: small bodies far out along the edge, where its
 *   curve would light them before anything else
 * @returns {{ light: *, sun: *, sky: *, lit: * }} `light` 0..1 how far out of the shadow the
 *   point is; `sun` (vec3) what to multiply the giant's light by there (the shadow's copper
 *   included); `sky` what to multiply the sky's light by; `lit` the share of the giant in the light
 */
export function giantEclipseLight(u, radius, at = null, glow = 1, curved = true) {
    const E = GIANT_ECLIPSE;
    const centre = modelWorldMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    const scale = length(modelWorldMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz).mul(radius);
    const p = (at ?? positionWorld.sub(centre)).div(scale);
    const span = u.uEclipse.w;
    // The moons circle outside the rings: they are lit as the span's ends are, so the edge has
    // passed everything where its travel ends.
    const along = clamp(dot(p, u.uEclipseAxis), span.negate(), span);
    const across = dot(p, u.uEclipseAcross);
    const sag = min(across.mul(across), GIANT_RINGS.to * GIANT_RINGS.to).mul(1 / (2 * E.shadowRadius));
    const past = curved ? along.sub(u.uEclipse.x).add(sag) : along.sub(u.uEclipse.x);
    const light = smoothstep(0.0, E.penumbra, past);
    // Inside the shadow: copper just under the edge, a dark red deep in.
    const near = exp(max(past.negate(), 0.0).mul(-1 / E.depth));
    const copper = mix(vec3Of(E.deepGlow), vec3Of(E.edgeGlow), near).mul(u.uEclipse.y.mul(glow)).mul(oneMinus(light));
    // The first direct light is an ember, then gold, then the giant's own light.
    const warm = smoothstep(0.0, 0.9, light);
    const tint = mix(vec3Of(E.ember), vec3(1.0), warm);
    return {
        light,
        sun: tint.mul(light).add(copper),
        sky: u.uEclipse.y,
        lit: u.uEclipse.z,
    };
}
