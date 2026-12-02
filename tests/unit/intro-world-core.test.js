/**
 * First Light (the opening and menu world): the closed-form motion and the composition rules,
 * checked on the CPU (src/ui/intro-world/intro-world-core.js).
 */
import { describe, expect, it } from 'vitest';
import {
    BREATH_IN,
    BREATH_PERIOD,
    CALM_CHARACTER,
    CHARACTER_KEYS,
    FORMATIONS,
    GATHER,
    MENU_FORMS,
    MODE_CHARACTERS,
    MODE_HUES,
    MURMURATION,
    OPENING_LAP,
    POSES,
    TAU,
    breathAt,
    breathIntegral,
    buildMoteSeeds,
    buildMurmurationSeeds,
    cameraPoseAt,
    formationOutline,
    gatherPhase,
    gatherSeconds,
    gatherSlot,
    halfHeightAt,
    murmurationAt,
    murmurationLine,
    openingState,
    riseClock,
} from '../../src/ui/intro-world/intro-world-core.js';

describe('the breath', () => {
    it('breathes in for four seconds and out for six, from rest to full and back', () => {
        expect(BREATH_IN).toBe(4);
        expect(BREATH_PERIOD).toBe(10);
        expect(breathAt(0)).toBeCloseTo(0, 6);
        expect(breathAt(4)).toBeCloseTo(1, 6);
        expect(breathAt(10)).toBeCloseTo(0, 6);
        expect(breathAt(2)).toBeCloseTo(0.5, 6);
        expect(breathAt(7)).toBeCloseTo(0.5, 6);
    });

    it('is smooth: no step anywhere in a long run', () => {
        let last = breathAt(0);
        for (let t = 0.01; t < 60; t += 0.01) {
            const b = breathAt(t);
            expect(b).toBeGreaterThanOrEqual(0);
            expect(b).toBeLessThanOrEqual(1);
            expect(Math.abs(b - last)).toBeLessThan(0.01);
            last = b;
        }
    });

    it('integrates exactly (the rise clock is a closed form, so a seek lands where playing would)', () => {
        let sum = 0;
        let prev = breathAt(0);
        const dt = 0.001;
        for (let i = 1; i <= 37000; i++) {
            const t = i * dt;
            const b = breathAt(t);
            sum += ((prev + b) / 2) * dt;
            prev = b;
            if (i % 4111 === 0) expect(breathIntegral(t)).toBeCloseTo(sum, 4);
        }
    });

    it('paces the rise faster on the in-breath, never backward', () => {
        let last = riseClock(0);
        for (let t = 0.05; t < 30; t += 0.05) {
            const r = riseClock(t);
            const pace = (r - last) / 0.05;
            expect(pace).toBeGreaterThan(0.7);
            expect(pace).toBeLessThan(1.3);
            last = r;
        }
        // The top of the in-breath (3–4 s) against the bottom of the out-breath (9–10 s).
        expect(riseClock(4) - riseClock(3)).toBeGreaterThan(riseClock(10) - riseClock(9));
    });
});

