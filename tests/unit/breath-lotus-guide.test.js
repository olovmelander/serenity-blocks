/**
 * Heart Glow's breathing guide (the orb that circles the lotus once with every breath), and the
 * world's shaders on both backends.
 *
 * What the guide promises: the orb's height above the water is the lung fill, the side it is on
 * says in or out, it touches the water between breaths, and it never jumps. What the shader gate
 * holds: every material of every mood builds to WGSL and GLSL without a word, with no NaN literal
 * and no variable read before it is set.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { positionGeometry, vec4 } from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { resolveBreath } from '../../src/ui/effects/breathing/breath-clock.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { MOODS, createLotusWorld } from '../../src/ui/effects/breathing/worlds/lotus.js';
import {
    GUIDE_RING, createGuide, guideAngle, guidePoint,
} from '../../src/ui/effects/breathing/worlds/lotus-guide.js';
import { WATERLINE, pondPoint } from '../../src/ui/effects/breathing/worlds/lotus-pond.js';

const TAU = Math.PI * 2;
const PATTERN = [5, 0, 5, 0];
const LOOK = {
    core: [1, 1, 1], gold: [1, 0.7, 0.4], rose: [1, 0.5, 0.5], thread: [1, 0.6, 0.5],
};
const REST = Object.freeze({
    ext: { x: 16 / 9, y: 1 }, zoom: 1, pan: { x: 0, y: 0 }, focus: 0.14,
});

function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

/** A guide stepped to a moment of the 5 · 5 breath. `delta` 0 seeks. */
function guideAt(guide, seconds, delta = 0, frame = REST) {
    const { phase, breath } = resolveBreath(PATTERN, seconds);
    guide.update({
        breath, phase, delta, ...frame,
    });
    return { phase, breath };
}

describe('Heart Glow\'s guide: where the orb is', () => {
    it('stands on the water with empty lungs, over the flower with full ones', () => {
        expect(guideAngle(0, 0)).toBe(0);
        expect(guideAngle(1, 0)).toBeCloseTo(Math.PI, 9);
        expect(guideAngle(1, 1)).toBeCloseTo(Math.PI, 9);
        expect(guideAngle(1, 2)).toBeCloseTo(Math.PI, 9);
        // Resting empty is the bottom again (a whole turn on).
        expect(guideAngle(0, 3) % TAU).toBeCloseTo(0, 9);
    });

    it('climbs the left side as the lungs fill and comes down the right as they empty', () => {
        const at = new THREE.Vector3();
        for (let i = 1; i < 20; i++) {
            const breath = i / 20;
            guidePoint(guideAngle(breath, 0), at);
            expect(at.x, `filling at ${breath}`).toBeLessThan(0);
            guidePoint(guideAngle(breath, 2), at);
            expect(at.x, `emptying at ${breath}`).toBeGreaterThan(0);
        }
    });

    it('is exactly as high above the water as the lungs are full', () => {
        const at = new THREE.Vector3();
        for (const phase of [0, 2]) {
            for (let i = 0; i <= 20; i++) {
                const breath = i / 20;
                guidePoint(guideAngle(breath, phase), at);
                expect(at.y).toBeCloseTo(GUIDE_RING.skim + 2 * GUIDE_RING.rise * breath, 9);
            }
        }
    });

    it('turns at an even pace through a 5 · 5 breath: once round in ten seconds', () => {
        let last = 0;
        for (let i = 1; i <= 100; i++) {
            const { phase, breath } = resolveBreath(PATTERN, i * 0.1 - 1e-9);
            const angle = guideAngle(breath, phase);
            expect(angle - last).toBeCloseTo(TAU / 100, 5);
            last = angle;
        }
    });
});

