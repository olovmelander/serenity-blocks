/**
 * Abyme world — the nested geometry's invariants, the echo through the scales ("bigger is
 * older"), the dive and its plunges, and replay determinism. A real world in a THREE.Scene, no
 * renderer.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    ABYME, ANCHOR_SLOT, CHILD_X, CHILD_Y, DIVE_POINT, FALL_HEIGHT, KEY_ORIGIN, LEVEL_SLOTS, RELIEF_TOP, TOP_OFFSET,
    divePose, echoDelay, echoSlowness,
} from '../../src/themes/abyme/abyme-core.js';
import { ANIM_ROWS } from '../../src/themes/abyme/abyme-trace.js';
import {
    AbymeWorld, DRIFT_SECONDS, PLUNGE_SECONDS, REST_EYE,
} from '../../src/themes/abyme/abyme-world.js';

const STEP = 1 / 60;

function makeWorld(quality = 'Minimal') {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.001, 100);
    const world = new AbymeWorld({ scene, camera, quality });
    return { world, scene, camera };
}

function run(world, from, to) {
    for (let t = from; t <= to + 1e-9; t += STEP) world.update(t, STEP);
}

/** A T piece's cells, [column, absolute row], lying on the visible row `y` (bottom-up). */
const tPiece = (column, y) => {
    const row = 23 - y;
    return [[column, row - 1], [column - 1, row], [column, row], [column + 1, row]];
};

describe('the nested geometry', () => {
    it('fits a board and its walls inside the face of the cell that carries it', () => {
        const { SCALE, COLS, ROWS } = ABYME;
        expect(CHILD_X - 1 / SCALE).toBeGreaterThanOrEqual(0);
        expect(CHILD_X + (COLS + 1) / SCALE).toBeLessThanOrEqual(1);
        expect(CHILD_Y - 1 / SCALE).toBeGreaterThanOrEqual(0);
        expect(CHILD_Y + ROWS / SCALE).toBeLessThanOrEqual(1);
    });

    it('bounds every nested scale\'s relief, with room for the trace to pass through the bound', () => {
        // T must hold T >= max(FRAME, BLOCK + T / SCALE), with a margin wider than the pass.
        expect(RELIEF_TOP).toBeGreaterThan(ABYME.FRAME);
        expect(RELIEF_TOP).toBeGreaterThan(ABYME.BLOCK + RELIEF_TOP / ABYME.SCALE);
        const sum = (ABYME.BLOCK * ABYME.SCALE) / (ABYME.SCALE - 1);
        expect(RELIEF_TOP - Math.max(ABYME.FRAME, sum)).toBeGreaterThan(0.012);
        // A piece dropping onto the next scale stays under this one's bound.
        expect(RELIEF_TOP).toBeGreaterThan(ABYME.BLOCK + (ABYME.BLOCK + FALL_HEIGHT) / ABYME.SCALE);
    });

    it('takes the anchor\'s origin to the top slot through the keystone twice', () => {
        for (let i = 0; i < 3; i += 1) {
            expect(TOP_OFFSET[i]).toBeCloseTo(KEY_ORIGIN[i] / ABYME.SCALE + KEY_ORIGIN[i], 12);
        }
    });

    it('dives toward a fixed point: one scale in, the rest pose lands on the next board\'s', () => {
        const next = divePose(REST_EYE, 1);
        for (let i = 0; i < 3; i += 1) {
            expect(next[i]).toBeCloseTo(KEY_ORIGIN[i] + REST_EYE[i] / ABYME.SCALE, 9);
            // The fixed point maps to itself.
            expect(KEY_ORIGIN[i] + DIVE_POINT[i] / ABYME.SCALE).toBeCloseTo(DIVE_POINT[i], 9);
        }
    });
});