describe('the murmuration', () => {
    const seeds = buildMurmurationSeeds(4000);

    it('lays its motes out the same way every time, along it and across it', () => {
        expect(buildMurmurationSeeds(4000)).toEqual(seeds);
        for (let i = 0; i < 4000; i++) {
            expect(seeds[i * 4]).toBeGreaterThanOrEqual(0);
            expect(seeds[i * 4]).toBeLessThanOrEqual(1);
            expect(seeds[i * 4 + 2]).toBeGreaterThanOrEqual(0);
            expect(seeds[i * 4 + 2]).toBeLessThanOrEqual(1.5);
        }
    });

    it('is a closed form of time: the same moment always gives the same flock', () => {
        const a = murmurationAt({ time: 37.5, breath: 0.3 });
        const b = murmurationAt({ time: 37.5, breath: 0.3 });
        expect(a).toEqual(b);
        expect(murmurationAt({ time: 40 }).head).toBeGreaterThan(a.head);
    });

    it('flies round the title, never through it, for minutes on end', () => {
        const hh = halfHeightAt(MURMURATION.z);
        for (const aspect of [16 / 9, 21 / 9, 4 / 3]) {
            const hw = hh * aspect;
            for (let t = 0; t < 300; t += 0.9) {
                const m = murmurationAt({ time: t, breath: breathAt(t), aspect });
                for (let k = 0; k <= 20; k++) {
                    const [x, y] = murmurationLine(m, k / 20);
                    const inside = Math.abs(x) < 0.3 * hw && Math.abs(y) < 0.3 * hh;
                    expect(inside, `aspect ${aspect.toFixed(2)}, t=${t.toFixed(1)}, s=${k / 20}`).toBe(false);
                }
            }
        }
    });

    it('splits on the out-breath, never on the in-breath\'s top', () => {
        expect(murmurationAt({ time: 20, breath: 1 }).split).toBeCloseTo(0, 9);
        const open = Math.max(...Array.from({ length: 40 }, (_, i) => murmurationAt({ time: i, breath: 0 }).split));
        expect(open).toBeGreaterThan(0.6);
    });

    it('calms under reduced motion: no banking, no splitting, a shallow swing', () => {
        const calm = murmurationAt({ time: 33, breath: 0.2, motion: 0 });
        expect(calm.bank[2]).toBe(0);
        expect(calm.split).toBe(0);
        expect(calm.radii[2]).toBeLessThan(MURMURATION.zAmp * 0.5);
    });

    it('gathers into a ring that stands round the title, wider on a tall screen', () => {
        const hh = halfHeightAt(MURMURATION.z);
        const wide = murmurationAt({ time: 25, aspect: 16 / 9 });
        expect(wide.ring[2] - wide.ringTube).toBeGreaterThan(0.3 * hh * (16 / 9));
        expect(wide.ring[3] - wide.ringTube).toBeGreaterThan(0.3 * hh);
        const tall = murmurationAt({ time: 25, aspect: 0.46 });
        expect(tall.ring[2] / (hh * 0.56)).toBeGreaterThan(wide.ring[2] / (hh * (16 / 9)));
    });
});

describe('the opening and the camera', () => {
    it('moves from the frame under the loading screen to rest, never back', () => {
        const keys = ['travel', 'rise', 'unfurl', 'light', 'halo'];
        keys.forEach((k) => expect(openingState(0)[k]).toBeCloseTo(0, 6));
        const states = Array.from({ length: 101 }, (_, i) => openingState(i / 100));
        for (let i = 1; i < states.length; i++) {
            const [before, now] = [states[i - 1], states[i]];
            keys.forEach((k) => expect(now[k]).toBeGreaterThanOrEqual(before[k] - 1e-9));
        }
        keys.forEach((k) => expect(openingState(1)[k]).toBeCloseTo(1, 6));
        expect(openingState(1).waveFade).toBeCloseTo(0, 6);
    });

    it('is one breath out: the first light swells and settles, the flock sweeps a lap to its place', () => {
        const states = Array.from({ length: 101 }, (_, i) => openingState(i / 100));
        // What swells with the first light is gone again when the world has settled.
        for (const k of ['dawn', 'surge']) {
            expect(states[0][k]).toBeCloseTo(0, 6);
            expect(states[100][k]).toBeCloseTo(0, 6);
            expect(Math.max(...states.map((s) => s[k]))).toBeGreaterThan(0.9);
        }
        // The lap only ever runs down, from a whole sweep to none.
        expect(states[0].lap).toBeCloseTo(1, 6);
        expect(states[100].lap).toBeCloseTo(0, 6);
        for (let i = 1; i < states.length; i++) expect(states[i].lap).toBeLessThanOrEqual(states[i - 1].lap + 1e-9);
        // It sweeps more than once round the title, and wide of it while it does.
        expect(OPENING_LAP).toBeGreaterThan(TAU);
        const settled = murmurationAt({ time: 3, lap: 0 });
        const sweeping = murmurationAt({ time: 3, lap: 0.6 });
        expect(sweeping.radii[1]).toBeGreaterThan(settled.radii[1] * 1.1);
        expect(settled.head - sweeping.head).toBeCloseTo(0.6 * OPENING_LAP, 6);
    });

    it('starts low in the light and rests on the title pose', () => {
        const near = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));
        const start = cameraPoseAt({ travel: 0, motion: 0, breath: 0.5 });
        near(start.pos, POSES.open.pos);
        const rest = cameraPoseAt({ travel: 1, motion: 0, breath: 0.5 });
        near(rest.pos, POSES.title.pos);
        expect(rest.fov).toBeCloseTo(POSES.title.fov, 9);
        const menu = cameraPoseAt({
            travel: 1, menu: 1, motion: 0, breath: 0.5,
        });
        near(menu.look, POSES.menu.look);
    });

    it('holds the eye still under reduced motion', () => {
        const a = cameraPoseAt({ time: 3, motion: 0, breath: 0.2 });
        const b = cameraPoseAt({ time: 40, motion: 0, breath: 0.9 });
        expect(a.pos).toEqual(b.pos);
    });
});

