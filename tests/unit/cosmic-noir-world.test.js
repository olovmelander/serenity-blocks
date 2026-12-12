/**
 * Cosmic Noir — the world, on the CPU: a real CosmicNoirWorld in a THREE.Scene, no renderer (the
 * smoke's target is simply not painted).
 *
 * These pin behaviour and contracts — what a lock, a clear, a chain, four lines and a new level
 * DO, and that every clock is integrated (a rate change never jumps a phase) — never a tuning
 * number: constants are imported, and the assertions are relations.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import {
    COSMIC_NOIR_PARTS, CosmicNoirWorld, REST_RIG, SPIN_REST, fovForAspect,
} from '../../src/themes/cosmic-noir/cosmic-noir-world.js';
import {
    CAGE, ECHO_LIFE, ECHO_SLOTS, NEGATIVE_GAP, PUFF_LIFE, PUFF_SLOTS, ROLLER_RATE, ROLLER_SLOTS, SEA, SPLASH,
    STOCK_STEP, TAU, farLampAt, stockPlace,
} from '../../src/themes/cosmic-noir/cosmic-noir-core.js';
import { fallbackLayout } from '../../src/themes/cosmic-noir/cosmic-noir-composition.js';
import { BLACK_POINT, CosmicNoirPost } from '../../src/themes/cosmic-noir/cosmic-noir-post.js';
import { REDUCED_FLASH_SCALE } from '../../src/utils/photosensitivity.js';

it('banks behind the lantern on a repeatable flight, hidden during reduced motion', () => {
    const { world, camera } = makeWorld('Minimal', { at: 12.5 });
    const { mesh } = world.parts.terns;
    expect(mesh.visible).toBe(true);
    const { position } = mesh.geometry.attributes;
    const vertices = position.array.slice();
    expect(vertices.every(Number.isFinite)).toBe(true);
    frame(world, camera, 1 / 20);
    expect(position.array).not.toEqual(vertices);
    settle(world, camera, 12.5);
    expect(position.array).toEqual(vertices);
    world.setReducedMotion(true);
    frame(world, camera, 1 / 20);
    expect(mesh.visible).toBe(false);
    world.dispose();
});

function makeWorld(quality = 'Minimal', {
    width = 1600, height = 900, at = 10, reduce = false,
} = {}) {
    const scene = new THREE.Scene();
    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);
    const world = new CosmicNoirWorld({ scene, quality, capture: true }).build();
    world.bindCamera(camera);
    world.setReducedMotion(reduce);
    world.setViewport(width, height, aspect);
    world.setLayout(fallbackLayout(width, height), aspect);
    settle(world, camera, at);
    return { scene, camera, world };
}

/** The capture's recipe: jump the clock, then draw that moment with the simulation frozen. */
function settle(world, camera, time) {
    world.seek(time);
    const sim = {
        time, delta: 0, pointerX: 0, pointerY: 0,
    };
    world.updateCamera(camera, sim);
    world.update(sim, camera);
}

/** One frame as the theme runs it: the camera (which stamps the clock), the gameplay, the world. */
function frame(world, camera, dt, during = null) {
    const sim = {
        time: world.time + dt, delta: dt, pointerX: 0, pointerY: 0,
    };
    world.updateCamera(camera, sim);
    during?.();
    world.update(sim, camera);
}

function run(world, camera, seconds, steps = Math.max(1, Math.round(seconds * 60))) {
    for (let i = 0; i < steps; i++) frame(world, camera, seconds / steps);
}

/** The shortest signed difference between two phases. */
const turn = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
};

