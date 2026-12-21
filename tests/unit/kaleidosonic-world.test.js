/**
 * Kaleidosonic — the world's choreography, run without a renderer: a THREE.Scene, a camera, and the
 * world driven in fixed steps (camera, then events, then the frame, as the theme does).
 *
 * The look is still being tuned, so the beats are held as relations: a hard drop strikes harder
 * than a soft lock, a stage of the kaleidoscope opens only once the chain has reached it, the dive
 * lands exactly one lattice period on, the core hangs in open air beside the card. Every number is
 * read from the core, the quality tiers and the uniforms the world writes.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { readFileSync } from 'node:fs';
import {
    GEM_TURN, KALEIDOSONIC_PARTS, KaleidosonicWorld, PHASE_WRAP, REST_RIG, fovForAspect,
} from '../../src/themes/kaleidosonic/kaleidosonic-world.js';
import {
    BEAM_AXES, BEAM_K, DIVE_LENGTH, EYE, FOLD_AT, MOODS, MOOD_COLOURS, NOTES, PIECE_CODE, PIECE_COLORS, PIECE_ORDER,
    REFOLDS, TAU, TEMPLE, TIMING, foldSplit, hexToLinear, marchTemple, moodMix, templeDistance,
} from '../../src/themes/kaleidosonic/kaleidosonic-core.js';
import {
    CHIME, HARMONICS, HARMONIC_ROWS, STRIKES, STRIKE_ROWS,
} from '../../src/themes/kaleidosonic/kaleidosonic-tsl.js';
import { tierFor } from '../../src/themes/kaleidosonic/kaleidosonic-quality.js';
import { SCOUT_TILE } from '../../src/themes/kaleidosonic/kaleidosonic-temple.js';
import { cardUnion, fallbackLayout, outsideKeepOut } from '../../src/themes/kaleidosonic/kaleidosonic-composition.js';
import { applyCameraBreath } from '../../src/themes/shared/camera-breath.js';

vi.setConfig({ testTimeout: 30_000 });

const START = 10;
/** What KaleidosonicTheme calls (the theme test's list), and the rest pose the playground uses. */
const WORLD_METHODS = [
    'build', 'bindCamera', 'showOnlyParts', 'setViewport', 'setLayout', 'setReducedMotion', 'seek', 'resetSession',
    'updateCamera', 'onLock', 'onClear', 'onCombo', 'levelUp', 'update', 'prerender', 'getPostState', 'getState',
    'dispose', 'onB2B', 'onGameOver', 'onSessionStart', 'exportSessionState', 'importSessionState', 'restCamera',
];
/** Frames of [aspect, buffer width, buffer height] the composition is checked on. */
const FRAMES = {
    '16:9': [16 / 9, 1920, 1080],
    '21:9': [21 / 9, 2520, 1080],
    '4:3': [4 / 3, 1440, 1080],
    'phone 9:19.5': [9 / 19.5, 900, 1950],
};
const P = TEMPLE.period;

const sim = (time, delta, pointerX = 0, pointerY = 0) => ({
    time, delta, pointerX, pointerY,
});

function makeWorld(quality = 'Minimal', frame = FRAMES['16:9']) {
    const [aspect, width, height] = frame;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);
    const world = new KaleidosonicWorld({ scene, quality, capture: true });
    const built = world.build();
    world.bindCamera(camera);
    world.setViewport(width, height, aspect);
    // The light map is drawn at most 120 times a second: these tests' frames are a frame apart.
    let clock = 0;
    world.parts.temple.lightMap.pace.clock = () => { clock += 1000 / 60; return clock; };
    return {
        scene, camera, world, built,
    };
}

/** A fresh world for one test, disposed after it. */
function withWorld(fn, quality, frame) {
    const w = makeWorld(quality, frame);
    try {
        return fn(w);
    } finally {
        w.world.dispose();
    }
}

/** Seek a world to `time` and draw that frame, as a capture does. */
function begin({ world, camera }, time = START) {
    world.seek(time);
    world.updateCamera(camera, sim(time, 0));
    world.update(sim(time, 0), camera);
}

/** The eye's Euler z with no twist roll at the world's time: its level pose under the shared camera breath. */
function levelRoll({ world }) {
    const level = new THREE.PerspectiveCamera();
    world.pose(level, world.time);
    applyCameraBreath(level, world.time);
    return level.rotation.z;
}

/** Run the world from its current time to `to` in steps of dt, as the theme's frames do. */
function stepTo({ world, camera }, to, dt = 1 / 30, each = null) {
    const from = world.time;
    const steps = Math.max(1, Math.round((to - from) / dt));
    const h = (to - from) / steps;
    for (let i = 1; i <= steps; i += 1) {
        const time = from + i * h;
        world.updateCamera(camera, sim(time, 0));
        world.update(sim(time, h), camera);
        each?.(time);
    }
}

const objectCount = (root) => {
    let n = 0;
    root.traverse(() => { n += 1; });
    return n;
};

/** The strike rows the shader reads this frame (only the live ones). */
function strikeRows(world) {
    const rows = world.u.tables.strikes;
    // The world writes them newest first; read them oldest first (the order they struck in).
    return Array.from({ length: world.u.counts.value.x }, (_, k) => {
        const [A, B, C] = rows.slice(k * STRIKE_ROWS, k * STRIKE_ROWS + 3);
        return {
            at: [A.x, A.y, A.z], age: A.w, rgb: [B.x, B.y, B.z], strength: B.w, wavelength: C.x, speed: C.y, hard: C.z,
        };
    }).reverse().sort((a, b) => b.age - a.age);
}

/** The harmonic rows the shader reads this frame (only the live ones). */
function harmonicRows(world) {
    const rows = world.u.tables.harmonics;
    return Array.from({ length: world.u.counts.value.y }, (_, k) => {
        const [A, B] = rows.slice(k * HARMONIC_ROWS, k * HARMONIC_ROWS + 2);
        return {
            reach: A.x, age: A.y, mode: A.z, strength: A.w, rgb: [B.x, B.y, B.z],
        };
    });
}

/** Ten cells of one piece code (or a list of codes) per row. */
const rowsOf = (lines, code) => Array.from(
    { length: lines * 10 },
    (_, i) => (Array.isArray(code) ? code[i % code.length] : code),
);

/** Where a world-space point lands on the rest camera's screen (fractions, y down). */
function onScreen(world, point) {
    world.restRay(0.5, 0.5); // poses the rest camera
    const v = new THREE.Vector3(...point).project(world.restCam);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
}

/** A session with something of everything in it, from the world's current time. */
function play(w) {
    const { world } = w;
    const t = world.time;
    world.onLock({
        u: 0.2, rows: [18], color: PIECE_COLORS[0], shape: 'I',
    });
    world.onClear({ lines: 2, combo: 1, rowCodes: rowsOf(2, PIECE_CODE.I) });
    world.onCombo(1);
    stepTo(w, t + 1);
    world.levelUp(2);
    for (let n = 2; n <= 6; n++) {
        world.onLock({
            u: n / 7,
            rows: [19],
            color: PIECE_COLORS[n % 7],
            shape: PIECE_ORDER[n % 7],
            hardDrop: n === 3,
            distance: 12,
        });
        world.onClear({
            lines: 1, combo: n, twist: n === 4, rowCodes: rowsOf(1, n % 7),
        });
        world.onCombo(n);
        stepTo(w, world.time + 0.8);
    }
    world.onLock({
        u: 0.7, rows: [19, 18, 17, 16], color: PIECE_COLORS[3], shape: 'L',
    });
    world.onClear({ lines: 4, combo: 1, rowCodes: rowsOf(4, [3, 3, 5]) });
    world.onCombo(0);
    world.onB2B(2);
    stepTo(w, world.time + 1.2);
    world.onClear({ lines: 1, perfect: true });
    stepTo(w, world.time + 1.5);
}