describe('the echo: bigger is older', () => {
    it('lags each larger scale behind the one inside it, and plays it slower', () => {
        for (let rel = -3; rel < 2; rel += 0.25) {
            expect(echoDelay(rel)).toBeGreaterThanOrEqual(echoDelay(rel + 0.25));
            expect(echoSlowness(rel)).toBeGreaterThanOrEqual(echoSlowness(rel + 0.25));
        }
        // The smallest scale shows the present.
        expect(echoDelay(2)).toBe(0);
    });

    it('lands a lock at the smallest scale first and at each larger one later', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.lock(tPiece(5, 12), 3, { drop: 4 });
        const landed = new Array(LEVEL_SLOTS).fill(null);
        for (let t = 1 + STEP; t < 8; t += STEP) {
            world.update(t, STEP);
            world.echo.slots.forEach((slot, i) => {
                if (landed[i] === null && slot.version > 0 && slot.active === null) landed[i] = t;
            });
        }
        expect(landed.every((t) => t !== null)).toBe(true);
        for (let i = 0; i < LEVEL_SLOTS - 1; i += 1) expect(landed[i]).toBeGreaterThan(landed[i + 1]);
        world.dispose();
    });

    it('lets a clear chained to its lock wait for the lock to land, at every scale', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.lock(tPiece(5, 0), 3, { drop: 2 });
        world.clear([23], { lines: 1 });
        const order = Array.from({ length: LEVEL_SLOTS }, () => []);
        for (let t = 1 + STEP; t < 10; t += STEP) {
            world.update(t, STEP);
            world.echo.slots.forEach((slot, i) => {
                const kind = slot.active?.kind;
                if (kind && order[i][order[i].length - 1] !== kind) order[i].push(kind);
            });
        }
        // The smaller slots may play both in one frame; the larger ones see the lock then the clear.
        for (let i = 0; i <= ANCHOR_SLOT; i += 1) expect(order[i]).toEqual(['lock', 'clear']);
        world.dispose();
    });

    it('writes each change in flight into the trace\'s animation rows', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.lock(tPiece(5, 12), 3, { drop: 4 });
        world.update(1 + STEP, STEP);
        const rows = world.uniforms.anim.array;
        const smallest = (LEVEL_SLOTS - 1) * ANIM_ROWS;
        expect(rows[smallest].x).toBeGreaterThanOrEqual(0); // the lock's progress
        expect(rows[smallest + 3].x).toBe(3); // the piece's code
        // Four cells packed as x + 16 y + 512 mask, every one on the board.
        const packed = rows[smallest + 1];
        for (const value of [packed.x, packed.y, packed.z, packed.w]) {
            expect(value % 16).toBeLessThan(ABYME.COLS);
            expect(Math.floor(value / 16) % 32).toBeLessThan(ABYME.ROWS);
        }
        world.dispose();
    });
});

describe('the dive', () => {
    it('drifts one scale deeper every DRIFT_SECONDS and moves the slots over as it does', () => {
        const { world } = makeWorld();
        const top = world.echo.slots[1];
        run(world, 0, DRIFT_SECONDS + 0.5);
        expect(world.anchorIndex).toBe(1);
        expect(world.echo.slots[0]).toBe(top);
        expect(world.depth).toBeCloseTo((DRIFT_SECONDS + 0.5) / DRIFT_SECONDS, 2);
        world.dispose();
    });

    it('plunges a whole scale on a four-line clear, and climbs one out at a game over', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        const before = world.depth;
        world.plunge(1);
        run(world, 1 + STEP, 1 + PLUNGE_SECONDS + 0.2);
        expect(world.depth - before).toBeGreaterThan(0.99);
        const deep = world.depth;
        world.gameOver();
        run(world, 1 + PLUNGE_SECONDS + 0.2 + STEP, 1 + PLUNGE_SECONDS * 4);
        expect(world.depth).toBeLessThan(deep - 0.9);
        world.dispose();
    });

    it('keeps the camera\'s fog in the dive\'s own scale', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.plunges.push({ start: 0, duration: 1e-6, levels: 0.5 - world.depthAt(1) });
        world.update(1 + STEP, STEP);
        expect(world.uniforms.zoom.value).toBeCloseTo(ABYME.SCALE ** -(world.depth - world.anchorIndex), 6);
        world.dispose();
    });

    it('winds the spiral with the combo and lets it go when the chain breaks', () => {
        const { world } = makeWorld();
        world.combo(10);
        run(world, 0, 6);
        expect(world.uniforms.twist.value).toBeGreaterThan(0.3);
        world.combo(0);
        run(world, 6 + STEP, 16);
        expect(world.uniforms.twist.value).toBeLessThan(0.01);
        world.dispose();
    });

    it('holds still under reduced motion: no spiral, no rush', () => {
        const { world } = makeWorld();
        world.setReducedMotion(true);
        world.combo(10);
        world.plunge(1);
        run(world, 0, 1.5);
        expect(world.uniforms.twist.value).toBe(0);
        expect(world.getPostState().rush).toBe(0);
        world.dispose();
    });
});

describe('replay', () => {
    it('reproduces the same uniforms from reset() and the same events', () => {
        const { world } = makeWorld();
        const play = () => {
            world.reset();
            run(world, 0, 1);
            world.lock(tPiece(4, 10), 6, { drop: 3 });
            run(world, 1 + STEP, 2);
            world.clear([13], { lines: 1 });
            run(world, 2 + STEP, 3.3);
            return {
                anim: world.uniforms.anim.array.map((v) => [v.x, v.y, v.z, v.w]),
                bytes: Array.from(world.boardBytes),
                eye: world.camera.position.toArray(),
            };
        };
        const first = play();
        const second = play();
        expect(second).toEqual(first);
        world.dispose();
    });

    it('builds every scene object at construction and never adds one', () => {
        const { world, scene } = makeWorld('High');
        const count = () => {
            let n = 0;
            scene.traverse(() => { n += 1; });
            return n;
        };
        const before = count();
        run(world, 0, 1);
        world.lock(tPiece(5, 12), 3);
        world.clear([22, 23], { lines: 2 });
        world.plunge(1);
        world.perfect();
        run(world, 1 + STEP, 4);
        expect(count()).toBe(before);
        world.dispose();
        world.dispose();
    });
});

