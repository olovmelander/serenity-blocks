import {
    afterEach, describe, expect, it, vi,
} from 'vitest';

import {
    ARC_MODE,
    ARC_SLOT,
    BURST_MODE,
    LOWER_SUN_SPAN,
    LOWER_SUN_WALK,
    PARHELION_CLOCK_RATES,
    PARHELION_LUMEN_RETURN,
    PARHELION_OPTICS_CAPS,
    PARHELION_OPTICS_IDLE,
    PARHELION_OPTICS_TIERS,
    PARHELION_TIMING,
    ParhelionOpticsState,
    envelopeValue,
    hushIntegral,
    hushWeight,
    lowerSunSteps,
    resolveOpticsTierCaps,
    screenYToPillarV,
} from '../../src/themes/parhelion/sim/parhelion-optics-state.js';
import { CUE, ReactionDirector } from '../../src/themes/parhelion/sim/parhelion-reaction-director.js';
import { REDUCED_FLASH_SCALE } from '../../src/utils/photosensitivity.js';
import {
    DEFAULT_LAYOUT,
    MEASURED_VIEWPORTS,
    PILLAR,
    projectWorld,
    rowToPhi,
    stationPhi,
    writePillarPlaces,
    LOWER_SUN_LIGHT,
    lowSunOf,
} from '../../src/playground/effects/parhelion-composition.js';

/**
 * Parhelion optics state (§7.2–§7.7, §8, §12 optics bullets). Every beat is scheduled as
 * numbers with absolute births, so these tests drive the state with explicit `now` values and
 * read the flat `out` object the shaders consume: nothing here needs three or a GPU.
 */

const FRAME = 1 / 60;
const HALF_PI = Math.PI / 2;

function makeCue(overrides = {}) {
    return {
        kind: CUE.LOCK,
        player: 0,
        primary: true,
        sx: -1,
        sy: -1,
        rowV: 0.8,
        lockU: 0.3,
        lockV: 0.8,
        lines: 0,
        combo: 0,
        cascade: 1,
        depth: 0,
        strength: 1,
        reducedMotion: false,
        lockCount: 1,
        b2b: false,
        echoOf: CUE.NONE,
        ...overrides,
    };
}

function soloLayout(vp = DEFAULT_LAYOUT) {
    return {
        card: vp.card,
        board: vp.board,
        queue: vp.next,
        hud: vp.hud,
        aspect: vp.aspect,
    };
}

function createState(tier = 'High', layout = soloLayout()) {
    const state = new ParhelionOpticsState(tier);
    state.setLayout(layout);
    return state;
}

/** Plain copy of `out` (dirty flags excluded: they record upload timing, not the frame). */
function snapshot(out) {
    const copy = {};
    for (const key of Object.keys(out)) {
        if (key.endsWith('Dirty')) continue;
        const value = out[key];
        if (ArrayBuffer.isView(value)) copy[key] = Array.from(value);
        else if (value && typeof value === 'object') copy[key] = { ...value };
        else copy[key] = value;
    }
    return copy;
}

/** Steps `update()` over [from, to] at a fixed dt, applying scheduled cues at their exact times. */
function play(state, from, to, schedule = [], dt = FRAME) {
    const steps = Math.round((to - from) / dt);
    let next = 0;
    let out = null;
    for (let i = 0; i <= steps; i++) {
        const t = from + i * dt;
        while (next < schedule.length && schedule[next].t <= t + 1e-9) {
            const entry = schedule[next];
            if (entry.count) state.applyCount(entry.count, entry.t);
            else state.applyCue(entry.cue, entry.t);
            next += 1;
        }
        out = state.update(t, i === 0 ? 0 : dt);
    }
    return out;
}

function liveBursts(state, player, now) {
    let count = 0;
    for (let i = 0; i < state.caps.burstSlots; i++) {
        if (state.burstOwner[i] === player && now < state.burstEnd[i]) count += 1;
    }
    return count;
}

function burstBirthsOf(state, player, now) {
    const births = [];
    for (let i = 0; i < state.caps.burstSlots; i++) {
        if (state.burstOwner[i] === player && now < state.burstEnd[i]) births.push(state.burstBirth[i]);
    }
    return births.sort((a, b) => a - b);
}

function smoothstep(e0, e1, x) {
    const u = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
}

describe('Parhelion optics helpers (§7.2)', () => {
    it('evaluates the envelope: silent before a (future) birth, eased attack, hold, exponential tail', () => {
        expect(envelopeValue(0.99, 1, 0.2, 0.3, 0.5, 2)).toBe(0);
        expect(envelopeValue(1, 1, 0.2, 0.3, 0.5, 2)).toBe(0);
        expect(envelopeValue(1.1, 1, 0.2, 0.3, 0.5, 2)).toBeCloseTo(1, 12);
        expect(envelopeValue(1.2, 1, 0.2, 0.3, 0.5, 2)).toBe(2);
        expect(envelopeValue(1.49, 1, 0.2, 0.3, 0.5, 2)).toBe(2);
        expect(envelopeValue(2.0, 1, 0.2, 0.3, 0.5, 2)).toBeCloseTo(2 * Math.exp(-1), 12);
        expect(envelopeValue(5, 1, 0, 0, 0.5, -0.4)).toBeCloseTo(-0.4 * Math.exp(-8), 12);
    });

    it('integrates the Clear Sky hush in closed form (matches a fine Riemann sum, continuous)', () => {
        const h = 1e-5;
        let sum = 0;
        let x = 0;
        for (const probe of [0.05, 0.15, 0.2, 0.35, 0.5, 0.8, 0.95, 1.5]) {
            while (x < probe - h / 2) {
                sum += hushWeight(x + h / 2) * h;
                x += h;
            }
            expect(hushIntegral(probe), `x ${probe}`).toBeCloseTo(sum, 6);
        }
        expect(hushWeight(0.25)).toBe(1);
        expect(hushWeight(PARHELION_TIMING.reveal + PARHELION_TIMING.hushOut + 0.01)).toBe(0);
        expect(hushIntegral(10)).toBeCloseTo(0.075 + 0.2 + 0.3, 12);
    });

    it('inverts the rest-camera projection for pillar knots at every lane', () => {
        const places = writePillarPlaces(16 / 9, new Float32Array(PILLAR.COUNT * 4));
        const scr = { x: 0, y: 0, depth: 0 };
        for (let lane = 0; lane < PILLAR.COUNT; lane++) {
            const x = places[lane * 4];
            const z = places[lane * 4 + 1];
            for (const v of [0, 0.1, 0.35, 0.7, 1]) {
                projectWorld({ x, y: v * PILLAR.HEIGHT, z }, 16 / 9, scr);
                expect(screenYToPillarV(scr.y, z)).toBeCloseTo(v, 5);
            }
        }
    });

    it('resolves tier caps by name or partial override, with §7.7 pools', () => {
        expect(resolveOpticsTierCaps('minimal')).toBe(PARHELION_OPTICS_TIERS.Minimal);
        expect(resolveOpticsTierCaps('nonsense')).toBe(PARHELION_OPTICS_TIERS.High);
        expect(resolveOpticsTierCaps({ name: 'Low', perSlot: 12 })).toMatchObject({
            name: 'Low', burstSlots: 6, perSlot: 12, pillars: 6, crown: false, lowitz: false,
        });
        const pools = Object.values(PARHELION_OPTICS_TIERS).map((t) => `${t.burstSlots}x${t.perSlot}/${t.pillars}`);
        expect(pools).toEqual(['4x16/4', '6x16/6', '8x16/6', '8x24/6', '8x32/6', '10x32/6']);
        const minimal = new ParhelionOpticsState('Minimal');
        expect(minimal.out.burstA.length).toBe(16);
        expect(minimal.out.pillarCount).toBe(4);
        const extreme = new ParhelionOpticsState('Extreme');
        expect(extreme.out.burstD.length).toBe(40);
        expect(extreme.out.arcs.length).toBe(PARHELION_OPTICS_CAPS.arcSlots * 4);
        expect(extreme.out.pillars.length).toBe(24);
    });
});