describe('KaleidosonicWorld build', () => {
    it.each(['Minimal', 'High'])('builds every named part at %s into one root, once, and returns itself', (quality) => {
        withWorld(({ world, scene, built }) => {
            expect(built).toBe(world);
            expect(world.quality).toBe(quality);
            expect(world.tier).toBe(tierFor(quality));
            expect(Object.keys(world.parts).sort()).toEqual([...KALEIDOSONIC_PARTS].sort());
            expect(world.root.parent).toBe(scene);
            for (const name of KALEIDOSONIC_PARTS) {
                const part = world.parts[name];
                for (const mesh of part.meshes || [part.mesh]) expect(mesh.parent, name).toBe(world.root);
            }
            // Node materials only (both renderer backends), and the march covers the frame.
            const plain = [];
            world.root.traverse((object) => {
                if (object.material && !object.material.isNodeMaterial) plain.push(object.name || object.type);
            });
            expect(plain).toEqual([]);
            expect(world.parts.temple.mesh.frustumCulled).toBe(false);
            for (const method of WORLD_METHODS) expect(world[method], method).toBeTypeOf('function');
            expect(KaleidosonicWorld.prepareSync(quality)).toMatchObject({ quality });
            // Building twice builds nothing more.
            const children = world.root.children.length;
            const objects = objectCount(world.root);
            expect(world.build()).toBe(world);
            expect(world.root.children).toHaveLength(children);
            expect(objectCount(world.root)).toBe(objects);
            expect(scene.children.filter((c) => c === world.root)).toHaveLength(1);
        }, quality);
    });

    it.each(['Minimal', 'High'])('creates nothing at event time at %s: the same scene after a session', (quality) => {
        withWorld((w) => {
            const { world, scene } = w;
            begin(w);
            const count = () => ({
                scene: scene.children.length, root: world.root.children.length, objects: objectCount(world.root),
            });
            const before = count();
            play(w);
            world.onGameOver();
            stepTo(w, world.time + TIMING.sink);
            world.onSessionStart();
            world.resetSession();
            stepTo(w, world.time + 5, 1 / 15);
            expect(count()).toEqual(before);
            expect(world.u.tables.strikes).toHaveLength(STRIKES * STRIKE_ROWS);
            expect(world.u.tables.harmonics).toHaveLength(HARMONICS * HARMONIC_ROWS);
        }, quality);
    });

    it.each(['Minimal', 'High', 'Extreme'])('keeps sparks stable within the %s strike budget', (quality) => {
        withWorld((w) => {
            const { world } = w;
            const { glints, mesh } = world.parts.temple;
            const { geometry } = glints.mesh;
            const { motes, fragments, strikes } = world.tier;
            const seeds = geometry.getAttribute('ksSeed');
            const corona = mesh.getObjectByName('KaleidosonicCorona');
            expect(seeds.count).toBe(motes + fragments * strikes);
            expect(geometry.instanceCount).toBe(motes);
            // Both transparent layers must respect the temple's retained field.
            expect(corona.material.blendSrc).toBe(THREE.DstAlphaFactor);
            for (const layer of [corona, glints.mesh]) {
                expect(layer.material.depthTest).toBe(true);
                expect(layer.material.depthWrite).toBe(false);
                expect(layer.renderOrder).toBeGreaterThan(mesh.renderOrder);
            }
            begin(w);
            for (let i = 0; i < STRIKES + 2; i++) world.onLock({ u: i / 16, hardDrop: true });
            stepTo(w, START + 0.1);
            glints.update();
            expect(geometry.instanceCount).toBe(seeds.count);
            // The same xyz seeds in every slot. The last component addresses the packed table.
            const last = motes + (strikes - 1) * fragments;
            expect(new THREE.Vector3().fromBufferAttribute(seeds, last))
                .toEqual(new THREE.Vector3().fromBufferAttribute(seeds, motes));
            expect(seeds.getW(last)).toBe(strikes - 1);
            stepTo(w, START + TIMING.strike + 0.5);
            glints.update();
            expect(geometry.instanceCount).toBe(motes);
        }, quality);
    });

    it('shows only the parts a capture asks for, and all of them again', () => {
        withWorld(({ world }) => {
            world.showOnlyParts([]);
            expect(world.parts.temple.mesh.visible).toBe(false);
            world.showOnlyParts(KALEIDOSONIC_PARTS);
            expect(world.parts.temple.mesh.visible).toBe(true);
        });
    });

    it('lays the scout\'s blocks over the buffer, and draws it (after the light map, when that is stale) '
        + 'before the frame only while the temple shows', () => {
        withWorld(({ world }) => {
            const { scout, lightMap } = world.parts.temple;
            for (const [width, height] of [[1920, 1080], [637, 359], [390, 844]]) {
                world.setViewport(width, height, width / height);
                const blocks = [Math.ceil(width / SCOUT_TILE), Math.ceil(height / SCOUT_TILE)];
                expect(world.u.scout.value.toArray()).toEqual([width, height, ...blocks]);
                expect([scout.target.width, scout.target.height]).toEqual(blocks);
            }
            const renderer = {
                target: null,
                render: vi.fn(),
                getRenderTarget() { return this.target; },
                setRenderTarget(target) { this.target = target; },
            };
            const order = [];
            renderer.render.mockImplementation((object) => order.push([object, renderer.target]));
            expect(world.u.light.value.x).toBe(0); // no light map yet: the shaders take every point as lit
            world.prerender(renderer);
            expect(order).toEqual([[lightMap.quad, lightMap.target], [scout.quad, scout.target]]);
            expect(world.u.light.value.x).toBe(1);
            expect(renderer.target).toBeNull();
            // the temple's shape and the core's place unchanged: the map is not marched again
            world.prerender(renderer);
            expect(order.slice(2)).toEqual([[scout.quad, scout.target]]);
            // a refold changes the shape: the map is marched again before the scout
            world.u.shape.value.x += 0.01;
            world.prerender(renderer);
            expect(order.slice(3)).toEqual([[lightMap.quad, lightMap.target], [scout.quad, scout.target]]);
            world.showOnlyParts([]);
            world.prerender(renderer);
            expect(order).toHaveLength(5);
        });
        // The A/B: a world without the scout marches from the eye; its only pass is the light map.
        const scene = new THREE.Scene();
        const world = new KaleidosonicWorld({ scene, scout: false }).build();
        expect(world.parts.temple.scout).toBeNull();
        const render = vi.fn();
        world.prerender({ render, getRenderTarget: () => null, setRenderTarget: vi.fn() });
        expect(render.mock.calls.map(([object]) => object)).toEqual([world.parts.temple.lightMap.quad]);
        world.dispose();
    });

    it('writes the folds as the shader runs them: whole folds and the next one\'s weight', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onCombo(9);
            for (let k = 1; k <= 40; k++) {
                stepTo(w, START + k / 8);
                const [s, folds, whole, weight] = world.u.shape.value.toArray();
                expect(s).toBe(world.sSpring.x);
                expect([whole, weight]).toEqual(foldSplit(folds));
            }
        }, 'Extreme');
    });

    it('hands the post one object every frame, with finite values and the mood\'s own flash', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const post = world.getPostState();
            world.onClear({ lines: 4, combo: 1 });
            for (let k = 1; k <= 20; k++) {
                stepTo(w, START + k / 10);
                expect(world.getPostState()).toBe(post);
            }
            for (const key of ['exposure', 'bloomBoost', 'fringe', 'flash', 'saturation']) {
                expect(Number.isFinite(post[key]), key).toBe(true);
            }
            expect(post.exposure).toBeGreaterThan(0);
            // The flash is the core's colour at full strength: the mood's heart, normalised.
            const { heart } = MOODS[moodMix(world.moodPlace()).from];
            expect(Math.max(...post.flashColour)).toBeCloseTo(1, 12);
            post.flashColour.forEach((v, i) => expect(v).toBeCloseTo(heart[i] / Math.max(...heart), 12));
        });
    });
});

describe('KaleidosonicWorld: the eye', () => {
    it('rests at the eye, looking down its diagonal, on the lens for its aspect', () => {
        withWorld(({ world, camera }) => {
            world.restCamera(camera);
            expect(camera.position.toArray()).toEqual([EYE.x, EYE.y, EYE.z]);
            expect(camera.fov).toBeCloseTo(fovForAspect(16 / 9), 12);
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
            expect(forward.dot(new THREE.Vector3(...EYE.dir))).toBeGreaterThan(0.9);
            // It stands in open air.
            expect(templeDistance(EYE.x, EYE.y, EYE.z)).toBeGreaterThan(0.05);
        });
    });

    it('drifts with the clock and leans with the pointer; reduced motion takes the pointer away', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            const at = (t, px = 0) => {
                world.updateCamera(camera, sim(t, 0, px));
                return { q: camera.quaternion.clone(), p: camera.position.clone() };
            };
            expect(at(20).q.angleTo(at(37).q)).toBeGreaterThan(1e-4); // the lens breathes
            expect(at(20).p.distanceTo(at(20, 1).p)).toBeGreaterThan(1e-3); // the pointer leans it
            world.setReducedMotion(true);
            expect(at(20).p.distanceTo(at(20, 1).p)).toBeLessThan(1e-9);
            expect(at(20).q.angleTo(at(20, 1).q)).toBeLessThan(1e-6); // angleTo's own precision
            world.setReducedMotion(false);
        });
    });
});

describe('KaleidosonicWorld: locks strike notes', () => {
    it('fills a strike row in the piece\'s colour and at its note, and lets it expire', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            expect(world.u.counts.value.x).toBe(0);
            world.onLock({
                u: 0.2, rows: [14], color: PIECE_COLORS[PIECE_CODE.T], shape: 'T',
            });
            stepTo(w, START + 0.1);
            expect(world.u.counts.value.x).toBe(1);
            world.onLock({
                u: 0.8, rows: [16], color: PIECE_COLORS[PIECE_CODE.O], shape: 'O',
            });
            stepTo(w, START + 0.2);
            expect(world.u.counts.value.x).toBe(2);
            const [first, second] = strikeRows(world);
            expect(first.age).toBeCloseTo(0.2, 9);
            expect(second.age).toBeCloseTo(0.1, 9);
            first.rgb.forEach((v, i) => expect(v).toBeCloseTo(hexToLinear(PIECE_COLORS[PIECE_CODE.T])[i], 9));
            second.rgb.forEach((v, i) => expect(v).toBeCloseTo(hexToLinear(PIECE_COLORS[PIECE_CODE.O])[i], 9));
            expect(first.strength).toBeGreaterThan(0);
            // Each at its own pitch: the T rings higher (shorter ripples) than the O.
            expect(first.wavelength).toBe(NOTES[PIECE_CODE.T].wavelength);
            expect(second.wavelength).toBe(NOTES[PIECE_CODE.O].wavelength);
            expect(first.wavelength).toBeLessThan(second.wavelength);
            first.at.forEach((v) => expect(Number.isFinite(v)).toBe(true));
            expect(world.counts.locks).toBe(2);
            // Gone once its wavefront has rung out, the newer one a little after the older.
            stepTo(w, START + TIMING.strike + 0.05);
            expect(world.u.counts.value.x).toBe(1);
            stepTo(w, START + TIMING.strike + 0.15);
            expect(world.u.counts.value.x).toBe(0);
        });
    });

    it('strikes a hard drop harder than a soft lock, and kicks the eye', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            stepTo(w, START + 0.1);
            const still = camera.position.clone();
            begin(w);
            world.onLock({
                u: 0.3, rows: [12], color: PIECE_COLORS[2], shape: 'Z',
            });
            world.onLock({
                u: 0.3, rows: [12], color: PIECE_COLORS[2], shape: 'Z', hardDrop: true, distance: 16,
            });
            stepTo(w, START + 0.1);
            const [soft, hard] = strikeRows(world);
            expect(hard.strength).toBeGreaterThan(soft.strength);
            expect([soft.hard, hard.hard]).toEqual([0, 1]);
            expect(world.counts).toMatchObject({ locks: 2, drops: 1 });
            expect(camera.position.distanceTo(still)).toBeGreaterThan(1e-3);
            // Under reduced motion the strike is as hard, and the eye stays where it was.
            begin(w);
            world.setReducedMotion(true);
            world.onLock({
                u: 0.3, rows: [12], color: PIECE_COLORS[2], shape: 'Z', hardDrop: true, distance: 16,
            });
            stepTo(w, START + 0.1);
            expect(strikeRows(world)[0].strength).toBe(hard.strength);
            const calm = camera.position.clone();
            world.setReducedMotion(false);
            begin(w);
            world.setReducedMotion(true);
            stepTo(w, START + 0.1);
            expect(camera.position.distanceTo(calm)).toBeLessThan(1e-9);
            world.setReducedMotion(false);
        });
    });

    it('strikes from the temple beside the card: a left column left of it, a right column right of it', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const card = cardUnion(world.layout);
            world.onLock({
                u: 0.05, rows: [10], color: PIECE_COLORS[0], shape: 'I',
            });
            world.onLock({
                u: 0.95, rows: [10], color: PIECE_COLORS[1], shape: 'T',
            });
            stepTo(w, START + 1 / 30);
            const [left, right] = strikeRows(world).map((row) => onScreen(world, row.at));
            expect(left.x).toBeLessThan(card.x0);
            expect(right.x).toBeGreaterThan(card.x1);
            // Each rings from where its column points (the rest eye's ray through the site).
            const site = world.sitePoint(0.05, 10);
            expect(left.x).toBeCloseTo(site.x, 6);
            expect(left.y).toBeCloseTo(site.y, 6);
        });
    });

    it('rings round its strike slots, the newest replacing the oldest', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            for (let k = 0; k <= STRIKES; k++) {
                world.onLock({
                    u: k % 2 ? 0.8 : 0.2, rows: [12], color: PIECE_COLORS[k % 7], shape: PIECE_ORDER[k % 7],
                });
                stepTo(w, world.time + 0.05);
            }
            expect(world.strikes).toHaveLength(STRIKES);
            // The thirteenth landed in the first slot.
            expect(world.strikes[0].birth).toBeCloseTo(START + STRIKES * 0.05, 9);
            expect(world.strikes[1].birth).toBeCloseTo(START + 0.05, 9);
            // No more rows than the tier draws.
            expect(world.u.counts.value.x).toBeLessThanOrEqual(world.tier.strikes);
            // A seek forgets every strike.
            begin(w);
            expect(world.u.counts.value.x).toBe(0);
        });
    });

    // A tier that draws fewer strikes than are ringing (Minimal 6, Low 8, Medium 10) keeps the
    // NEWEST: in fast play the lock that just landed always shows its wavefront.
    it('draws the newest strikes when more are ringing than the tier draws', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const cap = world.tier.strikes;
            expect(cap).toBeLessThan(STRIKES);
            for (let k = 0; k < cap + 2; k++) {
                world.onLock({
                    u: 0.2 + 0.05 * k, rows: [14], color: PIECE_COLORS[k % 7], shape: PIECE_ORDER[k % 7],
                });
                stepTo(w, world.time + 0.2);
            }
            const ages = strikeRows(world).map((row) => row.age);
            expect(ages).toHaveLength(cap);
            // The lock that just landed (0.2 s ago) rings.
            expect(Math.min(...ages)).toBeCloseTo(0.2, 6);
        }, 'Minimal');
    });
});

