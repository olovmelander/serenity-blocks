/**
 * Abyme — the living world (the 2026-12 pass): what turns by itself, what each event of play
 * does, and that all of it holds under fast play. A real world in a scene with no renderer,
 * stepped at 60 fps; every check is a relation, not a tuning number.
 *
 * The fast-play probe is the part screenshots cannot show: a scripted session of hard drops
 * every 0.2 s with clears, quads, twists, back-to-backs, cascades, perfect clears, levels and
 * game overs on top of one another, reading every uniform the trace is drawn with each frame.
 */
import {
    afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import {
    ABYME, DIVE_POINT, FALL_HEIGHT, LANDINGS_KEPT,
} from '../../src/themes/abyme/abyme-core.js';
import { MOODS } from '../../src/themes/abyme/abyme-moods.js';
import { ANIM_ROWS, LANDING_ROWS, WAVE_SLOTS } from '../../src/themes/abyme/abyme-trace.js';
import { AbymeWorld, ORBIT_SECONDS, TIDE_SECONDS } from '../../src/themes/abyme/abyme-world.js';

const STEP = 1 / 60;
const SHAPES = {
    I: [[1, 1, 1, 1]], O: [[1, 1], [1, 1]], T: [[0, 1, 0], [1, 1, 1]], L: [[0, 0, 1], [1, 1, 1]],
};

let world;
let camera;

function build() {
    camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.001, 100);
    world = new AbymeWorld({ scene: new THREE.Scene(), camera });
    world.setViewport(1600, 900);
    return world;
}

function run(seconds, each) {
    const frames = Math.round(seconds / STEP);
    for (let i = 0; i < frames; i += 1) {
        const time = world.time + STEP;
        each?.(time, i);
        world.update(time, STEP);
    }
}

function lockAt(column, type = 'T', drop = 14) {
    const shape = SHAPES[type];
    const cells = [];
    shape.forEach((line, r) => line.forEach((on, c) => {
        if (on) cells.push([column + c, 22 - (shape.length - 1) + r]);
    }));
    world.lock(cells, 3, { drop });
}

/** Every number the trace and the post are drawn with, flat. */
function drawnNumbers() {
    const out = [];
    for (const uniform of Object.values(world.uniforms)) {
        const value = uniform.value ?? uniform.array;
        if (typeof value === 'number') out.push(value);
        else if (Array.isArray(value)) value.forEach((row) => out.push(...row.toArray()));
        else if (value?.isColor) out.push(value.r, value.g, value.b);
        else if (typeof value?.toArray === 'function') out.push(...value.toArray());
    }
    const post = world.getPostState();
    out.push(post.flash, post.rush, post.glory, post.heat, ...post.pulse, ...post.rushAt);
    out.push(...camera.position.toArray(), ...camera.quaternion.toArray());
    return out;
}

