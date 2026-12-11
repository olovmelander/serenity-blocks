// @ts-check
/**
 * @fileoverview THE REEF RIDES IN THE WORLD'S BAKE (2026-12-11).
 *
 * The island's underwater flank (odyssey-ocean-reef.js: the kelp tower, the sea stacks, the
 * boulders, the coral and the kelp) was planted and turned into its meshes' arrays on the page's
 * thread at every launch, while the world was being made: 233,000 vertices of rock and coral on
 * the high lane, each one lit by the gardens round it, and 24,000 of kelp. Run cold that is 87 ms
 * (the plan 14, the rock 67, the kelp 6), and it comes out the same every time: it reads the
 * bed's heights, the rail, the sea level, the quality lane and the lean of the sun's shafts.
 *
 * So it is a plate of the world's bake (odyssey-world-bake-loader.js), `reef`: a first launch
 * makes it in a worker once the relief is whole, it is kept in IndexedDB with the rest, and
 * every later launch reads it back. The sea's scenery (odyssey-ocean-scenery.js) takes the plate
 * only when it was made for exactly what the scenery was asked for (`reefDataFits`: the same
 * open-water points, sea level, lane and light), and plants the reef itself otherwise, as it
 * always has: a test, the playground, a world with no bake. The numbers are the same either way.
 *
 * No three here (the worker must not load the renderer).
 */

import {
    buildReefKelpData, buildReefRockData, openWaterRail, planOceanReef,
} from './odyssey-ocean-reef.js';

/**
 * What the reef is made from.
 * @typedef {object} ReefBakeRequest
 * @property {{x: number, y: number, z: number}[]} rail the journey's rail samples (the world's `railSamples`)
 * @property {number} seaLevel
 * @property {string} quality the world's lane: 'high' | 'low'
 * @property {number[]} toLight unit vector up the sun's shafts (the scenery's `oceanShaftUp`)
 */

/**
 * The plate: what it was made for (`inputs`; `water` is the open-water points it found, x y z
 * each), the plan, and the two meshes' arrays. A rail with too little open water has no reef:
 * the plan and the arrays are then null.
 * @typedef {object} ReefData
 * @property {{quality: string, seaLevel: number, toLight: number[], water: Float64Array}} inputs
 * @property {ReturnType<typeof planOceanReef>|null} plan
 * @property {ReturnType<typeof buildReefRockData>|null} rock
 * @property {ReturnType<typeof buildReefKelpData>|null} kelp
 */

/**
 * The fewest open-water points the world plants a reef round (createOdysseyWorld builds the
 * sea's scenery only past this many).
 */
export const REEF_MIN_OPEN_WATER = 3;

/**
 * The reef, planted and turned into arrays: the bake's job (a worker's, or the synchronous
 * twin's).
 * @param {ReefBakeRequest} request
 * @param {(x: number, z: number) => number} heightAt the bed's CPU mirror
 * @returns {ReefData}
 */
export function bakeReefData(request, heightAt) {
    const {
        rail, seaLevel, quality, toLight,
    } = request;
    const open = openWaterRail(rail, heightAt, seaLevel);
    const water = new Float64Array(open.length * 3);
    open.forEach((point, i) => {
        water[i * 3] = point.x;
        water[(i * 3) + 1] = point.y;
        water[(i * 3) + 2] = point.z;
    });
    const inputs = {
        quality, seaLevel, toLight: [toLight[0], toLight[1], toLight[2]], water,
    };
    if (open.length < REEF_MIN_OPEN_WATER) {
        return {
            inputs, plan: null, rock: null, kelp: null,
        };
    }
    const plan = planOceanReef({
        heightAt, rail: open, seaLevel, quality,
    });
    return {
        inputs, plan, rock: buildReefRockData(plan, toLight), kelp: buildReefKelpData(plan),
    };
}

/**
 * The plate's buffers, for a message's transfer list.
 * @param {ReefData} reef
 * @returns {ArrayBufferLike[]}
 */
export function reefDataBuffers(reef) {
    const { rock, kelp } = reef;
    return [
        reef.inputs.water.buffer,
        ...(rock ? [rock.positions.buffer, rock.normals.buffer, rock.colours.buffer, rock.life.buffer, rock.light.buffer] : []),
        ...(kelp ? [kelp.positions.buffer, kelp.colours.buffer, kelp.kelp.buffer] : []),
    ];
}

/** @param {unknown} value @param {number} length */
const isFloats = (value, length) => value instanceof Float32Array && value.length === length;

/**
 * Whether `reef` has the plate's shape: what a kept copy must pass before it is believed.
 * @param {any} reef
 * @returns {boolean}
 */
export function isReefData(reef) {
    const {
        inputs, plan, rock, kelp,
    } = reef || {};
    if (!inputs || typeof inputs.quality !== 'string' || !Number.isFinite(inputs.seaLevel)
        || !Array.isArray(inputs.toLight) || inputs.toLight.length !== 3
        || !(inputs.water instanceof Float64Array) || inputs.water.length % 3 !== 0) return false;
    if (plan === null) return rock === null && kelp === null;
    const lists = ['pinnacles', 'boulders', 'mounds', 'corals', 'stipes', 'lights', 'spots'];
    if (!plan || !lists.every((list) => Array.isArray(plan[list]))) return false;
    const rocks = (rock?.positions?.length ?? -3) / 3;
    const fronds = (kelp?.positions?.length ?? -3) / 3;
    return Number.isInteger(rocks) && rocks >= 0
        && isFloats(rock.positions, rocks * 3) && isFloats(rock.normals, rocks * 3)
        && isFloats(rock.colours, rocks * 3) && isFloats(rock.life, rocks * 3)
        && rock.light instanceof Uint8Array && rock.light.length === rocks * 4
        && Number.isInteger(fronds) && fronds >= 0
        && isFloats(kelp.positions, fronds * 3) && isFloats(kelp.colours, fronds * 3)
        && isFloats(kelp.kelp, fronds * 4);
}

/**
 * Whether a plate is the reef this scenery would plant itself: made for the same open-water
 * points, sea level, lane and light. Compared exactly; a plate made for anything else is not
 * used.
 * @param {any} reef
 * @param {{rail: {x: number, y: number, z: number}[], seaLevel: number, quality: string, toLight: number[]}} asked
 *   `rail` is the open-water rail the scenery is handed
 * @returns {boolean}
 */
export function reefDataFits(reef, {
    rail, seaLevel, quality, toLight,
}) {
    if (!isReefData(reef) || !reef.plan) return false;
    const { inputs } = reef;
    if (inputs.quality !== quality || inputs.seaLevel !== seaLevel) return false;
    if (inputs.toLight.some((/** @type {number} */ v, /** @type {number} */ i) => v !== toLight[i])) return false;
    if (inputs.water.length !== rail.length * 3) return false;
    return rail.every((point, i) => inputs.water[i * 3] === point.x
        && inputs.water[(i * 3) + 1] === point.y
        && inputs.water[(i * 3) + 2] === point.z);
}
