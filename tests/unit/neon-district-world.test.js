import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import {
    BLACKOUT_HOLD, CRUISE_SPEED, DISTRICT_HOLD, DISTRICT_KEYS, DISTRICT_PALETTES, DISTRICT_PERIOD, NeonDistrictWorld,
    REST_RIG, SCROLL_REBASE, districtAt, districtDrift, fovForAspect, isLimeLight, pieceColor, powerForCombo,
} from '../../src/themes/neon-district/neon-district-world.js';
import {
    CLEAR_SLOTS, CLEAR_TRAVEL, LOCK_SLOTS, STREET, linRGB,
} from '../../src/themes/neon-district/neon-district-core.js';
import { QUALITY, QUALITY_NAMES } from '../../src/themes/neon-district/neon-district-quality.js';
import { fallbackLayout } from '../../src/themes/neon-district/neon-district-composition.js';
import { sparkHeight } from '../../src/themes/neon-district/neon-district-fx.js';
import { DRAGON_SCHEME_MOON } from '../../src/themes/neon-district/neon-district-dragon.js';
import { KIT_KINDS, KIT_PIECES } from '../../src/themes/neon-district/neon-district-kit.js';

function makeWorld(quality = 'Minimal', { width = 1600, height = 900, live = true } = {}) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, width / height, REST_RIG.near, REST_RIG.far);
    const world = new NeonDistrictWorld({ scene, quality, capture: true }).build();
    // Held on the night's first weather (today's rain), so a test of the palettes or the play
    // is not also a test of the weather (tests/unit/neon-district-night.test.js is).
    world.weatherHold = 0;
    world.bindCamera(camera);
    world.setViewport(width, height, width / height);
    if (live) world.setLayout(fallbackLayout(width, height), width / height);
    world.seek(10);
    world.updateCamera(camera, { time: 10, delta: 0 });
    world.update({ time: 10, delta: 0 }, camera);
    return { scene, camera, world };
}

/** Advance the world from its current time by `seconds` in `steps` equal frames. */
function run(world, camera, seconds, steps = Math.max(1, Math.round(seconds * 60))) {
    const t0 = world.time;
    for (let i = 1; i <= steps; i++) {
        const sim = { time: t0 + (seconds * i) / steps, delta: seconds / steps };
        world.updateCamera(camera, sim);
        world.update(sim, camera);
    }
}

describe('neon district world: build', () => {
    it('builds every tier from node materials only, with the parts its tier pays for', () => {
        for (const quality of QUALITY_NAMES) {
            const { scene, world } = makeWorld(quality);
            const tier = QUALITY[quality];
            const materials = new Set();
            scene.traverse((object) => {
                if (object.material) materials.add(object.material);
            });
            expect(materials.size).toBeGreaterThan(10);
            for (const material of materials) {
                expect(material.isNodeMaterial, material.name).toBe(true);
                expect(material.isShaderMaterial, material.name).not.toBe(true);
                expect(material.fog, material.name).toBe(false); // the atmosphere is in every material
            }
            for (const part of [
                'sky', 'mega', 'facades', 'street', 'shopfronts', 'shops', 'signs', 'marks', 'screens', 'prints', 'rain', 'sparks', 'beams',
            ]) {
                expect(world.parts[part], `${quality}.${part}`).toBeTruthy();
            }
            expect(Boolean(world.reflection), `${quality} mirror`).toBe(tier.reflection > 0);
            expect(Boolean(world.parts.halos)).toBe(tier.halos);
            expect(Boolean(world.dragon)).toBe(tier.drones > 0);
            expect(world.parts.rain.geometry.instanceCount).toBe(tier.rain);
            expect(world.sparks.count).toBe(tier.sparks);
            // Weather and the row beams are for the camera only: the street's mirror skips layer 1.
            expect(world.parts.rain.mesh.layers.mask).toBe(2);
            expect(world.parts.beams.mesh.layers.mask).toBe(2);
            expect(world.parts.facades.mesh.layers.mask).toBe(1);
            world.dispose();
        }
    });

    it('lets the camera see the weather and keeps it out of the mirror', () => {
        const { camera, world } = makeWorld('High');
        expect(camera.layers.test(world.parts.rain.mesh.layers)).toBe(true);
        const mirror = world.reflection.reflector.getVirtualCamera(camera);
        expect(mirror.layers.test(world.parts.rain.mesh.layers)).toBe(false);
        expect(mirror.layers.test(world.parts.facades.mesh.layers)).toBe(true);
        world.dispose();
    });

    it('never needs a frustum test or a matrix update for its instanced parts', () => {
        const { world } = makeWorld('High');
        Object.keys(world.parts).forEach((name) => {
            expect(world.parts[name].mesh.frustumCulled, name).toBe(false);
        });
        world.dispose();
    });

    it('removes itself from the scene and survives a second dispose', () => {
        const { scene, world } = makeWorld('Medium');
        expect(scene.children).toContain(world.root);
        world.dispose();
        expect(scene.children).not.toContain(world.root);
        expect(() => world.dispose()).not.toThrow();
        expect(() => world.update({ time: 11, delta: 0.016 })).not.toThrow();
        expect(() => world.onLock({ u: 0.5 })).not.toThrow();
        expect(() => world.onClear({ lines: 4 })).not.toThrow();
    });

    it('builds kit pieces with finite geometry, a shade and a lamp mask', () => {
        for (const kind of KIT_KINDS) {
            const geometry = KIT_PIECES[kind]();
            const position = geometry.getAttribute('position');
            const mask = geometry.getAttribute('aMask');
            expect(position.count, kind).toBeGreaterThan(8);
            expect(mask.count, kind).toBe(position.count);
            expect(geometry.getAttribute('normal').count, kind).toBe(position.count);
            for (let i = 0; i < position.array.length; i++) expect(Number.isFinite(position.array[i]), kind).toBe(true);
            const index = geometry.getIndex();
            for (let i = 0; i < index.count; i++) expect(index.array[i]).toBeLessThan(position.count);
            for (let i = 0; i < mask.count; i++) {
                expect(mask.array[i * 2]).toBeGreaterThan(0);
                expect(mask.array[i * 2]).toBeLessThanOrEqual(1);
                expect(mask.array[i * 2 + 1]).toBeGreaterThanOrEqual(0);
                expect(mask.array[i * 2 + 1]).toBeLessThanOrEqual(1);
            }
            geometry.dispose();
        }
    });
});

