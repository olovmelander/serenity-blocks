/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Zen Garden's layout: where everything stands, as numbers. The garden's measures (the rake, the
 * wall, the breath ring), the stone lantern's stacked stones, the three stone groups and their
 * fracture planes, the maple branch over the corner, the hedge, the grove and the two pines beyond
 * the wall; and the one table of shader rows the world's loops read them from (createTables).
 * Metres on the ground, from the eye on the veranda, unless a comment says otherwise.
 */
import { Vector4 } from 'three/webgpu';
import { uniformArray } from 'three/tsl';

export const TAU = Math.PI * 2;
export const unit = (v) => {
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
};

/** The main stone's foot lands this far below the hero point (hero units), this far from the eye (m). */
export const HERO_Y = -0.12;
export const HERO_Z = 5;
/** The rake: tine spacing (m), ridge height (m), and the furrow profile's groove level. */
export const RAKE = 0.15;
export const RAKE_K = TAU / RAKE;
export const RELIEF = 0.11 * RAKE;
export const GROOVE = -1.22;
/** The rake draws this many rings round an island before the straight furrows begin (it ends in a groove). */
export const RING_ZONE = 3.5 * RAKE;
/** Sand-grain mirrors that glint (m). */
export const GRAIN = 0.024;
/** The back wall (m): distance, plaster height and its tiled cap. Clipped shrubs stand beyond it. */
export const WALL_Z = 13;
export const WALL_H = 0.8;
export const CAP_H = 0.3;
export const HEDGE_Z = 14.8;
/** The moss border at the near edge of the garden (m from the eye). */
export const BORDER_Z = 2.38;
/** The breath ring's distance from the main stone's moss (m): at rest and at full lungs. */
export const RING_REST = 0.32;
export const RING_FULL = 1.78;
/** The ring's light (m): its fine thread, the wide glow it lies in, how far its trail reaches. */
export const RING_THREAD = 0.075;
export const RING_GLOW = 0.6;
export const RING_TRAIL = 1.0;
/** How much brighter the sand the ring encloses lies. */
export const RING_POOL = 0.07;

/**
 * A stone lantern (a kasuga-doro) out in the garden, left of the main stone, on a moss island of its
 * own: x and depth (m), its scale, and the height of the flame in its own units (metres before scale).
 */
export const LANTERN = {
    x: -3.3, z: 9.7, scale: 1.32, flame: 1.125, tall: 1.63,
};
/** The lantern's moss island: the rake draws its rings round it as it does round the stones. */
export const LANTERN_ISLE = {
    c: [LANTERN.x, LANTERN.z + 0.04], r: [0.66, 0.5], yaw: 0.12, extra: 0,
};
/**
 * The lantern's stacked stones, bottom to top, in its own units: [from, to] height, the half-width
 * at the foot and at the top of each, whether it is six-sided (1) or turned round (0), its profile
 * (0 straight, 1 swept: the width changes fast at the foot and levels toward the top, 2 a ball), and
 * how far its ends curl up (the eaves and the roof's corners). Plinth, lotus base, post and its band,
 * the bowl under the platform, the platform, the fire box, the eaves, the roof, the jewel on its neck.
 */
const LANTERN_PARTS = [
    [0.0, 0.11, 0.3, 0.285, 1, 0, 0],
    [0.11, 0.19, 0.24, 0.13, 0, 1, 0],
    [0.19, 0.86, 0.088, 0.078, 0, 0, 0],
    [0.49, 0.545, 0.108, 0.108, 0, 0, 0],
    [0.86, 0.95, 0.1, 0.27, 0, 1, 0],
    [0.95, 0.995, 0.285, 0.285, 1, 0, 0],
    [0.995, 1.25, 0.175, 0.165, 1, 0, 0],
    [1.25, 1.295, 0.42, 0.405, 1, 0, 0.06],
    [1.295, 1.475, 0.385, 0.075, 1, 1, 0.06],
    [1.475, 1.505, 0.06, 0.045, 0, 0, 0],
    [1.5, 1.63, 0.076, 0.076, 0, 2, 0],
];
/** How much stronger than its plain inverse square the lantern's pool lies on the sand. */
export const LAMP_POOL = 3.2;

/**
 * Three stone groups, each on a moss island (ground ellipse: centre x/z, radii, turn; the main one
 * gets extra rings). A stone is one or two ellipsoids (centre, half-sizes, yaw, lean) split by
 * fracture planes (normal and offset in the stone's own frame): flat faces, sharp edges, and a ledge
 * where two meet. Metres; groups close in toward the middle on narrow screens.
 */