describe('KaleidosonicWorld: clears sound harmonics and refold the temple', () => {
    it('keeps each event’s figure independent of its overtone, even with camera motion disabled', () => {
        withWorld((w) => {
            const { world } = w;
            world.setReducedMotion(true);
            const figure = (fire) => {
                begin(w);
                fire();
                stepTo(w, START + 0.3);
                const live = world.u.counts.value.y;
                return Array.from({ length: live }, (_, k) => world.u.tables.harmonics[k * HARMONIC_ROWS + 1].w);
            };
            for (let lines = 1; lines <= 4; lines++) {
                expect(figure(() => world.onClear({ lines, combo: 8 }))).toEqual([lines]);
            }
            expect(figure(() => world.onClear({ lines: 2, cascade: 3 }))).toEqual([CHIME.cascade]);
            expect(figure(() => world.onClear({ lines: 0, twist: true }))).toEqual([CHIME.spin]);
            expect(figure(() => world.onClear({ lines: 4, perfect: true }))).toEqual([CHIME.perfect]);
            expect(figure(() => world.onClear({ lines: 2, twist: true, b2b: true })))
                .toEqual([CHIME.twist, CHIME.answer]);
            expect(figure(() => world.onClear({ lines: 0, perfect: true, crown: true }))).toEqual([CHIME.crown]);
            expect(figure(() => world.levelUp(2))).toEqual([CHIME.level]);
            expect(figure(() => world.levelUp(1))).toEqual([]);
            expect(figure(() => {
                world.onCombo(5);
                world.onCombo(0);
            })).toEqual([CHIME.release]);
            expect(figure(() => {
                world.onCombo(5);
                world.onCombo(0, false);
            })).toEqual([]);
        });
    });

    it('sets the drop trail length from distance, including a hard drop already on the floor', () => {
        withWorld((w) => {
            const { world } = w;
            for (const distance of [0, 7, 20, 99]) {
                begin(w);
                world.onLock({
                    shape: 'I', rows: [19], hardDrop: true, distance,
                });
                stepTo(w, START + 0.1);
                expect(world.u.tables.strikes[2].w).toBeCloseTo(Math.min(distance / 20, 1), 12);
            }
        });
    });

    it('writes a harmonic in the colour the cleared rows were made of, more lines stronger', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 1, combo: 1, rowCodes: rowsOf(1, [PIECE_CODE.Z, PIECE_CODE.Z, PIECE_CODE.T]) });
            world.onClear({ lines: 3, combo: 1, rowCodes: rowsOf(3, PIECE_CODE.J) });
            stepTo(w, START + 0.2);
            const [one, three] = harmonicRows(world);
            expect(world.u.counts.value.y).toBe(2);
            expect([one.mode, three.mode]).toEqual([1, 3]);
            expect(three.strength).toBeGreaterThan(one.strength);
            one.rgb.forEach((v, i) => expect(v).toBeCloseTo(hexToLinear(PIECE_COLORS[PIECE_CODE.Z])[i], 9));
            three.rgb.forEach((v, i) => expect(v).toBeCloseTo(hexToLinear(PIECE_COLORS[PIECE_CODE.J])[i], 9));
            // The shell runs outward with its age.
            const { reach } = one;
            stepTo(w, START + 0.6);
            expect(harmonicRows(world)[0].reach).toBeGreaterThan(reach);
            // A clear of garbage alone (or of nothing known) sounds in the mood's own colour.
            world.onClear({ lines: 1, combo: 1, rowCodes: rowsOf(1, PIECE_CODE.GARBAGE) });
            world.onClear({ lines: 1, combo: 1 });
            stepTo(w, START + 0.7);
            const { neonA } = MOODS[moodMix(world.moodPlace()).from];
            const [, , garbage, none] = harmonicRows(world);
            garbage.rgb.forEach((v, i) => expect(v).toBeCloseTo(neonA[i], 12));
            none.rgb.forEach((v, i) => expect(v).toBeCloseTo(neonA[i], 12));
            expect(world.counts.clears).toBe(4);
            // Rung out after its time.
            stepTo(w, START + 0.7 + TIMING.harmonic + 0.1);
            expect(world.u.counts.value.y).toBe(0);
        });
    });

    it('refolds the temple one step a clear on its own, springing to each shape of the cycle in turn', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            expect(world.u.shape.value.x).toBe(REFOLDS[0]);
            world.onClear({ lines: 1, combo: 1 });
            expect(world.refoldIndex).toBe(1);
            stepTo(w, START + TIMING.refold * 3, 1 / 30, () => {
                expect(world.u.shape.value.x).toBeGreaterThanOrEqual(TEMPLE.sMin);
                expect(world.u.shape.value.x).toBeLessThanOrEqual(TEMPLE.sMax);
            });
            expect(world.u.shape.value.x).toBeCloseTo(REFOLDS[1], 3);
            // The walk loops round the refolds.
            for (let i = 1; i < REFOLDS.length; i++) world.onClear({ lines: 1, combo: 1 });
            stepTo(w, world.time + TIMING.refold * 3);
            expect(world.refoldIndex % REFOLDS.length).toBe(0);
            expect(world.u.shape.value.x).toBeCloseTo(REFOLDS[0], 3);
            // Its detail is the tier's at most, whatever the trance asks.
            expect(world.u.shape.value.y).toBeLessThanOrEqual(world.tier.folds);
        });
    });

    // Under fast play the cycle churned: every link of a chain sprang the temple to another shape
    // and round again. A chain climbs instead: one way, a smaller step each link, never back.
    it('climbs one way through a chain (a cascade wave half a link), deepening the shape, never cycling back', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 1, combo: 1 });
            const base = world.refoldTarget;
            expect(base).toBe(REFOLDS[1]);
            const lo = Math.min(...REFOLDS);
            const hi = Math.max(...REFOLDS);
            // toward the strongest inversion of the range (the halls close in, their lace lit)
            const far = hi;
            const targets = [base];
            const steps = [];
            for (let n = 2; n <= 12; n++) {
                world.onClear({ lines: 1 + (n % 3), combo: n });
                targets.push(world.refoldTarget);
                steps.push(Math.abs(targets.at(-1) - targets.at(-2)));
                stepTo(w, world.time + 0.64);
            }
            // The cycle is not walked; the target moves one way, by less each link, toward the far end.
            expect(world.refoldIndex).toBe(1);
            for (let k = 1; k < targets.length; k++) {
                expect(Math.sign(targets[k] - targets[k - 1])).toBe(Math.sign(far - base));
                expect(Math.abs(targets[k] - far)).toBeLessThan(Math.abs(targets[k - 1] - far));
            }
            for (let k = 1; k < steps.length; k++) expect(steps[k]).toBeLessThan(steps[k - 1]);
            expect(Math.abs(targets.at(-1) - far)).toBeLessThan(Math.abs(base - far) * 0.15);
            // A cascade's later wave climbs half a link.
            const before = world.refoldTarget;
            world.onClear({ lines: 1, combo: 12, cascade: 2 });
            const half = world.refoldTarget - before;
            const mid = world.refoldTarget;
            world.onClear({ lines: 1, combo: 13 });
            expect(Math.abs(half)).toBeGreaterThan(0);
            expect(Math.abs(half)).toBeLessThan(Math.abs(world.refoldTarget - mid));
            // The spring follows: within the refolds' range all the way.
            stepTo(w, world.time + TIMING.refold * 3, 1 / 30, () => {
                expect(world.u.shape.value.x).toBeGreaterThanOrEqual(lo - 1e-9);
                expect(world.u.shape.value.x).toBeLessThanOrEqual(hi + 1e-9);
            });
            expect(world.u.shape.value.x).toBeCloseTo(world.refoldTarget, 3);
            // The chain ends; the next clear on its own steps round the cycle again.
            world.onCombo(0);
            world.onClear({ lines: 1, combo: 1 });
            expect(world.refoldIndex).toBe(2);
            expect(world.refoldTarget).toBe(REFOLDS[2]);
        });
    });

    it('dives one lattice period down the open lane on four lines, and lands seamlessly', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            world.onClear({ lines: 3, combo: 1 });
            stepTo(w, START + 0.5);
            expect(world.counts.dives).toBe(0);
            expect(world.diveTravel).toBe(0);
            const at = world.time;
            world.onClear({ lines: 4, combo: 1 });
            expect(world.counts).toMatchObject({ quads: 1, dives: 1 });
            let travel = 0;
            const clearance = [];
            stepTo(w, at + TIMING.dive * 0.999, 1 / 120, () => {
                expect(world.diveTravel).toBeGreaterThanOrEqual(travel);
                travel = world.diveTravel;
                const dive = world.diveOffset();
                expect(world.u.dive.value.toArray()).toEqual(dive);
                // Along the lane, and the eye never flies through stone.
                expect(dive[1]).toBe(0);
                expect(dive[0]).toBeCloseTo(dive[2], 12);
                const { x, y, z } = camera.position;
                const s = world.sSpring.x;
                clearance.push(templeDistance(x + dive[0], y + dive[1], z + dive[2], s, TEMPLE.detailDeep));
            });
            expect(Math.min(...clearance)).toBeGreaterThan(0.05);
            // Relative to the ongoing quiet passage, the dive lands one full period on.
            const landing = world.diveOffset();
            expect(world.diveTravel).toBeCloseTo(DIVE_LENGTH, 4);
            for (const axis of [0, 2]) {
                const extra = (landing[axis] - EYE.dir[axis] * world.passage) / P;
                expect(extra, `axis ${axis}`).toBeCloseTo(-1, 4);
            }
            const [x, y, z] = [EYE.x, EYE.y, EYE.z];
            const exact = EYE.dir.map((v) => Math.round((v * DIVE_LENGTH) / P) * P);
            expect(templeDistance(x + exact[0], y + exact[1], z + exact[2])).toBeCloseTo(templeDistance(x, y, z), 9);
            // The additive flight has ended while the passage carries on.
            stepTo(w, at + TIMING.dive + 0.1);
            expect(world.diveTravel).toBe(0);
            expect(world.u.dive.value.toArray()).toEqual(EYE.dir.map((v) => v * world.passage));
        });
    });

    it('queues a four-line clear made during a dive and flies it after', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 4, combo: 1 });
            stepTo(w, START + TIMING.dive * 0.5);
            world.onClear({ lines: 4, combo: 1 });
            expect(world.counts.dives).toBe(1);
            expect(world.diveQueue).toBe(1);
            stepTo(w, START + TIMING.dive + 0.2);
            expect(world.counts.dives).toBe(2);
            expect(world.diveQueue).toBe(0);
            expect(world.diveTravel).toBeGreaterThan(0);
            stepTo(w, START + 2 * TIMING.dive + 0.3);
            expect(world.diveTravel).toBe(0);
        });
    });
});