describe('Parhelion optics determinism (§7.2, §8)', () => {
    const vp = MEASURED_VIEWPORTS[3];
    const schedule = [
        { t: 0.5, cue: makeCue({ kind: CUE.LOCK, lockCount: 1 }) },
        {
            t: 0.9,
            cue: makeCue({
                kind: CUE.STONEFALL, lockCount: 2, lockU: 0.8, strength: 0.8,
            }),
        },
        {
            t: 1.2,
            cue: makeCue({
                kind: CUE.CLEAR, lines: 3, rowV: 0.95, lockU: 0.7,
            }),
        },
        {
            t: 1.6,
            cue: makeCue({
                kind: CUE.QUAD, lines: 4, rowV: 1, b2b: true,
            }),
        },
        {
            t: 1.78,
            cue: makeCue({
                kind: CUE.ECHO, echoOf: CUE.QUAD, lines: 4, rowV: 1, strength: 0.5,
            }),
        },
        {
            t: 2.1,
            cue: makeCue({
                kind: CUE.TWIST, lines: 2, lockU: 0.2, lockV: 0.6,
            }),
        },
        { t: 2.4, count: 12 },
        {
            t: 2.9,
            cue: makeCue({
                kind: CUE.APEX, lines: 2, combo: 10, player: 2, primary: false,
            }),
        },
        { t: 3.3, cue: makeCue({ kind: CUE.PERFECT, lines: 4 }) },
    ];
    const END = 6;

    function history(state) {
        state.setLayout(soloLayout(vp));
        state.setResonance(0.5);
        state.setLevel(4, 0.25);
    }

    it('gives the same out for the same cue history and the same t', () => {
        const a = createState();
        const b = createState();
        history(a);
        history(b);
        let from = 0;
        for (const probe of [1.0, 1.7, 2.5, 3.5, END]) {
            const start = from;
            const pending = schedule.filter((e) => start === 0 || e.t > start + 1e-9);
            const outA = snapshot(play(a, start, probe, pending));
            const outB = snapshot(play(b, start, probe, pending));
            expect(outA).toEqual(outB);
            from = probe;
        }
        expect(a.out.arcCount).toBe(b.out.arcCount);
    });

    it('reaches the same frame by seek(t) as by frame-stepping (captures are frame-exact)', () => {
        const stepped = createState();
        history(stepped);
        const probe = 3.3 + 0.25; // inside the Clear Sky hush: the clock is nearly frozen
        const steps = Math.round(probe / FRAME);
        const target = steps * FRAME;
        const outA = snapshot(play(stepped, 0, target, schedule));

        const seeked = createState();
        history(seeked);
        for (const entry of schedule) {
            if (entry.t > target) break;
            if (entry.count) seeked.applyCount(entry.count, entry.t);
            else seeked.applyCue(entry.cue, entry.t);
        }
        seeked.seek(target);
        const outB = snapshot(seeked.update(target, 0));

        const { clocks: clocksA, ...restA } = outA;
        const { clocks: clocksB, ...restB } = outB;
        expect(restA).toEqual(restB);
        for (const key of Object.keys(clocksA)) {
            expect(clocksB[key], key).toBeCloseTo(clocksA[key], 9);
        }
        expect(clocksA.dustClockRate).toBeCloseTo(PARHELION_CLOCK_RATES.hush, 9);
    });

    it('keeps the out object and every array identical across frames (no per-frame allocation)', () => {
        const state = createState();
        const out = state.update(0, 0);
        const refs = {};
        for (const key of Object.keys(out)) {
            if (out[key] && typeof out[key] === 'object') refs[key] = out[key];
        }
        expect(Object.keys(refs).length).toBeGreaterThanOrEqual(14);
        let t = 0;
        for (let frame = 0; frame < 600; frame++) {
            t += FRAME;
            if (frame % 37 === 0) {
                const kinds = [CUE.LOCK, CUE.CLEAR, CUE.QUAD, CUE.TWIST, CUE.APEX, CUE.PERFECT, CUE.ECHO];
                state.applyCue(makeCue({ kind: kinds[frame % kinds.length], lines: 2, echoOf: CUE.QUAD }), t);
            }
            expect(state.update(t, FRAME)).toBe(out);
        }
        for (const key of Object.keys(refs)) expect(out[key], key).toBe(refs[key]);
    });

    it('flags burst uploads for exactly one frame after a write', () => {
        const state = createState();
        state.update(0, 0);
        expect(state.update(FRAME, FRAME).burstDirty).toBe(false);
        state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 1 }), 0.05);
        expect(state.update(0.05, FRAME).burstDirty).toBe(true);
        expect(state.update(0.07, FRAME).burstDirty).toBe(false);
    });
});

describe('Parhelion QUAD "The Halo Closes" (§7.4)', () => {
    it('keeps the meet channels at rest until +0.85 s, then fires UTA, sun pillar, ring flash and prism', () => {
        const rest = createState();
        const quad = createState();
        const t0 = 10;
        quad.applyCue(makeCue({ kind: CUE.QUAD, lines: 4, rowV: 0.95 }), t0);
        const meet = t0 + PARHELION_TIMING.quadMeet;
        expect(PARHELION_TIMING.quadMeet).toBe(0.85);
        const peak = {
            uta: 0, pillar: 0, flash: 0, prism: 0,
        };
        for (let t = t0; t <= t0 + 2; t += 0.01) {
            const a = rest.update(t, 0.01);
            const b = quad.update(t, 0.01);
            const uta = b.k0[3] - a.k0[3];
            const pillar = b.k1[1] - a.k1[1];
            if (t <= meet) {
                expect(uta, `uta t+${(t - t0).toFixed(2)}`).toBe(0);
                expect(pillar).toBe(0);
                expect(b.ringFlash).toBe(0);
                expect(b.prism).toBe(0);
                expect(b.shake.yawDeg).toBe(0);
                expect(b.bloomKick).toBe(0);
            } else {
                peak.uta = Math.max(peak.uta, uta);
                peak.pillar = Math.max(peak.pillar, pillar);
                peak.flash = Math.max(peak.flash, b.ringFlash);
                peak.prism = Math.max(peak.prism, b.prism);
            }
        }
        expect(peak.uta).toBeGreaterThan(0.9);
        expect(peak.pillar).toBeGreaterThan(0.9);
        expect(peak.flash).toBeGreaterThan(0.9);
        expect(peak.prism).toBeGreaterThan(0.9);
    });

    it('climbs the bead pair from the cleared rows (below the horizon) to the apex at the meet', () => {
        const state = createState();
        const t0 = 4;
        state.applyCue(makeCue({ kind: CUE.QUAD, lines: 4, rowV: 1 }), t0);
        const phi0 = rowToPhi(1, DEFAULT_LAYOUT.board);
        let out = state.update(t0 + 0.02, FRAME);
        expect(out.arcCount).toBeGreaterThanOrEqual(1);
        expect(out.arcs[3]).toBe(ARC_MODE.PAIR);
        expect(out.arcs[0]).toBeCloseTo(phi0, 3);
        expect(out.arcs[0]).toBeLessThan(-0.5);
        out = state.update(t0 + 0.3, FRAME);
        expect(out.arcs[0]).toBeLessThan(0); // still glitter low on the ring
        out = state.update(t0 + PARHELION_TIMING.quadMeet, FRAME);
        expect(out.arcs[0]).toBeCloseTo(HALF_PI, 5);
        expect(out.arcs[1]).toBeCloseTo(1.0, 5);
        // Four pillars stand from the meet, staggered 0/80/160/240 ms, life 1.8 s.
        for (let lane = 0; lane < 4; lane++) {
            expect(out.pillars[lane * 4]).toBeCloseTo(t0 + 0.85 + lane * 0.08, 4);
            expect(out.pillars[lane * 4 + 1]).toBeCloseTo(1, 6);
            expect(out.pillars[lane * 4 + 3]).toBeCloseTo(1.8, 6);
        }
        expect(out.pillars[4 * 4 + 1]).toBe(0);
        // Shake 0.12° for 150 ms from the meet.
        const shaken = state.update(t0 + 0.85 + 0.01, FRAME);
        expect(Math.abs(shaken.shake.yawDeg)).toBeGreaterThan(0);
        expect(Math.abs(shaken.shake.yawDeg)).toBeLessThanOrEqual(0.12);
        expect(state.update(t0 + 0.85 + 0.16, FRAME).shake.yawDeg).toBe(0);
    });

    it('escalates the arc peak through the ladder: Wakes < Rise < Run < Turn < Closes', () => {
        const cues = [
            makeCue({ kind: CUE.CLEAR, lines: 1 }),
            makeCue({ kind: CUE.CLEAR, lines: 2 }),
            makeCue({ kind: CUE.CLEAR, lines: 3 }),
            makeCue({ kind: CUE.TWIST, lines: 1 }),
            makeCue({ kind: CUE.QUAD, lines: 4 }),
        ];
        const peaks = cues.map((cue) => {
            const state = createState();
            state.applyCue(cue, 1);
            let peak = 0;
            for (let t = 1; t < 3; t += 0.01) {
                const out = state.update(t, 0.01);
                for (let i = 0; i < out.arcCount; i++) peak = Math.max(peak, out.arcs[i * 4 + 1]);
            }
            return peak * 3; // ph_arcGlow's ×3 → the §7.5 HDR peaks
        });
        expect(peaks[0]).toBeCloseTo(1.5, 6);
        expect(peaks[1]).toBeCloseTo(1.95, 6);
        expect(peaks[2]).toBeCloseTo(2.4, 6);
        expect(peaks[3]).toBeCloseTo(2.7, 6);
        expect(peaks[4]).toBeCloseTo(3.0, 6);
    });
});