export const GROUPS = [
    {
        island: {
            c: [0.04, 5.0], r: [0.8, 0.62], yaw: 0.25, extra: 2,
        },
        rocks: [
            {
                c: [0.02, 0.26, 5.04],
                r: [0.44, 0.95, 0.38],
                yaw: 0.35,
                lean: -0.1,
                cuts: [[[0.35, 1, -0.25], 0.74], [[-1, 0.2, -0.4], 0.32], [[0.55, -0.1, -1], 0.28]],
            },
            {
                c: [-0.42, 0.06, 5.14],
                r: [0.37, 0.52, 0.31],
                yaw: -0.5,
                lean: 0.32,
                cuts: [[[-0.2, 1, 0.15], 0.37], [[-0.3, 0, -1], 0.24]],
            },
        ],
    },
    {
        island: {
            c: [-2.1, 3.75], r: [0.98, 0.62], yaw: 0.4, extra: 0,
        },
        rocks: [
            {
                c: [-2.22, -0.02, 3.78],
                r: [0.64, 0.36, 0.43],
                yaw: 0.5,
                lean: 0.07,
                cuts: [[[0.2, 1, 0.1], 0.33]],
            },
            {
                c: [-1.6, -0.02, 3.62],
                r: [0.24, 0.28, 0.21],
                yaw: 0.6,
                lean: 0.18,
                cuts: [[[0.9, 0.7, -0.3], 0.17]],
            },
        ],
    },
    {
        island: {
            c: [2.05, 8.0], r: [0.72, 0.56], yaw: -0.3, extra: 0,
        },
        rocks: [
            {
                c: [2.04, 0.14, 8.0],
                r: [0.37, 0.68, 0.33],
                yaw: -0.3,
                lean: 0.14,
                cuts: [[[0.5, 1, 0], 0.52], [[-1, 0, -0.3], 0.28]],
            },
            {
                c: [2.4, -0.02, 7.86],
                r: [0.28, 0.3, 0.25],
                yaw: 0.2,
                lean: -0.15,
                cuts: [[[-0.8, 0.75, -0.2], 0.2]],
            },
        ],
    },
];
/**
 * The widest the ring may reach at full lungs, per metre of the frame edge's slope across the sand:
 * an ellipse centred HERO_Z from the eye and this deep stays inside a line through the eye of slope s
 * while its half-width is at most s * RING_FIT.
 */