describe('Heart Glow\'s guide on the pond', () => {
    it('touches the water in front of the flower between breaths, and its image meets it there', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        guideAt(guide, 0);
        const { at, image, foot } = guide.pond;
        // In front of the flower (the flower stands at depth 1; nearer is less), on its centre line.
        expect(foot.value.x).toBeCloseTo(0, 6);
        expect(foot.value.y).toBeLessThan(1);
        expect(foot.value.y).toBeGreaterThan(0.4);
        expect(foot.value.z).toBeCloseTo(GUIDE_RING.skim, 9);
        // The orb and its image are a hair apart: they read as one light on the water.
        expect(at.value.y - image.value.y).toBeGreaterThan(0);
        expect(at.value.y - image.value.y).toBeLessThan(0.12);
        expect(at.value.x).toBeCloseTo(image.value.x, 6);
        // Below the flower's foot on screen.
        expect(at.value.y).toBeLessThan(WATERLINE);
        guide.dispose();
    });

    it('rises on screen with the lungs, its image sinking as far below its foot', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        let lastY = -Infinity;
        for (let s = 0; s <= 5; s += 0.25) {
            guideAt(guide, s);
            const { at, image, foot } = guide.pond;
            expect(at.value.y).toBeGreaterThan(lastY);
            lastY = at.value.y;
            expect(image.value.y).toBeLessThan(at.value.y);
            expect(foot.value.z).toBeGreaterThan(0);
        }
        // Over the flower at the top of the breath, well above its foot.
        expect(guide.pond.at.value.x).toBeCloseTo(0, 6);
        expect(guide.pond.at.value.y).toBeGreaterThan(WATERLINE + 0.6);
        guide.dispose();
    });

    it('keeps inside the frame on a phone held upright', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        const tall = {
            ext: { x: 1, y: 844 / 390 }, zoom: 1, pan: { x: 0, y: 0 }, focus: 0.14,
        };
        for (let s = 0; s < 10; s += 0.25) {
            guideAt(guide, s, 0, tall);
            const { at } = guide.pond;
            expect(Math.abs(at.value.x)).toBeLessThan(0.9);
            expect(at.value.y).toBeLessThan(tall.ext.y - tall.focus - 0.1);
            expect(at.value.y).toBeGreaterThan(-tall.ext.y - tall.focus + 0.1);
        }
        guide.dispose();
    });

    it('sends one ring out from each touch: it grows all breath long and is gone by the next', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        let lastRadius = -1;
        for (let s = 0.1; s < 10; s += 0.1) {
            guideAt(guide, s);
            const { touch } = guide.pond;
            expect(touch.value.z).toBeGreaterThan(lastRadius);
            lastRadius = touch.value.z;
            expect(touch.value.w).toBeGreaterThanOrEqual(0);
            expect(touch.value.w).toBeLessThanOrEqual(1);
        }
        expect(guide.pond.touch.value.w).toBeLessThan(0.01);
        guideAt(guide, 0);
        expect(guide.pond.touch.value.w).toBe(0);
        guide.dispose();
    });

    it('never jumps: frame to frame it moves a little, even if the breath is restarted under it', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        const { at } = guide.pond;
        const last = new THREE.Vector2();
        let steepest = 0;
        const step = (breath, phase) => {
            guide.update({
                breath, phase, delta: 1 / 60, ...REST,
            });
            steepest = Math.max(steepest, Math.hypot(at.value.x - last.x, at.value.y - last.y));
            last.copy(at.value);
        };
        guideAt(guide, 0);
        last.copy(at.value);
        for (let i = 1; i <= 150; i++) {
            const { phase, breath } = resolveBreath(PATTERN, i / 60);
            step(breath, phase);
        }
        // Half-way up the in-breath the practice restarts on an out-breath at the same fill.
        for (let i = 0; i < 180; i++) {
            const { phase, breath } = resolveBreath(PATTERN, 7.5 + i / 60);
            step(breath, phase);
        }
        // The screen is about 3.5 units wide: under 3 % of it in one frame, at the worst.
        expect(steepest).toBeLessThan(0.1);
        // And it has arrived where the breath is.
        const { phase, breath } = resolveBreath(PATTERN, 7.5 + 179 / 60);
        const settled = new THREE.Vector3();
        guidePoint(guideAngle(breath, phase), settled);
        expect(Math.sign(at.value.x)).toBe(Math.sign(settled.x));
        guide.dispose();
    });

    it('shows the way ahead gently: it eases in after each turn of the breath, and is whole when pinned', () => {
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK });
        const { reveal, left } = guide.state;
        guideAt(guide, 2);
        expect(reveal.value).toBe(1);
        // Live, through the top of the breath: the rest of the out-breath shows over about 1.6 s.
        let last = reveal.value;
        let turnedAt = -1;
        let steepest = 0;
        for (let i = 1; i <= 8 * 60; i++) {
            const s = 2 + i / 60;
            guideAt(guide, s, 1 / 60);
            if (turnedAt < 0 && reveal.value < last) {
                turnedAt = s;
                // It drops only at the turn itself, where what it lit (the rest of the phase) is nothing.
                expect(left.value).toBeGreaterThan(0.45);
            } else if (turnedAt >= 0) {
                steepest = Math.max(steepest, reveal.value - last);
            }
            last = reveal.value;
        }
        // (At the top of the breath: the orb follows it with a glide of a few frames.)
        expect(turnedAt).toBeGreaterThan(4.95);
        expect(turnedAt).toBeLessThan(5.25);
        expect(steepest).toBeLessThan(0.025);
        guideAt(guide, 6.65, 1 / 60);
        expect(reveal.value).toBe(1);
        guide.dispose();
    });

    it('writes into the uniforms it made: a frame allocates nothing', () => {
        const lamp = {
            orb: { value: new THREE.Vector3() }, orbMirror: { value: new THREE.Vector3() }, orbGlow: { value: 0 },
        };
        const guide = createGuide(createBreathUniforms(), { waterline: WATERLINE, look: LOOK, lamp });
        const { pond } = guide;
        const held = () => [pond.at.value, pond.image.value, pond.foot.value, pond.touch.value, lamp.orb.value];
        const kept = held();
        guideAt(guide, 3.3, 1 / 60);
        guideAt(guide, 3.4, 1 / 60);
        held().forEach((value, index) => expect(value).toBe(kept[index]));
        // The orb is a light for the petals: above the water, its image as far below.
        expect(lamp.orbGlow.value).toBeGreaterThan(0.5);
        expect(lamp.orb.value.y).toBeGreaterThan(lamp.orbMirror.value.y);
        guide.dispose();
    });
});

