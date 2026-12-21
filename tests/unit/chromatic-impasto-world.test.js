import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import {
    AMBIENT_BEAT, CANVAS_SETTLE, CHROMATIC_IMPASTO_PARTS, ChromaticImpastoWorld, DRY_STEP, LAMP, REST_RIG, fovForAspect,
} from '../../src/themes/chromatic-impasto/chromatic-impasto-world.js';
import {
    CLOCK_OVERPAINT, GOLD, HUSH_HOLD, IMPASTO_PERIODS, INTRO_SPAN, KIND, LEVEL_OVERPAINT, PERIOD_SECONDS, RELIEF,
    SHEEN_SLOTS, SWIRL_FROM, TWIST_BAKE_AT, VIEW_DISTANCE, periodIndex, pigmentFromHex,
} from '../../src/themes/chromatic-impasto/chromatic-impasto-core.js';
import { QUALITY, QUALITY_NAMES } from '../../src/themes/chromatic-impasto/chromatic-impasto-quality.js';
import { fallbackLayout } from '../../src/themes/chromatic-impasto/chromatic-impasto-composition.js';
import { canvasExtent } from '../../src/themes/chromatic-impasto/chromatic-impasto-gestures.js';
import { flightTime } from '../../src/themes/chromatic-impasto/chromatic-impasto-fx.js';
import { holdFlashing } from '../../src/utils/photosensitivity.js';

/**
 * A renderer double that records what the world draws into its paint: enough of the surface for
 * the stamp, fill, dry and bake passes (QuadMesh#render calls renderer.render too).
 */
function makeRenderer() {
    const renderer = {
        autoClear: true,
        target: null,
        passes: [],
        getRenderTarget() {
            return this.target;
        },
        setRenderTarget(target) {
            this.target = target;
        },
        render(scene) {
            const mesh = scene.isMesh ? scene : scene.children?.[0];
            this.passes.push({
                target: this.target?.texture?.name ?? null,
                material: mesh?.material?.name ?? null,
                autoClear: this.autoClear,
                range: mesh?.geometry?.drawRange?.count ?? null,
            });
        },
    };
    return renderer;
}

function makeWorld(quality = 'Minimal', {
    width = 1600, height = 900, live = true, renderer = null, time = 10, seed = 1,
} = {}) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(REST_RIG.fov, width / height, REST_RIG.near, REST_RIG.far);
    const world = new ChromaticImpastoWorld({
        scene, quality, capture: true, renderer, seed,
    }).build();
    world.bindCamera(camera);
    world.setViewport(width, height, width / height);
    // As the theme does on its first frame: the live rects, or null when no board is on screen.
    world.setLayout(live ? fallbackLayout(width, height) : null, width / height);
    world.seek(time);
    world.updateCamera(camera, { time, delta: 0 });
    world.update({ time, delta: 0 }, camera);
    return { scene, camera, world };
}

/** Advance the world from its current time by `seconds` in equal frames. */
function run(world, camera, seconds, steps = Math.max(1, Math.round(seconds * 60))) {
    const t0 = world.time;
    for (let i = 1; i <= steps; i++) {
        const sim = { time: t0 + (seconds * i) / steps, delta: seconds / steps };
        world.updateCamera(camera, sim);
        world.update(sim, camera);
    }
}

const tagged = (world, tag) => world.painter.log.filter((s) => s.tag === tag);
const startOf = (s) => [(s.baseLeft[0] + s.baseRight[0]) / 2, (s.baseLeft[1] + s.baseRight[1]) / 2];
/** A stroke's path: the middle of its ribbon at every node. */
const centres = (s) => Array.from({ length: s.nodes }, (_, i) => [
    (s.baseLeft[i * 2] + s.baseRight[i * 2]) / 2,
    (s.baseLeft[i * 2 + 1] + s.baseRight[i * 2 + 1]) / 2,
]);
const endOf = (s) => {
    const n = s.nodes * 2;
    return [(s.baseLeft[n - 2] + s.baseRight[n - 2]) / 2, (s.baseLeft[n - 1] + s.baseRight[n - 1]) / 2];
};

describe('chromatic impasto world: build', () => {
    it('builds every part on every tier and takes them all down again', () => {
        QUALITY_NAMES.forEach((quality) => {
            const { scene, world } = makeWorld(quality);
            const names = Object.keys(world.parts);
            names.forEach((name) => expect(CHROMATIC_IMPASTO_PARTS).toContain(name));
            expect(names).toEqual(expect.arrayContaining(['canvas', 'droplets', 'shadows']));
            expect(names.includes('motes')).toBe(QUALITY[quality].motes > 0);
            expect(world.droplets.count).toBe(QUALITY[quality].droplets);
            expect(scene.children).toContain(world.root);
            world.dispose();
            world.dispose();
            expect(scene.children).not.toContain(world.root);
            expect(world.canvas).toBeNull();
            expect(world.u).toBeNull();
        });
    });

    it('frames the canvas: two units tall at the rest distance, the cloth a little past the frame', () => {
        const { world, camera } = makeWorld('Low');
        expect(fovForAspect(0.5)).toBe(fovForAspect(2.4));
        expect(REST_RIG.distance).toBeCloseTo(VIEW_DISTANCE, 9);
        expect(camera.position.z).toBeGreaterThan(REST_RIG.distance - 0.01);
        expect(Math.hypot(camera.position.x, camera.position.y)).toBeLessThan(0.08);
        const { halfX, halfY } = canvasExtent(1600 / 900);
        const surface = world.parts.canvas.mesh;
        expect(surface.scale.x).toBeCloseTo(halfX, 6);
        expect(surface.scale.y).toBeCloseTo(halfY, 6);
        expect(halfY).toBeGreaterThan(1);
        expect(world.screenToCanvas(0.5, 0.5)).toEqual([0, 0]);
        expect(world.screenToCanvas(1, 0)[0]).toBeCloseTo(1600 / 900, 6);
        expect(world.screenToCanvas(1, 0)[1]).toBe(1);
        world.dispose();
    });

    it('sizes its paint to the frame and the tier, and lays a cloth with nothing on it yet at its new size', () => {
        const low = makeWorld('Low', { width: 1600, height: 900 }).world;
        const high = makeWorld('High', { width: 1600, height: 900 }).world;
        expect(high.canvas.height).toBeGreaterThan(low.canvas.height);
        expect(high.canvas.width / high.canvas.height).toBeCloseTo(1600 / 900, 2);
        expect(high.canvas.height).toBeLessThanOrEqual(QUALITY.High.canvasMax);
        high.needsPaint = false;
        high.setViewport(1200, 675, 1600 / 900);
        expect(high.needsPaint).toBe(true);
        low.dispose();
        high.dispose();
    });

    it('draws only the parts it is asked for', () => {
        const { world } = makeWorld('Medium');
        world.showOnlyParts(['canvas']);
        expect(world.parts.canvas.mesh.visible).toBe(true);
        expect(world.parts.droplets.mesh.visible).toBe(false);
        expect(world.parts.motes.mesh.visible).toBe(false);
        world.dispose();
    });
});

