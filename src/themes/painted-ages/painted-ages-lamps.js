/**
 * Painted Ages — the light of the walk's lamps (TSL), shared by the lamps themselves, the timber
 * under them and the people who pass.
 *
 * A lamp's ORDER is how far along the walk it stands (0 by the eye … 1 at the pavilion): lit in
 * turn as the light fails, and run through by a level-up's flare. It rides in the fraction of a
 * lamp's surface kind: kind + ORDER_STEP × order (the kinds are told apart within ±0.3, so a
 * quarter never crosses into a neighbour).
 */
import {
    clamp, dot, exp, float, length, max, smoothstep, vec3,
} from 'three/tsl';

export const ORDER_STEP = 0.25;
/** How far a lamp's light reaches (metres at life size), and its colour on what it lights. */
export const LAMP_REACH = 8.5;
const LAMP_COLOUR = [1.55, 0.80, 0.30];

/**
 * How brightly the lamp standing `order` along the walk burns: lit in turn as the light fails,
 * plus a level-up's flare passing it.
 */
export function lampGlow(u, order) {
    const lit = smoothstep(order.mul(0.6), order.mul(0.6).add(0.4), u.lamps);
    const d = order.sub(u.lampRun.x).div(0.11);
    const flare = exp(d.mul(d).negate()).mul(u.lampRun.y);
    const dusk = float(1.0).sub(smoothstep(0.07, 0.34, u.sunDir.y));
    return max(max(lit, dusk.mul(0.32)), flare.mul(1.6));
}

/**
 * The light of one lamp on a surface: `lamp` is vec4(place, order) (order below 0: no lamp),
 * `P` the point, `N` its normal, `k` how large the walk is built there. Nothing is left of it at
 * LAMP_REACH, so where one lamp's timber ends and the next one's begins there is no edge.
 */
export function lampLight(u, lamp, P, N, k) {
    const to = lamp.xyz.sub(P).div(k).toVar();
    const d = max(length(to), 0.05).toVar();
    const facing = clamp(dot(N, to).div(d).mul(0.72).add(0.28), 0.0, 1.0);
    const fall = d.div(LAMP_REACH).clamp(0.0, 1.0).oneMinus().toVar();
    // By day a lamp lights nothing (its glass glows, the sun is a thousand times brighter).
    const burning = lampGlow(u, max(lamp.w, 0.0)).sub(0.32).max(0.0);
    return vec3(...LAMP_COLOUR).mul(facing.mul(fall.mul(fall)).div(d.mul(d).mul(0.22).add(0.55)).mul(burning).mul(lamp.w.greaterThanEqual(0.0).select(1.0, 0.0)));
}