describe('cosmic noir world: built and torn down', () => {
    it('draws the complete station in one indexed mesh in front of the backdrop', () => {
        const { world } = makeWorld();
        const { mesh } = world.parts.tower;
        const { geometry } = mesh;
        const { position, normal, finish } = geometry.attributes;
        expect(mesh.parent).toBe(world.root);
        expect(mesh.renderOrder).toBeLessThan(world.parts.sky.mesh.renderOrder);
        expect(mesh.material.depthWrite && world.parts.sky.mesh.material.depthTest).toBe(true);
        expect(geometry.index.count % 3).toBe(0);
        expect(geometry.index.count).toBeGreaterThan(0);
        expect(geometry.index.array.every((i) => i < position.count)).toBe(true);
        expect(normal.count).toBe(position.count);
        expect(finish.count).toBe(position.count);
        expect(position.array.every(Number.isFinite)).toBe(true);
        const kinds = new Set();
        for (let i = 0; i < finish.count; i++) kinds.add(finish.getX(i));
        expect([...kinds].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
        world.showOnlyParts(['sky']);
        expect(mesh.visible).toBe(false);
        const freeMesh = vi.spyOn(geometry, 'dispose');
        const freeShader = vi.spyOn(mesh.material, 'dispose');
        world.dispose();
        expect(freeMesh).toHaveBeenCalledOnce();
        expect(freeShader).toHaveBeenCalledOnce();
    });

    it('builds its one backdrop into one root, and leaves the scene empty when disposed', () => {
        const { scene, world } = makeWorld();
        expect(scene.children).toContain(world.root);
        expect(world.parts.sky.mesh.parent).toBe(world.root);
        // The spray is drawn after the backdrop, over it.
        expect(world.parts.spray.mesh.parent).toBe(world.root);
        expect(world.parts.spray.mesh.renderOrder).toBeGreaterThan(world.parts.sky.mesh.renderOrder);
        expect(COSMIC_NOIR_PARTS).toEqual(['sky', 'smoke', 'sea', 'tower']);
        // The spray belongs to the sea: switched off with it.
        world.showOnlyParts(['sky', 'tower']);
        expect(world.parts.spray.mesh.visible).toBe(false);
        world.showOnlyParts(COSMIC_NOIR_PARTS);
        expect(world.parts.spray.mesh.visible).toBe(true);
        world.dispose();
        expect(scene.children).not.toContain(world.root);
        world.dispose(); // twice is harmless
    });

    it('lands on the same moment however it got there: a seek is a pure function of the clock', () => {
        const a = makeWorld('Minimal', { at: 137 });
        const b = makeWorld('Minimal', { at: 5 });
        settle(b.world, b.camera, 137);
        const sa = a.world.getState();
        const sb = b.world.getState();
        ['spinPhase', 'cageFill', 'stockPlace', 'stock'].forEach((k) => expect(sb[k], k).toBe(sa[k]));
        expect(b.world.drift).toEqual(a.world.drift);
        expect(b.world.seaRun).toEqual(a.world.seaRun);
        expect(b.world.rollTurn).toBe(a.world.rollTurn);
        expect(sb.waves).toEqual(sa.waves);
        expect(b.world.cageTurn).toBe(a.world.cageTurn);
    });

    it('turns the lighthouse at its rest period with no chain', () => {
        const { world, camera } = makeWorld();
        const before = world.spinPhase;
        run(world, camera, 1);
        expect(turn(before, world.spinPhase)).toBeCloseTo(SPIN_REST, 2);
        expect(world.getState().spinPeriod).toBeCloseTo(TAU / SPIN_REST, 3);
    });
});

describe('cosmic noir world: every clock is integrated', () => {
    for (const age of [10, 600]) {
        it(`never jumps the beams' phase when a chain spins the lighthouse up and lets it go (session ${age} s old)`, () => {
            const { world, camera } = makeWorld('Minimal', { at: age });
            const dt = 1 / 120;
            let prev = world.spinPhase;
            let fastest = 0;
            for (let i = 0; i < 1200; i++) {
                // A frantic chain: the combo climbs every few frames, then breaks.
                const combo = i < 900 ? 1 + Math.floor(i / 40) : 0;
                frame(world, camera, dt, () => world.onCombo(combo));
                const step = turn(prev, world.spinPhase);
                expect(step, `frame ${i}`).toBeGreaterThan(0);
                fastest = Math.max(fastest, step / dt);
                prev = world.spinPhase;
            }
            // It did spin up (well past rest) and never faster than the rate it was driven at.
            expect(fastest).toBeGreaterThan(SPIN_REST * 1.5);
            expect(fastest).toBeLessThan(SPIN_REST * 6);
        });
    }

    it('opens the blinds with a chain and closes them when it breaks, without a snap', () => {
        const { world, camera } = makeWorld();
        expect(world.cageFill).toBeCloseTo(CAGE.fillClosed, 6);
        let prev = world.cageFill;
        for (let i = 0; i < 300; i++) {
            frame(world, camera, 1 / 60, () => world.onCombo(9));
            expect(Math.abs(world.cageFill - prev)).toBeLessThan(0.02);
            prev = world.cageFill;
        }
        expect(world.cageFill).toBeLessThan(CAGE.fillClosed);
        expect(world.cageFill).toBeGreaterThanOrEqual(CAGE.fillOpen - 1e-6);
        for (let i = 0; i < 600; i++) frame(world, camera, 1 / 60, () => world.onCombo(0));
        expect(world.cageFill).toBeCloseTo(CAGE.fillClosed, 2);
    });
});

describe('cosmic noir world: the print drifts with the clock and turns with the level', () => {
    it('drifts by the clock alone at level 1 (real frames, no level-up)', () => {
        const { world, camera } = makeWorld('Minimal', { at: 0 });
        const start = world.getState().stockPlace;
        run(world, camera, 60, 600);
        const after = world.getState();
        expect(after.level).toBe(1);
        expect(after.stockPlace - start).toBeCloseTo(60 / STOCK_STEP, 3);
        // Applied to what the post reads, too.
        const tone = world.getPostState().stock;
        settle(world, camera, 0);
        const toneAt0 = JSON.stringify(world.getPostState().stock);
        settle(world, camera, 60);
        expect(JSON.stringify(world.getPostState().stock)).not.toBe(toneAt0);
        expect(tone).toBe(world.getPostState().stock); // one reused object
    });

    it('steps one stock along on a level-up, eased, then rests on the steps plus the clock', () => {
        const { world, camera } = makeWorld('Minimal', { at: 30 });
        world.levelUp(2);
        expect(world.levelSteps).toBe(1);
        frame(world, camera, 1 / 60);
        // Eased: not there at once.
        expect(world.getState().stockPlace).toBeLessThan(stockPlace(1, world.time) - 0.01);
        run(world, camera, 8);
        expect(world.getState().stockPlace).toBeCloseTo(stockPlace(1, world.time), 3);
    });

    it('counts a level jump as at most three steps, and a new game never turns the print back', () => {
        const { world } = makeWorld();
        world.levelUp(9);
        expect(world.levelSteps).toBe(3);
        world.resetSession();
        expect(world.level).toBe(1);
        expect(world.levelSteps).toBe(3);
        world.levelUp(2); // the new game's first level-up: one step on
        expect(world.levelSteps).toBe(4);
        world.levelUp(1); // a still newer game (a lower level): never backwards
        expect(world.levelSteps).toBe(4);
    });

    it('hands a rebuilt world where it stood: the level and the steps', () => {
        const a = makeWorld();
        a.world.levelUp(5);
        a.world.resetSession();
        a.world.levelUp(3);
        const carry = a.world.getCarry();
        const b = makeWorld();
        b.world.takeCarry(carry);
        settle(b.world, b.camera, 10);
        expect(b.world.getState().level).toBe(a.world.level);
        expect(b.world.getState().levelSteps).toBe(a.world.levelSteps);
        expect(b.world.getState().stockPlace).toBeCloseTo(stockPlace(a.world.levelSteps, 10), 9);
        b.world.takeCarry(null); // nothing to take: unchanged
        expect(b.world.levelSteps).toBe(a.world.levelSteps);
    });

    it('a silent level-up turns the print at once, with no reel change', () => {
        const { world, camera } = makeWorld();
        world.levelUp(3, { silent: true });
        frame(world, camera, 1 / 60);
        expect(world.getState().stockPlace).toBeCloseTo(stockPlace(2, world.time), 9);
        run(world, camera, 2);
        expect(world.counts.levels).toBe(0);
    });
});

describe('cosmic noir world: gameplay', () => {
    it('lands a lock on the sea of smoke: a low lock near the eye, a high one further out', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onLock({ u: 0.2, rows: [18, 19] }));
        const low = world.puffSlots.find((s) => s.smoke > 0);
        frame(world, camera, 1 / 60, () => world.onLock({ u: 0.2, rows: [2, 3] }));
        const high = world.puffSlots.find((s) => s.smoke > 0 && s !== low);
        const away = (slot) => Math.hypot(slot.from[0] - camera.position.x, slot.from[2] - camera.position.z);
        // Both lie on the sea, in front of the eye; the puff rises off it.
        for (const slot of [low, high]) {
            expect(slot.from[1]).toBe(SEA.level);
            expect(away(slot)).toBeGreaterThan(2);
            expect(slot.vel[1]).toBeGreaterThan(0);
        }
        expect(away(high)).toBeGreaterThan(away(low) + 1);
        // The row tells the shaders how old its ripples are.
        frame(world, camera, 0.5);
        const row = world.u.tables.puffs[1];
        expect(row.w).toBeGreaterThan(0.4);
    });

    it('puffs smoke from the card\'s nearer edge on a lock, which dies in PUFF_LIFE', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onLock({ u: 0.1, rows: [9, 10] }));
        expect(world.getState().puffs).toBe(1);
        const left = world.puffSlots.find((s) => s.smoke > 0);
        frame(world, camera, 1 / 60, () => world.onLock({ u: 0.9, rows: [9, 10], hardDrop: true }));
        const right = world.puffSlots.find((s) => s.smoke > 0 && s !== left);
        // The left half of the board puffs out of the card's left edge, the right half its right.
        expect(left.vel[0]).toBeLessThan(0);
        expect(right.vel[0]).toBeGreaterThan(0);
        expect(right.ember).toBeGreaterThan(left.ember); // a hard drop puffs harder
        run(world, camera, PUFF_LIFE + 0.1);
        expect(world.getState().puffs).toBe(0);
        // More locks than slots reuse the oldest.
        for (let i = 0; i < PUFF_SLOTS + 2; i++) frame(world, camera, 1 / 60, () => world.onLock({ u: 0.4 }));
        expect(world.getState().puffs).toBe(PUFF_SLOTS);
    });

    it('sends a light echo per line, one after another, and lets them die', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 3, rows: [17, 18, 19] }));
        expect(world.getState().echoes).toBe(1);
        run(world, camera, 0.5);
        expect(world.getState().echoes).toBe(3);
        expect(world.getState().negative).toBe(0);
        run(world, camera, ECHO_LIFE + 0.5);
        expect(world.getState().echoes).toBe(0);
    });

    it('fires the flashbulb on four lines (the print turns negative), a flash instead under reduced motion', () => {
        const live = makeWorld();
        frame(live.world, live.camera, 1 / 60, () => live.world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        expect(live.world.getState().negative).toBeGreaterThan(0.9);
        run(live.world, live.camera, 0.5);
        expect(live.world.getState().echoes).toBe(Math.min(4, ECHO_SLOTS));
        run(live.world, live.camera, 1);
        expect(live.world.getState().negative).toBeLessThan(0.01);

        const calm = makeWorld('Minimal', { reduce: true });
        frame(calm.world, calm.camera, 1 / 60, () => calm.world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        expect(calm.world.getState().negative).toBe(0);
        expect(calm.world.getPostState().flash).toBeGreaterThan(0.3);
    });

    it('runs an echo out over the sea as a ring, past the eye, while its shell in the air stays short of it', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 1, rows: [19] }));
        run(world, camera, 1.2);
        const [row] = world.u.tables.echoes;
        // (radius in the air, width, strength, radius on the sea)
        expect(row.z).toBeGreaterThan(0);
        expect(row.w).toBeGreaterThan(row.x * 1.5);
        expect(row.x).toBeLessThan(Math.hypot(24, 8.4));
    });

    it('lets the far lighthouse answer four lines a breath later, on top of its own two flashes', () => {
        const { world, camera } = makeWorld('Minimal', { at: 5 });
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        // Not yet: its own character alone.
        expect(world.u.farLamp.value).toBeCloseTo(farLampAt(world.time), 6);
        run(world, camera, 1.3);
        expect(world.u.farLamp.value).toBeGreaterThan(farLampAt(world.time) + 0.5);
        run(world, camera, 8);
        expect(world.u.farLamp.value).toBeCloseTo(farLampAt(world.time), 2);
        // Held steady under reduced motion: no flashing point.
        const calm = makeWorld('Minimal', { reduce: true });
        const steady = calm.world.u.farLamp.value;
        run(calm.world, calm.camera, 3);
        expect(calm.world.u.farLamp.value).toBe(steady);
    });

    it('runs the sea before the wind on an integrated clock, and heaves it higher in hot play', () => {
        const { world, camera } = makeWorld();
        const before = [...world.seaRun];
        expect(world.getState().seaHeave).toBe(1);
        run(world, camera, 2);
        expect(world.seaRun).not.toEqual(before);
        world.seaRun.forEach((v) => {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        });
        // A frantic chain: the sea rises, smoothly, and never to the eye.
        let prev = world.seaHeave;
        for (let n = 1; n <= 12; n++) {
            frame(world, camera, 1 / 60, () => {
                world.onLock({ u: 0.4, rows: [18, 19], hardDrop: true });
                world.onClear({ lines: 2, rows: [18, 19], combo: n });
                world.onCombo(n);
            });
            for (let i = 0; i < 38; i++) {
                frame(world, camera, 0.63 / 38);
                expect(Math.abs(world.seaHeave - prev)).toBeLessThan(0.01);
                prev = world.seaHeave;
            }
        }
        expect(world.seaHeave).toBeGreaterThan(1.1);
        expect(SEA.level + (SEA.swell + SEA.billow + SEA.wisp) * world.seaHeave).toBeLessThan(-0.4);
    });

    it('breaks a roller on the rock at every crest: the latest wave first, each as hard as its set stood', () => {
        const { world, camera } = makeWorld('Minimal', { at: 0 });
        expect(world.counts.waves).toBe(0);
        expect(world.getState().waves.every((wave) => wave.strength === 0)).toBe(true);
        const period = 1 / ROLLER_RATE;
        // (To a little after the third crest has met the shore.)
        run(world, camera, period * 2.93, 1200);
        expect(world.counts.waves).toBe(3);
        const { waves } = world.getState();
        expect(waves[0].age).toBeGreaterThan(0);
        expect(waves[0].age).toBeLessThan(period);
        expect(waves[1].age).toBeCloseTo(waves[0].age + period, 1);
        expect(waves[0].strength).toBeGreaterThan(0.1);
        expect(waves[0].strength).toBeLessThanOrEqual(1.5);
        // On a sea at rest the wave before it has gone by now: a burst lasts SPLASH.life, and two
        // hang at once only when the gale of hot play brings the rollers in faster.
        expect(waves[1].strength).toBe(0);
        // (The third row is kept for a wave a great moment calls up: empty by itself.)
        expect(waves[ROLLER_SLOTS].strength).toBe(0);
        // A wave keeps its row for as long as it lives (crest k takes row k mod ROLLER_SLOTS), so
        // the spray in the air never changes hands: the third crest is in row 1, the second in row 0.
        expect(world.u.tables.splashes[3 % ROLLER_SLOTS].x).toBeCloseTo(waves[0].age, 6);
        expect(world.u.tables.splashes[3 % ROLLER_SLOTS].y).toBeCloseTo(waves[0].strength, 6);
        expect(world.u.tables.splashes[2 % ROLLER_SLOTS].x).toBeCloseTo(waves[1].age, 6);
        settle(world, camera, period * 4 - (3.4 / 20) * period + 1.2);
        expect(world.getState().waves[0].age).toBeCloseTo(1.2, 3);
        expect(world.u.seaRoll.value.w).toBeGreaterThan(0.05);
        // A plume is gone before the wave after next: its row reads empty then.
        expect(SPLASH.life).toBeLessThan(period * 2);
    });

    it('lands on the same breaking sea from a seek as from running there', () => {
        const ran = makeWorld('Minimal', { at: 0 });
        run(ran.world, ran.camera, 21, 2520);
        const sought = makeWorld('Minimal', { at: 21 });
        const a = ran.world.getState().waves;
        const b = sought.world.getState().waves;
        expect(ran.world.rollTurn).toBeCloseTo(sought.world.rollTurn, 6);
        expect(a[0].strength).toBeGreaterThan(0);
        a.forEach((wave, k) => {
            expect(wave.strength).toBeCloseTo(b[k].strength, 1);
            // (A plume that is gone has no age worth comparing.)
            if (wave.strength > 0) expect(wave.age).toBeCloseTo(b[k].age, 1);
        });
    });

    it('makes the sea surge on four lines: the next wave breaks hard however low its set stood', () => {
        // The wave that meets the rock near 24 s rides between sets: by itself it throws a low burst.
        const quiet = makeWorld('Minimal', { at: 18.5 });
        run(quiet.world, quiet.camera, 6, 720);
        const lapping = quiet.world.getState().waves[0];
        expect(lapping.age).toBeLessThan(1);
        expect(lapping.strength).toBeLessThan(0.5);
        const surged = makeWorld('Minimal', { at: 18.5 });
        frame(surged.world, surged.camera, 1 / 60, () => surged.world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        run(surged.world, surged.camera, 6, 720);
        const great = surged.world.getState().waves[0];
        expect(great.strength).toBeGreaterThan(0.9);
        expect(great.strength).toBeGreaterThan(lapping.strength * 2);
        expect(surged.world.u.seaSurge.value).toBeGreaterThan(0.2);
        // The surge passes: the sea settles.
        run(surged.world, surged.camera, 45, 1800);
        expect(surged.world.getState().seaSurge).toBeLessThan(0.02);
    });

    it('throws less, and less often, under reduced motion', () => {
        const live = makeWorld('Minimal', { at: 6.4 });
        const calm = makeWorld('Minimal', { at: 6.4 / 0.4, reduce: true });
        // The same crest on both clocks (reduced motion runs the sea at 0.4 of its pace).
        const hard = live.world.getState().waves[0].strength;
        expect(calm.world.getState().waves[0].strength).toBeCloseTo(hard * 0.6, 6);
    });

    it('spins the cage on a twist, and lets it settle back to its own slow turn', () => {
        const { world, camera } = makeWorld();
        const rest = () => {
            const a = world.cageTurn;
            frame(world, camera, 1 / 60);
            return turn(a, world.cageTurn) * 60;
        };
        const slow = rest();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 2, rows: [18, 19], twist: true }));
        expect(rest() - slow).toBeGreaterThan(Math.abs(slow) * 10);
        run(world, camera, 10);
        expect(rest()).toBeCloseTo(slow, 3);
    });

    it('flashes two cue marks on a reel change', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.levelUp(2));
        let marks = 0;
        let lit = false;
        for (let i = 0; i < 180; i++) {
            frame(world, camera, 1 / 60);
            const on = world.getPostState().cue > 0;
            if (on && !lit) marks += 1;
            lit = on;
        }
        expect(marks).toBe(2);
        expect(world.counts.levels).toBe(1);
    });
});