describe('the gatherings', () => {
    it('come on the breath: each pours in, closes with a flash, holds, lets go', () => {
        for (const form of FORMATIONS) {
            const whole = gatherSeconds(form);
            expect(gatherPhase(0, form).join).toBeCloseTo(0, 6);
            expect(gatherPhase(form.approach, form).join).toBeCloseTo(1, 6);
            expect(gatherPhase(form.approach + form.hold * 0.5, form).join).toBe(1);
            expect(gatherPhase(whole - 1e-6, form).join).toBeCloseTo(0, 4);
            expect(gatherPhase(1, form).flash).toBe(0);
            const closing = gatherPhase(form.approach * 0.96 + 0.01, form).flash;
            expect(closing).toBeGreaterThan(0.6);
            expect(gatherPhase(form.approach + 2, form).flash).toBeLessThan(closing * 0.1);
            // Each starts on an in-breath, and leaves the flock free flight before the next.
            expect(form.gap % BREATH_PERIOD).toBe(0);
            expect(form.gap - whole).toBeGreaterThan(5);
        }
        expect(GATHER.first % BREATH_PERIOD).toBe(0);
        expect(gatherSlot(GATHER.first - 0.1)).toBeNull();
        expect(gatherSlot(GATHER.first + 1)).toMatchObject({ k: 0, form: FORMATIONS[0] });
        expect(gatherSlot(GATHER.first + gatherSeconds(FORMATIONS[0]) + 1)).toBeNull();
    });

    it('never come round on a clock: a formation of its own each time, at an interval of its own', () => {
        const starts = [];
        let at = GATHER.first;
        FORMATIONS.forEach((form, i) => {
            const slot = gatherSlot(at + 0.5);
            expect(slot).toMatchObject({ k: i, form });
            expect(slot.start).toBeCloseTo(at, 6);
            starts.push(at);
            at += form.gap;
        });
        // Eight formations, each a different shape or a different way in, over four minutes.
        expect(new Set(FORMATIONS.map((form) => form.name)).size).toBe(FORMATIONS.length);
        expect(FORMATIONS.length).toBeGreaterThanOrEqual(8);
        expect(GATHER.cycle).toBeGreaterThanOrEqual(240);
        const key = (f) => [f.turns, f.spiral, f.petals, f.square, f.powY, f.twin, f.arc, f.pivot, f.scatter, f.wind, f.swell].join();
        expect(new Set(FORMATIONS.map(key)).size).toBe(FORMATIONS.length);
        // The gaps are not all alike, and neither are the holds.
        expect(new Set(FORMATIONS.map((form) => form.gap)).size).toBeGreaterThanOrEqual(3);
        expect(new Set(FORMATIONS.map((form) => form.hold)).size).toBeGreaterThanOrEqual(4);
        // Then the round begins again, counted on.
        expect(gatherSlot(GATHER.first + GATHER.cycle + 1)).toMatchObject({ k: FORMATIONS.length, form: FORMATIONS[0] });
    });

    it('stand round the wordmark, never across it, whatever the formation', () => {
        // The wordmark at 1707 x 1067, and the ring the world fits to it (IntroWorld.fitRing).
        const rect = {
            x: 594, y: 434, width: 520, height: 198,
        };
        const [ax, ay] = [rect.width * 0.73 + 30, rect.height * 0.73 + 100];
        const [cx, cy] = [rect.x + rect.width / 2, rect.y + rect.height * 0.56];
        for (const form of FORMATIONS) {
            let nearest = Infinity;
            for (let i = 0; i < 1440; i++) {
                const rank = i / 1440;
                for (const outer of [false, true]) {
                    const [ox, oy] = formationOutline(form, rank * TAU * form.turns, rank, outer);
                    const [px, py] = [cx + ox * ax, cy - oy * ay];
                    const dx = Math.max(rect.x - px, px - (rect.x + rect.width));
                    const dy = Math.max(rect.y - py, py - (rect.y + rect.height));
                    const clear = dx > 0 || dy > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) : Math.max(dx, dy);
                    nearest = Math.min(nearest, clear);
                }
            }
            // Its line keeps well off the letters (its body is some 25 px to either side of it).
            expect(nearest, form.name).toBeGreaterThan(45);
        }
    });

    it('take turns behind the menu: a frame, a comet, a frame of two streams, a beaded frame', () => {
        expect(MENU_FORMS.map((form) => form.name)).toEqual(['frame', 'comet', 'twin', 'beaded']);
        // A comet does not close round the card; the others do.
        expect(MENU_FORMS.filter((form) => form.close).length).toBe(3);
        const comet = murmurationAt({ time: 9, comet: 1 });
        const flock = murmurationAt({ time: 9 });
        expect(comet.span).toBeLessThan(flock.span * 0.5);
        expect(comet.width).toBeLessThan(flock.width * 0.6);
    });
});