describe('Parhelion Clear Sky (§7.4 PERFECT, §8 clocks)', () => {
    it('eases the dust clock to 0.04 in the hush, then back to 1 over 600 ms from the reveal', () => {
        const state = createState();
        const t0 = 20;
        state.seek(t0);
        state.update(t0, 0);
        state.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), t0);
        const clock = [];
        const rate = [];
        for (let i = 1; i <= 150; i++) {
            const out = state.update(t0 + i * FRAME, FRAME);
            clock[i] = out.clocks.dustClock;
            rate[i] = out.clocks.dustClockRate;
            if (i > 1) expect(clock[i], `frame ${i}`).toBeGreaterThan(clock[i - 1]); // never backwards
        }
        // Frames 12 and 18 are +0.2 s and +0.3 s: inside the hold.
        expect(rate[12]).toBeCloseTo(PARHELION_CLOCK_RATES.hush, 9);
        expect(rate[18]).toBeCloseTo(0.04, 9);
        expect(clock[18] - clock[12]).toBeCloseTo(0.04 * 0.1, 9);
        expect(rate[39]).toBeGreaterThan(0.1); // +0.65 s: easing back
        expect(rate[39]).toBeLessThan(0.95);
        expect(rate[60]).toBe(1); // +1.0 s: back to 1
        expect(clock[150] - clock[90]).toBeCloseTo(1, 9);
        // The freeze never jumps: the clock lags wall time by exactly the integrated dip.
        expect(clock[150]).toBeCloseTo(t0 + 150 * FRAME - 0.96 * hushIntegral(10), 9);
    });

    it('never runs the dust clock backwards across a clamped hitch inside the hush', () => {
        const state = createState();
        state.update(5, 0);
        state.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), 5);
        const before = state.update(5.1, FRAME).clocks.dustClock;
        const after = state.update(5.6, 0.5).clocks.dustClock; // dt is clamped to 0.1
        expect(after).toBeGreaterThanOrEqual(before);
    });

    it('dims the display and silences the reveal until +0.35 s', () => {
        const rest = createState();
        const state = createState();
        const t0 = 3;
        state.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), t0);
        for (let t = t0; t < t0 + PARHELION_TIMING.reveal - 1e-6; t += 0.01) {
            const a = rest.update(t, 0.01);
            const b = state.update(t, 0.01);
            for (let i = 0; i < 3; i++) expect(b.k0[i] - a.k0[i]).toBe(0);
            expect(b.k1[1] - a.k1[1]).toBe(0);
            expect(b.shower).toBe(0);
        }
        rest.update(t0 + 0.25, 0.01);
        expect(state.update(t0 + 0.25, 0.01).displayDim).toBeCloseTo(0.55, 6);
        const reveal = state.update(t0 + 0.6, 0.01);
        expect(reveal.displayDim).toBeGreaterThan(0.95);
        expect(reveal.k0[1]).toBeGreaterThan(1.8);
        expect(reveal.crossArm).toBeGreaterThan(0.7);
        expect(reveal.shower).toBeGreaterThan(0.3);
        expect(reveal.rim).toBeGreaterThan(1.5);
        expect(reveal.rim).toBeLessThanOrEqual(1.9);
    });

    it('returns the arcs in rarity order: Lowitz first … the ring and the hounds last', () => {
        const rest = createState();
        const state = createState();
        const t0 = 7;
        state.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), t0);
        const channels = {
            lowitz: (o) => o.k1[2],
            crown: (o) => o.k1[0],
            uta: (o) => o.k0[3],
            parhelic: (o) => o.k0[2],
            crossArm: (o) => o.crossArm,
            sunPillar: (o) => o.k1[1],
            ring: (o) => o.k0[0],
            dogs: (o) => o.k0[1],
        };
        const peak = {};
        const halfGone = {};
        const samples = [];
        for (let t = t0; t <= t0 + 8; t += 0.01) {
            const a = snapshot(rest.update(t, 0.01));
            const b = snapshot(state.update(t, 0.01));
            samples.push({ t: t - t0, a, b });
        }
        for (const [name, read] of Object.entries(channels)) {
            peak[name] = 0;
            for (const { a, b } of samples) peak[name] = Math.max(peak[name], read(b) - read(a));
            halfGone[name] = 0;
            for (const { t, a, b } of samples) {
                if (read(b) - read(a) >= 0.5 * peak[name]) halfGone[name] = t;
            }
            expect(peak[name], name).toBeGreaterThan(0.5);
        }
        const order = ['lowitz', 'crown', 'uta', 'parhelic', 'ring'];
        for (let i = 1; i < order.length; i++) {
            expect(halfGone[order[i]], `${order[i - 1]} before ${order[i]}`).toBeGreaterThan(halfGone[order[i - 1]]);
        }
        for (const name of ['lowitz', 'crown', 'uta', 'parhelic', 'crossArm', 'sunPillar']) {
            expect(halfGone.ring, `ring after ${name}`).toBeGreaterThan(halfGone[name]);
            expect(halfGone.dogs, `dogs after ${name}`).toBeGreaterThan(halfGone[name]);
        }
        // Each stage holds until its scheduled start (§7.4 Lumen return times).
        const lumen = PARHELION_LUMEN_RETURN;
        expect(halfGone.lowitz).toBeCloseTo(lumen.lowitz.start + lumen.lowitz.tau * Math.LN2, 1);
        expect(halfGone.ring).toBeCloseTo(lumen.ring.start + lumen.ring.tau * Math.LN2, 1);
        // Pillars 0–3 are gone by +2.6 s; the ring is mostly settled by +4.2 s and gone by +6 s.
        const out = state.update(t0 + 8, 0.01);
        for (let lane = 0; lane < 4; lane++) {
            expect(out.pillars[lane * 4] + out.pillars[lane * 4 + 3]).toBeCloseTo(t0 + lumen.pillarsEnd, 4);
        }
        const ringAt = (x) => {
            const s = samples.find((entry) => entry.t >= x);
            return s.b.k0[0] - s.a.k0[0];
        };
        expect(ringAt(4.2)).toBeLessThan(0.3 * peak.ring);
        expect(ringAt(6)).toBeLessThan(0.1 * peak.ring);
    });
});