describe('KaleidosonicWorld: the chain folds the lens', () => {
    it('opens the kaleidoscope\'s stages in order, each only once the chain has reached it', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const top = FOLD_AT[FOLD_AT.length - 1] + 1;
            let trance = 0;
            for (let n = 1; n <= top; n++) {
                world.onCombo(n);
                stepTo(w, world.time + TIMING.foldIn + 0.3, 1 / 30, () => {
                    FOLD_AT.forEach((at, k) => {
                        if (world.folds[k] > 0) expect(world.combo, `stage ${k}`).toBeGreaterThanOrEqual(at);
                    });
                });
                FOLD_AT.forEach((at, k) => expect(world.folds[k], `stage ${k} at chain ${n}`).toBe(n >= at ? 1 : 0));
                expect(world.u.lensS.value.toArray().slice(0, 3)).toEqual(world.folds);
                expect(world.trance).toBeGreaterThan(trance);
                ({ trance } = world);
            }
            expect(world.u.state.value.x).toBe(world.trance);
            // A broken chain lets them go: eased out, not snapped, stage by stage the reverse of how
            // they opened (the twelve first, the mirror last), so only one is ever half-open.
            world.onCombo(0);
            const halfOpen = [false, false, false];
            const closedAt = [0, 0, 0];
            const from = world.time;
            stepTo(w, from + TIMING.foldOut + 0.1, 1 / 30, (t) => {
                const open = world.folds.filter((v) => v > 0.2 && v < 0.8).length;
                expect(open).toBeLessThanOrEqual(1);
                world.folds.forEach((v, k) => {
                    if (v > 0 && v < 1) halfOpen[k] = true;
                    if (v === 0 && !closedAt[k]) closedAt[k] = t - from;
                });
            });
            expect(halfOpen).toEqual([true, true, true]);
            expect(closedAt[2]).toBeLessThan(closedAt[1]);
            expect(closedAt[1]).toBeLessThan(closedAt[0]);
            expect(world.folds).toEqual([0, 0, 0]);
            expect(world.trance).toBeLessThan(trance);
        });
    });

    it('opens every stage at once on a perfect clear, holds the mandala, then lets it go', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 2, combo: 1, perfect: true });
            expect(world.counts.perfects).toBe(1);
            stepTo(w, START + TIMING.foldIn + 0.1);
            expect(world.folds).toEqual([1, 1, 1]);
            stepTo(w, START + TIMING.mandalaHold - 0.2);
            expect(world.folds).toEqual([1, 1, 1]);
            const held = world.u.state.value.z;
            expect(held).toBeGreaterThan(0.9);
            stepTo(w, START + TIMING.mandalaHold + TIMING.foldOut + 0.2);
            expect(world.folds).toEqual([0, 0, 0]);
            expect(world.u.state.value.z).toBeLessThan(held);
        });
    });

    it('rolls the eye a full turn on a twist and comes back level; one mid-roll spins it a turn further', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            expect(camera.rotation.z).toBeCloseTo(levelRoll(w), 12);
            world.onClear({ lines: 2, combo: 1, twist: true });
            expect(world.counts.twists).toBe(1);
            stepTo(w, START + TIMING.roll * 0.5);
            expect(Math.abs(camera.rotation.z)).toBeGreaterThan(0.5);
            stepTo(w, START + TIMING.roll + 0.05);
            expect(camera.rotation.z).toBeCloseTo(levelRoll(w), 12);
            // A second twist mid-roll is not dropped: the roll carries on without a jump, one
            // turn further, and lands level.
            begin(w);
            world.onClear({ lines: 2, combo: 1, twist: true });
            stepTo(w, START + TIMING.roll * 0.5);
            const { angle, speed } = { ...world.rollState(world.time) };
            world.onTwist();
            expect(world.counts.twists).toBe(2);
            const again = world.rollState(world.time);
            expect(again.angle).toBeCloseTo(angle, 12);
            expect(again.speed).toBeCloseTo(speed, 12);
            expect(world.rollTo).toBeCloseTo(2 * TAU, 12);
            let last = angle;
            let largest = 0;
            stepTo(w, world.rollAt + world.rollDur - 0.02, 1 / 60, () => {
                const now = world.rollState(world.time).angle;
                largest = Math.max(largest, Math.abs(now - last));
                last = now;
            });
            expect(last).toBeGreaterThan(2 * TAU - 0.1);
            expect(largest).toBeLessThan(0.25);
            stepTo(w, world.rollAt + world.rollDur + 0.05);
            expect(camera.rotation.z).toBeCloseTo(levelRoll(w), 12);
        });
    });

    it('rocks the eye a little on a twist that clears nothing, and settles level', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            world.onClear({ lines: 0, combo: 1, twist: true });
            expect(world.counts).toMatchObject({ twists: 1, clears: 0 });
            let peak = 0;
            stepTo(w, START + world.rollDur + 0.05, 1 / 60, () => {
                peak = Math.max(peak, Math.abs(world.rollState(world.time).angle));
            });
            expect(peak).toBeGreaterThan(0.1);
            expect(peak).toBeLessThan(0.5);
            expect(camera.rotation.z).toBeCloseTo(levelRoll(w), 12);
            // A small chord sounds in the T's colour; nothing refolds.
            expect(world.refoldIndex).toBe(0);
            begin(w);
            world.onClear({ lines: 0, combo: 1, twist: true });
            stepTo(w, START + 0.2);
            const [chord] = harmonicRows(world);
            chord.rgb.forEach((v, i) => expect(v).toBeCloseTo(hexToLinear(PIECE_COLORS[PIECE_CODE.T])[i], 9));
        });
    });

    it('under reduced motion neither dives nor rolls, and still answers the clear', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            world.setReducedMotion(true);
            const restingOffset = [...world.diveOffset()];
            world.onClear({ lines: 4, combo: 1, twist: true });
            expect(world.counts).toMatchObject({ quads: 1, twists: 1, dives: 0 });
            stepTo(w, START + TIMING.dive, 1 / 30, () => {
                expect(world.diveTravel).toBe(0);
                expect(camera.rotation.z).toBe(0);
            });
            expect(world.u.dive.value.toArray()).toEqual(restingOffset);
            expect(world.counts.clears).toBe(1);
            world.setReducedMotion(false);
        });
    });

    it('switched on mid-flight, reduced motion stops the dive, the roll, the kick and the turn', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w);
            world.onCombo(FOLD_AT[1] + 1);
            world.onLock({
                u: 0.3, rows: [19], hardDrop: true, distance: 16, color: PIECE_COLORS[0], shape: 'I',
            });
            world.onClear({ lines: 4, combo: 1, twist: true });
            world.onClear({ lines: 4, combo: 2 });
            stepTo(w, START + TIMING.dive * 0.4);
            expect(world.diveTravel).toBeGreaterThan(0);
            expect(world.diveQueue).toBe(1);
            expect(Math.abs(camera.rotation.z)).toBeGreaterThan(0.1);
            const seen = (world.passage + world.diveTravel) % DIVE_LENGTH;
            world.setReducedMotion(true);
            stepTo(w, world.time + 1 / 30);
            expect(world.passage).toBeCloseTo(seen, 8);
            expect(world.diveTravel).toBe(0);
            expect(world.diveQueue).toBe(0);
            expect(world.kick.x).toBe(0);
            expect(world.turn).toBe(0);
            expect(camera.rotation.z).toBe(0);
            stepTo(w, world.time + TIMING.dive * 2, 1 / 30, () => expect(world.diveTravel).toBe(0));
        });
    });

    it('turns the open mirror with a roll, in small steps all the way round, never flipping it', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onCombo(FOLD_AT[0]);
            stepTo(w, START + TIMING.foldIn + 0.1);
            expect(world.folds[0]).toBe(1);
            world.onClear({ lines: 1, combo: FOLD_AT[0], twist: true });
            let last = world.u.lens.value.x;
            let turned = 0;
            let largest = 0;
            stepTo(w, world.time + TIMING.roll + 0.05, 1 / 60, () => {
                const now = world.u.lens.value.x;
                const step = Math.abs(((now - last + Math.PI * 3) % TAU) - Math.PI);
                largest = Math.max(largest, step);
                turned += step;
                last = now;
            });
            // The mirror's line follows the core's bearing (the core's half always kept): a full
            // turn with the roll, and no frame jumps it across.
            expect(turned).toBeGreaterThan(TAU * 0.9);
            expect(largest).toBeLessThan(0.2);
        });
    });

    it('sounds a meditation click\'s clear without a flash or a dive', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({
                lines: 4, combo: 1, perfect: true, screen: { x: 0.3, y: 0.4 },
            });
            expect(world.counts).toMatchObject({
                clears: 1, quads: 1, perfects: 1, dives: 0,
            });
            stepTo(w, START + 0.2, 1 / 30, () => {
                expect(world.u.state.value.w).toBe(0);
                expect(world.diveTravel).toBe(0);
            });
            expect(world.u.counts.value.y).toBe(1);
        });
    });

    it('flashes at most once in a short while, folding what lands inside the gap into the core\'s glow', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            // A quad and its perfect clear in one frame share one flash (the larger).
            world.onClear({ lines: 4, combo: 1, perfect: true });
            expect(world.flash.valueAt(world.time)).toBeCloseTo(0.6, 12);
            stepTo(w, START + 0.1);
            const fading = world.flash.valueAt(world.time);
            const glow = world.glow.rawAt(world.time + 0.3);
            world.onClear({ lines: 4, combo: 2 });
            // No second flash this soon (ADR-0021), but its light is not dropped: the core glows.
            expect(world.flash.valueAt(world.time)).toBe(fading);
            expect(world.glow.rawAt(world.time + 0.3)).toBeGreaterThan(glow + 0.3);
            stepTo(w, START + 0.4);
            const later = world.flash.valueAt(world.time);
            world.onClear({ lines: 4, combo: 3 });
            // Past the gap a new flash adds to what is still lit: it never cuts it.
            expect(world.flash.valueAt(world.time)).toBeGreaterThan(later);
            expect(world.flash.valueAt(world.time)).toBeGreaterThanOrEqual(0.6);
        });
    });

    it('brightens only the core on a lock: the light on the stone keeps to the pulse', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onLock({
                u: 0.3, rows: [19], hardDrop: true, distance: 16, color: PIECE_COLORS[0], shape: 'I',
            });
            stepTo(w, START + 0.05);
            const [light, , , flare] = world.u.heartState.value.toArray();
            expect(flare).toBeGreaterThan(0.3);
            expect(Math.abs(light - 1)).toBeLessThanOrEqual(0.08 * (0.4 + world.trance) + 1e-12);
        });
    });
});

