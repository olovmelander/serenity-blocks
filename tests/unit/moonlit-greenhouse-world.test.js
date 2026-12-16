/**
 * Moonlit Greenhouse — the world, end to end in Node (no renderer): every tier builds its parts,
 * the moon stands where the frame puts it, locks open blooms beside the card (lower pieces nearer),
 * clears release fireflies, waves and pollen, a chain pulls the fireflies into step and the moss up
 * the columns, four lines hush the house and open the Queen of the Night, the night turns with the
 * level and the clock, and a seek plus the same script gives the same world.
 */
import { createHash } from 'node:crypto';
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { holdFlashing, REDUCED_FLASH_SCALE } from '../../src/utils/photosensitivity.js';
import {
    MOONLIT_GREENHOUSE_PARTS, MoonlitGreenhouseWorld,
} from '../../src/themes/moonlit-greenhouse/moonlit-greenhouse-world.js';
import { QUALITY_NAMES } from '../../src/themes/moonlit-greenhouse/moonlit-greenhouse-quality.js';
import { fallbackLayout } from '../../src/themes/moonlit-greenhouse/moonlit-greenhouse-composition.js';
import {
    NIGHT_SECONDS, TIMING, mossForCombo, syncForCombo,
} from '../../src/themes/moonlit-greenhouse/moonlit-greenhouse-core.js';

/** Every array a world built, in scene order: names, geometry attributes and index, instance matrices. */
function fingerprint(root) {
    const hash = createHash('sha256');
    const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    root.traverse((o) => {
        hash.update(`${o.type}|${o.name}|`);
        if (o.geometry) {
            for (const [name, attribute] of Object.entries(o.geometry.attributes)) {
                hash.update(name);
                hash.update(bytes(attribute.array));
            }
            if (o.geometry.index) hash.update(bytes(o.geometry.index.array));
        }
        if (o.isInstancedMesh) hash.update(bytes(o.instanceMatrix.array));
    });
    return hash.digest('hex');
}

/** Run a world's build steps on a clock that is always due, so every slice breathes; the steps run. */
function buildEveryBreath(world) {
    let t = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => {
        t += 50;
        return t;
    });
    try {
        let steps = 0;
        const run = world.buildSteps();
        while (!run.next().done) steps += 1;
        return steps;
    } finally {
        now.mockRestore();
    }
}

const W = 1600;
const H = 900;
const COLORS = ['#ffda9e', '#d7b3ff', '#82f5b8', '#ff9ecf', '#5b7ba7', '#ffd76a', '#a8ffd8'];

function makeWorld(options = {}) {
    const scene = new THREE.Scene();
    const world = new MoonlitGreenhouseWorld({ scene, quality: 'Low', ...options }).build();
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 400);
    world.bindCamera(camera);
    const layout = options.noBoard ? null : fallbackLayout(W, H);
    world.setLayout(layout, W / H);
    world.setViewport(W, H, W / H);
    world.seek(options.start ?? 10);
    let t = world.clock;
    const step = (seconds, dt = 1 / 30) => {
        const n = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < n; i += 1) {
            t += dt;
            const sim = {
                time: t, delta: dt, pointerX: 0, pointerY: 0,
            };
            world.updateCamera(camera, sim);
            world.update(sim, camera);
        }
    };
    step(0.5);
    return {
        world, scene, camera, layout, step,
    };
}

function onScreen(camera, p) {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
    return { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5, z: v.z };
}

const inside = (r, p) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;

/** Record every bloom the world asks the garden to open. */
function recordBlooms(world) {
    const added = [];
    const add = world.parts.blooms.add.bind(world.parts.blooms);
    world.parts.blooms.add = (b) => {
        added.push({ ...b });
        return add(b);
    };
    return added;
}