describe('neon district world: camera', () => {
    it('holds a ninety-degree horizontal view, clamped for very wide and very tall frames', () => {
        expect(fovForAspect(16 / 9)).toBeCloseTo(58.7, 1);
        expect(fovForAspect(4 / 3)).toBeCloseTo(73.7, 1);
        expect(fovForAspect(21 / 9)).toBe(REST_RIG.minFov);
        expect(fovForAspect(9 / 19.5)).toBe(REST_RIG.maxFov);
        expect(fovForAspect(NaN)).toBeCloseTo(58.7, 1);
    });

    it('stands in the street looking up the canyon, with the vanishing point behind the card', () => {
        const { camera, world } = makeWorld('Minimal');
        expect(Math.abs(camera.position.x)).toBeLessThan(1.5);
        expect(camera.position.y).toBeGreaterThan(2.5);
        expect(camera.position.y).toBeLessThan(3.5);
        const forward = new THREE.Vector3();
        camera.getWorldDirection(forward);
        expect(forward.z).toBeLessThan(-0.95);
        expect(forward.y).toBeGreaterThan(0.08); // looking up
        const card = world.layout.cards[0];
        expect(world.heart.x).toBeGreaterThan(card.x0);
        expect(world.heart.x).toBeLessThan(card.x1);
        expect(world.heart.y).toBeGreaterThan(0.5); // the horizon sits low: the street owns the bottom third
        expect(world.heart.y).toBeLessThan(0.75);
        world.dispose();
    });

    it('finds the street under a screen point and falls back above the horizon', () => {
        const { world } = makeWorld('Minimal');
        const strike = world.screenToStreet(0.5, 0.95, { x: 0, z: 0 });
        expect(strike.z).toBeLessThan(-3);
        expect(strike.z).toBeGreaterThan(-20);
        expect(Math.abs(strike.x)).toBeLessThan(1.5);
        // Left of centre on screen is left in the street.
        expect(world.screenToStreet(0.2, 0.9, { x: 0, z: 0 }).x).toBeLessThan(-1);
        // A point in the sky has no street under it: nine metres ahead instead.
        const sky = world.screenToStreet(0.5, 0.1, { x: 0, z: 0 });
        expect(Math.hypot(sky.x, sky.z)).toBeCloseTo(9, 1);
        world.dispose();
    });

    it('flows the city at cruise speed and stops everything that moves the eye under reduced motion', () => {
        const { camera, world } = makeWorld('Minimal');
        const s0 = world.scroll;
        run(world, camera, 2);
        expect(world.scroll - s0).toBeCloseTo(CRUISE_SPEED * 2, 3);
        world.setReducedMotion(true);
        const s1 = world.scroll;
        run(world, camera, 3);
        expect(world.scroll).toBe(s1);
        expect(camera.position.x).toBe(0);
        expect(camera.position.y).toBe(REST_RIG.height);
        // Feedback stays: a lock still writes its ring.
        world.onLock({ u: 0.5, color: '#ff2ea6' });
        expect(world.u.lockA[0].value.w).toBeGreaterThan(0);
        world.dispose();
    });

    it('turns a quad\'s storm into one soft fade under reduced motion: no flicker, blackout or glitch', () => {
        const { camera, world } = makeWorld('Minimal');
        world.setReducedMotion(true);
        world.onClear({ lines: 4 });
        const storm = [];
        let glitch = 0;
        let darkest = Infinity;
        for (let i = 0; i < 120; i++) {
            run(world, camera, 1 / 60, 1);
            storm.push(world.u.storm.value);
            glitch = Math.max(glitch, world.u.glitch.value);
            darkest = Math.min(darkest, world.u.neon.value);
        }
        // The lightning comes with the gold wave, once the hold is over; then it only ever
        // fades: no frame is brighter than the one before, so nothing flickers.
        const struck = storm.findIndex((v) => v > 0);
        expect(struck).toBeGreaterThan(0);
        expect(struck).toBeLessThanOrEqual(Math.ceil(BLACKOUT_HOLD * 60) + 1);
        expect(storm[struck]).toBeGreaterThan(0.3);
        for (let i = struck + 1; i < storm.length; i++) expect(storm[i]).toBeLessThanOrEqual(storm[i - 1] + 1e-9);
        expect(glitch).toBe(0);
        expect(darkest).toBeGreaterThan(0.5); // no blackout
        world.dispose();
    });

    it('holds the lightning steady and keeps the blackout and the tears soft under Reduce flashing', () => {
        vi.stubGlobal('window', { settings: { reduceFlashing: true } });
        try {
            const { camera, world } = makeWorld('Minimal');
            world.onClear({ lines: 4 });
            const storm = [];
            let glitch = 0;
            let darkest = Infinity;
            for (let i = 0; i < 120; i++) {
                run(world, camera, 1 / 60, 1);
                storm.push(world.u.storm.value);
                glitch = Math.max(glitch, world.u.glitch.value);
                darkest = Math.min(darkest, world.u.neon.value);
            }
            // ADR-0021: one soft stroke at a fraction of its strength, no flicker in it.
            const struck = storm.findIndex((v) => v > 0);
            expect(struck).toBeGreaterThan(0);
            expect(Math.max(...storm)).toBeLessThan(0.1);
            for (let i = struck + 1; i < storm.length; i++) expect(storm[i]).toBeLessThanOrEqual(storm[i - 1] + 1e-9);
            expect(glitch).toBeLessThan(0.1);
            expect(darkest).toBeGreaterThan(0.85); // the blackout is a dip, not a cut to black
            world.dispose();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('makes the distant sheet lightning one gentle swell under reduced motion, a flicker otherwise', () => {
        const swell = (reduced) => {
            const { camera, world } = makeWorld('Minimal');
            world.setReducedMotion(reduced);
            run(world, camera, 31 + 24 - 10, 1); // to 24 s into the district's 31 s lightning beat
            const values = [];
            for (let i = 0; i < 48; i++) {
                run(world, camera, 1 / 60, 1);
                values.push(world.u.storm.value);
            }
            world.dispose();
            const turns = values.slice(1, -1).filter((v, i) => (v - values[i]) * (values[i + 2] - v) < 0).length;
            return { peak: Math.max(...values), turns };
        };
        const calm = swell(true);
        expect(calm.peak).toBeGreaterThan(0.1);
        expect(calm.peak).toBeLessThanOrEqual(0.16);
        expect(calm.turns).toBe(1); // up once, down once
        expect(swell(false).turns).toBeGreaterThan(4);
    });
});

describe('neon district world: locks', () => {
    it('lands a lock in the street under the board, anchored to the flowing city', () => {
        const { camera, world } = makeWorld('Low');
        world.onLock({ rows: [19], u: 0.9, color: '#ff2ea6' });
        const slot = world.u.lockA[0].value;
        expect(slot.z).toBe(world.time);
        expect(slot.w).toBeCloseTo(0.8, 6);
        // Right of the board's centre lands right of the street's centre line, a few metres ahead.
        expect(slot.x).toBeGreaterThan(0);
        expect(slot.y + world.scroll).toBeLessThan(-3);
        expect(slot.y + world.scroll).toBeGreaterThan(-25);
        // The anchor rides the scroll: later, the shaders rebuild the same street point.
        const anchored = slot.y;
        run(world, camera, 0.5);
        expect(world.u.lockA[0].value.y).toBe(anchored);
        const left = world.u.lockA[1].value;
        world.onLock({ rows: [19], u: 0.05 });
        expect(left.x).toBeLessThan(0);
        world.dispose();
    });

    it('hits harder on a hard drop and kicks the camera', () => {
        const { world } = makeWorld('Low');
        world.onLock({ u: 0.5 });
        const soft = world.kick;
        world.onLock({ u: 0.5, hardDrop: true });
        expect(world.u.lockA[1].value.w).toBeGreaterThan(world.u.lockA[0].value.w);
        expect(world.kick).toBeGreaterThan(soft);
        world.dispose();
    });

    it('reuses its lock slots as a ring and throws sparks from a fixed pool', () => {
        const { world } = makeWorld('Low');
        const births = world.sparks.geometry.getAttribute('aBirth');
        const { version } = births;
        for (let i = 0; i < LOCK_SLOTS + 2; i++) world.onLock({ u: i / 6, color: '#20e0d0' });
        expect(world.counts.locks).toBe(LOCK_SLOTS + 2);
        expect(world.u.lockA).toHaveLength(LOCK_SLOTS);
        expect(births.version).toBeGreaterThan(version);
        expect(births.count).toBe(QUALITY.Low.sparks);
        let alive = 0;
        for (let i = 0; i < births.count; i++) if (births.array[i * 4 + 3] > -50) alive += 1;
        expect(alive).toBeGreaterThan(0);
        expect(alive).toBeLessThanOrEqual(QUALITY.Low.sparks);
        world.dispose();
    });

    it('gives a lock the piece\'s colour, peak-normalised, with a floor in every channel', () => {
        const rose = pieceColor('#ff2ea6');
        expect(Math.max(...rose)).toBeCloseTo(1, 6);
        expect(Math.min(...rose)).toBeGreaterThanOrEqual(0.06);
        expect(rose[0]).toBeGreaterThan(rose[2]);
        expect(rose[2]).toBeGreaterThan(rose[1]);
        expect(pieceColor(0x0000ff)[2]).toBeCloseTo(1, 6);
        // Nonsense falls back to the given colour.
        expect(pieceColor('teal', 0x00ff00)[1]).toBeCloseTo(1, 6);
        expect(pieceColor(null)).toEqual(pieceColor(0x22e4ff));
    });
});

describe('neon district night market', () => {
    it('gives both sides distinct light over time and shares all four designs across sixteen mounts', () => {
        const { world, camera } = makeWorld();
        const { marquees } = world.plan;
        expect(marquees).toHaveLength(16);
        expect(new Set(marquees.map((sign) => sign.art)).size).toBe(4);
        const west = world.u.west.value.clone();
        const east = world.u.east.value.clone();
        run(world, camera, 29, 1);
        expect(world.u.west.value.distanceTo(west)).toBeGreaterThan(0.1);
        expect(world.u.east.value.distanceTo(east)).toBeGreaterThan(0.1);
        expect(world.u.east.value.distanceTo(world.u.west.value)).toBeGreaterThan(0.1);
        world.dispose();
    });

    it('draws different clear strokes, all outside the card and stats rail, and retires the pool', () => {
        const { world, camera } = makeWorld();
        const { geometry, mesh } = world.parts.ribbons;
        const { left, rightEdge } = world.freeZones();
        const { position, aWing } = geometry.attributes;
        const paths = new Set();
        expect(mesh.layers.mask).toBe(2);
        const events = [
            { lines: 1 }, { lines: 2 }, { lines: 3 }, { cascade: 3 }, { twist: true }, { lines: 4 }, { perfect: true },
        ];
        for (const event of events) {
            world.resetSession();
            world.onClear(event);
            expect(geometry.drawRange.count).toBeGreaterThan(3);
            paths.add(position.getY(70).toFixed(5));
            let intrusion = 0;
            for (let i = 0; i < position.count; i++) {
                if (aWing.getW(i) > 0) {
                    const x = position.getX(i) + aWing.getX(i) / world.u.viewport.value.x;
                    if (x > left && x < rightEdge) intrusion++;
                }
            }
            expect(intrusion).toBe(0);
        }
        expect(paths.size).toBe(7);
        run(world, camera, 2, 6);
        expect(geometry.drawRange.count).toBe(3);
        world.setReducedMotion(true);
        world.onSpin();
        world.onClear({ lines: 2, b2b: true });
        world.levelUp(2);
        run(world, camera, 0.2, 2);
        expect(geometry.drawRange.count).toBe(3);
        expect(world.u.activity.value).toBe(0);
        world.dispose();
    });
});

describe('neon district world: clears, combos and the four-line overdrive', () => {
    it('sends a wave with one front per line and fires the cleared rows out of the card', () => {
        const { world } = makeWorld('Low');
        world.onClear({ rows: [19, 18], lines: 2, combo: 1 });
        const slot = world.u.clearA[0].value;
        expect(slot.x).toBe(world.time);
        expect(slot.y).toBe(2);
        expect(slot.z).toBeGreaterThan(0.5);
        expect(slot.w).toBe(0);
        const beams = world.beams.uniforms;
        const board = world.layout.boards[0];
        const card = world.layout.cards[0];
        expect(beams.frame.value.x).toBeCloseTo(card.x0, 9);
        expect(beams.frame.value.y).toBeCloseTo(card.x1, 9);
        expect(beams.frame.value.z).toBe(world.time);
        // Row 19 is the floor row; row 18 the one above it.
        expect(beams.rows.value.x).toBeGreaterThan(beams.rows.value.y);
        expect(beams.rows.value.x).toBeLessThan(board.y1);
        expect(beams.rows.value.z).toBe(-1);
        world.dispose();
    });

    it('keeps the row beams dark when no board is on screen', () => {
        const { world } = makeWorld('Low', { live: false });
        world.onClear({ lines: 2 });
        expect(world.beams.uniforms.frame.value.w).toBe(0);
        expect(world.u.clearA[0].value.z).toBeGreaterThan(0);
        world.dispose();
    });

    it('answers one, two and three lines in different colours and reuses its slots', () => {
        const { world } = makeWorld('Low');
        world.onClear({ lines: 1 });
        const one = world.u.clearC[0].value.clone();
        world.onClear({ lines: 2 });
        const two = world.u.clearC[1].value.clone();
        expect(one.distanceTo(two)).toBeGreaterThan(0.5);
        world.onClear({ lines: 3 });
        expect(world.u.clearA).toHaveLength(CLEAR_SLOTS);
        expect(world.u.clearA[2].value.y).toBe(3);
        // Three lines: both accents at once, the least saturated of the three.
        const three = world.u.clearC[2].value;
        expect(Math.min(three.x, three.y, three.z)).toBeGreaterThan(Math.min(one.x, one.y, one.z));
        // Every slot taken: the next wave takes the one with the least light left (the oldest).
        for (let i = 3; i < CLEAR_SLOTS; i++) world.onClear({ lines: 1 });
        world.onClear({ lines: 2 });
        expect(world.u.clearA[0].value.y).toBe(2);
        world.dispose();
    });

    it('stacks a cascade\'s waves up the street, each more golden and wider than the last', () => {
        const { camera, world } = makeWorld('Low');
        const kicks = [];
        for (let w = 1; w <= 4; w++) {
            if (w > 1) run(world, camera, 0.36);
            world.onClear({ lines: 1, combo: 2, cascade: w });
            kicks.push(world.arriveKick.rawAt(world.time + 2));
        }
        // Four waves 360 ms apart are all in the street at once: none took another's slot.
        const slots = world.u.clearA.map((s, i) => ({ a: s.value.clone(), c: world.u.clearC[i].value.clone() }))
            .sort((p, q) => p.a.x - q.a.x);
        expect(new Set(slots.map((s) => s.a.x)).size).toBe(4);
        // Each wave burns more golden (red over blue climbs), never with fewer fronts.
        const warmth = (c) => c.x / Math.max(c.z, 1e-3);
        for (let i = 1; i < 4; i++) {
            expect(slots[i].a.y).toBeGreaterThanOrEqual(slots[i - 1].a.y);
            expect(warmth(slots[i].c)).toBeGreaterThan(warmth(slots[i - 1].c));
        }
        expect(slots[3].a.y).toBeGreaterThan(slots[0].a.y);
        // Each arrives at the camera harder than the one before (they add up).
        for (let i = 1; i < 4; i++) expect(kicks[i]).toBeGreaterThan(kicks[i - 1]);
        // Waves in the street together share its light: the stack never paints the canyon.
        const inFlight = slots.reduce((sum, s) => sum + s.a.z, 0);
        expect(inFlight).toBeLessThan(3.2);
        // The first wave's front is still on its way to the camera.
        expect(world.time - slots[0].a.x).toBeLessThan(CLEAR_TRAVEL + 0.1);
        world.dispose();
    });

    it('never cuts the light when a weak event follows a strong one', () => {
        const quadAlone = makeWorld('High');
        const quadThenSingle = makeWorld('High');
        quadAlone.world.onClear({ lines: 4, combo: 3 });
        quadThenSingle.world.onClear({ lines: 4, combo: 3 });
        run(quadAlone.world, quadAlone.camera, 0.3);
        run(quadThenSingle.world, quadThenSingle.camera, 0.3);
        quadThenSingle.world.onClear({ lines: 1, combo: 4 });
        quadThenSingle.world.onLock({ u: 0.5 });
        // The quad's wave keeps its slot, its arrival kick and its flood: the single adds to them.
        expect(quadThenSingle.world.u.clearA[0].value.y).toBe(4);
        let kickA = 0;
        let kickB = 0;
        for (let i = 0; i < 90; i++) {
            run(quadAlone.world, quadAlone.camera, 1 / 60, 1);
            run(quadThenSingle.world, quadThenSingle.camera, 1 / 60, 1);
            expect(quadThenSingle.world.kick).toBeGreaterThanOrEqual(quadAlone.world.kick - 1e-9);
            const raysA = quadAlone.world.getPostState().rays;
            expect(quadThenSingle.world.getPostState().rays).toBeGreaterThanOrEqual(raysA - 1e-9);
            expect(quadThenSingle.world.u.neon.value).toBeGreaterThanOrEqual(quadAlone.world.u.neon.value - 1e-9);
            kickA = Math.max(kickA, quadAlone.world.kick);
            kickB = Math.max(kickB, quadThenSingle.world.kick);
        }
        expect(kickA).toBeGreaterThan(0.5); // the quad's own arrival kick, untouched
        expect(kickB).toBeGreaterThan(kickA);
        quadAlone.world.dispose();
        quadThenSingle.world.dispose();
    });

    it('builds a long chain into a storm over the canyon, and breathes back to calm', () => {
        const { camera, world } = makeWorld('High');
        const rest = {
            rain: world.u.rain.value,
            neon: world.u.neon.value,
            power: world.u.power.value,
            exposure: world.getPostState().exposure,
        };
        expect(rest.rain).toBe(1);
        const chain = [1, 1, 2, 1, 2, 2, 3, 2, 2, 3, 2, 3];
        const after = [];
        chain.forEach((lines, i) => {
            world.onLock({ u: 0.5, hardDrop: true });
            world.onClear({ lines, combo: i + 1 });
            world.onCombo(i + 1);
            run(world, camera, 0.64, 20);
            after.push({
                rain: world.u.rain.value,
                downpour: world.downpour,
                neon: world.u.neon.value,
                charge: world.charge,
                stage: world.play.stage,
            });
        });
        const first = after[0];
        const last = after[after.length - 1];
        // The first clear leaves the world as it was; the chain brings the rain on and the
        // district alive, act by act, into a fever.
        expect(first.downpour).toBeLessThan(0.05);
        expect(last.downpour).toBeGreaterThan(0.4);
        expect(last.rain).toBeGreaterThan(first.rain + 0.3);
        expect(last.neon).toBeGreaterThan(first.neon);
        expect(last.charge).toBeGreaterThan(first.charge);
        expect(last.stage).toBe(3);
        // The rain thickens all the way: no clear in the chain drops it back.
        for (let i = 2; i < after.length; i++) {
            expect(after[i].downpour).toBeGreaterThanOrEqual(after[i - 1].downpour - 1e-6);
        }
        // The iris closes a little so the colours hold.
        expect(world.getPostState().exposure).toBeLessThan(rest.exposure);
        // The hands rest: the chain breaks, the storm passes, the district breathes back to calm.
        world.onCombo(0);
        run(world, camera, 4, 120);
        const easing = world.charge;
        expect(easing).toBeGreaterThan(0.05); // it eases down, it is not drained at once
        run(world, camera, 26, 520);
        expect(world.downpour).toBeLessThan(0.01);
        expect(world.u.rain.value).toBeCloseTo(1, 2);
        expect(world.u.power.value).toBeCloseTo(rest.power, 3);
        expect(world.u.neon.value).toBeCloseTo(rest.neon, 3);
        expect(world.play.stage).toBe(0);
        world.dispose();
    });

    it('crowns a late perfect clear on the quad still playing: no second blackout, the storm breaks', () => {
        const { camera, world } = makeWorld('High');
        world.onClear({ lines: 4, combo: 6 });
        const wave = world.u.clearA[0].value.clone();
        run(world, camera, 0.56);
        const lead = world.flights[0];
        const launched = lead.at;
        const neonBefore = world.u.neon.value;
        const mistBefore = world.getPostState().glassMist;
        world.onPerfect({ combo: 6 });
        let darkest = Infinity;
        for (let i = 0; i < 60; i++) {
            run(world, camera, 1 / 60, 1);
            darkest = Math.min(darkest, world.u.neon.value);
        }
        // No new hush and no new wave: the same quad, crowned.
        expect(darkest).toBeGreaterThanOrEqual(neonBefore * 0.9);
        expect(world.counts.quads).toBe(1);
        expect(world.counts.perfects).toBe(1);
        expect(world.u.clearA[0].value.x).toBe(wave.x);
        expect(world.u.clearA[0].value.z).toBeGreaterThan(wave.z);
        // The dragon is not yanked back: it burns brighter where it is, and the crown calls a
        // second, white-gold one to fly beside it.
        expect(world.flights[0]).toBe(lead);
        expect(lead.at).toBe(launched);
        expect(lead.light).toBeGreaterThan(1);
        expect(world.dragon.light(0)).toBeGreaterThan(1);
        expect(world.flights[1].plan.scheme).toBe(DRAGON_SCHEME_MOON);
        expect(world.flights[1].at).toBeGreaterThan(lead.at);
        // The glass wipes clear and the rain lets up.
        expect(world.getPostState().glassMist).toBeLessThan(mistBefore * 0.5);
        expect(world.u.rain.value).toBeLessThan(1);
        // The crown feeds the dragon in flight; it does not queue another to follow it.
        expect(world.dragonNext).toBe(Infinity);
        run(world, camera, 16);
        expect(world.getState().dragon).toBe(false);
        world.dispose();
    });

    it('sends a second dragon after the first when quads come back to back', () => {
        const { camera, world } = makeWorld('High');
        world.onClear({ lines: 4, combo: 1 });
        run(world, camera, 2);
        const first = world.flights[0];
        world.onClear({ lines: 4, combo: 2, b2b: true });
        // The one in the street is not yanked back: it burns brighter.
        expect(world.flights[0]).toBe(first);
        expect(first.light).toBeGreaterThan(1);
        // Back-to-back quads stack the overdrive instead of resetting it.
        expect(world.overdrive).toBeGreaterThan(1);
        run(world, camera, first.at + first.plan.duration - world.time + 0.1);
        // Another follows it as it leaves, and flies some other way.
        const second = world.flights[0];
        expect(second).not.toBe(first);
        expect(second.at).toBeCloseTo(first.at + first.plan.duration, 6);
        expect(second.plan.recipe).not.toBe(first.plan.recipe);
        expect(world.getState().dragon).toBe(true);
        world.dispose();
    });

    it('never makes a car or a kerb light jump when the charge changes', () => {
        const { camera, world } = makeWorld('Low');
        run(world, camera, 1);
        const dt = 1 / 60;
        let traffic = world.u.traffic.value;
        let chase = world.u.chase.value;
        world.onCombo(12);
        for (let i = 0; i < 180; i++) {
            run(world, camera, dt, 1);
            // The travel clock only ever advances at the (faster) pace, never by a jump.
            const step = world.u.traffic.value - traffic;
            expect(step).toBeGreaterThan(0);
            expect(step).toBeLessThan(dt * 2);
            const turn = (world.u.chase.value - chase + 1) % 1;
            expect(turn).toBeLessThan(dt * 2);
            traffic = world.u.traffic.value;
            chase = world.u.chase.value;
        }
        world.dispose();
    });

    it('answers a twist that clears nothing, and a back-to-back with stretched flares', () => {
        const { camera, world } = makeWorld('Low');
        const restStreak = world.getPostState().streak;
        world.onSpin({ player: 0 });
        expect(world.glitch).toBeGreaterThan(0.3);
        expect(world.counts.spins).toBe(1);
        run(world, camera, 2);
        world.onClear({ lines: 4, combo: 1 });
        run(world, camera, 1.5);
        world.onClear({ lines: 4, combo: 2, b2b: true });
        run(world, camera, 0.25);
        const once = world.getPostState().streak;
        expect(once).toBeGreaterThan(restStreak + 0.3);
        expect(world.b2bChain).toBe(1);
        world.dispose();
    });

    it('kicks the camera when the wave arrives, not when it leaves', () => {
        const { camera, world } = makeWorld('Low');
        world.onClear({ lines: 2 });
        run(world, camera, CLEAR_TRAVEL * 0.5);
        expect(world.kick).toBeLessThan(0.05);
        const restRays = world.getPostState().rays;
        run(world, camera, CLEAR_TRAVEL * 0.45);
        expect(world.kick).toBeGreaterThan(0.2);
        expect(world.getPostState().rays).toBeGreaterThan(restRays);
        world.dispose();
    });

    it('charges with the combo, counts it in the hologram and drains when the chain breaks', () => {
        const { camera, world } = makeWorld('Low');
        expect(powerForCombo(0)).toBe(0);
        expect(powerForCombo(5)).toBeGreaterThan(powerForCombo(2));
        expect(powerForCombo(50)).toBeLessThanOrEqual(1);
        world.onCombo(1);
        run(world, camera, 1);
        expect(world.counterShown).toBeLessThan(0.01); // a single clear is not a chain
        world.onCombo(4);
        expect(world.counterPunch).toBe(1);
        run(world, camera, 2.5);
        expect(world.power).toBeGreaterThan(powerForCombo(4) * 0.95);
        expect(world.u.power.value).toBe(world.power);
        expect(world.counterShown).toBeGreaterThan(0.95);
        expect(world.counter.uniforms.state.value.x).toBe(4);
        // The city flows faster and the palette warms.
        expect(world.heat).toBeGreaterThan(0.3);
        const s0 = world.scroll;
        run(world, camera, 1);
        expect(world.scroll - s0).toBeGreaterThan(CRUISE_SPEED * 1.5);
        world.onCombo(0);
        expect(world.dip).toBeGreaterThan(0);
        run(world, camera, 8);
        expect(world.power).toBeLessThan(0.01);
        expect(world.counterShown).toBeLessThan(0.01);
        // The hologram keeps the last number while it fades.
        expect(world.counter.uniforms.state.value.x).toBe(4);
        world.dispose();
    });

    it('blacks the district out on four lines, then brings the wave back gold with the dragon', () => {
        const { camera, world } = makeWorld('High');
        world.onClear({ lines: 4, combo: 2 });
        const slot = world.u.clearA[0].value;
        expect(slot.w).toBe(1);
        expect(slot.y).toBe(4);
        // The wave waits for the lights to come back.
        expect(slot.x).toBeCloseTo(world.time + BLACKOUT_HOLD, 9);
        run(world, camera, BLACKOUT_HOLD * 0.5);
        expect(world.u.neon.value).toBeLessThan(0.1);
        expect(world.getPostState().rays).toBeLessThan(0.1);
        run(world, camera, BLACKOUT_HOLD);
        expect(world.u.neon.value).toBeGreaterThan(1.2);
        expect(world.overdrive).toBeGreaterThan(0.8);
        expect(world.u.heat.value).toBeGreaterThan(0.5);
        // The iris closes as the district flares.
        expect(world.getPostState().exposure).toBeLessThan(0.8);
        const gold = world.u.clearC[0].value;
        expect(gold.x).toBeGreaterThan(gold.y);
        expect(gold.y).toBeGreaterThan(gold.z);
        // The dragon is in the street, and the district stays warm for as long as it is.
        expect(world.getState().dragon).toBe(true);
        expect(world.flights[0].light).toBe(1);
        expect(world.flights[1]).toBeNull();
        const { duration } = world.flights[0].plan;
        run(world, camera, duration * 0.8);
        expect(world.overdrive).toBeGreaterThanOrEqual(0.3);
        run(world, camera, duration);
        expect(world.getState().dragon).toBe(false);
        expect(world.dragon.light(0)).toBe(0);
        run(world, camera, 12);
        expect(world.overdrive).toBeLessThan(0.02);
        expect(world.getPostState().exposure).toBeGreaterThan(0.99);
        expect(world.counts.quads).toBe(1);
        world.dispose();
    });

    it('gives the dragon a lane beside the card on a wide frame and only the air over it on a tall one', () => {
        const wide = makeWorld('High');
        expect(wide.world.dragonStage().left).toBeTruthy();
        wide.world.dispose();
        const tall = makeWorld('High', { width: 430, height: 932 });
        expect(tall.world.dragonStage()).toMatchObject({ left: null, right: null });
        tall.world.onCombo(5);
        run(tall.world, tall.camera, 2);
        // No room beside the card for the hologram either.
        expect(tall.world.counterShown).toBeLessThan(0.01);
        tall.world.dispose();
    });

    it('hangs the combo hologram right of the cards, clear of the dragon\'s lane', () => {
        const { camera, world } = makeWorld('High');
        world.onCombo(3);
        run(world, camera, 1);
        const zones = world.freeZones();
        expect(zones.right).toBeGreaterThan(0.2);
        const place = world.counter.uniforms.place.value;
        const projected = new THREE.Vector3(place.x, place.y, place.z).project(camera);
        const sx = projected.x * 0.5 + 0.5;
        expect(sx).toBeGreaterThan(zones.rightEdge);
        expect(sx).toBeLessThan(1);
        expect(place.w).toBeGreaterThan(1.2);
        expect(place.w).toBeLessThanOrEqual(3.3);
        // Punched to its largest, the whole card stays inside the free zone (the shader's size:
        // 2.6 heights wide at viewport.y · 0.9 / depth pixels a metre).
        const depth = new THREE.Vector3(place.x, place.y, place.z).applyMatrix4(camera.matrixWorldInverse).z * -1;
        const half = (2.6 * place.w * 1.28 * 0.9 * 900) / depth / 1600 / 2;
        expect(sx - half).toBeGreaterThan(zones.rightEdge);
        expect(sx + half).toBeLessThan(1);
        // Drawn over the city (no building cuts through it) and kept out of the street's mirror.
        expect(world.counter.material.depthTest).toBe(false);
        expect(world.counter.mesh.layers.isEnabled(1)).toBe(true);
        expect(world.counter.mesh.layers.isEnabled(0)).toBe(false);
        world.dispose();
    });

    it('glitches the signs on a twist and lets it die away', () => {
        const { camera, world } = makeWorld('Low');
        world.onClear({ lines: 2, twist: true });
        expect(world.glitch).toBe(1);
        run(world, camera, 2);
        expect(world.u.glitch.value).toBeLessThan(0.01);
        world.dispose();
    });

    it('changes the district\'s colours with the level and cycles through its palettes', () => {
        const { camera, world } = makeWorld('Low');
        const before = world.u.accentA.value.clone();
        world.levelUp(2);
        expect(world.getState().palette).toBe(DISTRICT_PALETTES[1].name);
        run(world, camera, 6);
        expect(world.u.accentA.value.distanceTo(before)).toBeGreaterThan(0.2);
        world.levelUp(DISTRICT_PALETTES.length + 1);
        expect(world.getState().palette).toBe(DISTRICT_PALETTES[0].name);
        world.levelUp(3, { silent: true });
        expect(world.getState().palette).toBe(DISTRICT_PALETTES[2].name);
        world.dispose();
    });
});

describe('neon district world: the palettes turn by the clock', () => {
    const UNIFORMS = ['accentA', 'accentB', 'hazeLow', 'hazeHigh'];
    /** The district's live colours, as the shaders read them (no heat at rest). */
    const coloursOf = (world) => UNIFORMS.map((name) => world.u[name].value.toArray());
    const paletteOf = (index) => {
        const palette = DISTRICT_PALETTES[index];
        return [linRGB(palette.a), linRGB(palette.b), [...palette.low], [...palette.high]];
    };
    const expectColours = (actual, expected, digits = 6) => {
        actual.forEach((rgb, i) => rgb.forEach((v, c) => expect(v, UNIFORMS[i]).toBeCloseTo(expected[i][c], digits)));
    };
    const distance = (x, y) => Math.hypot(...x.flat().map((v, i) => v - y.flat()[i]));
    /** Seek and draw one frame there (what a capture or a rebuild that carries the clock does). */
    const seekTo = (world, camera, time) => {
        world.seek(time);
        world.update({ time, delta: 0 }, camera);
    };

    it('walks through every palette with no level-up, each seen pure for its hold', () => {
        const { camera, world } = makeWorld('Low');
        for (let k = 0; k < DISTRICT_PALETTES.length; k++) {
            seekTo(world, camera, k * DISTRICT_PERIOD);
            expectColours(coloursOf(world), paletteOf(k));
            expect(world.getState().palette).toBe(DISTRICT_PALETTES[k].name);
            seekTo(world, camera, (k + DISTRICT_HOLD * 0.98) * DISTRICT_PERIOD);
            expectColours(coloursOf(world), paletteOf(k));
            seekTo(world, camera, (k + (1 + DISTRICT_HOLD) / 2) * DISTRICT_PERIOD);
            const melting = coloursOf(world);
            expect(distance(melting, paletteOf(k))).toBeGreaterThan(0.1);
            expect(distance(melting, paletteOf((k + 1) % DISTRICT_PALETTES.length))).toBeGreaterThan(0.1);
        }
        seekTo(world, camera, DISTRICT_PALETTES.length * DISTRICT_PERIOD);
        expectColours(coloursOf(world), paletteOf(0));
        world.dispose();
    });

    it('melts without a jump and never through lime', () => {
        const flat = (out) => DISTRICT_KEYS.map((key) => [...out[key]]);
        let last = flat(districtAt(0));
        for (let i = 1; i <= DISTRICT_PALETTES.length * 200; i++) {
            const out = districtAt(i / 200);
            const now = flat(out);
            expect(distance(now, last), `phase ${i / 200}`).toBeLessThan(0.1);
            DISTRICT_KEYS.forEach((key) => expect(isLimeLight(out[key]), `${key} at ${i / 200}`).toBe(false));
            last = now;
        }
        expect(districtDrift(DISTRICT_PERIOD * DISTRICT_HOLD * 0.99)).toBe(0);
        expect(districtDrift(DISTRICT_PERIOD * 4)).toBe(4);
    });

    it('steps one palette on top of the clock at a level-up, the short way round, with its lightning', () => {
        const { camera, world } = makeWorld('Low');
        // The clock alone has reached arcade.
        seekTo(world, camera, 2 * DISTRICT_PERIOD + 1);
        expectColours(coloursOf(world), paletteOf(2));
        world.levelUp(2);
        expect(world.getState().palette).toBe('lantern');
        expect(world.stormHits.valueAt(world.time + 0.1)).toBeGreaterThan(0.3);
        expect(world.flashHits.valueAt(world.time + 0.05)).toBeGreaterThan(0.05);
        run(world, camera, 1);
        const easing = coloursOf(world);
        expect(distance(easing, paletteOf(2))).toBeGreaterThan(0.05);
        expect(distance(easing, paletteOf(3))).toBeGreaterThan(0.05);
        run(world, camera, 12);
        expectColours(coloursOf(world), paletteOf(3), 3);
        // Level 5 over the clock's ultraviolet is lantern (4 + 4 = 8), taken the short way.
        seekTo(world, camera, 4 * DISTRICT_PERIOD + 1);
        world.levelUp(5, { silent: true });
        world.update({ time: world.time, delta: 0 }, camera);
        expectColours(coloursOf(world), paletteOf(3));
        expect(world.getState().paletteTurn).toBeCloseTo(3, 6);
        // Level 6 is level 1's step again: one step on (lantern to ultraviolet), not four back.
        world.levelUp(6);
        run(world, camera, 0.5);
        expect(world.getState().paletteTurn).toBeGreaterThan(3);
        expect(world.getState().paletteTurn).toBeLessThan(4);
        run(world, camera, 12);
        expectColours(coloursOf(world), paletteOf(4), 3);
        world.dispose();
    });

    it('lands on the clock\'s palette after a seek or a new run, dropping only the level\'s steps', () => {
        const { camera, world } = makeWorld('Low');
        seekTo(world, camera, 3 * DISTRICT_PERIOD + 5);
        world.levelUp(3, { silent: true });
        world.update({ time: world.time, delta: 0 }, camera);
        expectColours(coloursOf(world), paletteOf(0));
        world.resetSession();
        world.update({ time: world.time, delta: 0 }, camera);
        expectColours(coloursOf(world), paletteOf(3));
        // A replay frame by frame lands where a seek does.
        const { camera: other, world: replay } = makeWorld('Low');
        seekTo(replay, other, 3.6 * DISTRICT_PERIOD - 3);
        run(replay, other, 3, 90);
        seekTo(world, camera, 3.6 * DISTRICT_PERIOD);
        expectColours(coloursOf(replay), coloursOf(world), 6);
        replay.dispose();
        world.dispose();
    });
});

describe('neon district world: time', () => {
    it('reaches the same state at 30 and at 240 frames a second', () => {
        const script = (world, camera, fps) => {
            world.onLock({ u: 0.3, hardDrop: true, color: '#ffd21a' });
            world.onClear({ lines: 2, combo: 3 });
            world.onCombo(3);
            run(world, camera, 1.5, Math.round(1.5 * fps));
            world.onClear({ lines: 4, combo: 4 });
            world.onCombo(4);
            run(world, camera, 2, Math.round(2 * fps));
        };
        const slow = makeWorld('Low');
        const fast = makeWorld('Low');
        script(slow.world, slow.camera, 30);
        script(fast.world, fast.camera, 240);
        expect(slow.world.time).toBeCloseTo(fast.world.time, 9);
        expect(slow.world.power).toBeCloseTo(fast.world.power, 3);
        expect(slow.world.overdrive).toBeCloseTo(fast.world.overdrive, 2);
        expect(slow.world.heat).toBeCloseTo(fast.world.heat, 1);
        expect(slow.world.scroll).toBeCloseTo(fast.world.scroll, 0);
        expect(slow.world.u.neon.value).toBeCloseTo(fast.world.u.neon.value, 2);
        // Event slots hold timestamps: they are identical whatever the frame rate.
        expect(slow.world.u.clearA[1].value.toArray()).toEqual(fast.world.u.clearA[1].value.toArray());
        slow.world.dispose();
        fast.world.dispose();
    });

    it('drops every event in flight when it seeks, and keeps the city flowing through a new run', () => {
        const { camera, world } = makeWorld('High');
        world.onLock({ u: 0.4 });
        world.onClear({ lines: 4 });
        world.onCombo(6);
        world.levelUp(3);
        run(world, camera, 1);
        const { scroll } = world;
        world.resetSession();
        expect(world.scroll).toBe(scroll);
        expect(world.getState()).toMatchObject({
            combo: 0, power: 0, overdrive: 0, level: 1, dragon: false,
        });
        for (let i = 0; i < LOCK_SLOTS; i++) expect(world.u.lockA[i].value.w).toBe(0);
        for (let i = 0; i < CLEAR_SLOTS; i++) expect(world.u.clearA[i].value.z).toBe(0);
        expect(world.beams.uniforms.frame.value.w).toBe(0);
        expect(world.flights.every((flight) => flight === null)).toBe(true);
        expect(world.dragon.light(0)).toBe(0);
        world.seek(40);
        expect(world.time).toBe(40);
        expect(world.scroll).toBeCloseTo(40 * CRUISE_SPEED, 9);
        world.dispose();
    });

    it('rebases the scroll by whole periods, and never while a lock is anchored to it', () => {
        const { camera, world } = makeWorld('Minimal');
        expect(SCROLL_REBASE % STREET.period).toBe(0);
        world.scroll = SCROLL_REBASE + 5;
        world.onLock({ u: 0.5 });
        const anchored = world.u.lockA[0].value.y;
        run(world, camera, 2);
        // The ring is still riding the scroll: no rebase yet.
        expect(world.scroll).toBeGreaterThan(SCROLL_REBASE);
        expect(world.u.lockA[0].value.y + world.scroll).toBeCloseTo(anchored + world.scroll, 9);
        run(world, camera, 4);
        expect(world.scroll).toBeLessThan(SCROLL_REBASE);
        expect(world.scroll).toBeGreaterThan(0);
        expect(world.u.scroll.value).toBe(world.scroll);
        world.dispose();
    });

    it('returns to its exact resting look long after the last event', () => {
        const { camera, world } = makeWorld('Low');
        const rest = { ...world.getPostState() };
        world.onLock({ u: 0.5, hardDrop: true });
        world.onClear({ lines: 3 });
        run(world, camera, 30, 600);
        const post = world.getPostState();
        expect(post.flash).toBeLessThan(1e-6);
        expect(post.kick).toBeLessThan(1e-6);
        expect(post.rays).toBeCloseTo(rest.rays, 6);
        expect(post.streak).toBeCloseTo(rest.streak, 6);
        expect(post.exposure).toBeCloseTo(1, 6);
        expect(world.u.neon.value).toBeCloseTo(1, 6);
        world.dispose();
    });
});

describe('neon district effects: closed forms', () => {
    it('throws a spark up, bounces it once lower, and lets it skid', () => {
        const vy = 4.5;
        const airborne = (2 * vy) / 9;
        expect(sparkHeight(vy, 0)).toBe(0);
        expect(sparkHeight(vy, airborne / 2)).toBeCloseTo((vy * vy) / 18, 6);
        expect(sparkHeight(vy, airborne)).toBeCloseTo(0, 6);
        const firstPeak = sparkHeight(vy, airborne / 2);
        const secondPeak = sparkHeight(vy, airborne + (airborne * 0.4) / 2);
        expect(secondPeak).toBeGreaterThan(0);
        expect(secondPeak).toBeLessThan(firstPeak * 0.25);
        expect(sparkHeight(vy, airborne * 3)).toBe(0);
    });
});