describe('KaleidosonicWorld: moods, the drone and the sinking light', () => {
    const heartRow = MOOD_COLOURS.indexOf('heart');

    it('writes the two moods it is between and the mix, from the wheel', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const { from, to, mix } = moodMix(world.moodPlace());
            expect(world.u.moodMix.value).toBe(mix);
            const rows = world.u.tables.moods;
            expect(rows[heartRow].toArray().slice(0, 3)).toEqual(MOODS[from].heart);
            expect(rows[heartRow + MOOD_COLOURS.length].toArray().slice(0, 3)).toEqual(MOODS[to].heart);
            expect(world.getState().mood).toMatchObject({ from: MOODS[from].name, to: MOODS[to].name });
        });
    });

    it('drifts the palette with the clock alone, with no level-up', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const start = world.getState().mood.place;
            const mixStart = world.u.moodMix.value;
            stepTo(w, START + 60, 0.25);
            expect(world.getState().mood.place - start).toBeGreaterThan(0.5);
            expect(world.u.moodMix.value).not.toBeCloseTo(mixStart, 2);
            expect(world.counts.levelUps).toBe(0);
        });
    });

    it('steps the mood wheel forward on a level-up; a silent one lands at once', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const clockOnly = (t) => t / TIMING.mood;
            world.levelUp(2);
            expect(world.counts.levelUps).toBe(1);
            stepTo(w, START + TIMING.levelTurn + 0.2);
            expect(world.moodPlace() - clockOnly(world.time)).toBeCloseTo(1, 9);
            expect(world.getState()).toMatchObject({ level: 2 });
            world.levelUp(4, { silent: true });
            expect(world.moodPlace() - clockOnly(world.time)).toBeCloseTo(3, 9);
            stepTo(w, world.time + 1 / 30);
            expect(world.getState().level).toBe(4);
        });
    });

    it('keeps the moods and clears the chain, the strikes and the harmonics for a new run', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.levelUp(3);
            stepTo(w, START + TIMING.levelTurn + 0.2);
            for (let n = 1; n <= 4; n++) world.onCombo(n);
            world.onB2B(2);
            world.onLock({
                u: 0.3, rows: [10], color: PIECE_COLORS[2], shape: 'Z',
            });
            world.onClear({ lines: 2, combo: 4 });
            stepTo(w, world.time + 0.1);
            expect(world.u.counts.value.toArray().slice(0, 2)).toEqual([1, 1]);
            const place = world.moodPlace();
            world.resetSession();
            expect(world).toMatchObject({
                level: 1, combo: 0, peak: 0, b2b: 0,
            });
            expect(world.moodPlace()).toBe(place);
            stepTo(w, world.time + 1 / 30);
            expect(world.u.counts.value.toArray().slice(0, 2)).toEqual([0, 0]);
            expect(world.moodPlace()).toBeCloseTo(place + 1 / 30 / TIMING.mood, 9);
            // The next run's level-up steps on from where the moods are.
            world.levelUp(2);
            stepTo(w, world.time + TIMING.levelTurn + 0.2);
            expect(world.moodPlace() - world.time / TIMING.mood).toBeCloseTo(3, 9);
        });
    });

    it('holds a drone for a back-to-back run and lets it go after', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            expect(world.u.heartState.value.y).toBe(0);
            world.onB2B(3);
            stepTo(w, START + 4);
            expect(world.u.heartState.value.y).toBeGreaterThan(0.9);
            world.onB2B(0);
            stepTo(w, START + 10);
            expect(world.u.heartState.value.y).toBeLessThan(0.05);
        });
    });

    it('sinks the light at game over and raises it for the next run', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const lit = world.getPostState().exposure;
            world.onGameOver();
            expect(world.counts.gameOvers).toBe(1);
            stepTo(w, START + TIMING.sink + 0.2);
            expect(world.u.heartState.value.z).toBe(1);
            expect(world.getPostState().exposure).toBeLessThan(lit);
            world.onSessionStart();
            stepTo(w, world.time + TIMING.rise + 0.2);
            expect(world.u.heartState.value.z).toBe(0);
            // The next lock raises it too.
            world.onGameOver();
            stepTo(w, world.time + 1);
            world.onLock({
                u: 0.3, rows: [10], color: PIECE_COLORS[2], shape: 'Z',
            });
            stepTo(w, world.time + TIMING.rise + 0.2);
            expect(world.u.heartState.value.z).toBe(0);
        });
    });

    it('forgets a chain left alone for a long while', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onCombo(5);
            stepTo(w, START + TIMING.idle - 1, 0.25);
            expect(world.combo).toBe(5);
            stepTo(w, START + TIMING.idle + 1, 0.25);
            expect(world.combo).toBe(0);
        });
    });
});

