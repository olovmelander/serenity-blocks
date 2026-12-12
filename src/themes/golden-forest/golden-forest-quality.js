/**
 * Golden Forest — one table for everything a quality tier scales.
 *
 * groveTrees / farTrees   modelled conifers beyond the hand-placed ones / sprite trees on the
 *                         far shores
 * canopyTrees             of those far trees, how many seed the shoreline and headlands
 * foliage                 share of each tree's needle sprays that are instanced (survivors
 *                         grow to keep crowns closed)
 * limbs                   draw limbs beyond the framing spruce
 * shadowMap               size of the one static sun shadow map
 * reeds .. rocks          instanced shore detail
 * sparks                  fireflies (ambient plus the hidden event reserve)
 * motes, birds, mist      sunlit dust, the flock, mist banks on the water
 * smoke                   sheets of wisps smoking off the water
 * flurry, puffs           what the events throw: drops, sparks, pollen and falling gold in one
 *                         draw, and the pollen clouds off the crowns
 * ripples                 rings the lake can carry at once
 * reflection              resolution scale of the lake's planar mirror
 * godrays, godraysScale   raymarch steps and resolution of the volumetric sun shafts
 *                         (0 leaves a warmer haze toward the sun instead)
 * ribbons                 light ribbons a long combo draws across the sky
 * bloomScale, post        the RenderPipeline (off: the scene is drawn directly with ACES)
 */
const COLUMNS = ['groveTrees', 'farTrees', 'canopyTrees', 'foliage', 'limbs', 'shadowMap', 'reeds', 'grass', 'rocks',
    'sparks', 'motes', 'birds', 'mist', 'ripples', 'reflection', 'godrays', 'godraysScale', 'ribbons', 'bloomScale',
    'post', 'smoke', 'flurry', 'puffs'];
const ROWS = {
    Extreme: [46, 1260, 420, 1, true, [4096, 2048], 2600, 5200, 70, 3400, 520, 140, 6, 10, 0.75, 40, 0.5, 4, 0.5, true,
        2, 1400, 36],
    Ultra: [40, 1080, 360, 1, true, [4096, 2048], 2200, 4400, 60, 2800, 420, 110, 6, 10, 0.6, 32, 0.5, 4, 0.5, true,
        2, 1200, 30],
    High: [34, 900, 300, 0.86, true, [2048, 1024], 1800, 3400, 52, 2200, 320, 84, 5, 8, 0.5, 26, 0.5, 3, 0.45, true,
        2, 1000, 30],
    Medium: [26, 660, 220, 0.62, true, [2048, 1024], 1100, 2000, 40, 1400, 200, 56, 4, 6, 0.4, 16, 0.35, 3, 0.35, true,
        1, 640, 18],
    Low: [18, 560, 140, 0.4, false, [1024, 512], 520, 900, 26, 800, 110, 30, 3, 4, 0.3, 0, 0, 2, 0, false, 0, 360, 0],
    Minimal: [12, 450, 90, 0.28, false, [1024, 512], 260, 420, 16, 420, 60, 0, 2, 4, 0.22, 0, 0, 2, 0, false,
        0, 200, 0],
};

export const GOLDEN_FOREST_TIERS = Object.freeze(Object.fromEntries(Object.entries(ROWS).map(([name, row]) => [
    name,
    Object.freeze(Object.fromEntries(COLUMNS.map((key, index) => [key, row[index]]))),
])));

export function goldenForestTier(quality) {
    return GOLDEN_FOREST_TIERS[quality] || GOLDEN_FOREST_TIERS.High;
}
