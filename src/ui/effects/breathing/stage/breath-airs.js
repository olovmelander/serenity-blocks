/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Airs: how a breathing world turns while you breathe in it.
 *
 * A mood (stage/breath-moods.js) is the version of a world a visit shows; it is fixed when the
 * world is built. An air is a state of that mood's light, colour and weather, and a world passes
 * slowly from one to the next for as long as the practice runs: the moon climbs, a veil of cloud
 * comes over, the curtains turn from green to rose. So a world never looks the same for long, and
 * never changes fast enough to pull the eye from the breath.
 *
 * A world lists its airs as plain objects with the same fields (numbers, or arrays of 2 to 4
 * numbers: colours are linear RGB). createAirs() makes one uniform per field and, each frame,
 * writes the blend of the two airs the clock stands between:
 *
 *     const airs = createAirs([
 *         { id: 'clear', haze: 0.2, sky: [0.01, 0.02, 0.05] },
 *         { id: 'veiled', haze: 0.7, sky: [0.02, 0.03, 0.06] },
 *     ], { seconds: 70 });
 *     ... airs.u.haze, airs.u.sky ...            // nodes, used like any uniform
 *     update(frame) { airs.update(frame.air, frame.seed); }
 *
 * The clock rests on an air for a share of its period and then melts into the next (smoothstep),
 * so every air is seen pure for a while; it is a function of the air clock alone, so a seek lands
 * on the same light. The first air is the mood as its poster shows it. A visit's seed decides
 * which way round the airs go and how soon the first one starts to turn, so two visits to one
 * mood do not change at the same breath; seed 0.5 (captures, posters) goes forward from a full rest.
 *
 * Blends are straight mixes: keep neighbouring airs near each other in hue (violet straight to
 * amber passes through grey), or give the air between them the colour the melt should pass.
 * Everything an air changes must stay calm at every point of the melt: check the half-way frame.
 */
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** Seconds one air lasts, rest and melt together. */
export const AIR_SECONDS = 64;
/** The share of that time an air rests, pure, before it starts to melt into the next. */
export const AIR_REST = 0.42;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const VECTORS = { 2: THREE.Vector2, 3: THREE.Vector3, 4: THREE.Vector4 };
const AXES = ['x', 'y', 'z', 'w'];

/**
 * How far the air clock has turned by `seconds`: the whole part counts the airs passed, the
 * fraction is the melt into the next (0 through the rest, then eased). Never runs backward.
 * @param {number} seconds
 * @param {number} [period] seconds an air lasts
 * @param {number} [rest] the share of the period it rests (0..1)
 */
export function airDrift(seconds, period = AIR_SECONDS, rest = AIR_REST) {
    const turns = Math.max(0, Number(seconds) || 0) / Math.max(1e-6, period);
    const whole = Math.floor(turns);
    const still = clamp01(rest);
    const melt = still >= 1 ? 0 : clamp01((turns - whole - still) / (1 - still));
    return whole + melt * melt * (3 - 2 * melt);
}

/**
 * @param {ReadonlyArray<Record<string, any>>} airs the airs, the mood's own look first; every air
 *   carries the same fields (`id` and `name` are labels, not fields)
 * @param {{seconds?: number, rest?: number}} [options]
 */
export function createAirs(airs, { seconds = AIR_SECONDS, rest = AIR_REST } = {}) {
    if (!Array.isArray(airs) || airs.length === 0) throw new Error('createAirs: a world needs at least one air');
    const fields = Object.keys(airs[0]).filter((key) => key !== 'id' && key !== 'name');
    const sizes = fields.map((key) => (Array.isArray(airs[0][key]) ? airs[0][key].length : 0));
    airs.forEach((air, index) => fields.forEach((key, f) => {
        const value = air[key];
        const size = Array.isArray(value) ? value.length : 0;
        const numeric = size ? value.every(Number.isFinite) : Number.isFinite(value);
        if (size !== sizes[f] || !numeric || (size && !VECTORS[size])) {
            throw new Error(`createAirs: air ${air.id ?? index} has a bad "${key}"`);
        }
    }));
    /** One uniform node per field. */
    const u = {};
    /** The blended values this frame, for a world's own CPU work (a number, or an array filled in place). */
    const now = {};
    fields.forEach((key, f) => {
        const value = airs[0][key];
        u[key] = sizes[f] ? uniform(new VECTORS[sizes[f]](...value)) : uniform(value);
        now[key] = sizes[f] ? [...value] : value;
    });
    const state = { from: 0, to: 0, melt: 0 };
    const count = airs.length;

    /**
     * Stand the airs where the air clock is. Allocates nothing.
     * @param {number} airSeconds the host's air clock (frame.air)
     * @param {number} [seed] the visit's seed (frame.seed)
     */
    function update(airSeconds, seed = 0.5) {
        const visit = clamp01(Number.isFinite(seed) ? seed : 0.5);
        // The first air starts to turn up to 60 % of a rest sooner; seed 0.5 waits the whole rest.
        const lead = ((visit * 2) % 1) * rest * 0.6 * seconds;
        const phase = airDrift(Math.max(0, airSeconds) + lead, seconds, rest);
        const whole = Math.floor(phase);
        const melt = phase - whole;
        const step = visit < 0.5 ? -1 : 1;
        const from = (((whole * step) % count) + count) % count;
        const to = ((((whole + 1) * step) % count) + count) % count;
        state.from = from;
        state.to = to;
        state.melt = melt;
        for (let f = 0; f < fields.length; f++) {
            const key = fields[f];
            const a = airs[from][key];
            const b = airs[to][key];
            const size = sizes[f];
            if (!size) {
                const value = a + (b - a) * melt;
                now[key] = value;
                u[key].value = value;
            } else {
                const out = now[key];
                const target = u[key].value;
                for (let i = 0; i < size; i++) {
                    out[i] = a[i] + (b[i] - a[i]) * melt;
                    target[AXES[i]] = out[i];
                }
            }
        }
        return state;
    }

    update(0, 0.5);
    return {
        u, now, state, update, count, seconds, rest,
    };
}