describe('KaleidosonicWorld: the composition round the card', () => {
    it.each(Object.keys(FRAMES))('travels at rest with a clear view of the heart along the route at %s', (label) => {
        withWorld((w) => {
            const { world } = w;
            const [origin, direction] = world.restRay(world.heartScreen.x, world.heartScreen.y);
            const reach = world.heartWorld.distanceTo(world.restCam.position);
            const positions = [];
            for (let t = 0; t < 90; t += 3) {
                begin(w, t);
                const offset = world.u.dive.value.toArray();
                positions.push(world.passage);
                const eye = origin.map((v, i) => v + offset[i]);
                for (const shape of [TEMPLE.sMin, TEMPLE.s, TEMPLE.sMax]) {
                    expect(marchTemple(eye, direction, {
                        far: reach, s: shape, folds: TEMPLE.detailDeep,
                    })).toBeNull();
                }
            }
            expect(Math.max(...positions) - Math.min(...positions)).toBeGreaterThan(DIVE_LENGTH * 0.9);
        }, 'Minimal', FRAMES[label]);
    });

    it.each(Object.keys(FRAMES))('hangs the core in open air at %s, beside the card and in sight', (label) => {
        const frame = FRAMES[label];
        withWorld(({ world }) => {
            const [aspect] = frame;
            const card = cardUnion(world.layout);
            const h = world.heartWorld;
            expect(templeDistance(h.x, h.y, h.z), 'open air').toBeGreaterThan(0.05);
            expect(world.u.heart.value.toArray().slice(0, 3)).toEqual(h.toArray());
            expect(world.u.heart.value.w).toBeGreaterThan(0);
            const screen = world.heartScreen;
            if (aspect < 0.75) {
                expect(screen.y, 'above the card').toBeLessThan(card.y0);
                expect(Math.abs(screen.x - 0.5)).toBeLessThan(0.1);
            } else {
                expect(screen.x, 'left of the card').toBeLessThan(card.x0);
                expect(screen.y).toBeGreaterThan(0.2);
                expect(screen.y).toBeLessThan(0.8);
            }
            // It sits on its own screen point, with no stone between it and the eye.
            const seen = onScreen(world, h.toArray());
            expect(seen.x).toBeCloseTo(screen.x, 6);
            expect(seen.y).toBeCloseTo(screen.y, 6);
            const [o, d] = world.restRay(screen.x, screen.y);
            const reach = Math.hypot(h.x - o[0], h.y - o[1], h.z - o[2]);
            expect(marchTemple(o, d, { far: reach })).toBeNull();
        }, 'Minimal', frame);
    });

    it('uses the margins when the phone tray and the score strip fill the space above and below', () => {
        withWorld((w) => {
            const { world, camera } = w;
            const card = {
                x0: 0.1, x1: 0.9, y0: 0.076, y1: 0.89,
            };
            const hud = { ...card, y0: 0.904, y1: 0.974 };
            world.setLayout({
                cards: [card], cardCount: 1, hud, boards: [],
            }, 390 / 844);
            for (const column of [0.1, 0.9]) {
                const site = world.sitePoint(column, 19);
                expect(site.y).toBeLessThan(hud.y0);
                expect(column < 0.5 ? site.x < card.x0 : site.x > card.x1).toBe(true);
            }
            const point = new THREE.Vector3();
            for (let time = 0; time <= 84; time += 3) {
                begin(w, time);
                point.copy(world.heartWorld).project(camera);
                const x = point.x * 0.5 + 0.5;
                expect(x).toBeGreaterThan(0.022);
                expect(x).toBeLessThan(card.x0 - 0.022);
            }
            world.setLayout(null, 390 / 844);
            expect(world.heartScreen.x).toBeGreaterThan(0.4);
        }, 'Minimal', [390 / 844, 390, 844]);
    });

    it('draws the core smaller on a tall frame, where it hangs in the narrow strip above the card', () => {
        const radius = (frame) => withWorld(({ world }) => world.u.heart.value.w, 'Minimal', frame);
        expect(radius(FRAMES['phone 9:19.5'])).toBeLessThan(radius(FRAMES['16:9']));
    });

    it('with several boards side by side, hangs the core above them and strikes under each player\'s own card', () => {
        withWorld(({ world }) => {
            const cards = [
                {
                    x0: 0.08, y0: 0.14, x1: 0.46, y1: 0.86,
                },
                {
                    x0: 0.54, y0: 0.14, x1: 0.92, y1: 0.86,
                },
            ];
            const boards = [null, {
                x0: 0.15, y0: 0.3, x1: 0.39, y1: 0.8,
            }, {
                x0: 0.61, y0: 0.3, x1: 0.85, y1: 0.8,
            }, null, null];
            const solo = world.u.heart.value.w;
            world.setLayout({
                cardCount: 2, cards, hud: null, boards,
            }, 16 / 9);
            expect(world.heartScreen.y, 'above the cards').toBeLessThan(0.14);
            expect(Math.abs(world.heartScreen.x - 0.5)).toBeLessThan(0.1);
            expect(world.u.heart.value.w).toBeLessThan(solo);
            expect(templeDistance(world.heartWorld.x, world.heartWorld.y, world.heartWorld.z)).toBeGreaterThan(0.05);
            for (const [player, card] of [[1, cards[0]], [2, cards[1]]]) {
                for (const u of [0, 0.5, 1]) {
                    const p = world.sitePoint(u, 10, player);
                    expect(p.x, `player ${player}, u ${u}`).toBeGreaterThanOrEqual(card.x0 - 1e-9);
                    expect(p.x, `player ${player}, u ${u}`).toBeLessThanOrEqual(card.x1 + 1e-9);
                    expect(p.y, `player ${player}, u ${u}`).toBeGreaterThan(0.86);
                    expect(p.y).toBeLessThan(1);
                }
            }
            // A lock carries its player through to the strike's site, and strikes under that card.
            const site = vi.spyOn(world, 'sitePoint');
            world.onLock({
                player: 2, u: 0.5, rows: [10], color: PIECE_COLORS[1], shape: 'T',
            });
            expect(site).toHaveBeenCalledWith(0.5, 10, 2);
            const slot = world.strikes.reduce((a, b) => (b.seq > a.seq ? b : a));
            const struck = onScreen(world, [slot.x, slot.y, slot.z]);
            expect(struck.x).toBeGreaterThan(cards[1].x0);
            expect(struck.x).toBeLessThan(cards[1].x1);
            site.mockRestore();
        });
    });

    it.each(Object.keys(FRAMES))('aims every lock at %s outside the card and the HUD', (label) => {
        const frame = FRAMES[label];
        withWorld(({ world }) => {
            const [aspect, width, height] = frame;
            const layout = fallbackLayout(width, height);
            const card = cardUnion(layout);
            const misses = [];
            for (let i = 0; i <= 20; i++) {
                const u = i / 20;
                for (const row of [0, 5, 10, 15, 19]) {
                    const p = world.sitePoint(u, row);
                    const at = `u ${u}, row ${row}: ${p.x.toFixed(3)}, ${p.y.toFixed(3)}`;
                    if (!outsideKeepOut(layout, p, 0)) misses.push(at);
                    expect(p.x).toBeGreaterThan(0);
                    expect(p.x).toBeLessThan(1);
                    expect(p.y).toBeGreaterThan(0);
                    expect(p.y).toBeLessThan(1);
                }
            }
            expect(misses).toEqual([]);
            if (aspect >= 0.75) {
                // The board's left edge strikes left of the card, its right edge right of it.
                expect(world.sitePoint(0, 10).x).toBeLessThan(card.x0);
                expect(world.sitePoint(1, 10).x).toBeGreaterThan(card.x1);
                expect(world.sitePoint(0.25, 10).x).toBeGreaterThan(world.sitePoint(0, 10).x);
            } else {
                expect(world.sitePoint(0, 10).y).toBeGreaterThan(card.y1);
                expect(world.sitePoint(1, 10).x).toBeGreaterThan(world.sitePoint(0, 10).x);
            }
            // The floor rows strike lower on the screen than the top rows.
            expect(world.sitePoint(0.2, 19).y).toBeGreaterThan(world.sitePoint(0.2, 0).y);
        }, 'Minimal', frame);
    });

    it('follows a live card: the core and the strikes move to stay beside it', () => {
        withWorld(({ world }) => {
            const card = {
                x0: 0.5, y0: 0.08, x1: 0.68, y1: 0.92,
            };
            world.setLayout({
                cardCount: 1, cards: [card], hud: null, boards: [null, null, null, null, null],
            }, 16 / 9);
            expect(world.layoutLive).toBe(true);
            expect(world.heartScreen.x).toBeLessThan(card.x0);
            expect(world.sitePoint(0, 10).x).toBeLessThan(card.x0);
            expect(world.sitePoint(1, 10).x).toBeGreaterThan(card.x1);
            expect(templeDistance(world.heartWorld.x, world.heartWorld.y, world.heartWorld.z)).toBeGreaterThan(0.05);
            // The board gone: back to where the solo board would hang.
            world.setLayout(null);
            expect(world.layoutLive).toBe(false);
            expect(world.layout.cardCount).toBe(0);
        });
    });
});

describe('KaleidosonicWorld: determinism and state', () => {
    /** What a capture would see: every uniform the materials read and what the post is handed. */
    const read = ({ world }) => ({
        shape: world.u.shape.value.toArray(),
        breath: world.u.breath.value,
        pulse: world.u.pulse.value,
        time: world.u.time.value,
        lens: world.u.lens.value.toArray(),
        lensS: world.u.lensS.value.toArray(),
        dive: world.u.dive.value.toArray(),
        state: world.u.state.value.toArray(),
        heartState: world.u.heartState.value.toArray(),
        heart: world.u.heart.value.toArray(),
        moodMix: world.u.moodMix.value,
        counts: world.u.counts.value.toArray(),
        strikes: strikeRows(world),
        harmonics: harmonicRows(world),
        camera: world.u.camWorld.value.toArray(),
        post: structuredClone(world.getPostState()),
        diag: world.getState(),
    });

    it('seeks deterministically: a seek and the same events draw the same frame as a fresh world', () => {
        withWorld((w) => {
            begin(w);
            play(w);
            const first = read(w);
            expect(first.diag.counts).toMatchObject({
                locks: 7, drops: 1, clears: 8, quads: 1, twists: 1, perfects: 1, levelUps: 1, dives: 1,
            });
            begin(w);
            play(w);
            expect(read(w)).toEqual(first);
            const fresh = makeWorld();
            try {
                begin(fresh);
                play(fresh);
                expect(read(fresh)).toEqual(first);
            } finally {
                fresh.world.dispose();
            }
        });
    });

    it('keeps every phase wrapped and every uniform finite over a very long session', () => {
        withWorld((w) => {
            const { world, camera } = w;
            begin(w, 0);
            const bad = [];
            const check = (t) => {
                for (const [key, node] of Object.entries(world.u)) {
                    // (uniformArray nodes carry their rows in the tables, checked below)
                    if (key === 'tables' || node?.value === null || node?.value === undefined) continue;
                    const { value } = node;
                    const values = typeof value === 'number' ? [value] : value.toArray?.() ?? [];
                    if (!values.every(Number.isFinite)) bad.push(`${key} at ${t} s`);
                }
                for (const [table, rows] of Object.entries(world.u.tables)) {
                    rows.forEach((row, r) => {
                        if (!row.toArray().every(Number.isFinite)) bad.push(`${table}[${r}] at ${t} s`);
                    });
                }
            };
            let combo = 0;
            for (let frame = 1; frame <= 16000; frame++) {
                const t = frame * 0.25;
                if (frame % 12 === 0) {
                    world.onLock({
                        u: (frame * 0.173) % 1,
                        rows: [19 - (frame % 20)],
                        color: PIECE_COLORS[(frame / 12) % 8],
                        shape: PIECE_ORDER[(frame / 12) % 8],
                        hardDrop: frame % 36 === 0,
                        distance: frame % 19,
                    });
                }
                if (frame % 24 === 0) {
                    const lines = 1 + (frame % 4);
                    combo = frame % 480 < 360 ? combo + 1 : 0;
                    world.onClear({ lines, combo: Math.max(1, combo), twist: frame % 192 === 0 });
                    world.onCombo(combo);
                    world.onB2B(lines === 4 ? Math.min(4, world.b2b + 1) : 0);
                }
                if (frame % 2000 === 0) world.onClear({ lines: 4, perfect: true });
                if (frame % 1600 === 0) world.levelUp(world.level + 1);
                if (frame === 9000) world.onGameOver();
                if (frame === 9100) world.resetSession();
                world.updateCamera(camera, sim(t, 0, Math.sin(t), Math.cos(t * 0.7)));
                world.update(sim(t, 0.25), camera);
                if (frame % 400 === 0) check(t);
            }
            expect(bad.slice(0, 10)).toEqual([]);
            expect(world.time).toBe(4000);
            // Phases are integrated and wrapped before upload: the shaders never see a huge number.
            for (const key of ['breath', 'pulse']) {
                expect(world.u[key].value, key).toBeGreaterThanOrEqual(0);
                expect(world.u[key].value, key).toBeLessThan(PHASE_WRAP);
            }
            expect(world.u.time.value).toBeLessThan(3600);
            expect(world.counts.locks).toBeGreaterThan(1000);
            expect(world.counts.gameOvers).toBe(1);
        });
    });

    it('wraps the breath and the pulse where every multiple the shaders take of them closes a whole period', () => {
        // Every `breath.mul(k)` / `pulse.mul(k)` in the temple's shader, and the bare phase itself
        // (the world's own sin(pulse)): k · PHASE_WRAP must be a whole number of turns, or the
        // wrap shows as a jump in that pattern.
        const source = ['temple', 'corona', 'glints'].map((name) => {
            const file = new URL(`../../src/themes/kaleidosonic/kaleidosonic-${name}.js`, import.meta.url);
            return readFileSync(file, 'utf8');
        }).join('\n');
        const multiples = new Set([1]);
        for (const m of source.matchAll(/(?:breath|pulse)\.mul\(([\d.]+)\)/g)) multiples.add(Number(m[1]));
        expect(multiples.size).toBeGreaterThan(4);
        for (const k of multiples) {
            const turns = (k * PHASE_WRAP) / TAU;
            expect(Math.abs(turns - Math.round(turns)), `× ${k}: ${turns} turns`).toBeLessThan(1e-9);
        }
    });

    it('round-trips a session through export and import (structured-clone equal)', () => {
        withWorld((w) => {
            begin(w);
            play(w);
            const snapshot = structuredClone(w.world.exportSessionState());
            expect(snapshot).toEqual(w.world.exportSessionState());
            const other = makeWorld();
            try {
                begin(other, w.world.time);
                other.world.importSessionState(snapshot);
                expect(structuredClone(other.world.exportSessionState())).toEqual(snapshot);
                for (const t of [w.world.time, w.world.time + 3, w.world.time + 250]) {
                    expect(other.world.wheel.place(t), `t = ${t}`).toBeCloseTo(w.world.wheel.place(t), 12);
                }
                // A snapshot of another shape, or none, changes nothing.
                other.world.importSessionState(null);
                other.world.importSessionState(undefined);
                expect(structuredClone(other.world.exportSessionState())).toEqual(snapshot);
            } finally {
                other.world.dispose();
            }
        });
    });

    it('draws the carried trance, folds and shape the same after an import as the world it came from', () => {
        withWorld((w) => {
            begin(w);
            for (let n = 1; n <= FOLD_AT[1]; n++) {
                w.world.onClear({ lines: 1, combo: n });
                w.world.onCombo(n);
                stepTo(w, w.world.time + 0.6);
            }
            // Mid-chain, the refolds settled (the spring's speed is not part of a session).
            stepTo(w, w.world.time + TIMING.refold * 3);
            expect(w.world.folds.slice(0, 2)).toEqual([1, 1]);
            const snapshot = structuredClone(w.world.exportSessionState());
            const other = makeWorld();
            try {
                begin(other, w.world.time);
                other.world.importSessionState(snapshot);
                const t = w.world.time + 1 / 30;
                for (const v of [w, other]) stepTo(v, t);
                expect(other.world.u.shape.value.x).toBeCloseTo(w.world.u.shape.value.x, 6);
                expect(other.world.u.lensS.value.toArray()).toEqual(w.world.u.lensS.value.toArray());
                // (the trance as carried: the heat of play that also lights the veins is not part of
                // a session, as the spring's speed is not; a rebuilt world warms again with play)
                expect(other.world.trance).toBeCloseTo(w.world.trance, 12);
                expect(other.world.u.state.value.x).toBeCloseTo(other.world.trance, 12);
                expect(other.world.moodPlace()).toBeCloseTo(w.world.moodPlace(), 12);
            } finally {
                other.world.dispose();
            }
        });
    });

    // A world rebuilt in place after a game over (a quality change on the game-over screen, a GPU
    // recovery) keeps the sunk light, the drone and a held mandala: the snapshot carries the eased
    // `sink`, `drone` and `mandalaAt`, not only the targets.
    it('keeps the light sunk through a rebuild after a game over', () => {
        withWorld((w) => {
            begin(w);
            w.world.onGameOver();
            stepTo(w, START + TIMING.sink + 1);
            const snapshot = structuredClone(w.world.exportSessionState());
            const other = makeWorld();
            try {
                begin(other, w.world.time);
                other.world.importSessionState(snapshot);
                const t = w.world.time + 1 / 30;
                for (const v of [w, other]) stepTo(v, t);
                expect(other.world.u.heartState.value.z).toBeCloseTo(w.world.u.heartState.value.z, 3);
                expect(other.world.getPostState().exposure).toBeCloseTo(w.world.getPostState().exposure, 3);
            } finally {
                other.world.dispose();
            }
        });
    });
});