describe('Parhelion pools and per-player caps (§7.7)', () => {
    it('keeps at most 3 live burst slots per player and replaces that player\'s oldest', () => {
        const state = createState('High');
        const t0 = 5;
        state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 1, player: 1 }), t0 - 0.05);
        for (let i = 0; i < 4; i++) {
            state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 2, player: 0 }), t0 + i * 0.1);
            expect(liveBursts(state, 0, t0 + i * 0.1)).toBeLessThanOrEqual(3);
        }
        const now = t0 + 0.3;
        expect(liveBursts(state, 0, now)).toBe(3);
        expect(burstBirthsOf(state, 0, now)[0]).toBeCloseTo(t0 + 0.2, 9);
        // The other player's slots were never taken.
        expect(liveBursts(state, 1, now)).toBe(2);
    });

    it('stays bounded under a four-player storm, replacing the globally oldest when full', () => {
        const state = createState('Minimal', {
            boards: [null, {
                x0: 0.05, y0: 0.1, x1: 0.2, y1: 0.9,
            }, {
                x0: 0.3, y0: 0.1, x1: 0.45, y1: 0.9,
            },
            {
                x0: 0.55, y0: 0.1, x1: 0.7, y1: 0.9,
            }, {
                x0: 0.8, y0: 0.1, x1: 0.95, y1: 0.9,
            }],
            aspect: 16 / 9,
        });
        let t = 0;
        for (let i = 0; i < 200; i++) {
            t += 0.013;
            const player = 1 + (i % 4);
            state.applyCue(makeCue({
                kind: CUE.QUAD, lines: 4, player, primary: player === 1,
            }), t);
            let total = 0;
            for (let p = 1; p <= 4; p++) {
                const live = liveBursts(state, p, t);
                expect(live).toBeLessThanOrEqual(3);
                total += live;
            }
            expect(total).toBeLessThanOrEqual(state.caps.burstSlots);
        }
        expect(state.out.burstA.length).toBe(16);
    });

    it('caps bead/orbit arcs at 2 per player in slots 0–3 and keeps the other player\'s bead', () => {
        const state = createState();
        state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 1, player: 1 }), 1.0);
        for (let i = 0; i < 4; i++) state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 1, player: 0 }), 1.1 + i * 0.05);
        const t = 1.3;
        let own = 0;
        let other = 0;
        for (let i = 0; i < PARHELION_OPTICS_CAPS.beadSlots; i++) {
            if (t < state.arcEnd[i] && state.arcAmp[i] !== 0) {
                if (state.arcPlayer[i] === 0) own += 1;
                if (state.arcPlayer[i] === 1) other += 1;
            }
        }
        expect(own).toBe(2);
        expect(other).toBe(1);
        const out = state.update(t, FRAME);
        expect(out.arcCount).toBeLessThanOrEqual(PARHELION_OPTICS_CAPS.beadSlots);
    });

    it('lights stations clockwise in the ping-pong slots, and Full Circle sweeps the ring once', () => {
        const state = createState();
        state.applyCue(makeCue({ kind: CUE.LOCK, lockCount: 1 }), 1);
        let out = state.update(1.1, FRAME);
        expect(out.arcs[ARC_SLOT.STATION_A * 4]).toBeCloseTo(stationPhi(0), 6);
        expect(out.arcs[ARC_SLOT.STATION_A * 4 + 1]).toBeCloseTo(0.45, 6);
        state.applyCue(makeCue({ kind: CUE.LOCK, lockCount: 2 }), 1.12);
        out = state.update(1.2, FRAME);
        expect(out.arcs[ARC_SLOT.STATION_B * 4]).toBeCloseTo(stationPhi(1), 6);
        expect(out.arcs[ARC_SLOT.STATION_B * 4 + 3]).toBe(ARC_MODE.WHITE);

        state.applyCount(12, 2);
        const wave = ARC_SLOT.WAVE * 4;
        out = state.update(2.01, FRAME);
        expect(out.arcs[wave]).toBeCloseTo(HALF_PI, 3);
        out = state.update(2.7, FRAME);
        expect(out.arcs[wave]).toBeCloseTo(HALF_PI - Math.PI, 6); // half way round (π/2 → π/2 − 2π)
        expect(out.ringFlash).toBeGreaterThan(0);
        expect(out.arcCount).toBe(ARC_SLOT.WAVE + 1);
    });

    it('sends the B2B echo to arc slot 7 and the spare pillars 4/5 at half strength', () => {
        const state = createState();
        state.applyCue(makeCue({
            kind: CUE.ECHO, echoOf: CUE.QUAD, lines: 4, strength: 0.5,
        }), 2);
        const out = state.update(2 + 0.4, FRAME);
        expect(out.arcCount).toBe(ARC_SLOT.ECHO + 1);
        expect(out.arcs[ARC_SLOT.ECHO * 4 + 1]).toBeCloseTo(0.5, 6);
        expect(out.pillars[4 * 4 + 1]).toBeCloseTo(0.5, 6);
        expect(out.pillars[5 * 4 + 1]).toBeCloseTo(0.5, 6);
        expect(out.pillars[1]).toBe(0);
        let motes = 0;
        for (let i = 0; i < state.caps.burstSlots; i++) motes += out.burstB[i * 4];
        expect(motes).toBeLessThanOrEqual(8);

        const minimal = createState('Minimal');
        minimal.applyCue(makeCue({
            kind: CUE.ECHO, echoOf: CUE.QUAD, lines: 4, strength: 0.5,
        }), 2);
        expect(Array.from(minimal.update(2.4, FRAME).pillars.subarray(16))).toEqual([-1e4, 0, 1.05, 1, -1e4, 0, 1.05, 1]
            .map(Math.fround));
    });
});