describe('the modes\' tempers', () => {
    it('give every mode the page lights a temper of its own', () => {
        expect(Object.keys(MODE_CHARACTERS).sort()).toEqual(Object.keys(MODE_HUES).sort());
        for (const [mode, temper] of Object.entries(MODE_CHARACTERS)) {
            for (const key of CHARACTER_KEYS) expect(Number.isFinite(temper[key]), `${mode}.${key}`).toBe(true);
        }
        const key = (c) => CHARACTER_KEYS.map((k) => c[k]).join();
        expect(new Set(Object.values(MODE_CHARACTERS).map(key)).size).toBe(Object.keys(MODE_CHARACTERS).length);
        expect(MODE_CHARACTERS.single).toBe(CALM_CHARACTER);
    });

    it('show in how the flock flies: two streams, an endless band, a slow breath', () => {
        const at = (mode, extra = {}) => murmurationAt({ time: 14, breath: 1, character: MODE_CHARACTERS[mode], ...extra });
        const calm = at('single');
        // Local Versus flies as two streams even on the in-breath, when the flock is whole.
        expect(calm.split).toBe(0);
        expect(at('local-multiplayer').split).toBeGreaterThan(0.8);
        // Infinity's band all but closes on itself, and never past it.
        expect(at('infinity').span).toBeGreaterThan(calm.span * 1.3);
        expect(at('infinity').span).toBeLessThan(TAU);
        // Serenity swells with the breath far more than the rest.
        const swell = (mode) => at(mode).width / murmurationAt({ time: 14, breath: 0, character: MODE_CHARACTERS[mode] }).width;
        expect(swell('serenity')).toBeGreaterThan(swell('single') + 0.1);
        // Reduced motion flies them all as one calm sheet.
        expect(at('local-multiplayer', { motion: 0 }).split).toBe(0);
    });

    it('pace the flock from clocks of their own, so a change of mode never jumps it', () => {
        const a = murmurationAt({ time: 20, flight: 31.5, stir: 12 });
        const b = murmurationAt({ time: 20, flight: 31.5, stir: 12, character: MODE_CHARACTERS.stillfall });
        // The same clocks: the same place on its path and the same phase of its folds.
        expect(b.head).toBeCloseTo(a.head, 9);
        expect(b.bank[1]).toBeCloseTo(a.bank[1], 9);
        expect(a.head).toBeCloseTo(31.5 * MURMURATION.speed + 0.6, 9);
    });
});

describe('the motes', () => {
    it('are mostly far, a handful near the eye', () => {
        const seeds = buildMoteSeeds(2000);
        let near = 0;
        for (let i = 0; i < 2000; i++) if (seeds[i * 4 + 2] > 4) near += 1;
        expect(near).toBeGreaterThan(5);
        expect(near).toBeLessThan(60);
    });
});