describe('KaleidosonicWorld: the light (the light map and the gem\'s beams)', () => {
    /** A renderer stub with three's draw counter: `skip` makes every draw a no-op, as while a pipeline builds. */
    const counting = ({ skip = false } = {}) => {
        const renderer = {
            target: null,
            autoClear: true,
            info: { render: { drawCalls: 0 } },
            seenAutoClear: [],
            getRenderTarget() { return this.target; },
            setRenderTarget(target) { this.target = target; },
            render() {
                this.seenAutoClear.push(this.autoClear);
                if (!skip) this.info.render.drawCalls += 1;
            },
        };
        return renderer;
    };

    it('keeps every point lit until the light map has really been drawn, and tries again each frame', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const { lightMap } = world.parts.temple;
            const skipped = counting({ skip: true });
            world.prerender(skipped);
            world.prerender(skipped);
            // three skipped the draws (the pipeline still building): the shaders keep taking every point as lit
            expect(world.u.light.value.x).toBe(0);
            // the map is never cleared (a clear that lands while the draw is skipped would wipe it)
            expect(skipped.seenAutoClear).toEqual([false, true, false, true]);
            expect(skipped.autoClear).toBe(true);
            const drawing = counting();
            world.prerender(drawing);
            expect(world.u.light.value.x).toBe(1);
            expect(drawing.target).toBeNull();
            // drawn once for this shape and this core: the next frame does not march it again
            const before = drawing.info.render.drawCalls;
            world.prerender(drawing);
            expect(drawing.info.render.drawCalls - before).toBe(1); // the scout alone
            expect(lightMap.size).toBe(tierFor('Minimal').lightMap);
        });
    });

    it('holds a changed light map back until it is due: at most 120 draws a second', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const { lightMap } = world.parts.temple;
            let now = 5000;
            lightMap.pace.clock = () => now;
            const renderer = counting();
            const draws = () => {
                const before = renderer.info.render.drawCalls;
                world.prerender(renderer);
                return renderer.info.render.drawCalls - before;
            };
            expect(draws()).toBe(2); // the map, then the scout
            // a trance turns the shape on every frame of a 240 Hz display
            const turn = () => { world.u.shape.value.x += 0.01; };
            now += 4.2;
            turn();
            expect(draws()).toBe(1); // changed, but drawn 4 ms ago: the scout alone
            now += 4.2;
            turn();
            expect(draws()).toBe(2); // due: the map again, with both turns in it
            now += 4.2;
            expect(draws()).toBe(1); // nothing changed since
            // a draw three skips (its pipeline still building) is tried again on the next frame
            const skipped = counting({ skip: true });
            now += 20;
            turn();
            world.prerender(skipped);
            now += 1;
            expect(draws()).toBe(2);
        });
    });

    it('marches the light map again when a clear refolds the temple or the core moves, and only then', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const renderer = counting();
            const draws = () => {
                const before = renderer.info.render.drawCalls;
                world.prerender(renderer);
                return renderer.info.render.drawCalls - before;
            };
            expect(draws()).toBe(2); // the map, then the scout
            stepTo(w, START + 1);
            expect(draws()).toBe(1); // nothing moved: the scout alone
            world.onClear({ lines: 2, combo: 1 });
            stepTo(w, START + 1.2);
            expect(draws()).toBe(2); // the refold springs the shape: the map again
            stepTo(w, START + 6);
            draws();
            expect(draws()).toBe(1); // settled
            world.setViewport(390, 844, 390 / 844);
            world.update(sim(world.time, 0), w.camera);
            expect(draws()).toBe(2); // the core hangs somewhere else on a tall frame
        });
    });

    it('lets the core\'s shadows go while the dive carries it off its jewel, and holds them as it lands', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w, 0);
            expect(world.u.light.value.y).toBe(1);
            const at = world.time;
            world.onClear({ lines: 4, combo: 1 });
            const held = [];
            stepTo(w, at + TIMING.dive * 0.999, 1 / 60, () => held.push(world.u.light.value.y));
            expect(Math.min(...held)).toBeLessThan(0.01);
            expect(held.every((v) => v >= 0 && v <= 1)).toBe(true);
            expect(held.at(-1)).toBeGreaterThan(0.99);
            stepTo(w, at + TIMING.dive + 0.1);
            expect(world.u.light.value.y).toBe(1);
        });
    });

    it('turns the gem with the clock, faster in a deep trance, slowly under reduced motion', () => {
        const turned = (setup) => withWorld((w) => {
            const { world } = w;
            begin(w);
            setup(world);
            const angle = () => Math.atan2(world.u.gem.value.y, world.u.gem.value.x);
            let total = 0;
            let last = angle();
            stepTo(w, START + 4, 1 / 30, () => {
                const now = angle();
                total += Math.atan2(Math.sin(now - last), Math.cos(now - last));
                last = now;
            });
            const [c, sn] = world.u.gem.value.toArray();
            expect(Math.hypot(c, sn)).toBeCloseTo(1, 12);
            return total;
        });
        const rest = turned(() => {});
        expect(rest).toBeCloseTo(GEM_TURN.rest * 4, 6);
        const trance = turned((world) => {
            world.onCombo(10);
            world.trance = 1;
        });
        expect(trance).toBeGreaterThan(rest * 2);
        const reduced = turned((world) => world.setReducedMotion(true));
        expect(reduced).toBeCloseTo(rest * GEM_TURN.reduced, 6);
    });

    it('blazes the beams on a clear\'s resonance, never on a lock', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            expect(world.u.light.value.z).toBe(1);
            world.onLock({
                u: 0.3, rows: [19], hardDrop: true, distance: 16, color: PIECE_COLORS[0], shape: 'I',
            });
            stepTo(w, START + 0.1);
            expect(world.u.light.value.z).toBe(1);
            world.onClear({ lines: 3, combo: 1 });
            stepTo(w, START + 0.2);
            const blaze = world.u.light.value.z;
            expect(blaze).toBeGreaterThan(1.4);
            stepTo(w, START + 8);
            expect(world.u.light.value.z).toBeLessThan(1 + (blaze - 1) * 0.05);
        });
    });

    it('throws the beams along the gem\'s twelve facets: six distinct unit axes, both ends of each', () => {
        expect(BEAM_AXES).toHaveLength(6);
        for (const a of BEAM_AXES) expect(Math.hypot(...a)).toBeCloseTo(1, 12);
        for (let i = 0; i < BEAM_AXES.length; i++) {
            for (let j = i + 1; j < BEAM_AXES.length; j++) {
                const cos = Math.abs(BEAM_AXES[i].reduce((sum, v, k) => sum + v * BEAM_AXES[j][k], 0));
                // the icosahedron's axes: any two meet at 63.4°, so no two beams overlap
                expect(cos).toBeCloseTo(1 / Math.sqrt(5), 9);
            }
        }
        // a beam is a narrow cone: its light halves within about ten degrees of its axis
        const half = Math.acos(1 - Math.log(2) / BEAM_K) * (180 / Math.PI);
        expect(half).toBeGreaterThan(5);
        expect(half).toBeLessThan(15);
    });
});