describe('Heart Glow\'s pond, off the GPU', () => {
    it('puts the flower\'s foot at depth 1 on its own centre line, and nearer water lower on screen', () => {
        const out = { x: 0, y: 0 };
        pondPoint(0, WATERLINE, 1, 1, { x: 0, y: 0 }, out);
        expect(out.x).toBeCloseTo(0, 9);
        expect(out.y).toBeCloseTo(1, 9);
        pondPoint(0.4, WATERLINE - 0.3, 1, 1, { x: 0, y: 0 }, out);
        expect(out.y).toBeLessThan(1);
        expect(out.x).toBeCloseTo(0.4 * out.y, 9);
        // At the horizon the depth is capped: finite everywhere.
        pondPoint(0.2, 5, 1, 1, { x: 0, y: 0 }, out);
        expect(Number.isFinite(out.x) && Number.isFinite(out.y)).toBe(true);
    });
});

describe('Heart Glow\'s moods and airs', () => {
    it('gives every mood a guide orb', () => {
        MOODS.forEach((mood) => {
            expect(mood.orb, mood.id).toBeTruthy();
            ['core', 'gold', 'rose', 'thread'].forEach((key) => {
                expect(mood.orb[key], `${mood.id} ${key}`).toHaveLength(3);
            });
        });
    });

    it.each(MOODS.map((mood) => [mood.id]))('builds %s with the orb, and turns its lens with its airs', (id) => {
        const u = createBreathUniforms();
        const world = createLotusWorld({
            u, quality: BREATH_QUALITY.High, mood: { id }, random: seededRandom(7),
        });
        const tuned = [];
        const frame = {
            time: 12,
            delta: 0,
            breath: 0.5,
            breathSoft: 0.5,
            phase: 0,
            progress: 0.5,
            life: 1,
            ext: u.ext.value,
            zoom: 1,
            pan: u.pan.value,
            hold: 0,
            air: 0,
            seed: 0.5,
            tune: (look) => tuned.push({ ...look }),
        };
        world.update(frame);
        // The first air is the mood as its poster shows it.
        expect(tuned[0].exposure).toBeCloseTo(world.exposure, 1);
        expect(tuned[0].bloom).toBeCloseTo(world.bloom.strength, 6);
        // Later the lens has turned, a little, with the air.
        frame.air = 64;
        world.update(frame);
        expect(Number.isFinite(tuned[1].exposure) && Number.isFinite(tuned[1].bloom)).toBe(true);
        expect(tuned[1].bloom).not.toBeCloseTo(tuned[0].bloom, 4);
        world.dispose();
    });
});

/** What is wrong with one built shader pair, in words. */
function faults(name, label, out) {
    if (out.thrown) return [`${name}, ${label} threw: ${String(out.thrown?.message || out.thrown).slice(0, 300)}`];
    const problems = out.heard.map((said) => `${name}, ${label} said: ${said}`);
    for (const stage of ['vertex', 'fragment']) {
        const code = out[stage];
        if (typeof code !== 'string' || code.length < 200) {
            problems.push(`${name}, ${label}: no ${stage} stage`);
            continue;
        }
        if (/\bNaN\b|\bInfinity\b/.test(code)) problems.push(`${name}, ${label} ${stage}: a NaN or Infinity literal`);
        if (/object Object/.test(code)) problems.push(`${name}, ${label} ${stage}: a node stringified into the code`);
        if (label === 'WGSL') {
            unassignedReads(code).forEach((read) => problems.push(`${name}, WGSL ${stage}: unassigned ${read}`));
        }
    }
    return problems;
}

describe.each(MOODS.map((mood) => [mood.id]))('Heart Glow shaders, %s', (id) => {
    const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
    it.each(BUILDERS)('builds every material to %s without a word', (label, Builder) => {
        const u = createBreathUniforms();
        const world = createLotusWorld({
            u, quality: BREATH_QUALITY.High, mood: { id }, random: seededRandom(7),
        });
        // The backdrop quad as the host mounts it.
        const backdropMaterial = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
        backdropMaterial.colorNode = world.backdrop;
        backdropMaterial.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
        const meshes = [['backdrop', new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMaterial)]];
        world.objects.forEach((object, index) => object.traverse((node) => {
            if (node.material && node.geometry) meshes.push([`object ${index} (${node.type})`, node]);
        }));
        expect(meshes.length).toBeGreaterThan(8);
        const problems = meshes.flatMap(([name, mesh]) => faults(name, label, build(Builder, mesh)));
        expect(problems).toEqual([]);
        world.dispose();
        backdropMaterial.dispose();
    });
});