describe('Parhelion ice figures', () => {
    afterEach(() => vi.unstubAllGlobals());

    function show(kind, lines, age, lockU = 0.3) {
        const state = createState();
        state.applyCue(makeCue({ kind, lines, lockU }), 1);
        return state.update(1 + age, FRAME);
    }

    it.each([
        [1, 0.3, 0], [1, 0.7, 1], [2, 0.3, 2], [3, 0.7, 3],
    ])('selects a single figure for %i rows at %f', (lines, lockU, index) => {
        const { figures } = show(CUE.CLEAR, lines, 0.22, lockU);
        expect(Array.from(figures, (x) => x > 0)).toEqual([0, 1, 2, 3].map((i) => i === index));
    });

    it.each([
        [CUE.QUAD, 4, PARHELION_TIMING.quadMeet + 0.2, 0],
        [CUE.APEX, 1, 0.5, 1],
        [CUE.PERFECT, 4, PARHELION_TIMING.reveal + 0.25, 2],
        [CUE.TWIST, 2, 0.5, 3],
    ])('caps the light for crest %i under Reduce flashing', (kind, lines, age, index) => {
        vi.stubGlobal('window', { settings: { reduceFlashing: false } });
        const full = show(kind, lines, age);
        expect(full.crests[index]).toBeGreaterThan(0.1);
        window.settings.reduceFlashing = true;
        const reduced = show(kind, lines, age);
        expect(reduced.crests[index]).toBeCloseTo(full.crests[index] * REDUCED_FLASH_SCALE, 5);
    });

    it('lights the inlay on the landing side and reserves the ice spray for hard drops', () => {
        const lock = show(CUE.LOCK, 0, 0.13);
        expect(lock.dial[1]).toBeGreaterThan(0);
        expect(lock.dial[2]).toBe(0);
        expect(lock.chime.every((v) => v === 0)).toBe(true);
        const drop = show(CUE.STONEFALL, 0, 0.13, 0.7);
        expect(drop.chime[2]).toBe(0);
        expect(drop.chime[3]).toBeGreaterThan(0);
        expect(drop.groundCount).toBe(1);
    });

    it('keeps combo, count and clear independent and clears the same arrays on reset', () => {
        const state = createState();
        state.setResonance(0.6);
        state.applyCount(12, 1);
        state.applyCue(makeCue({ kind: CUE.CLEAR, lines: 2 }), 1.1);
        const { chime, figures, crests } = state.update(1.35, FRAME);
        expect(chime[0]).toBeCloseTo(0.6);
        expect(chime[1]).toBeGreaterThan(0);
        expect(figures[2]).toBeGreaterThan(0);
        state.configure({ intensity: 0 });
        const out = state.update(1.4, FRAME);
        expect(out.chime).toBe(chime);
        expect(out.figures).toBe(figures);
        expect(out.crests).toBe(crests);
        expect([...chime, ...figures, ...crests].every((v) => v === 0)).toBe(true);
    });

    it('drifts in the opening hold and reaches the same colour after a seek', () => {
        const state = createState();
        const values = [];
        for (let frame = 0; frame <= 900; frame++) {
            const t = frame / 30;
            const { tide } = state.update(t, frame === 0 ? 0 : 1 / 30).clocks;
            values.push(tide);
        }
        expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.32);
        const direct = createState();
        direct.seek(30);
        expect(direct.update(30, 0).clocks.tide).toBeCloseTo(values.at(-1), 6);
    });
});

describe('Parhelion reduced motion (§7.6)', () => {
    it('turns the QUAD into static brightens: no shake, fewer and shorter motes, no bead climb', () => {
        const normal = createState();
        const rm = createState();
        rm.configure({ reducedMotion: true, intensity: 1 });
        const t0 = 1;
        normal.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), t0);
        rm.applyCue(makeCue({
            kind: CUE.QUAD, lines: 4, reducedMotion: true, strength: 0.45,
        }), t0);

        const motes = (state) => {
            const counts = [];
            for (let i = 0; i < state.caps.burstSlots; i++) {
                if (state.burstOwner[i] >= 0) counts.push([state.out.burstB[i * 4], state.out.burstB[i * 4 + 1]]);
            }
            return counts;
        };
        expect(motes(normal).map(([n]) => n)).toEqual([20, 20]);
        expect(motes(rm).map(([n]) => n)).toEqual([7, 7]); // ×0.35
        expect(motes(normal)[0][1]).toBeCloseTo(0.9, 6);
        expect(motes(rm)[0][1]).toBeCloseTo(0.9 * 0.6, 6); // life ×0.6

        let normalShake = 0;
        let rmShakeMax = 0;
        let rmPeak = 0;
        let rmBright = 0;
        for (let t = t0; t < t0 + 2; t += 0.005) {
            const a = normal.update(t, 0.005);
            const b = rm.update(t, 0.005);
            normalShake = Math.max(normalShake, Math.abs(a.shake.yawDeg));
            rmShakeMax = Math.max(rmShakeMax, Math.abs(b.shake.yawDeg), Math.abs(b.shake.pitchDeg));
            if (b.arcs[1] > 1e-4) expect(b.arcs[0]).toBeCloseTo(HALF_PI, 6); // static at the target angle
            rmPeak = Math.max(rmPeak, b.arcs[1]);
            if (b.arcs[1] > 0.1 * 0.45) rmBright += 0.005;
        }
        expect(normalShake).toBeGreaterThan(0);
        expect(rmShakeMax).toBe(0);
        expect(rmPeak).toBeCloseTo(0.45, 6);
        expect(rmBright).toBeGreaterThan(0.6); // the ≈600 ms static brighten
        expect(rmBright).toBeLessThan(0.9);
        for (let lane = 0; lane < 4; lane++) {
            expect(rm.out.pillars[lane * 4 + 2]).toBeCloseTo(1.05, 6); // pillars without the bead climb
            expect(normal.out.pillars[lane * 4 + 2]).toBeLessThan(1);
        }
        const out = rm.update(t0 + 3, FRAME);
        expect(out.breathScale).toBe(0.3);
        expect(out.clocks.dustClockRate).toBe(PARHELION_CLOCK_RATES.dustReducedMotion);
    });

    it('lights stations at 0.12 with no motes, skips the Clear Sky freeze, and flattens the twist orbit', () => {
        const state = createState();
        state.configure({ reducedMotion: true });
        state.applyCue(makeCue({
            kind: CUE.LOCK, lockCount: 5, reducedMotion: true, strength: 0.45,
        }), 1);
        let out = state.update(1.1, FRAME);
        expect(out.arcs[ARC_SLOT.STATION_A * 4 + 1]).toBeCloseTo(0.12, 6);
        expect(Array.from(state.burstOwner).every((p) => p === -1)).toBe(true);

        state.applyCue(makeCue({
            kind: CUE.PERFECT, lines: 4, reducedMotion: true, strength: 0.45,
        }), 2);
        for (let t = 2; t < 3.5; t += 0.01) {
            out = state.update(t, 0.01);
            expect(out.displayDim).toBe(1);
            expect(out.clocks.dustClockRate).toBe(0.5);
            expect(out.shake.yawDeg).toBe(0);
        }

        state.applyCue(makeCue({
            kind: CUE.TWIST, lines: 2, reducedMotion: true, strength: 0.45,
        }), 4);
        out = state.update(4.2, FRAME);
        const wave = ARC_SLOT.WAVE * 4;
        expect(out.arcs[wave + 2]).toBe(6); // whole-ring width
        expect(out.arcs[wave]).toBeCloseTo(HALF_PI, 6);
        expect(out.spoke[1]).toBe(0);
        expect(state.update(5.0, FRAME).arcs[wave + 1]).toBeLessThan(0.01);
    });
});