describe('cosmic noir world: it builds with play instead of popping', () => {
    /** One clearing lock of a chain, as the director resolves it (a hard drop, then its clear). */
    const clearing = (world, combo, extra = {}) => () => {
        world.onLock({ u: 0.4, rows: [18, 19], hardDrop: true });
        world.onClear({
            lines: 2, rows: [18, 19], combo, ...extra,
        });
        world.onCombo(combo);
    };
    /** A twelve-clear chain 0.64 s apart (the tray's Fever pace). */
    const chain = (world, camera, clears = 12) => {
        for (let n = 1; n <= clears; n++) {
            frame(world, camera, 1 / 60, clearing(world, n));
            run(world, camera, 0.64 - 1 / 60, 38);
        }
    };

    it('a weak clear right after a strong one never cuts the light', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        run(world, camera, 0.4);
        const before = { flare: world.flare, flash: world.getPostState().flash, echoes: world.getState().echoes };
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 1, rows: [19] }));
        expect(world.flare).toBeGreaterThan(before.flare);
        expect(world.getPostState().flash).toBeGreaterThan(before.flash);
        // The quad's four rings still cross the smoke: the single's ring joins them.
        run(world, camera, 0.05);
        expect(world.getState().echoes).toBeGreaterThan(before.echoes);
    });

    it('lets a quad\'s four rings join the rings still crossing the smoke instead of wiping them', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 2, rows: [18, 19] }));
        run(world, camera, 0.3);
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 2, rows: [18, 19] }));
        run(world, camera, 0.3);
        const crossing = world.echoSlots.filter((s) => world.time - s.birth < ECHO_LIFE).map((s) => s.birth);
        expect(crossing).toHaveLength(4);
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        run(world, camera, 0.4);
        const births = world.echoSlots.map((s) => s.birth);
        crossing.forEach((b) => expect(births).toContain(b));
        expect(world.getState().echoes).toBe(Math.min(ECHO_SLOTS, 8));
    });

    it('a long chain reads hotter than its first clear, and the world breathes back when the hands rest', () => {
        const { world, camera } = makeWorld();
        const rest = { ...world.getState(), ...world.getPostState() };
        frame(world, camera, 1 / 60, clearing(world, 1));
        run(world, camera, 0.5);
        const first = { ...world.getState(), contrast: world.getPostState().contrast };
        run(world, camera, 0.14);
        chain(world, camera, 11);
        const hot = { ...world.getState(), contrast: world.getPostState().contrast };
        expect(hot.surge.level).toBeGreaterThan(first.surge.level + 0.4);
        expect(hot.surge.fever).toBeGreaterThan(0.5);
        // The lighthouse runs: the sweep quickens, the blinds open, the room fills with smoke, the
        // print hardens and leans into its heat tone.
        expect(hot.spinPeriod).toBeLessThan(first.spinPeriod * 0.6);
        expect(hot.cageFill).toBeLessThan(first.cageFill - 0.1);
        expect(hot.haze).toBeGreaterThan(first.haze * 1.5);
        expect(hot.contrast).toBeGreaterThan(first.contrast + 0.5);
        expect(hot.toneHeat).toBeGreaterThan(0.3);
        // Calm play wears none of it.
        expect(rest.toneHeat).toBe(0);
        expect(rest.contrast).toBe(0);
        // The chain lets go, the hands rest: back to calm (the smoke clears last).
        frame(world, camera, 1 / 60, () => world.onCombo(0));
        run(world, camera, 20, 600);
        const after = { ...world.getState(), contrast: world.getPostState().contrast };
        expect(after.surge.level).toBeLessThan(0.05);
        expect(after.surge.fever).toBe(0);
        expect(after.contrast).toBeLessThan(0.02);
        expect(after.toneHeat).toBeLessThan(0.01);
        expect(after.cageFill).toBeCloseTo(CAGE.fillClosed, 2);
        expect(after.haze).toBeLessThan(first.haze * 1.2);
    });

    it('eases the beams\' chain light when a chain breaks (no one-frame cut)', () => {
        const { world, camera } = makeWorld();
        for (let i = 0; i < 600; i++) frame(world, camera, 1 / 60, () => world.onCombo(9));
        const held = world.u.beamGain.value;
        expect(world.chainGain).toBeGreaterThan(0.4);
        let prev = held;
        let biggest = 0;
        for (let i = 0; i < 300; i++) {
            frame(world, camera, 1 / 60, () => world.onCombo(0));
            biggest = Math.max(biggest, prev - world.u.beamGain.value);
            prev = world.u.beamGain.value;
        }
        expect(biggest).toBeLessThan(held * 0.01);
        expect(world.u.beamGain.value).toBeLessThan(held * 0.85);
    });

    it('crowns a late perfect clear on the clear still ringing: no second flashbulb', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        run(world, camera, 0.36);
        frame(world, camera, 1 / 60, () => world.onClear({
            lines: 1, rows: [], perfect: true, crown: true,
        }));
        expect(world.counts.negatives).toBe(1);
        expect(world.counts.quads).toBe(1);
        expect(world.counts.crowns).toBe(1);
        expect(world.getState().negative).toBeLessThan(0.05);
        run(world, camera, 0.3);
        // The crown: the print blazes in its heat tone and the blinds turn toward edge-on.
        expect(world.getState().toneHeat).toBeGreaterThan(0.3);
        expect(world.getState().crown).toBeGreaterThan(0.5);
    });

    it('spaces the flashbulb: a quad inside NEGATIVE_GAP pours its light into the lantern', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        run(world, camera, NEGATIVE_GAP * 0.5);
        const { flare } = world;
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        expect(world.counts.negatives).toBe(1);
        expect(world.getState().negative).toBeLessThan(0.5);
        expect(world.flare).toBeGreaterThan(flare);
        run(world, camera, NEGATIVE_GAP);
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        expect(world.counts.negatives).toBe(2);
    });

    it('solarises the flashbulb in hot play (the blacks kept), a plain negative from cold', () => {
        const cold = makeWorld();
        frame(cold.world, cold.camera, 1 / 60, () => cold.world.onClear({ lines: 4, rows: [16, 17, 18, 19] }));
        expect(cold.world.getPostState().solar).toBe(0);
        const { world, camera } = makeWorld();
        chain(world, camera, 10);
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 4, rows: [16, 17, 18, 19], combo: 11 }));
        expect(world.getPostState().negative).toBeGreaterThan(0.5);
        expect(world.getPostState().solar).toBeGreaterThan(0.9);
    });

    it('answers a back-to-back with a double ring and a warmer print, warmer for each one in a row', () => {
        const plain = makeWorld();
        const b2b = makeWorld();
        const spin = { lines: 2, rows: [18, 19], twist: true };
        frame(plain.world, plain.camera, 1 / 60, () => plain.world.onClear(spin));
        frame(b2b.world, b2b.camera, 1 / 60, () => b2b.world.onClear({ ...spin, b2b: true }));
        run(plain.world, plain.camera, 0.3);
        run(b2b.world, b2b.camera, 0.3);
        expect(b2b.world.getState().echoes).toBe(plain.world.getState().echoes + 1);
        expect(plain.world.getState().toneHeat).toBe(0);
        const warm = b2b.world.getState().toneHeat;
        expect(warm).toBeGreaterThan(0.1);
        run(b2b.world, b2b.camera, 4);
        frame(b2b.world, b2b.camera, 1 / 60, () => b2b.world.onClear({ ...spin, b2b: true }));
        run(b2b.world, b2b.camera, 0.3);
        expect(b2b.world.b2bRun).toBe(2);
        expect(b2b.world.getState().toneHeat).toBeGreaterThan(warm);
    });

    it('rings each cascade wave deeper, wider and quicker than the last', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 1, rows: [19], cascade: 1 }));
        run(world, camera, 0.36);
        const first = world.echoSlots.find((s) => s.strength > 0);
        frame(world, camera, 1 / 60, () => world.onClear({ lines: 1, rows: [19], cascade: 4 }));
        run(world, camera, 0.3);
        const deep = world.echoSlots.filter((s) => s.strength > 0 && s !== first);
        // A deep wave sends one more ring than its lines, brighter and wider.
        expect(deep).toHaveLength(2);
        deep.forEach((s) => {
            expect(s.strength).toBeGreaterThan(first.strength * 1.4);
            expect(s.width).toBeGreaterThan(first.width);
        });
    });

    it('turns the cage and sends a faint ring for a twist that cleared nothing', () => {
        const { world, camera } = makeWorld();
        const turnRate = () => {
            const a = world.cageTurn;
            frame(world, camera, 1 / 60);
            return turn(a, world.cageTurn) * 60;
        };
        const slow = turnRate();
        frame(world, camera, 1 / 60, () => world.onSpin({ player: 0 }));
        expect(turnRate() - slow).toBeGreaterThan(Math.abs(slow) * 5);
        expect(world.getState().echoes).toBe(1);
        expect(world.counts.spins).toBe(1);
    });

    it('lets a second reel change wait for the first one\'s marks instead of restarting them', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.levelUp(2));
        run(world, camera, 0.3);
        frame(world, camera, 1 / 60, () => world.levelUp(3));
        let marks = 0;
        let lit = false;
        for (let i = 0; i < 300; i++) {
            frame(world, camera, 1 / 60);
            const on = world.getPostState().cue > 0;
            if (on && !lit) marks += 1;
            lit = on;
        }
        expect(marks).toBe(4);
    });

    it('holds a reel change still running when a third level-up comes (it announces that one too)', () => {
        const { world, camera } = makeWorld();
        frame(world, camera, 1 / 60, () => world.levelUp(2));
        frame(world, camera, 1 / 60, () => world.levelUp(3));
        const waiting = [...world.cueBirths];
        frame(world, camera, 1 / 60, () => world.levelUp(4));
        expect(world.cueBirths).toEqual(waiting);
        expect(world.counts.levels).toBe(3);
    });
});