describe('chromatic impasto world: the painting', () => {
    it('blocks the canvas in over the intro, and is the same canvas whenever it is looked at', () => {
        const early = makeWorld('Low', { time: 1 }).world;
        const under = tagged(early, 'under');
        expect(under.length).toBeGreaterThan(150);
        const begun = under.filter((s) => s.drawn > 0 || s.done).length;
        expect(begun).toBeGreaterThan(10);
        expect(begun).toBeLessThan(under.length);
        const late = makeWorld('Low', { time: INTRO_SPAN + 2 }).world;
        expect(tagged(late, 'under').every((s) => s.done)).toBe(true);
        expect(tagged(late, 'under').map((s) => s.seed)).toEqual(under.map((s) => s.seed));
        const other = makeWorld('Low', { time: 1, seed: 2 }).world;
        expect(tagged(other, 'under').map((s) => s.seed)).not.toEqual(under.map((s) => s.seed));
        early.dispose();
        late.dispose();
        other.dispose();
    });

    it('lays the same paint at 30 and at 240 frames a second', () => {
        const laid = (fps) => {
            const { world, camera } = makeWorld('Minimal', { time: 0 });
            run(world, camera, INTRO_SPAN + 1, Math.round((INTRO_SPAN + 1) * fps));
            const done = world.painter.log.filter((s) => s.done).length;
            const reach = world.painter.log.reduce((sum, s) => sum + (s.drawn || 0), 0);
            world.dispose();
            return { done, reach };
        };
        const slow = laid(30);
        const fast = laid(240);
        expect(fast.done).toBe(slow.done);
        expect(fast.reach).toBeCloseTo(slow.reach, 4);
    });

    it('keeps the painter at work between events, on the studio\'s clock', () => {
        const { world, camera } = makeWorld('Low', { time: 20 });
        expect(tagged(world, 'ambient')).toHaveLength(0);
        run(world, camera, AMBIENT_BEAT * 3 + 0.1);
        const ambient = tagged(world, 'ambient');
        expect(ambient.length).toBeGreaterThanOrEqual(3);
        expect(ambient.length).toBeLessThanOrEqual(4);
        ambient.forEach((s) => expect(s.dur).toBeGreaterThan(1));
        world.dispose();
    });

    it('keeps the signed painting through a clock turn, then resumes painting the next game', () => {
        const { world, camera } = makeWorld('Minimal', { time: PERIOD_SECONDS - 1 });
        world.signPainting();
        const count = world.painter.log.length;
        const period = world.periodIndex;
        run(world, camera, AMBIENT_BEAT * 2);
        expect(world.periodIndex).toBe(period);
        expect(world.painter.log).toHaveLength(count);
        world.freshCanvas();
        expect(world.signed).toBe(false);
        expect(world.periodIndex).toBe(periodIndex(1, world.time));
        const ambient = tagged(world, 'ambient').length;
        run(world, camera, AMBIENT_BEAT * 2);
        expect(tagged(world, 'ambient').length).toBeGreaterThan(ambient);
        world.dispose();
    });

    it('draws into both paint targets without clearing them, and dries the paint by steps', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        // The first frame fills both targets, then lays the whole underpainting into them.
        const fills = renderer.passes.filter((p) => /fill/.test(p.material));
        expect(fills.map((p) => p.target)).toEqual(['Chromatic Impasto — pigment 0', 'Chromatic Impasto — relief 0']);
        // Before any paint, the passes a game meets late are drawn once so they compile now:
        // the bake into the spare pair (which nothing reads), and one drying step of no effect.
        const first = renderer.passes.slice(2, 5).map((p) => [p.material, p.target]);
        expect(first).toEqual([
            ['Chromatic Impasto — bake pigment', 'Chromatic Impasto — pigment 1'],
            ['Chromatic Impasto — bake relief', 'Chromatic Impasto — relief 1'],
            ['Chromatic Impasto — dry', 'Chromatic Impasto — pigment 0'],
        ]);
        const stamps = renderer.passes.filter((p) => /stamp/.test(p.material));
        expect(stamps.length).toBeGreaterThanOrEqual(2);
        expect(stamps.length % 2).toBe(0);
        stamps.forEach((p, i) => {
            expect(p.autoClear).toBe(false);
            expect(p.material).toMatch(i % 2 === 0 ? /pigment/ : /relief/);
            expect(p.target).toMatch(i % 2 === 0 ? /pigment 0/ : /relief 0/);
            expect(p.range).toBeGreaterThan(0);
        });
        expect(renderer.target).toBeNull();
        expect(renderer.autoClear).toBe(true);

        // (The painter's own strokes are held back here, so only what this test asks for is laid.)
        world.ambientIndex = Infinity;
        // Nothing due: nothing is stamped, and the only passes are the drying steps.
        renderer.passes.length = 0;
        run(world, camera, DRY_STEP * 4 + 0.01, 60);
        expect(renderer.passes.filter((p) => /stamp/.test(p.material))).toHaveLength(0);
        const dries = renderer.passes.filter((p) => /dry/.test(p.material));
        expect(dries).toHaveLength(4);
        dries.forEach((p) => expect(p.target).toMatch(/pigment 0/));

        // A lock is stamped while its brush moves, and not after.
        renderer.passes.length = 0;
        world.onLock({ rows: [12], u: 0.2, color: '#b30000' });
        run(world, camera, 1.5, 90);
        expect(renderer.passes.filter((p) => /stamp/.test(p.material)).length).toBeGreaterThan(4);
        renderer.passes.length = 0;
        run(world, camera, 0.2, 12);
        expect(renderer.passes.filter((p) => /stamp/.test(p.material))).toHaveLength(0);
        world.dispose();
    });

    it('keeps its painting through a resize: a finer one is laid again out of sight, then shown', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        world.ambientIndex = Infinity;
        world.onLock({ rows: [10], u: 0.8, color: '#00d9cc' });
        run(world, camera, 1.5);
        const { canvas } = world;
        const under = tagged(world, 'under');
        const before = { height: canvas.height, pigment: canvas.pigmentNode.value };
        // A smaller window: the paint keeps its texture, finer than asked for. Nothing is drawn.
        renderer.passes.length = 0;
        world.setViewport(1280, 720, 1600 / 900);
        run(world, camera, 0.05, 2);
        expect(canvas.height).toBe(before.height);
        expect(canvas.pigmentNode.value).toBe(before.pigment);
        expect(renderer.passes.filter((p) => /fill|bake|stamp/.test(p.material))).toHaveLength(0);

        // A larger one: the same strokes are laid again at the new size while the old painting
        // stays on screen, and the new one is shown once laid.
        world.setViewport(2400, 1350, 1600 / 900);
        expect(canvas.relaying).toBe(true);
        expect(canvas.pigmentNode.value).toBe(before.pigment);
        renderer.passes.length = 0;
        run(world, camera, 0.05, 2);
        expect(canvas.relaying).toBe(false);
        expect(canvas.height).toBeGreaterThan(before.height);
        expect(canvas.pigmentNode.value).toBe(canvas.pigment[canvas.front].texture);
        expect(canvas.uTexel.value.y).toBeCloseTo((2 * canvas.halfY) / canvas.height, 9);
        expect(renderer.passes.filter((p) => /fill/.test(p.material))).toHaveLength(2);
        renderer.passes.filter((p) => /fill|stamp/.test(p.material))
            .forEach((p) => expect(p.target).toMatch(/pigment|relief/));
        expect(tagged(world, 'under')).toEqual(under);
        expect(world.painter.log.filter((s) => s.tag === 'lock' && s.done)).toHaveLength(1);

        // Another shape: the same picture, on a cloth cut to the new frame.
        world.setViewport(1350, 1350, 1);
        world.setLayout(fallbackLayout(1350, 1350), 1);
        run(world, camera, 0.05, 2);
        expect(tagged(world, 'under')).toEqual(under);
        expect(canvas.halfX).toBeCloseTo(canvasExtent(1).halfX, 6);
        expect(canvas.uHalf.value.x).toBeCloseTo(canvasExtent(1).halfX, 6);
        world.dispose();
    });

    it('waits for the window to hold its size, and shows the old painting until the new one is laid', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        world.ambientIndex = Infinity;
        world.capture = false;
        world.frameBudget = 400;
        const { canvas } = world;
        const shown = canvas.pigmentNode.value;
        const half = canvas.uHalf.value.clone();
        const reach = world.paintedHalfX;
        const under = tagged(world, 'under');
        // A window dragged wider over a few frames: nothing happens to the paint on the way, and
        // the surface already covers the wider frame (past the old cloth, its mirror).
        renderer.passes.length = 0;
        for (let i = 1; i <= 6; i++) {
            world.setViewport(1600 + i * 60, 900, (1600 + i * 60) / 900);
            run(world, camera, 1 / 30, 1);
        }
        const aspect = 1960 / 900;
        expect(renderer.passes.filter((p) => /fill|bake|stamp/.test(p.material))).toHaveLength(0);
        expect(world.parts.canvas.mesh.scale.x).toBeCloseTo(canvasExtent(aspect).halfX, 6);
        expect(canvas.pigmentNode.value).toBe(shown);
        // Held still: the painting is laid again on the wider cloth, out of sight, a few frames at
        // a time, with the cloth it uncovered blocked in among the rest of the underpainting.
        run(world, camera, CANVAS_SETTLE, 12);
        expect(canvas.relaying).toBe(true);
        expect(canvas.pigmentNode.value).toBe(shown);
        expect(canvas.uHalf.value.equals(half)).toBe(true);
        expect(world.paintedHalfX).toBeCloseTo(canvasExtent(aspect).halfX, 9);
        const added = tagged(world, 'under').filter((s) => !under.includes(s));
        expect(added.length).toBeGreaterThan(10);
        // (In the log among the underpainting: before the lock and everything laid since.)
        added.forEach((s) => expect(s.t0).toBeLessThan(INTRO_SPAN + 0.01));
        added.forEach((s) => centres(s).forEach(([x]) => expect(Math.abs(x)).toBeGreaterThan(reach - 0.061)));
        // Then it is shown.
        run(world, camera, 1, 30);
        expect(canvas.relaying).toBe(false);
        expect(canvas.pigmentNode.value).toBe(canvas.pigment[canvas.front].texture);
        expect(canvas.uHalf.value.x).toBeCloseTo(canvasExtent(aspect).halfX, 6);
        expect(added.every((s) => s.done)).toBe(true);
        world.dispose();
    });

    it('resamples a long game\'s paint, whose log has let go of its oldest strokes, instead of laying it again', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        world.ambientIndex = Infinity;
        world.painter.maxLog = 40;
        world.onLock({ rows: [10], u: 0.8, color: '#00d9cc' });
        run(world, camera, 1.5);
        expect(world.painter.dropped).toBeGreaterThan(0);
        const kept = world.painter.log.slice();
        // Larger: what is on the cloth is resampled into the new size, and nothing is laid again.
        renderer.passes.length = 0;
        world.setViewport(2400, 1350, 1600 / 900);
        expect(world.canvas.relaying).toBe(false);
        expect(world.needsPaint).toBe(false);
        expect(renderer.passes.map((p) => p.material)).toEqual([
            'Chromatic Impasto — bake pigment', 'Chromatic Impasto — bake relief',
        ]);
        run(world, camera, 0.05, 2);
        expect(renderer.passes.filter((p) => /fill/.test(p.material))).toHaveLength(0);
        kept.forEach((s) => expect(world.painter.log).toContain(s));
        // Wider: resampled again, and the cloth it uncovered blocked in at the sides, live.
        const reach = world.paintedHalfX;
        const oldCloth = world.canvas.halfX;
        renderer.passes.length = 0;
        world.setViewport(3000, 1350, 3000 / 1350);
        expect(renderer.passes.slice(0, 2).map((p) => p.material)).toEqual([
            'Chromatic Impasto — bake pigment', 'Chromatic Impasto — bake relief',
        ]);
        // (Read from the old cloth, written over the new: the paint stays where it was.)
        expect(world.canvas.uBakeFrom.value.x).toBeCloseTo(oldCloth, 9);
        expect(world.canvas.uBakeTo.value.x).toBeCloseTo(canvasExtent(3000 / 1350).halfX, 9);
        const added = tagged(world, 'under').filter((s) => s.t0 > world.time);
        expect(added.length).toBeGreaterThan(10);
        added.forEach((s) => centres(s).forEach(([x]) => expect(Math.abs(x)).toBeGreaterThan(reach - 0.061)));
        run(world, camera, 2.5, 60);
        expect(added.every((s) => s.done)).toBe(true);
        world.dispose();
    });

    it('holds a turn on the display while the painting is laid again, and bakes it once that is shown', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        world.ambientIndex = Infinity;
        world.capture = false;
        world.frameBudget = 400;
        world.onCombo(3);
        run(world, camera, 1);
        world.setViewport(2400, 1350, 1600 / 900);
        run(world, camera, CANVAS_SETTLE + 0.02, 12);
        expect(world.canvas.relaying).toBe(true);
        // The game ends: its turn is to be baked, but the display is still on the old painting.
        world.resetSession();
        const angle = world.twistAngle;
        expect(Math.abs(angle)).toBeGreaterThan(0.1);
        expect(world.bakeDeferred).toBe(true);
        expect(world.painter.log.some((s) => s.bake)).toBe(false);
        expect(world.counts.bakes).toBe(0);
        run(world, camera, 1, 30);
        expect(world.canvas.relaying).toBe(false);
        expect(world.twistAngle).toBe(0);
        expect(world.counts.bakes).toBe(1);
        expect(world.canvas.bakes).toBe(1);
        expect(world.painter.log.filter((s) => s.bake)).toHaveLength(1);
        world.dispose();
    });

    it('lets a replayed painting dry as it is laid', () => {
        const renderer = makeRenderer();
        const { world } = makeWorld('Low', { renderer, time: 40 });
        // The underpainting is 35 s old by now: one long drying step went over it.
        const dries = renderer.passes.filter((p) => /dry/.test(p.material));
        expect(dries.length).toBeGreaterThanOrEqual(1);
        expect(world.painter.clock).toBe(40);
        world.dispose();
    });
});