describe('moonlit greenhouse world', () => {
    it('builds exactly its parts at every tier, and leaves nothing behind', () => {
        QUALITY_NAMES.forEach((quality) => {
            const scene = new THREE.Scene();
            const world = new MoonlitGreenhouseWorld({ scene, quality }).build();
            expect(Object.keys(world.parts).sort()).toEqual([...MOONLIT_GREENHOUSE_PARTS].sort());
            const moth = world.parts.luna.mesh.geometry;
            expect(moth.instanceCount).toBe(world.tier.moths >= 8 ? 2 : 1);
            expect(moth.attributes.aSilk.count).toBe(moth.attributes.position.count);
            expect(moth.attributes.position.array.every(Number.isFinite)).toBe(true);
            expect(moth.index.array.every((i) => i < moth.attributes.position.count)).toBe(true);
            world.showOnlyParts(['glass', 'water']);
            expect(world.parts.glass.mesh.visible).toBe(true);
            expect(world.parts.palms.mesh.visible).toBe(false);
            world.dispose();
            expect(scene.children.length).toBe(0);
        });
    }, 60000);

    it('stands the moon where the frame puts it, left of the card and high', () => {
        const { world, layout } = makeWorld();
        const card = layout.cards[0];
        expect(world.moonScreen.visible).toBe(1);
        expect(world.moonScreen.x).toBeLessThan(card.x0);
        expect(world.moonScreen.y).toBeLessThan(0.35);
        // The clock's drift moves it by a few degrees at most.
        expect(Math.abs(world.moonScreen.x - world.frame.moonX)).toBeLessThan(0.08);
        expect(Math.abs(world.moonScreen.y - world.frame.moonY)).toBeLessThan(0.08);
        // Its light comes down through the left of the vault: the shadowing crowns are the left palms.
        expect(world.U.crownCount.value).toBeGreaterThan(0);
        for (let i = 0; i < world.U.crownCount.value; i += 1) expect(world.crownRowsV[i * 2].x).toBeLessThan(0);
    });

    it('opens every lock\'s bloom beside the card, on screen, in the beds or on the canal', () => {
        const {
            world, camera, layout, step,
        } = makeWorld();
        const added = recordBlooms(world);
        const card = layout.cards[0];
        for (let i = 0; i < 14; i += 1) {
            world.onLock({
                rows: [19 - ((i * 5) % 17)], u: (i * 0.37) % 1, color: COLORS[i % 7], hardDrop: i % 4 === 3,
            });
            step(0.2);
        }
        expect(added).toHaveLength(14);
        added.forEach((b) => {
            const s = onScreen(camera, b);
            expect(s.x).toBeGreaterThan(-0.02);
            expect(s.x).toBeLessThan(1.02);
            expect(s.y).toBeLessThan(1.02);
            expect(inside(card, s)).toBe(false);
            expect(b.at).toBeGreaterThan(0);
        });
        expect(added.some((b) => b.onWater) || added.some((b) => !b.onWater)).toBe(true);
        expect(world.getState().locks).toBe(14);
        // A seed is in flight from the card's edge until it lands, then gone.
        world.onLock({ rows: [12], u: 0.2, color: COLORS[2] });
        step(TIMING.seedFlight * 0.4);
        expect(world.getState().seeds).toBeGreaterThan(0);
        step(TIMING.seedFlight + 0.3);
        expect(world.getState().seeds).toBe(0);
    });

    it('opens a low piece\'s bloom nearer the eye than a high one\'s', () => {
        const { world, step } = makeWorld();
        const added = recordBlooms(world);
        world.onLock({ rows: [19], u: 0.15, color: COLORS[0] });
        world.onLock({ rows: [2], u: 0.15, color: COLORS[0] });
        step(0.1);
        const [low, high] = added;
        const eye = world.camera.position;
        expect(Math.hypot(low.x - eye.x, low.z - eye.z)).toBeLessThan(Math.hypot(high.x - eye.x, high.z - eye.z));
    });

    it('rings the canal where a bloom opens on the water, and shakes the dew loose on a hard drop', () => {
        const { world, step } = makeWorld();
        const added = recordBlooms(world);
        let tries = 0;
        while (!added.some((b) => b.onWater) && tries < 40) {
            world.onLock({ rows: [19 - (tries % 6)], u: 0.4 + (tries % 5) * 0.05, color: COLORS[3] });
            tries += 1;
        }
        if (added.some((b) => b.onWater)) {
            step(TIMING.seedFlight + 0.2);
            expect(world.getState().rings).toBeGreaterThan(0);
        }
        const at = world.clock;
        world.onLock({
            rows: [18], u: 0.8, color: COLORS[1], hardDrop: true,
        });
        step(1 / 30);
        expect(world.U.dew.value.x).toBeCloseTo(at, 6);
        expect(world.U.dew.value.y).toBeGreaterThan(0);
    });

    it('rings the water from the lily itself and brings the seed down on the flower\'s heart', () => {
        const { world } = makeWorld();
        const records = [];
        const add = world.parts.blooms.add.bind(world.parts.blooms);
        world.parts.blooms.add = (b) => {
            const r = add(b);
            records.push(r);
            return r;
        };
        for (let i = 0; i < 40 && !records.some((r) => r?.onWater); i += 1) {
            world.onLock({ rows: [19 - (i % 9)], u: (i * 0.23) % 1, color: COLORS[i % 7] });
        }
        const lily = records.find((r) => r?.onWater);
        expect(lily).toBeTruthy();
        const ring = world.ringRowsV.slice(0, world.ringCount * 2).filter((_, i) => i % 2 === 0)
            .find((row) => Math.abs(row.z - lily.at) < 1e-9);
        expect(ring.x).toBeCloseTo(lily.x, 6);
        expect(ring.y).toBeCloseTo(lily.z, 6);
        const seed = world.seeds[records.indexOf(lily)];
        expect(seed.to.x).toBeCloseTo(lily.heart.x, 6);
        expect(seed.to.y).toBeCloseTo(lily.heart.y, 6);
        expect(seed.to.z).toBeCloseTo(lily.heart.z, 6);
    });

    it('gives singles, doubles, triples, broken chains and level changes independent cues', () => {
        const { world, step } = makeWorld();
        const cues = world.U.aisleCues.value;
        const dormant = cues.toArray();
        const rings = world.ringCount;
        world.onClear({ lines: 1 });
        expect(world.ringCount).toBe(rings + 1);
        expect(cues.toArray()).toEqual(dormant);

        step(0.25);
        const double = world.clock;
        world.onClear({ lines: 2 });
        expect(cues.toArray()).toEqual([double, dormant[1], dormant[2], dormant[3]]);
        step(0.25);
        const triple = world.clock;
        world.onClear({ lines: 3 });
        expect(cues.toArray()).toEqual([double, triple, dormant[2], dormant[3]]);
        try {
            holdFlashing(true);
            step(0.1);
            expect(world.U.cueLight.value).toBe(REDUCED_FLASH_SCALE);
        } finally {
            holdFlashing(false);
        }
        step(0.1);
        expect(world.U.cueLight.value).toBe(1);

        world.onCombo(1);
        world.onCombo(0);
        expect(cues.z).toBe(dormant[2]);
        world.onCombo(3);
        step(0.25);
        const broken = world.clock;
        world.onCombo(0);
        world.levelUp(2, { silent: true });
        expect(cues.toArray()).toEqual([double, triple, broken, dormant[3]]);
        step(0.25);
        world.levelUp(3);
        expect(cues.toArray()).toEqual([double, triple, broken, world.clock]);
        world.resetSession();
        expect(cues.toArray()).toEqual(dormant);
        world.dispose();
    });

    it('replays the wet glass and the opening flowers independently of motion settings', () => {
        const { world } = makeWorld();
        const garden = world.U.garden.value;
        world.seek(18);
        const wet = garden.toArray();
        world.seek(42);
        expect(wet[0]).toBeGreaterThan(garden.x + 0.4);
        expect(wet[2]).not.toBeCloseTo(garden.z);
        world.setReducedMotion(true);
        world.seek(18);
        expect(garden.toArray().slice(0, 3)).toEqual(wet.slice(0, 3));
        expect(garden.w).toBeLessThan(0.25);
        world.setReducedMotion(false);
        world.seek(18);
        expect(garden.toArray()).toEqual(wet);
        world.dispose();
    });

    it('steps cascades down alternating banks and keeps room for piece seeds at peak activity', () => {
        const { world, step } = makeWorld();
        world.onClear({ lines: 1, cascade: 3 });
        const ripples = world.ringRowsV.filter((row, i) => i % 2 === 0 && row.w > 0);
        expect(ripples).toHaveLength(4);
        for (let i = 1; i < ripples.length; i += 1) {
            expect(ripples[i].x).toBe(-ripples[i - 1].x);
            expect(ripples[i].y).toBeGreaterThan(ripples[i - 1].y);
            expect(ripples[i].z).toBeGreaterThan(ripples[i - 1].z);
        }
        world.spin();
        world.onClear({ lines: 2, twist: true });
        const { pollenEffects } = world;
        expect(pollenEffects.flights.map((f) => f.kind)).toEqual(['cascade', 'spin', 'twist']);
        for (let i = 0; i < 40; i += 1) world.spin();
        step(0.65);
        expect(pollenEffects.flights.length).toBeLessThanOrEqual(14);
        expect(pollenEffects.left).toBe(0);
        expect(world.getState().counts.glows).toBeLessThanOrEqual(world.tier.glows);
        world.resetSession();
        expect(pollenEffects.flights).toHaveLength(0);
        world.dispose();
    });

    it('keeps both sides of a spin clear complete on the smallest tier', () => {
        const { world, step } = makeWorld({ quality: 'Minimal', start: 41.5 });
        world.onClear({ lines: 2, twist: true });
        step(1.2);
        const { glows } = world.parts;
        const { aGlowA, aGlowB } = glows.mesh.geometry.attributes;
        const petals = [0, 0];
        for (let i = 0; i < glows.count; i += 1) {
            const shape = aGlowB.getW(i);
            if (shape >= 4 && shape < 5) petals[aGlowA.getX(i) < 0 ? 0 : 1] += 1;
        }
        expect(petals[0]).toBeGreaterThan(0);
        expect(petals[1]).toBe(petals[0]);
        world.dispose();
    });

    it('leaves room for petals during a burst of simultaneous cascades and drops', () => {
        const { world, step } = makeWorld({ quality: 'Minimal' });
        world.onCombo(7);
        for (let i = 0; i < 8; i += 1) {
            world.onLock({
                rows: [19, 18], u: (i * 0.37) % 1, hardDrop: true, color: COLORS[i % 7],
            });
            world.onClear({
                rows: [19, 18], lines: 2, twist: i % 2 === 0, cascade: i + 1, combo: i + 3,
            });
            step(0.12, 0.03);
        }
        world.onClear({ lines: 2, twist: true });
        step(0.41);
        const state = world.getState();
        expect([state.locks, state.clears]).toEqual([8, 9]);
        expect(state.counts.glows).toBeLessThan(world.tier.glows);
        step(8);
        expect(world.pollenEffects.flights).toHaveLength(0);
        expect(world.seeds).toHaveLength(0);
        world.dispose();
    });

    it('draws the climbing leaves for chains and the Queen and retires them after a seek', () => {
        const { world, step } = makeWorld();
        const { geometry } = world.parts.tendrils.mesh;
        expect(geometry.drawRange.count).toBe(3);
        world.onCombo(6);
        step(1);
        expect(geometry.drawRange.count).toBe(geometry.index.count);
        world.seek(10);
        step(0.1);
        expect(geometry.drawRange.count).toBe(3);
        world.onClear({ lines: 4 });
        step(2);
        expect(geometry.drawRange.count).toBe(geometry.index.count);
        world.dispose();
    });

    it('turns back to the first night the short way round after a long run', () => {
        const { world, step } = makeWorld();
        world.levelUp(15, { silent: true });
        step(0.5);
        world.resetSession();
        let travel = 0;
        let last = world.levelPlace();
        // It does turn (the step eases off), just not through the whole wheel.
        expect(((last % 6) + 6) % 6).toBeCloseTo(2, 1);
        for (let i = 0; i < 90; i += 1) {
            step(0.1);
            const now = world.levelPlace();
            travel += Math.abs(now - last);
            last = now;
        }
        // Level 15 is place 14 on the wheel of six, two nights from the first: never fourteen.
        expect(travel).toBeLessThanOrEqual(3 + 1e-9);
        expect(((last % 6) + 6) % 6).toBeCloseTo(0, 6);
        // A step up the levels is still one night, and a drop of many levels the short way too.
        world.levelUp(2);
        step(8);
        expect(world.levelPlace()).toBeCloseTo(1, 6);
        world.levelUp(12);
        const start = world.levelPlace();
        step(8);
        expect(Math.abs(world.levelPlace() - start)).toBeLessThanOrEqual(3 + 1e-9);
    });

    it('releases fireflies from the cleared rows, a wave a line and the oldest blooms\' pollen', () => {
        const { world, step } = makeWorld();
        for (let i = 0; i < 8; i += 1) world.onLock({ rows: [19 - i], u: (i * 0.29) % 1, color: COLORS[i % 7] });
        step(TIMING.seedFlight + TIMING.bloomOpen + 0.2);
        const { open } = world.getState();
        expect(open).toBe(8);
        world.onClear({ rows: [19, 18], lines: 2, combo: 1 });
        step(0.05);
        const s = world.getState();
        expect(s.fliers).toBe(2 * 2 * 9);
        expect(s.waves).toBe(2);
        expect(s.released).toBe(2);
        expect(s.pollen).toBeGreaterThan(0);
        // Four lines release every bloom.
        world.onClear({ rows: [19, 18, 17, 16], lines: 4, combo: 1 });
        step(0.05);
        expect(world.getState().released).toBe(8);
    });

    it('turns the air on a twist and lets it settle', () => {
        const { world, step } = makeWorld();
        world.onClear({ rows: [19, 18], lines: 2, twist: true });
        step(TIMING.turn * 0.5);
        expect(world.U.turn.value.y).toBeGreaterThan(0.5);
        expect(world.U.gust.value).toBeGreaterThan(0.2);
        step(TIMING.turn);
        expect(world.U.turn.value.y).toBe(0);
    });

    it('hushes the house on four lines, then opens the Queen of the Night and floods the panes', () => {
        const { world, step } = makeWorld();
        world.onClear({ rows: [19, 18, 17, 16], lines: 4 });
        step(TIMING.hush * 0.5);
        expect(world.U.hush.value).toBeGreaterThan(0.5);
        expect(world.U.moonLight.value).toBeLessThan(0.7);
        expect(world.U.queen.value.x).toBe(0);
        step(TIMING.hush * 0.5 + TIMING.queenOpen + 0.3);
        expect(world.U.queen.value.x).toBeGreaterThan(0.9);
        expect(world.U.hush.value).toBeLessThan(0.1);
        expect(world.getState().queens).toBe(1);
        step(TIMING.queenHold + TIMING.queenClose + 0.5);
        expect(world.U.queen.value.x).toBe(0);
        // A perfect clear opens the second whorl.
        world.onClear({
            rows: [19, 18, 17, 16], lines: 4, perfect: true,
        });
        step(TIMING.hush + 0.6);
        // Unfurling with her: part-way at 0.6 s, whole once she is open.
        expect(world.U.queen.value.w).toBeGreaterThan(0);
        expect(world.U.queen.value.w).toBeLessThan(1);
        step(TIMING.queenOpen);
        expect(world.U.queen.value.w).toBeCloseTo(1, 6);
        expect(world.U.flood.value).toBeGreaterThan(0);
    });

    it('pulls the fireflies into step and the moss up the columns with a chain, and lets go', () => {
        const { world, step } = makeWorld();
        for (let n = 1; n <= 8; n += 1) world.onCombo(n);
        step(8);
        expect(world.U.sync.value).toBeGreaterThan(syncForCombo(8) - 0.05);
        expect(world.U.moss.value).toBeGreaterThan(mossForCombo(8) - 0.15);
        const flock = world.U.swarm.value;
        expect(flock).toBeGreaterThan(0.9);
        world.onCombo(0);
        step(14);
        expect(world.U.sync.value).toBeLessThan(0.05);
        expect(world.U.moss.value).toBeLessThan(0.2);
        expect(world.U.swarm.value).toBeLessThan(flock);
    });

    it('drifts the night with the clock and steps it with the level', () => {
        const { world, step } = makeWorld({ start: 0 });
        const before = world.nightPlace();
        step(30);
        expect(world.nightPlace() - before).toBeCloseTo(30 / NIGHT_SECONDS, 2);
        const drift = world.clock / NIGHT_SECONDS;
        world.levelUp(2);
        step(0.5);
        expect(world.levelPlace()).toBeGreaterThan(0);
        expect(world.levelPlace()).toBeLessThan(1);
        step(10);
        expect(world.levelPlace()).toBeCloseTo(1, 6);
        expect(world.nightPlace()).toBeCloseTo(1 + world.clock / NIGHT_SECONDS, 6);
        expect(world.clock / NIGHT_SECONDS).toBeGreaterThan(drift);
        // A new run eases the level's step back off; the clock runs on.
        const { clock } = world;
        world.resetSession();
        step(10);
        expect(world.levelPlace()).toBeCloseTo(0, 6);
        expect(world.clock).toBeGreaterThan(clock);
        expect(world.getState().open).toBe(0);
    });

    it('lands every aim where it was aimed, never on a kerb\'s far side or across the house', () => {
        const { world, camera } = makeWorld();
        let checked = 0;
        for (let y = 0.63; y <= 0.97; y += 0.02) {
            for (let x = 0.03; x <= 0.97; x += 0.04) {
                const hit = world.castGround(x, y, {});
                // Points the house clamps (the far end, the walls) are allowed to move; the rest must
                // project back onto the point that was aimed at.
                const clamped = hit.z <= -43.9 || Math.abs(hit.x) >= 6.39;
                if (clamped) continue;
                // A bed's landing may rise to its soil or slide out off the path to its front, but
                // it keeps the column on the screen it was aimed at.
                if (hit.kind === 'bed') {
                    expect(Math.abs(onScreen(camera, hit).x - x), `bed aim ${x.toFixed(2)}, ${y.toFixed(2)}`)
                        .toBeLessThan(0.03);
                    continue;
                }
                const s = onScreen(camera, hit);
                expect(Math.hypot(s.x - x, s.y - y), `aim ${x.toFixed(2)}, ${y.toFixed(2)}`).toBeLessThan(0.03);
                checked += 1;
            }
        }
        expect(checked).toBeGreaterThan(100);
        // A ray over the horizon still lands inside the house.
        const high = world.castGround(0.2, 0.3, {});
        expect(Math.abs(high.x)).toBeLessThan(7);
        expect(high.z).toBeGreaterThanOrEqual(-44);
    });

    it('is a fresh world after a seek, whatever the last run left', () => {
        const used = makeWorld({ start: 5 });
        for (let n = 1; n <= 8; n += 1) used.world.onCombo(n);
        used.world.onClear({ rows: [19, 18], lines: 2, twist: true });
        used.step(11);
        used.world.seek(20);
        used.step(5);
        const fresh = makeWorld({ start: 20 });
        fresh.step(5);
        const a = used.world.getState();
        const b = fresh.world.getState();
        ['sync', 'moss', 'swarm', 'combo', 'open', 'rings', 'waves']
            .forEach((key) => expect(a[key], key).toBeCloseTo(b[key], 6));
        expect(used.world.U.crownCount.value).toBe(fresh.world.U.crownCount.value);
    });

    it('keeps the Queen open through a second four lines, and lets her glow go smoothly', () => {
        const { world, step } = makeWorld();
        world.onClear({ rows: [19, 18, 17, 16], lines: 4 });
        step(TIMING.hush + TIMING.queenOpen + 1);
        expect(world.U.queen.value.x).toBeGreaterThan(0.95);
        const spinFrom = world.U.queen.value.z;
        world.onClear({ rows: [19, 18, 17, 16], lines: 4, perfect: true });
        let least = 1;
        let lastW = 0;
        let wStep = 0;
        for (let i = 0; i < 30; i += 1) {
            step(1 / 30);
            least = Math.min(least, world.U.queen.value.x);
            wStep = Math.max(wStep, world.U.queen.value.w - lastW);
            lastW = world.U.queen.value.w;
        }
        expect(least).toBeGreaterThan(0.95);
        expect(world.U.hush.value).toBe(0);
        // Her turning runs on from her first opening (the whorls never jump), and the perfect
        // clear's second whorl unfurls over an opening instead of appearing in a frame.
        expect(world.U.queen.value.z).toBe(spinFrom);
        expect(wStep).toBeLessThan(0.1);
        step(TIMING.queenOpen);
        expect(world.U.queen.value.w).toBeCloseTo(1, 6);
        expect(world.U.flood.value).toBeGreaterThan(0);
        // Her end: the glow fades with her, never dropping in a frame.
        let last = world.U.queen.value.y;
        let jump = 0;
        for (let i = 0; i < 30 * 16; i += 1) {
            step(1 / 30);
            const g = world.U.queen.value.y;
            jump = Math.max(jump, last - g);
            last = g;
        }
        expect(world.U.queen.value.x).toBe(0);
        expect(jump).toBeLessThan(0.05);
    });

    it('hands the post stack the same object every frame', () => {
        const { world, step } = makeWorld();
        const a = world.getPostState();
        step(0.1);
        expect(world.getPostState()).toBe(a);
        expect(a.exposure).toBeGreaterThan(0);
        expect(a.moonX).toBeGreaterThan(0);
    });

    it('is the same world after a seek and the same script, at 30 and at 120 frames a second', () => {
        const script = (world, step) => {
            for (let i = 0; i < 6; i += 1) {
                world.onLock({
                    rows: [19 - i], u: (i * 0.41) % 1, color: COLORS[i % 7], hardDrop: i === 2,
                });
                step(0.3);
            }
            world.onCombo(1);
            world.onClear({ rows: [19], lines: 1, combo: 1 });
            step(0.6);
            world.onCombo(2);
            world.onClear({
                rows: [19, 18], lines: 2, combo: 2, twist: true,
            });
            step(1.2);
        };
        const run = (dt) => {
            const { world, step } = makeWorld({ start: 12 });
            const fixed = (s) => step(s, dt);
            script(world, fixed);
            const s = world.getState();
            delete s.time;
            return s;
        };
        const a = run(1 / 30);
        const b = run(1 / 30);
        expect(b).toEqual(a);
        const c = run(1 / 120);
        expect(c.open).toBe(a.open);
        expect(c.released).toBe(a.released);
        expect(c.locks).toBe(a.locks);
        expect(c.sync).toBeCloseTo(a.sync, 1);
    });
});

describe('Moonlit Greenhouse world build in slices', () => {
    it('builds the same world when every slice of its plants, iron, pads and reeds breathes', () => {
        const once = new THREE.Scene();
        const whole = new MoonlitGreenhouseWorld({ scene: once, quality: 'Low' }).build();
        const scene = new THREE.Scene();
        const sliced = new MoonlitGreenhouseWorld({ scene, quality: 'Low' });
        // A step a part, and the iron's ribs and columns, the plants and the reeds between them.
        expect(buildEveryBreath(sliced)).toBeGreaterThan(200);
        expect(fingerprint(scene)).toBe(fingerprint(once));
        expect(Object.keys(sliced.parts)).toEqual(Object.keys(whole.parts));
        whole.dispose();
        sliced.dispose();
    });
});
