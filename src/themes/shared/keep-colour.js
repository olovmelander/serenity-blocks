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
 *
 * The darks are left to the curve, whose own contrast colours them well (ACES deepens a night). The
 * brightness is the curve's throughout, and a hue that will not fit the display at that
 * brightness is eased toward grey, softly from KNEE of the way out, so nothing clips, no channel
 * folds and no edge shows where the display runs out. A light
 * that is grey to begin with stays grey: a world whose lights sum to white needs its lights
 * changed, not its grade.
 */
import {
    Fn, clamp, dot, exp, float, max, min, mix, smoothstep, vec3,
} from 'three/tsl';

/** How far out toward the display's edge a hue keeps its full strength before it is eased. */
const KNEE = 0.7;

export const keepColour = /* @__PURE__ */ Fn(([toned, light, amount, deepen, pure]) => {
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
    ],
});