/** mulberry32, seeded: the probe's own dice. */
function dice(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

beforeEach(() => build());
afterEach(() => world?.dispose());

describe('Abyme moods', () => {
    it('sets every light against a glow of another hue in the depths', () => {
        expect(MOODS.length).toBeGreaterThanOrEqual(7);
        for (const mood of MOODS) {
            for (const key of ['light', 'sky', 'horizon', 'haze', 'fog', 'abyss', 'key', 'stone']) {
                expect(mood[key], `${mood.name}.${key}`).toHaveLength(3);
            }
            // The abyss is not the light's own hue: their strongest channels differ.
            const top = (rgb) => rgb.indexOf(Math.max(...rgb));
            expect(top(mood.abyss), mood.name).not.toBe(top(mood.light));
            // The stone stays black in every light.
            expect(Math.max(...mood.stone), mood.name).toBeLessThan(0.03);
        }
    });
});

describe('Abyme by the clock', () => {
    it('circles the keystone at a steady distance and never comes down among falling stone', () => {
        const start = world.eye.slice();
        const radius = () => Math.hypot(world.restEye[0] - DIVE_POINT[0], world.restEye[1] - DIVE_POINT[1]);
        const bearing = () => Math.atan2(world.restEye[1] - DIVE_POINT[1], world.restEye[0] - DIVE_POINT[0]);
        const b0 = bearing();
        let lowest = Infinity;
        let nearest = Infinity;
        let farthest = 0;
        run(ORBIT_SECONDS / 4, () => {
            lowest = Math.min(lowest, world.restEye[2]);
            nearest = Math.min(nearest, radius());
            farthest = Math.max(farthest, radius());
        });
        // A quarter of the way round, and the crane kept it within its two poses.
        const turned = ((bearing() - b0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        expect(Math.abs(turned)).toBeGreaterThan(1.3);
        expect(Math.abs(turned)).toBeLessThan(1.9);
        expect(farthest / nearest).toBeLessThan(1.25);
        // The rest eye stays above the top of a piece falling from its full height.
        expect(lowest).toBeGreaterThan(ABYME.BLOCK + FALL_HEIGHT + 0.5);
        expect(world.eye).not.toEqual(start);
    });

    it('holds the orbit and the crane still under reduced motion', () => {
        world.setReducedMotion(true);
        run(1);
        const before = world.restEye.slice();
        run(30);
        expect(world.restEye[0]).toBeCloseTo(before[0], 6);
        expect(world.restEye[1]).toBeCloseTo(before[1], 6);
        expect(world.restEye[2]).toBeCloseTo(before[2], 6);
    });

    it('sends a tide of light through the seams with no play at all', () => {
        run(TIDE_SECONDS + 1);
        expect(world.getDiagnostics().waves).toBeGreaterThan(0);
        // It eases in: never at full strength in its first frames.
        const levels = world.uniforms.waves.array.map((row) => row.y);
        expect(Math.max(...levels)).toBeGreaterThan(0);
        expect(Math.max(...levels)).toBeLessThanOrEqual(0.35);
    });
});

describe('Abyme events', () => {
    it('keeps the last landings alight together: a new one never cuts the one before', () => {
        run(1);
        const anchor = 2;
        const flareSum = () => {
            let sum = 0;
            for (let k = 0; k < LANDING_ROWS; k += 1) {
                const row = world.uniforms.anim.array[anchor * ANIM_ROWS + 4 + k];
                if (row.y >= 0) sum += Math.exp(-row.y * 2.4);
            }
            return sum;
        };
        let worstDrop = 0;
        let previous = flareSum();
        let most = 0;
        run(8, (time, frame) => {
            if (frame % 13 === 0) lockAt(frame % 7, 'T', 16); // a hard drop every 0.22 s
            const now = flareSum();
            worstDrop = Math.max(worstDrop, previous - now);
            previous = now;
            most = Math.max(most, world.echo.slots[anchor].landings.length);
        });
        expect(most).toBeGreaterThan(1);
        expect(most).toBeLessThanOrEqual(LANDINGS_KEPT);
        // The light of the landings never falls by more than a fraction of one flare in a frame
        // (one slot per scale cut 0.6 of a flare here).
        expect(worstDrop).toBeLessThan(0.2);
    });

    it('turns the light once round for a twist and brings it back where it was', () => {
        run(2);
        const before = world.uniforms.lightDir.value.clone();
        world.clear([23], { lines: 1, twist: true });
        let swung = 0;
        run(1.2, () => {
            swung = Math.max(swung, before.angleTo(world.uniforms.lightDir.value));
        });
        // It left its place by a wide angle on the way round…
        expect(swung).toBeGreaterThan(0.8);
        run(6);
        // …and came back (the mood's own slow sway aside), owing no turn.
        expect(before.angleTo(world.uniforms.lightDir.value)).toBeLessThan(0.08);
        expect(world.spin).toBe(0);
        expect(world.spinTarget).toBe(0);
    });

    it('gilds the seams for a back-to-back, holds the gold through a run and lets it go', () => {
        run(1);
        expect(world.uniforms.gild.value).toBe(0);
        world.clear([23], { lines: 4, b2b: true });
        run(1);
        const one = world.uniforms.gild.value;
        expect(one).toBeGreaterThan(0.4);
        world.clear([23], { lines: 4, b2b: true });
        run(1);
        expect(world.uniforms.gild.value).toBeGreaterThan(one);
        expect(world.uniforms.gild.value).toBeLessThanOrEqual(1);
        run(45);
        expect(world.uniforms.gild.value).toBeLessThan(0.05);
    });

    it('sends an aftershock for a cascade and a stronger call for a quad', () => {
        run(1);
        world.clear([23], { lines: 1, cascade: 1 });
        run(0.3);
        expect(world.getDiagnostics().waves).toBe(0);
        world.clear([23], { lines: 1, cascade: 3 });
        run(0.3);
        const aftershock = Math.max(...world.uniforms.waves.array.map((row) => row.y));
        expect(aftershock).toBeGreaterThan(0.2);
        world.plunge(1);
        run(0.3);
        const call = Math.max(...world.uniforms.waves.array.map((row) => row.y));
        expect(call).toBeGreaterThan(aftershock);
    });

    it('crosses the wells with a dawn on a level and moves the mood one on', () => {
        run(1);
        const mood = world.moodStep;
        world.setLevel(2);
        const fronts = [];
        let strongest = 0;
        run(2.9, () => {
            fronts.push(world.uniforms.dawn.value.z);
            strongest = Math.max(strongest, world.uniforms.dawn.value.w);
        });
        const live = fronts.filter((z) => z > -1e3);
        expect(live.length).toBeGreaterThan(60);
        for (let i = 1; i < live.length; i += 1) expect(live[i]).toBeGreaterThan(live[i - 1]);
        expect(strongest).toBeGreaterThan(0.9);
        expect(world.uniforms.dawn.value.w).toBe(0);
        run(8);
        expect(world.moodStep).toBeGreaterThan(mood + 0.9);
    });

    it('lets the seams die to embers when a game ends and lights them again with the next piece', () => {
        run(1);
        world.gameOver();
        run(6);
        expect(world.uniforms.ember.value).toBeLessThan(0.25);
        expect(world.uniforms.ember.value).toBeGreaterThan(0.1);
        lockAt(4);
        run(2);
        expect(world.uniforms.ember.value).toBeGreaterThan(0.95);
    });

    it('never drops a stone through the eye', () => {
        run(1);
        // A lock whose cells stand under the eye at the anchor's scale.
        const eye = [0, 0, 0];
        world.eyeInSlot(2, eye);
        const entry = { drop: FALL_HEIGHT, cells: [[Math.floor(eye[0]), Math.floor(eye[1])]] };
        const allowed = world.clearOfEye(entry, 2, [0, 0, 0]);
        expect(allowed).toBeLessThanOrEqual(Math.max(0, eye[2] - ABYME.BLOCK - 0.18) + 1e-9);
        // One that stands clear of it falls from its full height.
        const clear = { drop: FALL_HEIGHT, cells: [[Math.floor(eye[0]) + 4, Math.floor(eye[1]) + 6]] };
        expect(world.clearOfEye(clear, 2, [0, 0, 0])).toBe(FALL_HEIGHT);
        // The eye in each larger slot stands over the keystone's own cell region, above its top.
        for (let slot = 0; slot < 2; slot += 1) {
            world.eyeInSlot(slot, eye);
            expect(eye[2]).toBeGreaterThan(ABYME.BLOCK);
        }
    });
});

describe('Abyme under fast play', () => {
    it('draws with finite numbers, bounded pools and smooth light through a frantic session', () => {
        const random = dice(20261202);
        let combo = 0;
        let worstFlash = 0;
        let worstBeacon = 0;
        let worstSeam = 0;
        let previous = null;
        const sample = () => ({
            flash: world.getPostState().flash,
            beacon: world.uniforms.beacon.value,
            seam: world.uniforms.seamGain.value,
            gild: world.uniforms.gild.value,
        });
        run(1);
        previous = sample();
        run(75, (time, frame) => {
            if (frame % 12 === 0) { // a hard drop every 0.2 s
                lockAt(Math.floor(random() * 7), 'TIOL'[Math.floor(random() * 4)], 12 + random() * 8);
                const roll = random();
                if (roll < 0.5) {
                    const lines = roll < 0.12 ? 4 : 1 + Math.floor(random() * 3);
                    combo += 1;
                    world.clear(Array.from({ length: lines }, (_, k) => 23 - k), {
                        lines, twist: random() < 0.2, b2b: random() < 0.3, cascade: 1 + Math.floor(random() * 4),
                    });
                    if (lines === 4) world.plunge(1);
                    if (random() < 0.06) world.perfect();
                } else combo = 0;
                world.combo(combo);
            }
            if (frame % 420 === 419) world.setLevel(world.gameLevel + 1);
            if (frame % 1500 === 1499) {
                world.gameOver();
                world.resetBoard();
            }
            if (frame % 97 === 0) world.pulse(random(), random(), 1 + random());
        });
        // (The reads below are taken while it still runs: one more stretch, frame by frame.)
        previous = sample();
        run(20, (time, frame) => {
            if (frame % 12 === 0) {
                lockAt(Math.floor(random() * 7), 'T', 16);
                const roll = random();
                if (roll < 0.5) {
                    world.clear([23], {
                        lines: roll < 0.1 ? 4 : 1 + Math.floor(random() * 3), cascade: 2, twist: roll > 0.4, b2b: roll > 0.3,
                    });
                    if (roll < 0.1) world.plunge(1);
                    if (roll > 0.46) world.perfect();
                }
            }
            if (frame % 300 === 150) world.setLevel(world.gameLevel + 1);
            if (frame % 83 === 0) world.pulse(random(), random(), 1);
            const numbers = drawnNumbers();
            for (const value of numbers) {
                if (!Number.isFinite(value)) throw new Error(`a drawn number is ${value} at ${time.toFixed(2)} s`);
            }
            const now = sample();
            worstFlash = Math.max(worstFlash, previous.flash - now.flash);
            worstBeacon = Math.max(worstBeacon, Math.abs(now.beacon - previous.beacon));
            worstSeam = Math.max(worstSeam, Math.abs(now.seam - previous.seam));
            previous = now;
        });
        // Light never falls off a cliff between two frames: it accumulates and releases.
        expect(worstFlash).toBeLessThan(0.12);
        // (The beacon swings over about 4 from rest to a perfect clear's crown: a tenth of that a
        // frame at most, so its fastest rise still takes most of a tenth of a second.)
        expect(worstBeacon).toBeLessThan(0.4);
        expect(worstSeam).toBeLessThan(0.2);
        // Nothing builds up: the history, the plunges, the landings and the waves are bounded.
        const diagnostics = world.getDiagnostics();
        expect(diagnostics.history).toBeLessThanOrEqual(128);
        expect(diagnostics.plunges).toBeLessThan(40);
        expect(world.waves).toHaveLength(WAVE_SLOTS);
        for (const slot of world.echo.slots) expect(slot.landings.length).toBeLessThanOrEqual(LANDINGS_KEPT);
        expect(world.getPostState().flash).toBeLessThanOrEqual(2);
        expect(world.uniforms.gild.value).toBeLessThanOrEqual(1);
        expect(Math.abs(world.spin)).toBeLessThan(16);
        expect(world.orbit).toBeLessThan(Math.PI * 2);
    });

    it('never cuts a wave while it is bright: a new one waits for a slot or is let go', () => {
        run(1);
        let cut = 0;
        const before = new Array(WAVE_SLOTS).fill(0);
        run(20, (time, frame) => {
            if (frame % 6 === 0) world.clear([23], { lines: 1, cascade: 3 }); // ten aftershocks a second
            world.uniforms.waves.array.forEach((row, i) => {
                // A slot whose wave jumped back toward the keystone was handed to a new one: the
                // old one must have been all but spent.
                if (row.y > 0 && before[i] > 0.12 && row.y < before[i] * 0.3) cut += 1;
                before[i] = row.y;
            });
        });
        expect(cut).toBe(0);
        expect(world.wavesDropped).toBeGreaterThan(0);
    });

    it('settles when the hands rest: the surge empties, the spiral unwinds, the world is as it began', () => {
        run(1);
        const calm = world.uniforms.seamGain.value;
        run(12, (time, frame) => {
            if (frame % 12 === 0) {
                lockAt(frame % 7);
                world.clear([23], { lines: 2, cascade: 2, b2b: true });
                world.combo(Math.min(12, frame / 12));
            }
        });
        expect(world.uniforms.seamGain.value).toBeGreaterThan(calm * 1.4);
        world.combo(0);
        run(60);
        expect(world.heat.level).toBeLessThan(0.02);
        expect(world.whirl).toBe(0);
        expect(world.getPostState().flash).toBeLessThan(0.01);
        expect(world.shake).toBe(0);
    });
});