describe('chromatic impasto world: the board paints', () => {
    it('lays a lock out of the board\'s side, on the piece\'s side and at its height, in its colour', () => {
        const { world } = makeWorld('Low');
        const { card } = world;
        world.onLock({ rows: [1, 2], u: 0.15, color: '#00d9cc' });
        world.onLock({ rows: [17, 18], u: 0.9, color: '#b30000' });
        const [first, second] = tagged(world, 'lock');
        expect(first.colorA).toEqual(pigmentFromHex('#00d9cc'));
        expect(startOf(first)[0]).toBeLessThan(card.x0);
        expect(startOf(first)[0]).toBeGreaterThan(card.x0 - 0.03); // it leaves the card's very edge
        expect(endOf(first)[0]).toBeLessThan(startOf(first)[0] - 0.1); // and goes outward
        expect(startOf(first)[1]).toBeGreaterThan(0.2); // high on the board: high on the canvas
        expect(startOf(second)[0]).toBeGreaterThan(card.x1);
        expect(endOf(second)[0]).toBeGreaterThan(startOf(second)[0] + 0.1);
        expect(startOf(second)[1]).toBeLessThan(-0.2);
        // The second stroke picks up the first one's colour, wet.
        expect(second.colorB).toEqual(pigmentFromHex('#00d9cc'));
        expect(second.mixB).toBeGreaterThan(0);
        expect(world.counts.locks).toBe(2);
        // Each lock kicks (read at the event's time: the frame reads it on its way).
        expect(world.kickSwell.valueAt(world.time)).toBeGreaterThan(0);
        world.dispose();
    });

    it('reaches nearer and farther from lock to lock rather than piling the paint on one spot', () => {
        const { world } = makeWorld('Low');
        for (let i = 0; i < 16; i++) world.onLock({ rows: [10], u: 0.2, color: '#ffd000' });
        const locks = tagged(world, 'lock');
        const lengths = locks.map((s) => s.length);
        expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(0.35);
        const tips = locks.map((s) => endOf(s));
        const spread = (k) => Math.max(...tips.map((p) => p[k])) - Math.min(...tips.map((p) => p[k]));
        expect(Math.max(spread(0), spread(1))).toBeGreaterThan(0.35);
        locks.forEach((s) => {
            expect(startOf(s)[0]).toBeLessThan(world.card.x0);
            expect(startOf(s)[0]).toBeGreaterThan(world.card.x0 - 0.03);
        });
        world.dispose();
    });

    it('answers a hard drop with the knife, a splat and paint in the air that lands where it says', () => {
        const { world, camera } = makeWorld('Low');
        world.onLock({
            rows: [12], u: 0.7, hardDrop: true, color: '#ff7f00',
        });
        const [slab] = tagged(world, 'lock');
        expect(slab.kind).toBe(KIND.KNIFE);
        const splat = tagged(world, 'splat');
        expect(splat.length).toBeGreaterThan(4);
        expect(splat.every((b) => b.kind === KIND.BLOB)).toBe(true);
        const drops = tagged(world, 'drop');
        expect(drops.length).toBeGreaterThan(5);
        drops.forEach((d) => {
            expect(d.t0).toBeGreaterThan(world.time);
            expect(d.t0).toBeLessThan(world.time + flightTime(3) + 0.2);
            expect(d.colorA).toEqual(pigmentFromHex('#ff7f00'));
        });
        // Each drop in the pool lands where its dot is laid.
        const { aStart, aVel } = world.droplets.state;
        let matched = 0;
        for (let i = 0; i < world.droplets.count; i++) {
            if (aStart[i * 4 + 3] < 0) continue;
            const flight = flightTime(aVel[i * 4 + 2], aStart[i * 4 + 2]);
            const x = aStart[i * 4] + aVel[i * 4] * flight;
            const y = aStart[i * 4 + 1] + aVel[i * 4 + 1] * flight;
            if (drops.some((d) => Math.hypot(d.x - x, d.y - y) < 1e-4 && Math.abs(d.t0 - (aStart[i * 4 + 3] + flight)) < 1e-4)) {
                matched += 1;
            }
        }
        expect(matched).toBe(drops.length);
        run(world, camera, 2.5);
        expect(tagged(world, 'drop').every((d) => d.done)).toBe(true);
        world.dispose();
    });

    it('lays a lock above or below the board when the frame has no cloth beside it', () => {
        const { world } = makeWorld('Low', { width: 300, height: 932 });
        expect(world.card.x0 + world.aspect).toBeLessThan(0.16);
        world.onLock({ rows: [2], u: 0.3, color: '#0033cc' });
        world.onLock({ rows: [18], u: 0.6, color: '#0033cc' });
        const [top, bottom] = tagged(world, 'lock');
        expect(startOf(top)[1]).toBeGreaterThan(world.card.y1);
        expect(startOf(bottom)[1]).toBeLessThan(world.card.y0);
        world.dispose();
    });

    it('sends each cleared row out of the card\'s sides at its own height, in the colours just laid', () => {
        const { world } = makeWorld('Low');
        world.onLock({ rows: [19], u: 0.3, color: '#00d9cc' });
        world.onLock({ rows: [18], u: 0.6, color: '#ffd000' });
        world.onClear({ rows: [19, 18], lines: 2 });
        const sweeps = tagged(world, 'sweep');
        expect(sweeps).toHaveLength(4);
        const heights = [...new Set(sweeps.map((s) => +startOf(s)[1].toFixed(4)))].sort((a, b) => a - b);
        expect(heights).toHaveLength(2);
        expect(heights[1] - heights[0]).toBeGreaterThan(0.04);
        expect(heights[0]).toBeLessThan(-0.5); // the floor rows are at the foot of the board
        const colours = sweeps.map((s) => s.colorA.join());
        expect(colours).toContain(pigmentFromHex('#ffd000').join());
        expect(colours).toContain(pigmentFromHex('#00d9cc').join());
        // A ring of wet light leaves the board.
        const slots = world.u.sheenSlots.filter((v) => v.z > 0);
        expect(slots).toHaveLength(1);
        expect(slots[0].w).toBeGreaterThan(0.5);
        expect(world.counts.clears).toBe(1);
        world.dispose();
    });

    it('holds its breath before four lines, then flings paint and lays gold', () => {
        const { world, camera } = makeWorld('Low');
        const t = world.time;
        world.onClear({ rows: [19, 18, 17, 16], lines: 4 });
        expect(world.hushUntil).toBeCloseTo(t + HUSH_HOLD, 6);
        expect(tagged(world, 'sweep')).toHaveLength(8);
        const burst = tagged(world, 'burst');
        expect(burst.filter((s) => s.kind !== KIND.BLOB).length).toBeGreaterThanOrEqual(14);
        expect(burst.every((s) => s.t0 >= t + HUSH_HOLD)).toBe(true);
        const gold = tagged(world, 'gold');
        expect(gold.length).toBeGreaterThanOrEqual(12);
        expect(gold.every((s) => s.special === 1 && s.t0 > t + HUSH_HOLD)).toBe(true);
        expect(gold[0].colorA).toEqual([...GOLD]);
        // From cold the studio holds its breath fully (eased in over a few frames, not snapped).
        run(world, camera, HUSH_HOLD * 0.5, 4);
        expect(world.getPostState().hush).toBeGreaterThan(0.9);
        expect(world.breath).toBeLessThan(0.6);
        run(world, camera, 0.5);
        expect(world.getPostState().hush).toBeLessThan(0.02);
        expect(world.surge).toBeGreaterThan(0.5);
        expect(world.counts.quads).toBe(1);
        // The next four lines lay their ring outside the first.
        const reachOf = (list) => Math.max(...list.map((s) => Math.abs(startOf(s)[0])));
        const firstRing = reachOf(gold);
        world.onClear({ rows: [19, 18, 17, 16], lines: 4 });
        expect(reachOf(tagged(world, 'gold'))).toBeGreaterThan(firstRing + 0.05);
        // A perfect clear lays more: a second ring, and two great arcs.
        const perfect = makeWorld('Low').world;
        perfect.onClear({ rows: [19, 18, 17, 16], lines: 4, perfect: true });
        expect(tagged(perfect, 'gold').length).toBeGreaterThan(gold.length + 12);
        world.dispose();
        perfect.dispose();
    });

    it('keeps the studio light steady through a quad under Reduce flashing, and still lays its paint', () => {
        const { world, camera } = makeWorld('Minimal');
        try {
            holdFlashing(true);
            world.onClear({ lines: 4 });
            run(world, camera, HUSH_HOLD * 0.5, 4);
            expect(world.getPostState().hush).toBeLessThan(0.09);
            expect(world.breath).toBeGreaterThan(0.93);
            run(world, camera, 0.4);
            expect(world.u.focusPaint.value).toBeLessThan(0.06);
            expect(tagged(world, 'gold').length).toBeGreaterThan(0);
        } finally {
            holdFlashing(false);
            world.dispose();
        }
    });

    it.each([[1600, 900], [390, 844]])('fits the finishing marks on exposed cloth at %s by %s', (width, height) => {
        const { world } = makeWorld('Minimal', { width, height });
        world.crown();
        world.signPainting();
        world.signPainting();
        expect(tagged(world, 'rosette').length).toBeGreaterThan(2);
        expect(tagged(world, 'signature')).toHaveLength(2);
        const { card } = world;
        for (const s of [...tagged(world, 'signature'), ...tagged(world, 'rosette')]) {
            if (s.kind === KIND.BLOB) continue;
            for (let i = 0; i < s.baseLeft.length; i += 2) {
                const x = s.baseLeft[i];
                const y = s.baseLeft[i + 1];
                expect(Math.abs(x)).toBeLessThan(world.aspect);
                expect(Math.abs(y)).toBeLessThan(1);
                expect(x < card.x0 || x > card.x1 || y < card.y0 || y > card.y1).toBe(true);
            }
        }
        world.freshCanvas();
        expect(world.signed).toBe(false);
        world.dispose();
    });

    it('draws an arc for every link of a chain and turns the canvas while it holds', () => {
        const { world, camera } = makeWorld('Low');
        world.onCombo(1);
        run(world, camera, 1);
        expect(world.twistAngle).toBe(0);
        expect(tagged(world, 'spiral')).toHaveLength(0);
        world.onCombo(SWIRL_FROM);
        const arcs = tagged(world, 'spiral').length;
        expect(arcs).toBeGreaterThan(0);
        run(world, camera, 1);
        const turned = world.twistAngle;
        expect(turned).toBeGreaterThan(0.05);
        expect(world.u.twist.value.z).toBeCloseTo(turned, 6);
        expect(world.power).toBeGreaterThan(0);
        world.onCombo(SWIRL_FROM + 3);
        expect(tagged(world, 'spiral').length).toBeGreaterThan(arcs);
        run(world, camera, 1);
        // A later link turns it a bigger notch.
        expect(world.twistAngle - turned).toBeGreaterThan(turned);
        // Held, the chain only creeps: the canvas is turned by links, not by time.
        const held = world.twistAngle;
        run(world, camera, 2);
        expect(world.twistAngle - held).toBeLessThan(0.15);
        world.dispose();
    });

    it('bakes the twist into the paint when it has wound far enough; a broken chain leaves it turned', () => {
        const { world, camera } = makeWorld('Low');
        let peak = 0;
        for (let n = 2; n <= 9; n++) {
            world.onCombo(n);
            for (let i = 0; i < 4; i++) {
                run(world, camera, 0.2);
                peak = Math.max(peak, Math.abs(world.twistAngle));
            }
        }
        expect(peak).toBeLessThanOrEqual(TWIST_BAKE_AT + 0.05);
        expect(world.counts.bakes).toBeGreaterThan(1);
        const { bakes } = world.counts;
        expect(world.painter.log.filter((s) => s.bake).length).toBe(bakes);
        run(world, camera, 0.2);
        const held = world.twistAngle;
        expect(held).toBeGreaterThan(0);
        world.onCombo(0);
        // The chain broke: the canvas stops where it is, still turned.
        expect(world.twistAngle).toBe(held);
        expect(world.twistTarget).toBe(held);
        expect(world.counts.bakes).toBe(bakes);
        run(world, camera, 1);
        expect(world.twistAngle).toBeCloseTo(held, 9);
        // The game ends: what is left is baked in.
        world.resetSession();
        expect(world.twistAngle).toBe(0);
        expect(world.twistTarget).toBe(0);
        expect(world.counts.bakes).toBe(bakes + 1);
        expect(world.painter.log.filter((s) => s.bake).pop().angle).toBeCloseTo(held, 6);
        run(world, camera, 1);
        expect(world.twistAngle).toBe(0);
        world.dispose();
    });

    it('holds the stirring\'s reach while the canvas is turned, and bakes the turn before the board moves', () => {
        const { world, camera } = makeWorld('Low');
        world.onCombo(2);
        run(world, camera, 0.5);
        const reach = world.u.twist.value.w;
        world.onCombo(7); // a longer chain would reach further, but the paint is already turned
        run(world, camera, 0.3);
        expect(world.twistAngle).toBeGreaterThan(0.2);
        expect(world.u.twist.value.w).toBe(reach);
        const { bakes } = world.counts;
        const layout = fallbackLayout(1600, 900);
        layout.cards[0] = {
            x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.9,
        };
        world.setLayout(layout, 1600 / 900);
        expect(world.counts.bakes).toBe(bakes + 1);
        expect(world.twistAngle).toBe(0);
        // The same layout read again moves nothing and bakes nothing.
        run(world, camera, 0.1);
        const after = world.counts.bakes;
        world.setLayout(layout, 1600 / 900);
        expect(world.counts.bakes).toBe(after);
        // Untwisted, the next frame chooses the reach for the chain as it now stands.
        world.onCombo(0);
        world.resetSession();
        world.onCombo(8);
        run(world, camera, 0.05, 3);
        expect(world.u.twist.value.w).toBeGreaterThan(reach);
        world.dispose();
    });

    it('logs a bake after the paint that was begun under its twist, so a replay stirs the same paint', () => {
        const { world, camera } = makeWorld('Low');
        world.ambientIndex = Infinity;
        // Wind the canvas to just under the bake, then let one more link and a lock land together.
        for (let n = 2; n <= 4; n++) {
            world.onCombo(n);
            run(world, camera, 1);
        }
        expect(world.counts.bakes).toBe(0);
        const before = world.twistAngle;
        expect(before).toBeGreaterThan(0.8);
        world.onCombo(5);
        let lock = null;
        for (let i = 0; i < 240 && world.counts.bakes === 0; i++) {
            if (!lock && world.twistAngle > before + 0.05) {
                world.onLock({ rows: [8], u: 0.2, color: '#ffd000' });
                [lock] = tagged(world, 'lock');
            }
            run(world, camera, 1 / 60, 1);
        }
        expect(world.counts.bakes).toBe(1);
        expect(lock).toBeTruthy();
        // The lock began under the twist: in the log it comes before the bake that followed it.
        const { log } = world.painter;
        const bakeAt = log.findIndex((s) => s.bake);
        expect(log.indexOf(lock)).toBeLessThan(bakeAt);
        expect(lock.twist.angle).toBeGreaterThan(before);
        // Everything in the log before the bake had begun when it was baked.
        log.slice(0, bakeAt).forEach((s) => expect(s.warped || s.done).toBe(true));
        world.dispose();
    });

    it('leaves a bake asked for during a replay to its turn in the log', () => {
        const renderer = makeRenderer();
        const { world, camera } = makeWorld('Low', { renderer, time: INTRO_SPAN + 2 });
        world.ambientIndex = Infinity;
        world.onCombo(3);
        run(world, camera, 1);
        const painting = world.exportPainting();
        expect(painting.twist.angle).toBeCloseTo(world.twistAngle, 9);
        const next = makeWorld('Low', { renderer: makeRenderer(), time: 0 });
        next.world.capture = false; // a live world lays a replay a few frames at a time
        next.world.frameBudget = 1500;
        next.world.importPainting(painting);
        next.world.update({ time: painting.time, delta: 0 }, next.camera);
        expect(next.world.painter.behind).toBe(true);
        // The game ends in the middle of the replay: the turn is to be baked, but not yet.
        next.world.resetSession();
        const entry = next.world.painter.log.filter((s) => s.bake).pop();
        expect(entry.done).toBe(false);
        expect(next.world.canvas.bakes).toBe(0);
        for (let i = 1; i <= 20; i++) next.world.update({ time: painting.time + i / 60, delta: 1 / 60 }, next.camera);
        expect(next.world.painter.behind).toBe(false);
        expect(entry.done).toBe(true);
        expect(next.world.canvas.bakes).toBe(1);
        world.dispose();
        next.world.dispose();
    });

    it('keeps its picture when the frame changes shape, and blocks in only the cloth a wider frame uncovers', () => {
        const { world, camera } = makeWorld('Low');
        const under = tagged(world, 'under');
        const reach = world.paintedHalfX;
        expect(reach).toBeCloseTo(canvasExtent(1600 / 900).halfX, 9);
        // Narrower: nothing is laid and nothing taken away.
        world.setViewport(1200, 900, 1200 / 900);
        run(world, camera, 0.05, 2);
        expect(tagged(world, 'under')).toEqual(under);
        expect(world.paintedHalfX).toBe(reach);
        // A window dragged wider in steps of three per cent: the picture stays, and underpainting
        // is laid only out past where it reached, on both sides, knitting a little back over it.
        let aspect = 1600 / 900;
        for (let i = 0; i < 6; i++) {
            aspect *= 1.03;
            world.setViewport(Math.round(900 * aspect), 900, aspect);
            run(world, camera, 0.05, 2);
        }
        const now = tagged(world, 'under');
        under.forEach((s) => expect(now).toContain(s));
        const added = now.filter((s) => !under.includes(s));
        expect(added.length).toBeGreaterThan(20);
        added.forEach((s) => centres(s).forEach(([x]) => expect(Math.abs(x)).toBeGreaterThan(reach - 0.061)));
        expect(added.some((s) => startOf(s)[0] < 0) && added.some((s) => startOf(s)[0] > 0)).toBe(true);
        expect(new Set(added.map((s) => s.kind)).size).toBeGreaterThan(1);
        expect(world.paintedHalfX).toBeCloseTo(canvasExtent(aspect).halfX, 9);
        // Handed to a world of another shape, the painting is laid as it is…
        const tall = makeWorld('Low', { width: 430, height: 932, time: 0 });
        tall.world.importPainting(world.exportPainting());
        expect(tagged(tall.world, 'under')).toHaveLength(now.length);
        expect(tall.world.paintedHalfX).toBeCloseTo(world.paintedHalfX, 9);
        // …and in a wider one it is blocked in at the sides.
        const wide = makeWorld('Low', { width: 2560, height: 900, time: 0 });
        wide.world.importPainting(world.exportPainting());
        expect(tagged(wide.world, 'under').length).toBeGreaterThan(now.length);
        expect(wide.world.paintedHalfX).toBeCloseTo(canvasExtent(2560 / 900).halfX, 9);
        world.dispose();
        tall.world.dispose();
        wide.world.dispose();
    });

    it('sends cleared rows out from under the board\'s foot and over its top when the frame is too narrow for its sides', () => {
        const { world } = makeWorld('Low', { width: 430, height: 932 });
        const { card } = world;
        expect(Math.min(card.x0 + world.aspect, world.aspect - card.x1)).toBeLessThan(0.3);
        world.onClear({ rows: [19, 18, 17], lines: 3 });
        const sweeps = tagged(world, 'sweep');
        expect(sweeps).toHaveLength(6);
        sweeps.forEach((s) => {
            const y = startOf(s)[1];
            expect(y < card.y0 || y > card.y1).toBe(true);
            // Each runs from the middle to the edge of the cloth.
            expect(Math.abs(startOf(s)[0] - world.heart.x)).toBeLessThan(0.08);
            expect(Math.abs(endOf(s)[0])).toBeGreaterThan(world.aspect);
        });
        expect(new Set(sweeps.map((s) => Math.sign(startOf(s)[1] - world.heart.y))).size).toBe(2);
        world.dispose();
    });

    it('does not turn the canvas under reduced motion, but still draws the chain', () => {
        const { world, camera } = makeWorld('Low');
        world.setReducedMotion(true);
        world.onCombo(6);
        run(world, camera, 2);
        expect(world.twistAngle).toBe(0);
        expect(tagged(world, 'spiral').length).toBeGreaterThan(0);
        const still = camera.position.clone();
        run(world, camera, 2);
        expect(camera.position.distanceTo(still)).toBeLessThan(1e-9);
        world.dispose();
    });

    it('keeps gilded fans and the flower for the highest clears, even on Minimal', () => {
        const { world, camera } = makeWorld();
        world.onLock({ rows: [17], u: 0.1 });
        world.onLock({
            rows: [18], u: 0.8, hardDrop: true, distance: 19,
        });
        expect(tagged(world, 'thread')).toHaveLength(1);
        expect(tagged(world, 'cut')).toHaveLength(2);
        world.onClear({ lines: 3, cascade: 3 });
        expect(tagged(world, 'crest')).toHaveLength(6);
        expect(tagged(world, 'skip').length).toBeGreaterThan(0);
        expect(tagged(world, 'wing')).toHaveLength(0);
        world.onClear({ lines: 4 });
        expect(tagged(world, 'wing')).toHaveLength(8);
        expect(tagged(world, 'quill').some((s) => s.special === 1)).toBe(true);
        expect(tagged(world, 'rosette')).toHaveLength(0);
        world.crown();
        const flower = tagged(world, 'rosette');
        expect(flower.some((s) => s.kind === KIND.KNIFE && s.special === 1)).toBe(true);
        expect(flower.some((s) => s.kind === KIND.BLOB)).toBe(true);
        expect(tagged(world, 'wing')).toHaveLength(8);
        run(world, camera, 2);
        expect(flower.every((s) => s.done)).toBe(true);
        world.dispose();
    });

    it('releases the chain once, holds the rim light still with reduced motion and signs once', () => {
        const { world, camera } = makeWorld('High');
        world.setReducedMotion(true);
        world.onCombo(8);
        run(world, camera, 0.6);
        const light = world.u.rimDir.value.clone();
        world.onCombo(0);
        const release = tagged(world, 'release');
        expect(release.some((s) => s.kind === KIND.BLOB)).toBe(true);
        world.onCombo(0);
        run(world, camera, 1);
        expect(tagged(world, 'release')).toEqual(release);
        expect(release.every((s) => s.done)).toBe(true);
        expect(world.u.rimDir.value.equals(light)).toBe(true);
        world.signPainting();
        world.signPainting();
        expect(tagged(world, 'seal')).toHaveLength(2);
        world.dispose();
    });

    it('can crown the real tall well even when only one shallow band is free', () => {
        const { world } = makeWorld('High', { width: 390, height: 844 });
        const card = {
            x0: 0.1, x1: 0.9, y0: 64 / 844, y1: 751 / 844,
        };
        const hud = {
            x0: 0.1, x1: 0.9, y0: 763 / 844, y1: 822 / 844,
        };
        world.setLayout({
            cards: [card], boards: [card], hud, cardCount: 1,
        }, 390 / 844);
        world.crown();
        const leaves = tagged(world, 'leaf');
        expect(leaves.length).toBeGreaterThan(0);
        const visible = (x) => Math.abs(x) < world.aspect && (x < world.card.x0 || x > world.card.x1);
        for (const s of leaves) {
            expect(centres(s).every(([x]) => visible(x))).toBe(true);
        }
        const flower = tagged(world, 'rosette');
        expect(flower.length).toBeGreaterThan(0);
        for (const s of flower) {
            expect(centres(s).every(([, y]) => y > world.card.y1 && y < 1)).toBe(true);
        }
        world.dispose();
    });

    it.each([1, 2, 3, 4])('fits a %i-row clear and finishing marks around a stacked ledger', (lines) => {
        const { world } = makeWorld('Low', { width: 390, height: 844 });
        const rect = (left, top, right, bottom) => ({
            x0: left / 390, y0: top / 844, x1: right / 390, y1: bottom / 844,
        });
        const layout = {
            cards: [rect(62, 94, 328, 682)],
            boards: [rect(63, 157, 327, 681)],
            hud: rect(65, 693, 325, 752),
            cardCount: 1,
        };
        world.setLayout(layout, 390 / 844);
        const above = 1 - 2 * layout.cards[0].y0;
        const below = 1 - 2 * layout.hud.y1;
        world.onLock({
            rows: [18], u: 0.15, hardDrop: true, distance: 18,
        });
        world.onLock({ rows: [1], u: 0.86 });
        world.onClear({ lines, cascade: 4, b2b: true });
        world.onCombo(6);
        world.onCombo(0);
        world.signPainting();
        const sweeps = tagged(world, 'sweep');
        expect(sweeps.filter((s) => startOf(s)[1] > above)).toHaveLength(lines);
        expect(sweeps.filter((s) => startOf(s)[1] < below)).toHaveLength(lines);
        const marks = [
            'lock', 'sweep', 'splat', 'drop', 'gilt-cut', 'signature', 'seal',
            'wing', 'quill', 'skip', 'crest', 'cut', 'thread', 'release',
        ];
        for (const s of world.painter.log.filter((entry) => marks.includes(entry.tag))) {
            if (s.kind === KIND.BLOB) {
                expect(s.y - s.radius > above || s.y + s.radius < below).toBe(true);
            } else {
                for (const ribbon of [s.left, s.right]) {
                    for (let i = 1; i < ribbon.length; i += 2) {
                        expect(ribbon[i] > above || ribbon[i] < below).toBe(true);
                        expect(Math.abs(ribbon[i])).toBeLessThan(1);
                    }
                }
            }
        }
        world.dispose();
    });

    it('gives a twist a turn of its own', () => {
        const { world, camera } = makeWorld('Low');
        world.onClear({ rows: [19, 18], lines: 2, twist: true });
        expect(tagged(world, 'spiral').length).toBeGreaterThanOrEqual(2);
        run(world, camera, 1.5);
        expect(world.twistAngle).toBeGreaterThan(0.2);
        expect(world.twistAngle).toBeLessThan(0.6);
        world.dispose();
    });

    it('paints a new period over the old one at each level', () => {
        const { world, camera } = makeWorld('Low');
        expect(world.getState().period).toBe(IMPASTO_PERIODS[0].name);
        const before = world.painter.log.length;
        world.levelUp(2);
        expect(world.getState().period).toBe(IMPASTO_PERIODS[1].name);
        const over = tagged(world, 'level');
        expect(over.length).toBeGreaterThan(30);
        expect(world.painter.log.length).toBe(before + over.length);
        expect(over.every((s) => s.t0 > world.time)).toBe(true);
        run(world, camera, 0.2);
        world.levelUp(2);
        expect(tagged(world, 'level')).toHaveLength(over.length); // the same level again: nothing new
        world.levelUp(IMPASTO_PERIODS.length + 1);
        expect(world.getState().period).toBe(IMPASTO_PERIODS[0].name); // the periods come round
        // Silently (a capture resting on a level): the picture as if it had always been so.
        const rest = makeWorld('Low').world;
        rest.levelUp(3, { silent: true });
        rest.update({ time: rest.time, delta: 0 });
        expect(tagged(rest, 'level')).toHaveLength(0);
        expect(tagged(rest, 'under').every((s) => s.done)).toBe(true);
        expect(rest.getState().period).toBe(IMPASTO_PERIODS[2].name);
        world.dispose();
        rest.dispose();
    });

    it('turns the period by the clock alone: the painter goes over the picture, quietly', () => {
        const { world, camera } = makeWorld('Low', { time: PERIOD_SECONDS - 1 });
        const play = vi.spyOn(world.play, 'levelUp');
        expect(world.getState().period).toBe(IMPASTO_PERIODS[0].name);
        expect(world.keyNow(world.time)).toEqual(IMPASTO_PERIODS[0].key);
        const sheens = world.u.sheenSlots.map((v) => v.toArray());
        run(world, camera, 2);
        // At the whole period, with no level-up, the next period's tubes come out.
        expect(world.level).toBe(1);
        expect(world.getState().period).toBe(IMPASTO_PERIODS[1].name);
        const over = tagged(world, 'period');
        expect(over.length).toBeGreaterThan(30);
        expect(over.every((s) => s.t0 >= PERIOD_SECONDS)).toBe(true);
        expect(Math.max(...over.map((s) => s.t0))).toBeGreaterThan(PERIOD_SECONDS + CLOCK_OVERPAINT * 0.5);
        // Quietly: no sheen, no lift, no swing, no surge (those are a level-up's).
        expect(tagged(world, 'level')).toHaveLength(0);
        expect(world.u.sheenSlots.map((v) => v.toArray())).toEqual(sheens);
        expect(world.flashSwell.valueAt(world.time)).toBe(0);
        expect(world.swing).toBe(0);
        expect(play).not.toHaveBeenCalled();
        // The lamp's colour melts over the painter's pass instead of switching.
        const melting = world.keyNow(PERIOD_SECONDS + CLOCK_OVERPAINT * 0.5);
        expect(melting).not.toEqual(IMPASTO_PERIODS[0].key);
        expect(melting).not.toEqual(IMPASTO_PERIODS[1].key);
        run(world, camera, CLOCK_OVERPAINT);
        world.keyNow(world.time).forEach((c, i) => expect(c).toBeCloseTo(IMPASTO_PERIODS[1].key[i], 9));
        // One pass a turn: nothing piles up while the period holds.
        expect(tagged(world, 'period')).toHaveLength(over.length);
        // A seek lands in the period the clock gives: the picture as if it had always been so.
        for (let k = 0; k <= IMPASTO_PERIODS.length; k++) {
            world.seek(k * PERIOD_SECONDS + 10);
            world.update({ time: world.time, delta: 0 }, camera);
            expect(world.getState().period, `period ${k}`).toBe(IMPASTO_PERIODS[k % IMPASTO_PERIODS.length].name);
            expect(tagged(world, 'period')).toHaveLength(0);
            expect(world.keyNow(world.time)).toEqual(IMPASTO_PERIODS[k % IMPASTO_PERIODS.length].key);
        }
        // A new game starts at level one in the period the clock has reached.
        world.seek(3 * PERIOD_SECONDS + 10);
        world.update({ time: world.time, delta: 0 }, camera);
        world.levelUp(2);
        world.onLock({ rows: [12], u: 0.3, color: '#b30000' });
        run(world, camera, 0.5);
        world.freshCanvas();
        expect(world.getState()).toMatchObject({ level: 1, period: IMPASTO_PERIODS[3].name });
        play.mockRestore();
        world.dispose();
    });

    it('steps a level\'s period on top of the clock\'s, with its sheen, lift and swing', () => {
        const { world, camera } = makeWorld('Low', { time: PERIOD_SECONDS + 10 });
        expect(world.getState().period).toBe(IMPASTO_PERIODS[1].name);
        const play = vi.spyOn(world.play, 'levelUp');
        world.levelUp(2);
        expect(world.getState().period).toBe(IMPASTO_PERIODS[2].name);
        const over = tagged(world, 'level');
        expect(over.length).toBeGreaterThan(30);
        expect(Math.max(...over.map((s) => s.t0))).toBeLessThan(world.time + LEVEL_OVERPAINT + 0.2);
        expect(world.u.sheenSlots.some((v) => v.z === world.time)).toBe(true);
        expect(world.flashSwell.valueAt(world.time + 0.05)).toBeGreaterThan(0);
        expect(world.swing).toBeGreaterThan(0.5);
        expect(play).toHaveBeenCalledOnce();
        // The lamp melts to the new period's colour over the quick pass.
        run(world, camera, LEVEL_OVERPAINT + 0.2);
        world.keyNow(world.time).forEach((c, i) => expect(c).toBeCloseTo(IMPASTO_PERIODS[2].key[i], 9));
        // The step holds as the clock turns on.
        expect(periodIndex(2, 2 * PERIOD_SECONDS)).toBe(3);
        play.mockRestore();
        world.dispose();
    });

    it('keeps the painting when a game ends and scrapes it down when the next one starts', () => {
        const { world, camera } = makeWorld('Low');
        world.freshCanvas();
        expect(tagged(world, 'scrape')).toHaveLength(0); // nothing played: nothing to scrape
        world.onLock({ rows: [12], u: 0.3, color: '#b30000' });
        world.onCombo(4);
        run(world, camera, 1);
        const log = world.painter.log.length;
        world.resetSession();
        expect(world.combo).toBe(0);
        expect(world.twistAngle).toBe(0);
        expect(world.painter.log.length).toBeGreaterThanOrEqual(log); // (the bake joins the log)
        expect(tagged(world, 'lock')).toHaveLength(1);
        world.counts.quads = 3;
        world.freshCanvas();
        expect(world.counts.quads).toBe(0); // the new game's first gold ring is the innermost again
        expect(tagged(world, 'scrape').length).toBeGreaterThan(20);
        const fresh = tagged(world, 'under');
        expect(fresh.length).toBeGreaterThan(150);
        expect(fresh.every((s) => s.t0 >= world.time)).toBe(true);
        expect(world.counts.locks).toBe(0);
        world.dispose();
    });

    it('opens a new game in the first period, and hands its painting to another world whole', () => {
        const { world, camera } = makeWorld('Low');
        world.onLock({ rows: [12], u: 0.3, color: '#b30000' });
        world.levelUp(3);
        world.onCombo(3);
        run(world, camera, 1);
        world.onCombo(0);
        expect(world.twistAngle).toBeGreaterThan(0.1);
        expect(world.getState().period).toBe(IMPASTO_PERIODS[2].name);
        const painting = world.exportPainting();
        expect(painting.log).toHaveLength(world.painter.log.length);
        expect(painting.log).not.toBe(world.painter.log);

        const next = makeWorld('Medium', { time: 0 });
        expect(next.world.importPainting(null)).toBe(false);
        expect(next.world.importPainting(painting)).toBe(true);
        expect(next.world.time).toBe(world.time);
        // The turn the canvas was holding is still on it.
        expect(next.world.twistAngle).toBeCloseTo(world.twistAngle, 9);
        expect(next.world.twistReach).toBe(world.twistReach);
        expect(next.world.getState()).toMatchObject({ level: 3, period: IMPASTO_PERIODS[2].name });
        expect(next.world.counts.locks).toBe(1);
        expect(next.world.needsPaint).toBe(true);
        expect(next.world.painter.cursor).toBe(0);
        next.world.update({ time: painting.time, delta: 0 }, next.camera);
        expect(tagged(next.world, 'lock').every((s) => s.done)).toBe(true);
        expect(tagged(next.world, 'under').length).toBe(tagged(world, 'under').length);

        // A log whose underpainting a long game has let go of is blocked in again under the rest.
        const trimmed = world.exportPainting();
        trimmed.log = trimmed.log.filter((s) => s.tag !== 'under');
        const third = makeWorld('Low', { time: 0 });
        expect(third.world.importPainting(trimmed)).toBe(true);
        expect(tagged(third.world, 'under').length).toBeGreaterThan(100);
        expect(tagged(third.world, 'lock')).toHaveLength(1);
        expect(third.world.painter.log.some((s) => s.bake)).toBe(true); // (the held turn, baked)
        third.world.dispose();

        // A new game: back to the first period, on a scraped canvas.
        next.world.freshCanvas();
        expect(next.world.getState()).toMatchObject({ level: 1, period: IMPASTO_PERIODS[0].name });
        expect(tagged(next.world, 'scrape').length).toBeGreaterThan(20);
        world.dispose();
        next.world.dispose();
    });

    it('aims at the fallback board until a live layout arrives, and follows the card after', () => {
        const { world } = makeWorld('Low', { live: false });
        expect(world.layoutLive).toBe(false);
        expect(world.card.x1 - world.card.x0).toBeGreaterThan(0.4);
        const layout = fallbackLayout(1600, 900);
        layout.cards[0] = {
            x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.9,
        };
        world.setLayout(layout, 1600 / 900);
        expect(world.layoutLive).toBe(true);
        expect(world.card.x0).toBeCloseTo((0.1 * 2 - 1) * (1600 / 900), 6);
        expect(world.card.y1).toBeCloseTo(1 - 0.2 * 2, 6);
        expect(world.heart.x).toBeLessThan(0);
        expect(world.field.whorls[0].x).toBeCloseTo(world.heart.x, 6);
        world.dispose();
    });

    it('lays a meditation click where it was made', () => {
        const { world } = makeWorld('Low', { live: false });
        world.onLock({ screen: { x: 0.25, y: 0.25 }, color: '#fff8dc' });
        const [s] = tagged(world, 'lock');
        expect(startOf(s)[0]).toBeCloseTo((0.25 * 2 - 1) * world.aspect, 6);
        expect(startOf(s)[1]).toBeCloseTo(0.5, 6);
        world.dispose();
    });
});