export const RING_FIT = Math.sqrt(HERO_Z ** 2 - (GROUPS[0].island.r[1] + RING_FULL) ** 2);
/** A small seeded generator, so the stones keep their shape from build to build. */
function seeded(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** Extra fracture planes round a stone: faces at spread headings, each shaving up to `shave` off its ellipsoid. */
function fractures(r, count, seed, shave) {
    const rand = seeded(seed);
    return Array.from({ length: count }, (_, i) => {
        const heading = (i / count) * TAU + rand() * 1.1;
        const rise = -0.25 + rand() * 1.0;
        const n = unit([Math.cos(heading) * Math.cos(rise), Math.sin(rise), Math.sin(heading) * Math.cos(rise)]);
        const extent = Math.hypot(n[0] * r[0], n[1] * r[1], n[2] * r[2]);
        return [n, extent * (1 - shave + rand() * shave * 0.75)];
    });
}
export const ROCKS = GROUPS.flatMap((group, g) => group.rocks.map((rock, i) => ({
    ...rock,
    group: g,
    home: group.island.c[0],
    cy: Math.cos(rock.yaw),
    sy: Math.sin(rock.yaw),
    cl: Math.cos(rock.lean),
    sl: Math.sin(rock.lean),
    // The main stone is the most broken; the low reclining stone is worn round.
    cuts: [
        ...rock.cuts.map(([n, h]) => [unit(n), h]),
        ...fractures(rock.r, i === 0 ? 5 : 3, 17 + g * 7 + i * 3, g === 1 ? 0.16 : 0.3),
    ],
})));
/**
 * A Japanese maple branch over the top-right corner, close to the lens (parallax 2.4): a bough and
 * five twigs as tapered segments [from, to, width at each] and their palmate leaves [centre, tip
 * heading, size, shade], in hero units from the screen's top-right corner. Seeded: it never changes.
 */
export const MAPLE_K = 2.4;
export const MAPLE = (() => {
    const rand = seeded(91);
    const bough = (t) => {
        const a = (1 - t) * (1 - t);
        const b = 2 * (1 - t) * t;
        const c = t * t;
        return [a * 0.12 + b * -0.3 + c * -0.86, a * -0.02 + b * 0.0 + c * -0.36];
    };
    const segments = [];
    for (let i = 0; i < 6; i++) {
        segments.push([bough(i / 6), bough((i + 1) / 6), 0.026 - i * 0.003, 0.026 - (i + 1) * 0.003]);
    }
    const leaves = [];
    // Where each twig leaves the bough, and where it reaches.
    const twigs = [
        [0.2, [0.02, -0.2]], [0.4, [-0.12, -0.22]], [0.6, [0.07, -0.19]], [0.8, [-0.16, -0.16]], [1.0, [-0.15, -0.06]],
    ];
    twigs.forEach(([at, off]) => {
        const from = bough(at);
        const to = [from[0] + off[0], from[1] + off[1]];
        segments.push([from, to, 0.008, 0.004]);
        const heading = Math.atan2(off[0], off[1]);
        for (let k = 0; k < 6; k++) {
            const along = 0.35 + rand() * 0.75;
            const centre = [
                from[0] + off[0] * along + (rand() - 0.5) * 0.11,
                from[1] + off[1] * along + (rand() - 0.5) * 0.08,
            ];
            // [centre, tip heading, size, brightness: leaves deeper in the spray sit in their neighbours' shade]
            leaves.push([centre, heading + (rand() - 0.5) * 1.9, 0.065 + rand() * 0.04, 0.45 + rand() * 0.55]);
        }
    });
    // The corner region the branch can reach (with room for sway and blur): the shader skips the rest.
    const reach = [
        ...segments.flatMap(([from, to, w0]) => [[from[0] - w0, from[1] - w0], [to[0] - w0, to[1] - w0]]),
        ...leaves.map(([c, , size]) => [c[0] - size, c[1] - size]),
    ];
    const left = Math.min(...reach.map((q) => q[0])) - 0.08;
    const low = Math.min(...reach.map((q) => q[1])) - 0.08;
    return {
        segments, leaves, left, low,
    };
})();

/** A bounding sphere per group (centre, radius) so the march only runs where a stone may be. */
export const BOUNDS = GROUPS.map((group) => {
    const centre = [0, 1, 2].map((i) => group.rocks.reduce((sum, rock) => sum + rock.c[i], 0) / group.rocks.length);
    const radius = Math.max(...group.rocks.map((rock) => (
        Math.hypot(...rock.c.map((c, i) => c - centre[i])) + Math.max(...rock.r))));
    return { centre, radius: radius + 0.08, home: group.island.c[0] };
});

/** The hedge's domes: two interleaved sets [slot width, seed, rise], each read at offsets -1, 0, 1. */
const DOMES = [[1.7, 4.7, 1.3], [2.6, 9.1, 1.15]].flatMap((set) => [-1, 0, 1].map((o) => [...set, o]));
/** The grove well beyond the wall (m from the eye): its crowns in the same form, far larger. */
export const GROVE_Z = 27;
const CROWNS = [[4.3, 2.9, 2.0], [6.7, 7.3, 2.4]].flatMap((set) => [-1, 0, 1].map((o) => [...set, o]));
/** Its cedars: one may stand in each slot this wide (m). */
export const SPIRE = 3.1;
/**
 * Two old garden pines just beyond the hedge, cloud-pruned: x of the foot (m; they close in with the
 * stones on narrow screens), a trunk and limbs as tapered segments [from, to, width at each] and the
 * pads of needles their limbs carry [centre, half-width, half-height], all in metres from the foot.
 * A pad is domed above and cut nearly flat below. The first stands toward the light: its crown's
 * shadow lies across the far sand, round the lantern.
 */
export const PINE_Z = 15.6;
export const PINES = [
    {
        x: 1.9,
        limbs: [
            [[0, 0], [-0.25, 1.6], 0.2, 0.17], [[-0.25, 1.6], [0.15, 3.2], 0.17, 0.13],
            [[0.15, 3.2], [-0.45, 4.6], 0.13, 0.09], [[-0.45, 4.6], [-0.2, 5.8], 0.09, 0.05],
            [[-0.2, 1.75], [-1.5, 2.2], 0.09, 0.06], [[-1.5, 2.2], [-2.7, 2.08], 0.06, 0.035],
            [[-0.05, 2.3], [0.9, 2.6], 0.07, 0.04], [[0.1, 3.1], [-0.9, 3.3], 0.07, 0.04],
            [[-0.1, 3.6], [0.75, 3.75], 0.06, 0.035],
        ],
        pads: [
            [-1.6, 2.5, 0.85, 0.34], [-2.75, 2.3, 0.7, 0.3], [0.95, 2.8, 0.75, 0.32], [-0.9, 3.55, 0.9, 0.38],
            [0.8, 3.95, 0.8, 0.36], [-0.6, 4.8, 0.95, 0.42], [-1.05, 5.35, 0.55, 0.3], [0.05, 5.8, 0.8, 0.45],
        ],
    },
    {
        x: -7.6,
        limbs: [
            [[0, 0], [0.3, 1.5], 0.19, 0.16], [[0.3, 1.5], [0.1, 2.9], 0.16, 0.12],
            [[0.1, 2.9], [0.55, 4.2], 0.12, 0.08], [[0.55, 4.2], [0.4, 5.1], 0.08, 0.05],
            [[0.25, 1.7], [-1.0, 2.1], 0.08, 0.05], [[-1.0, 2.1], [-2.0, 2.0], 0.05, 0.03],
            [[0.2, 2.4], [1.0, 2.75], 0.07, 0.04], [[0.15, 3.2], [-0.5, 3.5], 0.06, 0.035],
        ],
        pads: [
            [-1.1, 2.4, 0.8, 0.32], [-2.1, 2.2, 0.6, 0.27], [1.05, 2.95, 0.7, 0.3], [-0.6, 3.7, 0.8, 0.36],
            [0.9, 3.9, 0.7, 0.32], [0.6, 4.7, 0.85, 0.4], [0.3, 5.35, 0.7, 0.38],
        ],
    },
].map((pine) => ({
    ...pine,
    // How far a pine reaches from its foot, and how tall it stands: the shader skips the rest.
    reach: Math.max(...pine.pads.map(([x, , rx]) => Math.abs(x) + rx)) + 0.25,
    top: Math.max(...pine.pads.map(([, y, , ry]) => y + ry)) + 0.2,
}));
/** No pine's shadow reaches nearer the eye than this (m), however low the light stands in any air. */
export const PINE_SHADE_FROM = 4.5;

/**
 * Everything the shader repeats (stones, hedge domes, grove crowns, the pines' limbs and pads, the
 * lantern's stones, maple segments and leaves), as shader data read in loops: each loop body
 * compiles once instead of once per item. All of it lives in ONE uniform array (every array is a
 * uniform buffer, and a stage may bind only 12): blocks of vec4 rows, `stride` rows per item;
 * `row(block, i, k)` reads row k of item i. `MOON_DIR` is the key light's first direction (a unit
 * vector toward it); `setLight` turns it afterwards.
 */
export function createTables(MOON_DIR) {
    const rows = [];
    const block = (items, ...pack) => {
        const offset = rows.length;
        items.forEach((item, index) => pack.forEach((fn) => rows.push(new Vector4(...fn(item, index)))));
        return { offset, stride: pack.length, count: items.length };
    };
    const rocks = block(
        ROCKS,
        (rock) => [...rock.c, rock.home],
        (rock) => [rock.cy, rock.sy, rock.cl, rock.sl],
        (rock) => [...rock.r, Math.min(...rock.r)],
        // The key light's ray in the rock's scaled frame, and its squared length (setLight writes it).
        () => [0, 1, 0, 1],
    );
    /**
     * Turn the key light (a unit vector toward it): each stone's row of the ray in its own scaled
     * frame is rewritten in place, so the shadows on the sand follow it. Allocates nothing.
     */
    const setLight = (x, y, z) => {
        for (let i = 0; i < ROCKS.length; i++) {
            const rock = ROCKS[i];
            const x1 = x * rock.cy - z * rock.sy;
            const lx = (x1 * rock.cl + y * rock.sl) / rock.r[0];
            const ly = (y * rock.cl - x1 * rock.sl) / rock.r[1];
            const lz = (x * rock.sy + z * rock.cy) / rock.r[2];
            rows[rocks.offset + i * rocks.stride + 3].set(lx, ly, lz, lx * lx + ly * ly + lz * lz);
        }
    };
    setLight(...MOON_DIR);
    const domes = block(DOMES, (dome) => dome);
    const crowns = block(CROWNS, (crown) => crown);
    const pines = PINES.map((pine) => ({
        limbs: block(
            pine.limbs,
            ([from, to]) => [...from, ...to],
            ([from, to, w0, w1]) => [w0, w1, (to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2, 0],
        ),
        pads: block(pine.pads, ([x, y, rx, ry]) => [x, y, rx * 1.2, ry * 1.25]),
    }));
    // A part's top half-width is stored negative when its sides sweep in on a curve (all are > 0).
    const parts = block(
        LANTERN_PARTS,
        ([from, to, w0, w1]) => [from, to, w0, w1],
        ([, , , , sided, sweep, curl]) => [sided, sweep, curl, 0],
    );
    const segments = block(
        MAPLE.segments,
        ([from, to]) => [...from, ...to],
        ([from, to, w0, w1]) => [w0, w1, (to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2, 0],
    );
    const leaves = block(
        MAPLE.leaves,
        ([c, heading, size]) => [...c, heading, size],
        // (Its brightness, its flutter's pace and phase, and how far its red leans to the mood's second leaf colour.)
        ([, , , bright], index) => [bright, 0.6 + (index % 5) * 0.11, index * 1.7, ((index * 0.618) % 1) ** 2],
    );
    const data = uniformArray(rows, 'vec4');
    const row = (at, i, k = 0) => data.element(i.mul(at.stride).add(at.offset + k));
    return {
        rocks, domes, crowns, pines, parts, segments, leaves, row, setLight,
    };
}
