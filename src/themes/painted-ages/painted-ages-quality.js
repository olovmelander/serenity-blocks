/**
 * Painted Ages — content budgets per quality tier. Every tier keeps the land, the light, the
 * hours and every gameplay beat; the tiers scale the mesh, the flutes, the shadow targets, the
 * cloud layers and the fixed effect pools.
 *
 *   fanCols × fanRows  land mesh posts
 *   flutes             rill octaves near the eye (0 = the baked slopes only)
 *   shadow             sun-visibility target edge per field; shadowSteps their march
 *   clouds             1 = ten samples through each bank, 2 = sixteen, extra surface detail and high cirrus
 *   banks              number of cumulus banks around the horizon
 *   motes              shared particle budget, including mica sprays, rain and paper lanterns
 *   props              spacing of the prayer flags and density and detail of poplar rows
 *                      (painted-ages-life.js POPLAR_COUNT). All tiers share the pavilion mesh.
 *   poplarShade        the poplars' shadow map: its texel (metres; the map's longest edge caps
 *                      it at 2048) and the taps a reader takes (1, or 4 for a soft edge)
 *   pilgrims           the people drawn on the walk to the temple, whole companies of them
 *                      (painted-ages-pilgrim-plan.js), and how many are out at once
 *   vultures           the most bearded vultures a thermal has (painted-ages-vultures.js; the
 *                      close pass's one bird is drawn besides)
 */
const tier = (o) => Object.freeze({ ...o, shadow: Object.freeze(o.shadow) });

/** The poplars' shadow map per tier. */
const POPLAR_SHADE = Object.freeze({
    Minimal: Object.freeze({ texel: 2.4, taps: 1 }),
    Low: Object.freeze({ texel: 1.8, taps: 4 }),
    Medium: Object.freeze({ texel: 1.5, taps: 4 }),
    High: Object.freeze({ texel: 1.2, taps: 4 }),
    Ultra: Object.freeze({ texel: 1.2, taps: 4 }),
    Extreme: Object.freeze({ texel: 1.2, taps: 4 }),
});

const TIERS = Object.freeze({
    Minimal: tier({
        fanCols: 220,
        fanRows: 200,
        flutes: 0,
        shadow: { near: 256, mid: 128, far: 64 },
        shadowSteps: 22,
        clouds: 1,
        banks: 5,
        motes: 256,
        props: 0,
        pixelRatioCap: 0.7,
    }),
    Low: tier({
        fanCols: 300,
        fanRows: 270,
        flutes: 0,
        shadow: { near: 384, mid: 192, far: 96 },
        shadowSteps: 28,
        clouds: 1,
        banks: 7,
        motes: 512,
        props: 1,
        pixelRatioCap: 0.85,
    }),
    Medium: tier({
        fanCols: 420,
        fanRows: 380,
        flutes: 1,
        shadow: { near: 512, mid: 256, far: 128 },
        shadowSteps: 34,
        clouds: 2,
        banks: 9,
        motes: 1024,
        props: 1,
        pixelRatioCap: 1.0,
    }),
    High: tier({
        fanCols: 560,
        fanRows: 500,
        flutes: 2,
        shadow: { near: 768, mid: 384, far: 192 },
        shadowSteps: 42,
        clouds: 2,
        banks: 10,
        motes: 2048,
        props: 2,
        pixelRatioCap: 1.15,
    }),
    Ultra: tier({
        fanCols: 680,
        fanRows: 600,
        flutes: 2,
        shadow: { near: 1024, mid: 512, far: 256 },
        shadowSteps: 48,
        clouds: 2,
        banks: 10,
        motes: 3072,
        props: 2,
        pixelRatioCap: 1.35,
    }),
    Extreme: tier({
        fanCols: 800,
        fanRows: 700,
        flutes: 2,
        shadow: { near: 1024, mid: 512, far: 256 },
        shadowSteps: 56,
        clouds: 2,
        banks: 10,
        motes: 4096,
        props: 2,
        pixelRatioCap: 1.6,
    }),
});

/** The most vultures a thermal has per tier. */
const VULTURES = Object.freeze({
    Minimal: 2, Low: 2, Medium: 3, High: 3, Ultra: 4, Extreme: 4,
});

/** The people on the walk per tier: [drawn, out at once]. */
const PILGRIMS = Object.freeze({
    Minimal: [5, 5], Low: [7, 7], Medium: [10, 9], High: [13, 11], Ultra: [16, 13], Extreme: [18, 14],
});

export const QUALITY = Object.freeze(Object.fromEntries(Object.entries(TIERS)
    .map(([name, o]) => [name, Object.freeze({
        ...o, poplarShade: POPLAR_SHADE[name], vultures: VULTURES[name], pilgrims: PILGRIMS[name][0], pilgrimsOut: PILGRIMS[name][1],
    })])));

export const QUALITY_NAMES = Object.freeze(Object.keys(QUALITY));

export function tierFor(quality) {
    return QUALITY[quality] || QUALITY.High;
}