describe('chromatic impasto world: light and state', () => {
    it('keeps the lamp low and to the upper left, and lifts it with the chain', () => {
        const { world, camera } = makeWorld('Low');
        const dir = world.u.lightDir.value;
        expect(dir.length()).toBeCloseTo(1, 6);
        expect(dir.x).toBeLessThan(0);
        expect(dir.y).toBeGreaterThan(0);
        expect(Math.asin(dir.z)).toBeGreaterThan(LAMP.elevation - 0.12);
        expect(Math.asin(dir.z)).toBeLessThan(LAMP.elevation + 0.12);
        const rest = world.u.keyColor.value.clone();
        world.onCombo(8);
        run(world, camera, 3);
        expect(world.u.keyColor.value.x).toBeGreaterThan(rest.x);
        expect(world.u.wetLift.value).toBeGreaterThan(0.2);
        expect(world.getPostState().exposure).toBeLessThan(1);
        world.dispose();
    });

    it('reports what it holds, and reuses its sheen slots', () => {
        const { world, camera } = makeWorld('Low');
        // Rings sent from one place at one moment join one ring, brighter.
        for (let i = 0; i < SHEEN_SLOTS + 2; i++) world.onClear({ rows: [19], lines: 1 });
        const joined = world.u.sheenSlots.filter((v) => v.z > 0);
        expect(joined).toHaveLength(1);
        expect(joined[0].w).toBeGreaterThan(1);
        const firstAt = joined[0].z;
        // Rings sent apart fill the slots; a new one takes the ring with the least light left,
        // never one still crossing in full.
        for (let i = 0; i < SHEEN_SLOTS + 1; i++) {
            run(world, camera, 0.2, 2);
            world.onClear({ rows: [19 - (i % 3) * 6], lines: 1 });
        }
        const live = world.u.sheenSlots.filter((v) => v.z > 0);
        expect(live).toHaveLength(SHEEN_SLOTS);
        expect(Math.min(...live.map((v) => v.z))).toBeGreaterThan(firstAt);
        const state = world.getState();
        expect(state.quality).toBe('Low');
        expect(state.counts.clears).toBe(SHEEN_SLOTS * 2 + 3);
        expect(state.log).toBe(world.painter.log.length);
        expect(state.canvas).toEqual([world.canvas.width, world.canvas.height]);
        expect(state.card.x0).toBeLessThan(state.card.x1);
        world.dispose();
        expect(() => world.update({ time: 99, delta: 0.1 })).not.toThrow();
        expect(() => world.onLock({ rows: [3], u: 0.5 })).not.toThrow();
    });
});