describe('Parhelion resonance, level and ambient life (§7.4, §8)', () => {
    it('warms, crowns and lines the display as the resonance climbs', () => {
        const state = createState();
        const idle = PARHELION_OPTICS_IDLE;
        let out = state.update(0, 0);
        expect(out.k1[0]).toBe(0);
        expect(out.dogTint).toBe(0);
        // The tiers spread over the chain: a little at combo 2, full by combo 9.
        state.setResonance(0.2);
        out = state.update(0, 0);
        expect(out.dogTint).toBeGreaterThan(0);
        expect(out.dogTint).toBeLessThan(0.5);
        expect(out.k1[0]).toBe(0);
        state.setResonance(0.9);
        out = state.update(0, 0);
        expect(out.dogTint).toBe(1);
        expect(out.k1[0]).toBeCloseTo(0.9, 6);
        expect(out.k0[2]).toBeCloseTo(idle.k0[2] + 0.78, 6);
        expect(out.k1[2]).toBeCloseTo(0.7, 6);
        expect(out.density).toBeCloseTo(idle.density + 0.15, 6);
        expect(out.crossArm).toBe(0);
        // Past ten the Sun Cross stands on top for as long as the chain lives.
        state.setResonance(1);
        out = state.update(0, 0);
        expect(out.crossArm).toBeCloseTo(1.2 * 0.55, 6);
        expect(out.k1[0]).toBeCloseTo(0.9 + 0.55, 6);
        expect(out.k0[2]).toBeCloseTo(idle.k0[2] + 0.78 + 0.98 * 0.55, 6);
        const low = createState('Low');
        low.setResonance(1);
        const lowOut = low.update(0, 0);
        expect(lowOut.k1[0]).toBe(0); // no crown at Low …
        expect(lowOut.k1[2]).toBe(0); // … and no Lowitz
        expect(lowOut.prism).toBe(0);
    });

    it('eases the Lower Sun warmth over 3 s, folds it back past the lowest sun, and eases back on resetSession', () => {
        const state = createState();
        const warmthAt = (t) => state.update(t, FRAME).warmth / (1 + 0.08 * Math.sin((2 * Math.PI * t) / 90));
        expect(warmthAt(0)).toBeCloseTo(0.1, 9);
        state.setLevel(5, 10);
        expect(warmthAt(11.5)).toBeCloseTo(0.1 + 0.22 * smoothstep(0, 3, 1.5), 9);
        expect(warmthAt(13)).toBeCloseTo(0.1 + 4 * 0.055, 9);
        // A leg of the walk runs from level 1's warmth to the late golden sun's, a level a step ...
        expect(LOWER_SUN_SPAN).toBeCloseTo((LOWER_SUN_LIGHT.far - 0.1) / 0.055, 9);
        state.setLevel(30, 13);
        // ... and a level past its far end walks on back up instead of pinning there.
        const far = 0.1 + 0.055 * lowerSunSteps(29);
        expect(far).toBeLessThan(LOWER_SUN_LIGHT.far - 0.05);
        expect(warmthAt(20)).toBeCloseTo(far, 9);
        state.resetSession();
        expect(warmthAt(20)).toBeCloseTo(far, 9);
        // Back to rest by the nearest way: never through the lowest sun on the way.
        let peak = 0;
        for (let t = 20; t <= 23; t += 0.25) peak = Math.max(peak, warmthAt(t));
        expect(peak).toBeCloseTo(far, 9);
        expect(warmthAt(23)).toBeCloseTo(0.1, 9);
    });

    it('walks the Lower Sun there and back by the clock alone: the high sun, half lowered, the lowest sun', () => {
        const state = createState();
        const { seconds, hold, stops } = LOWER_SUN_WALK;
        const at = (t) => {
            const out = state.update(t, 0);
            return {
                warmth: out.warmth / (1 + 0.08 * Math.sin((2 * Math.PI * t) / 90)),
                halo: out.k0[0],
                density: out.density,
            };
        };
        // Mood 0 is the opening look (level 1) through the first rest.
        const opening = at(0);
        expect(opening.warmth).toBeCloseTo(PARHELION_OPTICS_IDLE.warmth, 9);
        expect(at(seconds * hold * 0.9).warmth).toBeCloseTo(PARHELION_OPTICS_IDLE.warmth, 9);
        for (let k = 0; k <= 2 * stops; k++) {
            const steps = (LOWER_SUN_SPAN * Math.min(k, 2 * stops - k)) / stops;
            expect(at(k * seconds).warmth, `stop ${k}`).toBeCloseTo(PARHELION_OPTICS_IDLE.warmth + 0.055 * steps, 9);
        }
        // The late golden sun with no level-up: past today's level-10 warmth, the low-sun grade
        // full, the halo brighter, the hounds warmer, the dust thicker.
        const lowest = at(stops * seconds);
        expect(lowest.warmth).toBeCloseTo(LOWER_SUN_LIGHT.far, 9);
        expect(lowSunOf(lowest.warmth)).toBeCloseTo(1, 9);
        expect(lowSunOf(opening.warmth * 1.08)).toBe(0); // level 1 keeps its light through the breath
        expect(lowest.halo).toBeGreaterThan(opening.halo);
        expect(state.update(stops * seconds, 0).dogTint).toBeGreaterThan(0.5);
        expect(lowest.density).toBeGreaterThan(opening.density);
        expect(at(seconds).halo).toBeGreaterThan(opening.halo);
        // It melts between stops, never jumps.
        let last = at(0).warmth;
        for (let t = 0.25; t <= 2 * stops * seconds; t += 0.25) {
            const w = at(t).warmth;
            expect(Math.abs(w - last)).toBeLessThan(0.005);
            last = w;
        }
        // A seek lands on the same light as frame-stepping.
        const stepped = createState();
        for (let t = 0; t < 150; t += 0.5) stepped.update(t, 0.5);
        const outStepped = stepped.update(150, 0.5).warmth;
        state.seek(150);
        expect(state.update(150, 0).warmth).toBeCloseTo(outStepped, 9);
    });

    it('steps the Lower Sun a level along the walk on top of the clock, and still lifts the surge', () => {
        const state = createState();
        const { seconds } = LOWER_SUN_WALK;
        const t1 = seconds; // resting half lowered
        const warmthAt = (t) => state.update(t, FRAME).warmth / (1 + 0.08 * Math.sin((2 * Math.PI * t) / 90));
        const half = warmthAt(t1);
        expect(half).toBeCloseTo(0.1 + (0.055 * LOWER_SUN_SPAN) / 2, 9);
        state.setLevel(3, t1);
        expect(warmthAt(t1 + 3)).toBeCloseTo(half + 2 * 0.055, 9);
        state.sampleHeat(t1 + 3);
        expect(state.heat.level).toBeGreaterThan(0); // the level-up's warmth of play
        // Reactions off: the light still steps, the surge stays cold.
        const quiet = createState();
        quiet.configure({ intensity: 0 });
        quiet.setLevel(2, 1);
        quiet.sampleHeat(4);
        expect(quiet.heat.level).toBe(0);
        expect(quiet.update(4, FRAME).warmth / (1 + 0.08 * Math.sin((2 * Math.PI * 4) / 90)))
            .toBeCloseTo(0.1 + 0.055, 9);
    });

    it('breathes on a 10 s period, ±15%, and clocks run at their §7.2 rates', () => {
        const state = createState();
        expect(state.update(2.5, 0).breath).toBeCloseTo(1.15, 9);
        expect(state.update(7.5, 0).breath).toBeCloseTo(0.85, 9);
        // §7.2's are the RESTING rates: the clear air's (2026-11: every other air turns the
        // clocks at its own rate, and a seek lands on that integral; parhelion-living.test.js).
        state.configure({ air: 0 });
        state.seek(100);
        const out = state.update(100, 0);
        expect(out.clocks.dustClock).toBeCloseTo(100, 9);
        // Noise units/s (B2b screenshot tuning): veil 0.025, spindrift 0.18 (≈ 6 m/s).
        expect(out.clocks.veilPhase).toBeCloseTo(2.5, 9);
        expect(out.clocks.driftPhase).toBeCloseTo(18, 9);
    });

    it('clears every reaction at intensity 0 while the clocks and warmth carry on', () => {
        const state = createState();
        state.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), 1);
        state.configure({ intensity: 0 });
        state.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), 1.1);
        const out = state.update(1.9, FRAME);
        expect(out.arcCount).toBe(0);
        expect(out.ringFlash).toBe(0);
        expect(out.k0[3]).toBeCloseTo(PARHELION_OPTICS_IDLE.k0[3], 6);
        expect(Array.from(state.burstOwner).every((p) => p === -1)).toBe(true);
        expect(out.clocks.dustClock).toBeGreaterThan(0);
    });
});