describe('cosmic noir post: Reduce flashing (ADR-0021)', () => {
    it('scales the flashbulb\'s frame-wide flip as it scales the flash', () => {
        const fake = {
            uFlash: { value: 0 },
            uNegative: { value: 0 },
            uSolar: { value: 0 },
            uBlackPoint: { value: 0 },
        };
        CosmicNoirPost.prototype.update.call(fake, { flash: 0.5, negative: 1, solar: 1 });
        expect(fake.uNegative.value).toBe(1);
        expect(fake.uFlash.value).toBe(0.5);
        vi.stubGlobal('window', { settings: { reduceFlashing: true } });
        try {
            CosmicNoirPost.prototype.update.call(fake, { flash: 0.5, negative: 1, contrast: 1 });
            expect(fake.uNegative.value).toBeCloseTo(REDUCED_FLASH_SCALE, 9);
            expect(fake.uFlash.value).toBeCloseTo(0.5 * REDUCED_FLASH_SCALE, 9);
            // The paper's grade is no flash: kept.
            expect(fake.uBlackPoint.value).toBeGreaterThan(BLACK_POINT * 2);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('cosmic noir world: the station and galaxy', () => {
    it('keeps the galactic centre clear of the lamp and on frame across aspect ratios', () => {
        for (const [width, height] of [[390, 844], [768, 1024], [1440, 810], [2560, 1080]]) {
            const { world, camera } = makeWorld('Minimal', { width, height });
            const {
                galaxyDir, galaxyMajor, galaxyMinor, pulsar,
            } = world.u;
            expect(galaxyMajor.value.dot(galaxyMinor.value)).toBeCloseTo(0, 6);
            const star = galaxyDir.value.clone().multiplyScalar(100).add(camera.position).project(camera);
            const lamp = pulsar.value.clone().project(camera);
            expect(star.x).toBeGreaterThan(lamp.x + 0.6);
            expect(star.x).toBeLessThan(0.94);
            expect(star.y).toBeGreaterThan(0);
            expect(star.y).toBeLessThan(0.94);
            if (width === 390) expect(star.y).toBeGreaterThan(0.5);
            world.dispose();
        }
    });

    it('keeps the night continuous through a motion preference change', () => {
        const { world, camera } = makeWorld('Minimal', { at: 147 });
        const before = world.u.night.value.clone();
        world.setReducedMotion(true);
        frame(world, camera, 1 / 60);
        expect(world.u.night.value.clone().sub(before).length()).toBeLessThan(0.01);
        run(world, camera, 2);
        expect(world.u.night.value.x).toBeGreaterThan(before.x);
        world.dispose();
    });

    it('separates a double, a twist, a cascade and a chain, and clears all the envelopes on seek', () => {
        const { world, camera } = makeWorld();
        const events = [
            () => world.onClear({ lines: 2 }),
            () => world.onClear({ lines: 2, twist: true }),
            () => world.onClear({ lines: 1, cascade: 3 }),
            () => world.onCombo(7),
        ];
        events.forEach((fire, i) => {
            settle(world, camera, 5);
            fire();
            run(world, camera, 0.35);
            expect(world.u.signal.value.toArray().map((v) => v > 0.001)).toEqual(events.map((_, j) => i === j));
        });
        settle(world, camera, 5);
        expect(world.u.signal.value.length()).toBe(0);
        world.dispose();
    });

    it('attenuates the nova with Reduce flashing and holds its wavefront under reduced motion', () => {
        const { world, camera } = makeWorld('Minimal', { reduce: true });
        world.onClear({ lines: 4, perfect: true });
        run(world, camera, 0.45);
        const peak = world.u.finale.value.clone();
        expect(peak.x).toBeGreaterThan(0);
        vi.stubGlobal('window', { settings: { reduceFlashing: true } });
        try {
            run(world, camera, 0.33);
            expect(world.u.finale.value.x).toBeCloseTo(peak.x * REDUCED_FLASH_SCALE, 6);
            expect(world.u.finale.value.y).toBe(peak.y);
            run(world, camera, 4);
            expect(world.u.finale.value.x).toBe(0);
        } finally {
            vi.unstubAllGlobals();
            world.dispose();
        }
    });
});

describe('cosmic noir world: the camera', () => {
    it('holds the camera at rest under reduced motion, and drifts it otherwise', () => {
        const held = makeWorld('Minimal', { reduce: true });
        const rest = held.camera.quaternion.clone();
        for (const t of [3, 41, 260, 900]) {
            held.world.updateCamera(held.camera, {
                time: t, delta: 0, pointerX: 0.8, pointerY: -0.6,
            });
            expect(held.camera.position.length()).toBeLessThan(1e-9);
            expect(held.camera.quaternion.angleTo(rest)).toBeLessThan(1e-9);
        }
        const live = makeWorld();
        const positions = [3, 41, 260].map((t) => {
            live.world.updateCamera(live.camera, {
                time: t, delta: 0, pointerX: 0, pointerY: 0,
            });
            return live.camera.position.clone();
        });
        expect(positions[0].distanceTo(positions[1])).toBeGreaterThan(0.01);
        // A slow dolly: it stays near the rig's place.
        positions.forEach((p) => expect(p.length()).toBeLessThan(1));
    });

    it('puts the lantern where the composition hangs it, beside the card, over a level horizon', () => {
        const { world, camera } = makeWorld();
        const { pulsarUv, horizon } = world.getState();
        const card = fallbackLayout(1600, 900).cards[0];
        expect(pulsarUv.x).toBeLessThan(card.x0);
        expect(pulsarUv.y).toBeGreaterThan(0.1);
        expect(pulsarUv.y).toBeLessThan(0.6);
        // The sea's horizon lies below the lamp and inside the frame, and it is level: a point
        // of the far sea to the left and one to the right land on the same row (but for the
        // camera's slow drift).
        expect(horizon).toBeGreaterThan(pulsarUv.y + 0.2);
        expect(horizon).toBeLessThan(0.85);
        const row = (x, z) => 0.5 - new THREE.Vector3(x, 0, z).project(camera).y * 0.5;
        expect(row(-4000, -9000)).toBeCloseTo(horizon, 1);
        expect(Math.abs(row(-4000, -9000) - row(9000, -4000))).toBeLessThan(0.02);
    });
});
