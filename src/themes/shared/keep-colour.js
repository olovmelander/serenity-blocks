/**
 * Keep colour: what a tone curve bleaches out of a bright light, given back.
 *
 * Every filmic curve fades its brightest values toward white (ACES channel by channel, the themes'
 * own curves by their path to white). One hot core is meant to burn clean; but in a cascade the
 * lights of a whole world stack up past the shoulder together, and what should be the richest
 * moment of play turns to cream. This lays the light's own hue back over the toned picture at the
 * brightness the curve gave it, so an event reads as MORE colour, not as less.
 *
 *   light    the scene-linear colour that went into the curve (exposed, glare added)
 *   toned    what the curve made of it (linear, 0..1)
 *   amount   how much of the hue comes back (0 leaves the curve alone, 1 never whitens)
 *   deepen   how much further from grey the bright PALE values are pushed (0 none, 0.5 rich). A light
 *            that is already a strong colour is not pushed: two neighbouring ambers would be driven
 *            apart into an orange ring round a pink core
 *   pure     how saturated a light must be to count as coloured in full (0..1). A moon, a snowfield
 *            or a cloud top is nearly white and must stay so: under this it keeps the curve's own
 *            white, by degrees. Near 0 takes every tint there is.
 *   body     how much brightness a hue may give up to stay strong where it does not fit the display
 *            (0 none: it is eased toward grey instead; 1 all of it). For neon and hot thread, which
 *            are colour first; not for a moon, a snowfield or a sun
 *
 * The darks are left to the curve, whose own contrast colours them well (ACES deepens a night). The
 * brightness is the curve's, but for what `body` gives up. A hue that still will not fit the display
 * is eased toward grey, softly from KNEE of the way out, so nothing clips, no channel folds and no
 * edge shows where the display runs out. A light that is grey to begin with stays grey: a world
 * whose lights sum to white needs its lights changed, not its grade.
 */
import {
    Fn, clamp, dot, exp, float, max, min, mix, smoothstep, vec3,
} from 'three/tsl';

/**
 * Thin a bloom's veil: the wide, faint part of a glow lies over a whole scene as one grey film, and
 * in a surge it is what turns dark water and black sky to mud. `hold` (scene-linear, 0 = as it is)
 * is the glow that is let through by half: far under it the film is gone, far over it a light keeps
 * its halo. Raise it with the heat of play; at rest it is 0 and the picture is untouched.
 */
export const thinGlow = /* @__PURE__ */ Fn(([glow, hold]) => {
    const level = max(max(max(glow.x, glow.y), glow.z), 1e-5).toVar();
    return glow.mul(level.div(level.add(hold)));
}).setLayout({
    name: 'sh_thinGlow',
    type: 'vec3',
    inputs: [{ name: 'glow', type: 'vec3' }, { name: 'hold', type: 'float' }],
});

/**
 * How much of a green is let through: 1 for every other hue, down to `1 - hold` for a pure green.
 * A strong green kept at full brightness is the display's own primary, and reads as neon lime where
 * a world means fern, foxfire or malachite: multiply a `keepColour` amount and deepen by this in a
 * world that turns green. A turquoise, a teal and a gold are not greens and pass as they are.
 */
export const easeGreen = /* @__PURE__ */ Fn(([light, hold]) => {
    const c = clamp(light, 0.0, 60000.0).toVar();
    const lead = c.y.sub(max(c.x, c.z)).div(max(c.y, 1e-5));
    return hold.mul(smoothstep(0.15, 0.6, lead)).oneMinus();
}).setLayout({
    name: 'sh_easeGreen',
    type: 'float',
    inputs: [{ name: 'light', type: 'vec3' }, { name: 'hold', type: 'float' }],
});

/** How far out toward the display's edge a hue keeps its full strength before it is eased. */
const KNEE = 0.7;

export const keepColour = /* @__PURE__ */ Fn(([toned, light, amount, deepen, pure, body]) => {
    const weights = vec3(0.2126, 0.7152, 0.0722);
    // Half floats reach 65504: held under it, so an infinite texel cannot turn the ratio to NaN.
    const c = clamp(light, 0.0, 60000.0).toVar();
    const y = dot(toned, weights).toVar();
    const hued = c.mul(y.div(max(dot(c, weights), 1e-5))).toVar();
    const high = max(max(c.x, c.y), c.z).toVar();
    const purity = high.sub(min(min(c.x, c.y), c.z)).div(max(high, 1e-5)).toVar();
    const rich = deepen.mul(smoothstep(0.1, 0.55, y)).mul(float(1.0).sub(purity)).add(1.0);
    hued.assign(max(mix(vec3(y), hued, rich), vec3(0.0)));
    const top = max(max(hued.x, hued.y), hued.z).toVar();
    // A strong hue does not fit a high brightness: `body` gives up brightness for it.
    const give = mix(float(1.0), float(1.0).div(max(top, 1.0)), body).toVar();
    y.mulAssign(give);
    hued.mulAssign(give);
    top.mulAssign(give);
    // How far out the strongest channel stands: 0 at grey, 1 at the edge of the display.
    const out = max(top.sub(y), 0.0).div(max(float(1.0).sub(y), 1e-4)).toVar();
    const past = max(out.sub(KNEE), 0.0).toVar();
    // Up to KNEE as it is, past it along a curve that nears the edge and never crosses it.
    const eased = min(out, KNEE).add(exp(past.div(KNEE - 1.0)).oneMinus().mul(1.0 - KNEE));
    const fit = clamp(eased.div(max(out, 1e-4)), 0.0, 1.0);
    const share = amount.mul(smoothstep(0.0, max(pure, 1e-3), purity)).mul(smoothstep(0.015, 0.16, y));
    return mix(toned, mix(vec3(y), hued, fit), share);
}).setLayout({
    name: 'sh_keepColour',
    type: 'vec3',
    inputs: [
        { name: 'toned', type: 'vec3' },
        { name: 'light', type: 'vec3' },
        { name: 'amount', type: 'float' },
        { name: 'deepen', type: 'float' },
        { name: 'pure', type: 'float' },
        { name: 'body', type: 'float' },
    ],
});