describe('Parhelion keeps the board sanctuary (§7.3: nothing reactive spawns inside a live board)', () => {
    const scr = { x: 0, y: 0, depth: 0 };
    const origin = { x: 0, y: 0, z: 0 };

    function inside(rect, p) {
        return p.x > rect.x0 && p.x < rect.x1 && p.y > rect.y0 && p.y < rect.y1;
    }

    /** Projects every burst slot written since `serial` back to the screen and checks it. */
    function checkOrigins(state, aspect, rects, stats, label) {
        const { burstA, burstB } = state.out;
        for (let i = 0; i < state.caps.burstSlots; i++) {
            if (state.burstOwner[i] < 0 || burstB[i * 4] <= 0) continue;
            origin.x = burstA[i * 4];
            origin.y = burstA[i * 4 + 1];
            origin.z = burstA[i * 4 + 2];
            projectWorld(origin, aspect, scr);
            expect(scr.depth).toBeGreaterThan(50);
            for (const rect of rects) expect(inside(rect, scr), `${label} slot ${i} (${scr.x}, ${scr.y})`).toBe(false);
            expect(scr.x).toBeGreaterThan(0);
            expect(scr.x).toBeLessThan(1);
            stats.checked += 1;
        }
    }

    function allCues() {
        const cues = [];
        for (const lockU of [0, 0.49, 0.5, 1]) {
            for (const rowV of [0, 0.5, 1]) {
                const at = { lockU, rowV, lockV: rowV };
                cues.push(makeCue({ ...at, kind: CUE.LOCK, lockCount: 1 + cues.length }));
                cues.push(makeCue({
                    ...at, kind: CUE.LOCK, player: 3, primary: false,
                }));
                cues.push(makeCue({ ...at, kind: CUE.STONEFALL, lockCount: 1 + cues.length }));
                cues.push(makeCue({ ...at, kind: CUE.CLEAR, lines: 1 }));
                cues.push(makeCue({
                    ...at, kind: CUE.CLEAR, lines: 3, depth: 2,
                }));
                cues.push(makeCue({ ...at, kind: CUE.QUAD, lines: 4 }));
                cues.push(makeCue({ ...at, kind: CUE.TWIST, lines: 2 }));
                cues.push(makeCue({
                    ...at, kind: CUE.APEX, lines: 1, combo: 10,
                }));
                cues.push(makeCue({ ...at, kind: CUE.PERFECT, lines: 4 }));
                cues.push(makeCue({
                    ...at, kind: CUE.ECHO, echoOf: CUE.TWIST, strength: 0.5,
                }));
            }
        }
        // Serenity-style clicks that land on the card, on its corner, and on the ring.
        cues.push(makeCue({
            kind: CUE.CLEAR, lines: 2, sx: 0.5, sy: 0.5,
        }));
        cues.push(makeCue({
            kind: CUE.QUAD, lines: 4, sx: 0.45, sy: 0.3,
        }));
        cues.push(makeCue({
            kind: CUE.CLEAR, lines: 1, sx: 0.232, sy: 0.5,
        }));
        return cues;
    }

    it('places every burst origin outside the card and the board at all six measured viewports', () => {
        const stats = { checked: 0 };
        for (const vp of MEASURED_VIEWPORTS) {
            const state = createState('Extreme', soloLayout(vp));
            let t = 1;
            for (const cue of allCues()) {
                state.applyCue(cue, t);
                checkOrigins(state, vp.aspect, [vp.card, vp.board], stats, `${vp.width}x${vp.height}`);
                t += 0.05;
            }
        }
        expect(stats.checked).toBeGreaterThan(2000);
    });

    it('places every burst origin outside all four boards of a local-MP layout', () => {
        const boards = [null,
            {
                x0: 0.04, y0: 0.12, x1: 0.22, y1: 0.9,
            },
            {
                x0: 0.28, y0: 0.12, x1: 0.46, y1: 0.9,
            },
            {
                x0: 0.54, y0: 0.12, x1: 0.72, y1: 0.9,
            },
            {
                x0: 0.78, y0: 0.12, x1: 0.96, y1: 0.9,
            }];
        const aspect = 16 / 9;
        const state = createState('High', { boards, aspect, mode: 'local-multiplayer' });
        const rects = boards.slice(1);
        const stats = { checked: 0 };
        let t = 1;
        for (const cue of allCues()) {
            for (let player = 1; player <= 4; player++) {
                state.applyCue({ ...cue, player, primary: player === 1 }, t);
                checkOrigins(state, aspect, rects, stats, `p${player}`);
                t += 0.02;
            }
        }
        expect(stats.checked).toBeGreaterThan(1000);
    });

    it('honours a Serenity click where no board rect exists, and blinks the ring when the click is on it', () => {
        const state = createState('High', { mode: 'serenity', aspect: 16 / 9 });
        expect(state.exclusionCount).toBe(0);
        state.applyCue(makeCue({
            kind: CUE.CLEAR, lines: 1, sx: 0.5, sy: 0.6,
        }), 1);
        const slot = Array.from(state.burstOwner).findIndex((p) => p === 0);
        const { burstA, burstB, burstD } = state.out;
        projectWorld({ x: burstA[slot * 4], y: burstA[slot * 4 + 1], z: burstA[slot * 4 + 2] }, 16 / 9, scr);
        expect(scr.x).toBeCloseTo(0.5, 5);
        expect(scr.y).toBeCloseTo(0.6, 5);
        expect(burstB[slot * 4]).toBe(10); // 6 + 4·lines
        expect(burstD[slot * 4]).toBe(BURST_MODE.RADIAL);
        expect(state.update(1.05, FRAME).arcCount).toBe(0); // not on the ring: no blink

        state.applyCue(makeCue({
            kind: CUE.CLEAR, lines: 2, sx: 0.232, sy: 0.5,
        }), 2);
        const out = state.update(2.1, FRAME);
        expect(out.arcCount).toBe(ARC_SLOT.STATION_A + 1);
        expect(Math.abs(out.arcs[ARC_SLOT.STATION_A * 4])).toBeGreaterThan(Math.PI - 0.1);
        expect(out.arcs[ARC_SLOT.STATION_A * 4 + 1]).toBeCloseTo(0.5, 6);
    });
});