// Fast play builds instead of popping (docs/THEME_EVENT_SURGE_2026-10.md): every envelope an event
// lights adds to what still rings, the harmonics take the faintest slot, a chain climbs, the heat
// of play stages a crescendo, a perfect clear settled after its clear crowns it, and the hands
// resting let the temple breathe back.
describe('KaleidosonicWorld: fast play builds, it never pops', () => {
    /** The tray's Fever, as the director hands it to the world: twelve clearing locks 0.64 s apart. */
    const fever = (w, each = null) => {
        const { world } = w;
        const plan = [1, 1, 2, 1, 2, 2, 3, 'twist', 2, 'cascade', 3, 4];
        plan.forEach((step, n) => {
            if (n > 0) stepTo(w, world.time + 0.64, 1 / 60, each);
            const combo = n + 1;
            world.onLock({
                u: (n % 5) / 4, rows: [18], color: PIECE_COLORS[n % 7], shape: PIECE_ORDER[n % 7], hardDrop: true,
            });
            if (step === 'twist') world.onClear({ lines: 2, combo, twist: true });
            else if (step === 'cascade') {
                world.onClear({ lines: 2, combo });
                for (let wave = 2; wave <= 4; wave++) {
                    world.onCombo(combo);
                    stepTo(w, world.time + 0.36, 1 / 60, each);
                    world.onClear({ lines: wave % 3 === 0 ? 2 : 1, combo, cascade: wave });
                }
            } else world.onClear({ lines: step, combo });
            world.onCombo(combo);
        });
    };

    it('never cuts the light when a weak event lands right after a strong one', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 4, combo: 1, rowCodes: rowsOf(4, PIECE_CODE.I) });
            stepTo(w, START + 0.1);
            const read = () => ({
                ring: world.u.state.value.y,
                core: world.u.heartState.value.w,
                flash: world.getPostState().flash,
                shells: world.u.counts.value.y,
            });
            const strong = read();
            // a single and a soft lock on the next frames: nothing the quad lit goes out
            world.onClear({ lines: 1, combo: 2 });
            world.onLock({
                u: 0.5, rows: [19], color: PIECE_COLORS[1], shape: 'T',
            });
            stepTo(w, START + 0.1 + 1 / 60);
            const after = read();
            expect(after.ring).toBeGreaterThanOrEqual(strong.ring * 0.97);
            expect(after.core).toBeGreaterThanOrEqual(strong.core * 0.97);
            expect(after.flash).toBeGreaterThanOrEqual(strong.flash * 0.9);
            expect(after.shells).toBe(strong.shells + 1);
        });
    });

    it('fills the core with a cascade\'s harmonics, each wave a finer overtone, none cut while it still rings', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 2, combo: 1 });
            let cut = 0;
            for (let wave = 2; wave <= 10; wave++) {
                stepTo(w, world.time + 0.36);
                const before = world.harmonics.map((h) => world.harmonicLight(h, world.time));
                world.onClear({ lines: 1, combo: 1, cascade: wave });
                // the slot taken was the faintest, and what light it still had joined the new shell
                const taken = world.harmonics.findIndex((h) => h.birth === world.time);
                expect(before[taken]).toBe(Math.min(...before));
                if (before[taken] > 0.25) cut += 1;
            }
            expect(cut).toBe(0);
            stepTo(w, world.time + 0.1);
            const rows = harmonicRows(world);
            expect(rows).toHaveLength(HARMONICS);
            // a later wave rings finer shells than the first wave of its lines
            expect(Math.max(...rows.map((h) => h.mode))).toBeGreaterThan(2);
        });
    });

    it('reads a long chain hotter than its first clear, and breathes back once the hands rest', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            const read = () => {
                const post = world.getPostState();
                return {
                    level: world.heat.level,
                    fever: world.heat.fever,
                    drone: world.u.heartState.value.y,
                    figures: world.u.state.value.z,
                    exposure: post.exposure,
                    saturation: post.saturation,
                };
            };
            const rest = read();
            world.onLock({
                u: 0.2, rows: [18], color: PIECE_COLORS[0], shape: 'I', hardDrop: true,
            });
            world.onClear({ lines: 1, combo: 1 });
            world.onCombo(1);
            stepTo(w, START + 0.5);
            const first = read();
            begin(w);
            const turns = [];
            let lastTurn = world.turn;
            fever(w, () => {
                turns.push(world.turn - lastTurn);
                lastTurn = world.turn;
            });
            stepTo(w, world.time + 0.3);
            const peak = read();
            // the crescendo: the heat of play in full voice, the drone humming with no back-to-back,
            // the pearls' figures blazing, the colours richer, the iris closed a little
            expect(peak.level).toBeGreaterThan(0.8);
            expect(peak.fever).toBeGreaterThan(0.8);
            expect(world.heat.stage).toBe(3);
            expect(peak.drone).toBeGreaterThan(first.drone + 0.4);
            expect(peak.figures).toBeGreaterThan(first.figures + 0.3);
            expect(peak.saturation).toBeGreaterThan(first.saturation + 0.1);
            expect(peak.exposure).toBeLessThan(first.exposure * 0.92);
            // the kaleidoscope wheels faster late in the chain than once its six sectors first stood open
            const opened = turns.findIndex((v) => v > 0);
            expect(Math.max(...turns.slice(-30))).toBeGreaterThan(turns[opened + 70] * 1.2);
            // the hands rest: the chain lets go and the temple breathes back
            world.onCombo(0);
            stepTo(w, world.time + 9, 1 / 30);
            const calm = read();
            expect(calm.level).toBeLessThan(0.1);
            expect(calm.fever).toBe(0);
            expect(calm.drone).toBeLessThan(0.05);
            expect(calm.figures).toBeLessThan(0.05);
            expect(calm.exposure).toBeCloseTo(rest.exposure, 1);
            expect(world.folds).toEqual([0, 0, 0]);
        });
    });

    it('crowns the clear still ringing with a perfect clear settled after it: no second clear, no second flash', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({ lines: 4, combo: 3, rowCodes: rowsOf(4, PIECE_CODE.I) });
            stepTo(w, START + 0.36);
            const counts = { ...world.counts };
            const { refoldTarget } = world;
            const flash = world.flash.valueAt(world.time);
            const glow = world.glow.rawAt(world.time + 0.5);
            world.onClear({
                lines: 0, combo: 3, perfect: true, crown: true, rowCodes: [],
            });
            expect(world.counts).toMatchObject({
                clears: counts.clears, quads: counts.quads, perfects: counts.perfects + 1,
            });
            expect(world.refoldTarget).toBe(refoldTarget);
            expect(world.flash.valueAt(world.time)).toBe(flash);
            expect(world.glow.rawAt(world.time + 0.5)).toBeGreaterThan(glow + 0.5);
            stepTo(w, world.time + 0.2);
            // the whole chord in the core's own colour, at the top overtone; the mandala holds
            const top = harmonicRows(world).find((h) => h.age < 0.25);
            expect(top.mode).toBe(Math.max(...harmonicRows(world).map((h) => h.mode)));
            expect(top.mode).toBeGreaterThan(4);
            expect(world.mandala).toBeGreaterThan(0.4);
            expect(world.u.state.value.w).toBeLessThan(flash);
        });
    });

    it('answers a back-to-back with the octave a beat later, in the core\'s colour', () => {
        withWorld((w) => {
            const { world } = w;
            begin(w);
            world.onClear({
                lines: 4, combo: 1, b2b: true, rowCodes: rowsOf(4, PIECE_CODE.I),
            });
            stepTo(w, START + 0.05);
            expect(world.u.counts.value.y).toBe(1);
            stepTo(w, START + 0.25);
            const rows = harmonicRows(world).sort((a, b) => b.age - a.age);
            expect(rows).toHaveLength(2);
            expect(rows[1].mode).toBe(rows[0].mode * 2);
            expect(rows[0].age - rows[1].age).toBeCloseTo(0.14, 6);
            const { heart } = MOODS[moodMix(world.moodPlace()).from];
            rows[1].rgb.forEach((v, i) => expect(v).toBeCloseTo(heart[i] / Math.max(...heart), 9));
        });
    });
});

describe('KaleidosonicWorld teardown', () => {
    it('disposes once, however often it is asked, and lets go of the scene', () => {
        const own = makeWorld();
        const { world, scene } = own;
        begin(own);
        world.onLock({
            u: 0.3, rows: [12], color: PIECE_COLORS[1], shape: 'T',
        });
        const {
            geometry, material, lightMap, glints, mesh,
        } = world.parts.temple;
        const disposeSparks = vi.spyOn(glints.mesh.geometry, 'dispose');
        const disposeGlints = vi.spyOn(glints.mesh.material, 'dispose');
        const disposeCorona = vi.spyOn(mesh.getObjectByName('KaleidosonicCorona').material, 'dispose');
        const disposeGeometry = vi.spyOn(geometry, 'dispose');
        const disposeMaterial = vi.spyOn(material, 'dispose');
        const disposeMap = vi.spyOn(lightMap.target, 'dispose');
        world.dispose();
        expect(() => world.dispose()).not.toThrow();
        expect(disposeGeometry).toHaveBeenCalledOnce();
        expect(disposeMaterial).toHaveBeenCalledOnce();
        expect(disposeSparks).toHaveBeenCalledOnce();
        expect(disposeGlints).toHaveBeenCalledOnce();
        expect(disposeCorona).toHaveBeenCalledOnce();
        expect(disposeMap).toHaveBeenCalledOnce();
        expect(world.disposed).toBe(true);
        expect(world.root.parent).toBeNull();
        expect(scene.children).not.toContain(world.root);
        // What a late caller does to a retired world is harmless.
        expect(() => {
            world.prerender({});
            world.getPostState();
            world.getState();
        }).not.toThrow();
    });
});