describe('a board of its own or none', () => {
    it('raises the old stack back out of an empty board, scale by scale, and only then', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.resetBoard();
        run(world, 1 + STEP, 8);
        expect(world.board.height()).toBe(0);
        world.restoreAncient();
        expect(world.board.height()).toBeGreaterThan(0);
        const versions = world.echo.slots.map((slot) => slot.version);
        world.restoreAncient(); // already shown: nothing more
        expect(world.echo.history.filter((entry) => entry.kind === 'rise')).toHaveLength(1);
        run(world, 8 + STEP, 24);
        world.echo.slots.forEach((slot, i) => {
            expect(slot.version).toBeGreaterThan(versions[i]);
            expect(slot.active).toBeNull();
        });
        world.dispose();
    });

    it('hands the post only finite numbers, before and after a tap', () => {
        const { world } = makeWorld();
        const finite = (state) => Object.values(state).flat().every((v) => typeof v !== 'number' || Number.isFinite(v));
        run(world, 0, 1);
        expect(finite(world.getPostState())).toBe(true);
        world.pulse(0.3, 0.5, 2);
        run(world, 1 + STEP, 2);
        expect(finite(world.getPostState())).toBe(true);
        world.dispose();
    });
});

describe('fast play', () => {
    /** A hard drop every `gap` seconds, clears on 45 % of them (quads on 8 %), for `seconds`. */
    function elite(world, gap, seconds) {
        let seed = 12345;
        const random = () => {
            seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
            return seed / 4294967296;
        };
        const landed = world.echo.slots.map(() => ({ commits: 0, early: 0 }));
        const commit = world.echo.commit.bind(world.echo);
        world.echo.commit = (slot, clock) => {
            const i = world.echo.slots.indexOf(slot);
            const p = slot.active ? (clock - slot.start) / slot.duration : 1;
            if (i >= 0) {
                landed[i].commits += 1;
                if (p < 0.6) landed[i].early += 1;
            }
            commit(slot, clock);
        };
        let lag = 0;
        let next = 1;
        for (let t = 0; t < seconds; t += STEP) {
            if (t >= next) {
                next += gap;
                const col = Math.floor(random() * 8);
                world.lock([[col, 22], [col + 1, 22], [col, 23], [col + 1, 23]], 1 + Math.floor(random() * 7), { drop: 14 });
                const r = random();
                if (r < 0.45) {
                    const lines = r < 0.08 ? 4 : 1 + Math.floor(random() * 3);
                    world.clear(Array.from({ length: lines }, (_, k) => 23 - k), { lines });
                    world.combo(Math.floor(random() * 8));
                    if (lines === 4) world.plunge(1);
                }
            }
            world.update(t, STEP);
            world.echo.slots.forEach((slot) => {
                if (slot.active) lag = Math.max(lag, slot.clock - slot.active.time);
            });
        }
        return { landed, lag };
    }

    it('plays every change at every scale through a minute of elite play (a hard drop every 0.22 s)', () => {
        const { world } = makeWorld();
        const { landed, lag } = elite(world, 0.22, 60);
        // No scale lands a change before it has played most of it: the giants hurry, never skip.
        landed.forEach((slot) => {
            expect(slot.commits).toBeGreaterThan(100);
            expect(slot.early / slot.commits).toBeLessThan(0.02);
        });
        expect(lag).toBeLessThan(2);
        const rows = world.uniforms.anim.array;
        expect(rows.every((v) => [v.x, v.y, v.z, v.w].every(Number.isFinite))).toBe(true);
        world.dispose();
    });

    it('keeps the echo\'s history bounded however long the play', () => {
        const { world } = makeWorld();
        elite(world, 0.2, 90);
        expect(world.echo.history.length).toBeLessThanOrEqual(128);
        world.dispose();
    });

    it('chains a run of four-line clears into one steady fall, rushing only on the first', () => {
        const { world } = makeWorld();
        run(world, 0, 1);
        world.plunge(1);
        world.plunge(1);
        world.plunge(1);
        const [a, b, c] = world.plunges;
        expect(b.start).toBeCloseTo(a.start + PLUNGE_SECONDS / 2, 9);
        expect(c.start).toBeCloseTo(b.start + PLUNGE_SECONDS / 2, 9);
        expect(a.rush).toBe(1);
        expect(b.rush).toBeLessThan(1);
        let rush = 0;
        for (let t = 1 + STEP; t < 1 + PLUNGE_SECONDS * 2.5; t += STEP) {
            world.update(t, STEP);
            rush = Math.max(rush, world.getPostState().rush);
        }
        expect(rush).toBeLessThanOrEqual(1);
        expect(world.depth).toBeGreaterThan(2.99);
        world.dispose();
    });
});