describe('Parhelion builds with play (src/themes/shared/gameplay-surge.js)', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /** Director + optics on one clock, the heat sampled every frame as the runtime does. */
    function rig() {
        const state = createState('High', { mode: 'serenity', aspect: 16 / 9 });
        let now = 0;
        const director = new ReactionDirector({
            sink: {
                cue: (c) => state.applyCue(c, now),
                count: (n) => state.applyCount(n, now),
                resonance: (r) => state.setResonance(r),
                levelUp: (n) => state.setLevel(n, now),
            },
        });
        const piece = {
            shapeKey: 'I', x: 3, y: 23, shape: [[1, 1, 1, 1]],
        };
        const step = (dt = FRAME) => {
            now += dt;
            director.update(dt);
            state.sampleHeat(now);
            return state.update(now, dt);
        };
        const rest = (seconds) => {
            let out = null;
            for (let i = 0; i < Math.round(seconds / FRAME); i++) out = step();
            return out;
        };
        const clear = (lines = 1) => {
            director.onHardDrop({ piece, distance: 14 });
            director.onPieceLock({ piece });
            director.onLineClear({ lineCount: lines, clearedRows: [23] });
            return step();
        };
        return {
            state, director, step, rest, clear,
        };
    }

    it('reads a long chain hotter than its first clear, the full display in a fever, then breathes back', () => {
        const game = rig();
        const atRest = snapshot(game.rest(1));
        game.clear(1);
        const first = snapshot(game.rest(0.3));
        // After one clear the display is as designed: no fever arcs, no standing cross.
        expect(first.k1[2]).toBe(0);
        expect(first.crossArm).toBe(0);
        expect(game.state.heat.stage).toBeLessThanOrEqual(1);
        for (let link = 1; link < 12; link++) {
            game.rest(0.64 - FRAME);
            game.clear(link % 3 === 0 ? 3 : 2);
        }
        const peak = snapshot(game.rest(0.3));
        expect(game.state.heat.stage).toBe(3); // fever
        expect(peak.k0[1]).toBeGreaterThan(first.k0[1] + 0.8); // the hounds blaze
        expect(peak.dogTail).toBeGreaterThan(first.dogTail + 0.5); // with comet tails
        expect(peak.k1[2]).toBeGreaterThan(0.6); // Lowitz arcs
        expect(peak.k1[0]).toBeGreaterThan(1.2); // the crown
        expect(peak.k0[2]).toBeGreaterThan(first.k0[2] + 1); // the parhelic line
        expect(peak.density).toBeGreaterThan(first.density + 0.25); // the dust thickens
        expect(peak.crossArm).toBeGreaterThan(0.5); // the Sun Cross stands
        expect(peak.warmth).toBeGreaterThan(atRest.warmth); // the light runs golden
        expect(peak.exposure).toBeLessThan(1); // the iris closes a little

        // A lock that clears nothing ends the chain; the hands rest: back to the calm disgame.
        game.director.onPieceLock({
            piece: {
                shapeKey: 'O', x: 0, y: 2, shape: [[1, 1], [1, 1]],
            },
        });
        const calm = snapshot(game.rest(12));
        expect(game.state.heat.stage).toBe(0);
        expect(calm.k1[2]).toBeCloseTo(atRest.k1[2], 2);
        expect(calm.k1[0]).toBeCloseTo(atRest.k1[0], 2);
        expect(calm.crossArm).toBeCloseTo(0, 2);
        expect(calm.dogTail).toBeCloseTo(1, 2);
        expect(calm.exposure).toBeCloseTo(1, 3);
    });

    it('never cuts the light when a weak beat follows a strong one', () => {
        // A perfect clear's long Lumen hold, then a cascade's eight waves on the same channels.
        const alone = createState();
        const busy = createState();
        const t0 = 2;
        alone.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), t0);
        busy.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), t0);
        const waves = [];
        for (let w = 2; w <= 9; w++) {
            waves.push({
                t: t0 + 0.5 + (w - 2) * 0.36,
                cue: makeCue({
                    kind: CUE.CLEAR, lines: 1, cascade: w, depth: w,
                }),
            });
        }
        let next = 0;
        for (let i = 0; i < 300; i++) {
            const t = t0 + i * FRAME;
            while (next < waves.length && waves[next].t <= t) {
                busy.applyCue(waves[next].cue, waves[next].t);
                next += 1;
            }
            const a = alone.update(t, FRAME);
            const b = busy.update(t, FRAME);
            expect(b.k0[0]).toBeGreaterThanOrEqual(a.k0[0] - 1e-6); // the ring
            expect(b.dogFlare[0]).toBeGreaterThanOrEqual(a.dogFlare[0] - 1e-6); // the hounds
            expect(b.dogTail).toBeGreaterThanOrEqual(a.dogTail - 1e-6);
        }

        // A clear right after a quad still raises its hound pillar, lit on from the quad's.
        const quad = createState();
        quad.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), 1);
        const standing = (t) => {
            const p = quad.out.pillars;
            const age = t - p[0];
            const life = p[3];
            return p[1] * smoothstep(0, 0.15, age) * (1 - smoothstep(life * 0.55, life, age));
        };
        const before = standing(2.4);
        expect(before).toBeGreaterThan(0.1);
        quad.applyCue(makeCue({ kind: CUE.CLEAR, lines: 2 }), 2.4);
        expect(standing(2.4)).toBeGreaterThanOrEqual(before);
        expect(standing(3.2)).toBeGreaterThan(0.3); // still standing for the new clear
    });

    it('feeds the Sun Cross with every clear of the chain past ten instead of dropping it', () => {
        const state = createState();
        state.setResonance(1);
        state.applyCue(makeCue({ kind: CUE.APEX, lines: 2, combo: 10 }), 1);
        const opened = state.update(1.7, FRAME).crossArm;
        // The 11th and 12th clears inside the cooldown keep their beat and grow the cross.
        state.applyCue(makeCue({
            kind: CUE.CLEAR, lines: 3, combo: 11, apex: true,
        }), 1.7);
        state.applyCue(makeCue({
            kind: CUE.QUAD, lines: 4, combo: 12, apex: true,
        }), 2.4);
        const fed = state.update(2.7, FRAME).crossArm;
        expect(fed).toBeGreaterThan(opened);
        // The chain ends: the cross lets go over a few seconds, it never snaps off.
        state.setResonance(0);
        const later = state.update(4, FRAME).crossArm;
        expect(later).toBeGreaterThan(0.2);
        expect(later).toBeLessThan(fed);
        expect(state.update(14, FRAME).crossArm).toBeLessThan(0.02);
    });

    it('keeps a lit trail of stations under rapid locks instead of cutting the oldest', () => {
        const state = createState();
        for (let i = 0; i < 4; i++) state.applyCue(makeCue({ kind: CUE.LOCK, lockCount: i + 1 }), 1 + i * 0.3);
        const out = state.update(1.95, FRAME);
        let lit = 0;
        for (let i = 0; i < out.arcCount; i++) if (out.arcs[i * 4 + 1] > 0.01) lit += 1;
        expect(lit).toBe(4);
    });

    it('lets a lone perfect clear crown the quad still climbing, with a shallow hush in a fever', () => {
        const state = createState();
        state.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), 1);
        state.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4, crown: true }), 1.36);
        // The reveal lands on the quad's meet (+0.85 s), not 0.35 s after the late perfect.
        expect(state.hushBirth).toBeCloseTo(1 + PARHELION_TIMING.quadMeet - PARHELION_TIMING.reveal, 9);

        // In a fever the hush only inhales.
        const cold = createState();
        const hot = createState();
        hot.heat.level = 1;
        cold.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), 1);
        hot.applyCue(makeCue({ kind: CUE.PERFECT, lines: 4 }), 1);
        expect(cold.update(1.3, FRAME).k1[3]).toBeLessThan(0.6);
        expect(hot.update(1.3, FRAME).k1[3]).toBeGreaterThan(0.85);
    });

    it('holds frame-wide flashes back under Reduce flashing (ADR-0021)', () => {
        const flashes = (reduce) => {
            vi.stubGlobal('window', { settings: { reduceFlashing: reduce } });
            const state = createState();
            state.applyCue(makeCue({ kind: CUE.QUAD, lines: 4 }), 1);
            const out = state.update(1 + PARHELION_TIMING.quadMeet + 0.08, FRAME);
            return {
                ringFlash: out.ringFlash,
                prism: out.prism,
                kick: out.bloomKick,
                rim: out.rim - PARHELION_OPTICS_IDLE.rim,
            };
        };
        const full = flashes(false);
        const reduced = flashes(true);
        expect(full.ringFlash).toBeGreaterThan(0.3);
        for (const key of Object.keys(full)) {
            expect(reduced[key], key).toBeCloseTo(full[key] * REDUCED_FLASH_SCALE, 5);
        }
    });
});