describe('chromatic impasto world: it builds with play', () => {
    const QUAD = [19, 18, 17, 16];
    const lightOf = (world) => ({
        level: world.heat.level,
        window: world.u.windowGain.value,
        thickness: world.u.thickness.value,
        saturation: world.getPostState().saturation,
        elevation: Math.asin(world.u.lightDir.value.z),
    });
    /** A chain of `links` clearing hard drops, one every `gap` seconds, as a quick hand plays it. */
    const chain = (world, camera, links, gap = 0.64) => {
        for (let n = 1; n <= links; n++) {
            world.onLock({
                rows: [19], u: (n % 5) / 5, hardDrop: true, color: '#ffbe00',
            });
            world.onClear({ rows: [19], lines: (n % 3) + 1, combo: n });
            world.onCombo(n);
            run(world, camera, gap, Math.round(gap * 60));
        }
    };

    it('never lets a weak clear right after a strong one cut the light', () => {
        const alone = makeWorld('Low');
        const after = makeWorld('Low');
        [alone, after].forEach(({ world, camera }) => {
            world.onClear({ rows: QUAD, lines: 4 });
            run(world, camera, 0.25, 15);
        });
        after.world.onClear({ rows: [19], lines: 1 });
        for (let i = 0; i < 60; i++) {
            [alone, after].forEach(({ world, camera }) => run(world, camera, 1 / 60, 1));
            const a = alone.world.getPostState();
            const b = after.world.getPostState();
            expect(b.kick).toBeGreaterThanOrEqual(a.kick - 1e-9);
            expect(b.flash).toBeGreaterThanOrEqual(a.flash - 1e-9);
            expect(after.world.surge).toBeGreaterThanOrEqual(alone.world.surge - 1e-9);
        }
        // Four lines straight after a perfect clear add to its gold; they never step it down.
        const { world, camera } = makeWorld('Low');
        world.onClear({ rows: QUAD, lines: 4, perfect: true });
        run(world, camera, 0.6);
        const crowned = world.surge;
        world.onClear({ rows: QUAD, lines: 4 });
        run(world, camera, 0.35);
        expect(world.surge).toBeGreaterThan(crowned);
        [alone, after].forEach(({ world: w }) => w.dispose());
        world.dispose();
    });

    it('looks as it always did under casual play, reads hotter at the end of a long chain, and breathes back', () => {
        const { world, camera } = makeWorld('Low');
        world.ambientIndex = Infinity;
        const rest = lightOf(world);
        chain(world, camera, 1);
        const first = lightOf(world);
        // One clear is casual play: the studio is as it always was.
        expect(first.saturation).toBeCloseTo(rest.saturation, 9);
        expect(first.thickness).toBeCloseTo(RELIEF.thickness, 9);
        chain(world, camera, 11);
        const hot = lightOf(world);
        expect(hot.level).toBeGreaterThan(first.level + 0.5);
        expect(world.heat.stage).toBeGreaterThanOrEqual(2);
        // The wet skin glistens, the impasto stands thicker, the colours fill, the lamp rakes low.
        expect(hot.window).toBeGreaterThan(first.window);
        expect(hot.thickness).toBeGreaterThan(first.thickness * 1.2);
        expect(hot.saturation).toBeGreaterThan(first.saturation + 0.1);
        expect(hot.elevation).toBeLessThan(first.elevation - 0.04);
        // The hands rest: the studio breathes back to calm.
        world.onCombo(0);
        run(world, camera, 10, 300);
        const calm = lightOf(world);
        // (below the warm act's threshold: the studio wears nothing of the chain any more)
        expect(world.heat.level).toBeLessThan(0.18);
        expect(world.heat.fever).toBe(0);
        expect(calm.saturation).toBeCloseTo(rest.saturation, 2);
        expect(calm.thickness).toBeCloseTo(RELIEF.thickness, 4);
        world.dispose();
    });

    it('inhales before four lines in a fever instead of blacking the studio out', () => {
        const { world, camera } = makeWorld('Low');
        world.ambientIndex = Infinity;
        chain(world, camera, 10);
        world.onClear({ rows: QUAD, lines: 4, combo: 11 });
        run(world, camera, HUSH_HOLD * 0.5, 4);
        expect(world.getPostState().hush).toBeLessThan(0.45);
        expect(world.breath).toBeGreaterThan(0.7);
        world.dispose();
    });

    it('crowns the clear still playing with a perfect clear settled after it: no second hush, no rows again', () => {
        const { world, camera } = makeWorld('Low');
        world.onClear({ rows: QUAD, lines: 4 });
        run(world, camera, 0.36, 22);
        const swept = tagged(world, 'sweep').length;
        const burst = tagged(world, 'burst').length;
        const gold = tagged(world, 'gold').length;
        const { hushUntil, surge } = world;
        const { clears } = world.counts;
        world.onClear({
            rows: [], lines: 1, perfect: true, crown: true,
        });
        expect(tagged(world, 'sweep')).toHaveLength(swept);
        expect(tagged(world, 'burst')).toHaveLength(burst);
        expect(world.hushUntil).toBe(hushUntil);
        expect(world.counts.clears).toBe(clears);
        // The masterstroke: great arcs of gold, and one more ring of gold round the frame.
        expect(tagged(world, 'gold').length).toBeGreaterThan(gold + 12);
        run(world, camera, 0.5);
        expect(world.surge).toBeGreaterThan(surge);
        expect(world.drive.glory).toBeGreaterThan(0.3);
        expect(world.getPostState().hush).toBeLessThan(0.01);
        world.dispose();
    });

    it('answers a twist that clears nothing with a small turn', () => {
        const { world, camera } = makeWorld('Low');
        world.onSpin({ player: 0 });
        expect(tagged(world, 'spiral').length).toBe(3);
        run(world, camera, 1.5);
        expect(world.twistAngle).toBeGreaterThan(0.08);
        expect(world.twistAngle).toBeLessThan(0.3);
        expect(world.heat.level).toBeGreaterThan(0);
        world.dispose();
    });

    it('builds each wave of a cascade on the last, and gilds a back-to-back', () => {
        const { world } = makeWorld('Low');
        world.onClear({ rows: [19, 18], lines: 2, cascade: 1 });
        const wave1 = tagged(world, 'sweep');
        expect(tagged(world, 'splat')).toHaveLength(0);
        world.onClear({ rows: [19], lines: 1, cascade: 3 });
        const wave3 = tagged(world, 'sweep').filter((st) => !wave1.includes(st));
        expect(wave3[0].half[0]).toBeGreaterThan(wave1[0].half[0] * 1.2);
        expect(wave3[0].dur).toBeLessThan(wave1[0].dur);
        // A deeper wave strikes the cloth beside the board.
        expect(tagged(world, 'splat').length).toBeGreaterThan(4);
        const before = tagged(world, 'sweep');
        world.onClear({
            rows: [19, 18], lines: 2, twist: true, b2b: true,
        });
        const gilt = tagged(world, 'sweep').filter((st) => !before.includes(st) && st.special === 1);
        expect(gilt.length).toBeGreaterThan(0);
        expect(gilt[0].colorA).toEqual([...GOLD]);
        expect(tagged(world, 'gilt-cut')).toHaveLength(4);
        world.dispose();
    });
});
