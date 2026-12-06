/**
 * THE HOLE IS ALIVE (2026-11-17, the Odyssey masterpiece pass). The traced hole was the same
 * picture for seven orbs. Pinned here: the clock's life (knots, a stream, a flare) is continuous
 * and bounded, the hole wakes from an ember to its full blaze by progress and hands back to the
 * plain disk before the dive, its size comes up orb by orb, and the lens still builds with it.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

import {
    GREAT_HOLE_ARRIVAL,
    GREAT_HOLE_FLARE,
    GREAT_HOLE_INNER_ORBIT_SECONDS,
    GREAT_HOLE_KNOTS,
    GREAT_HOLE_STREAM,
    GREAT_HOLE_WAKE,
    GREAT_HOLE_WAKE_SECONDS,
    followGreatHoleWake,
    greatHoleArrivalAt,
    greatHoleLifeAt,
    greatHoleOrbitSeconds,
    greatHoleStreamAt,
    greatHoleWakeAt,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-life.js';
import {
    GREAT_HOLE_HOLE,
    createGreatHoleLensSteps,
    getGreatHoleLifeClock,
    setGreatHoleWake,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-lens.tsl.js';
import {
    DEEP_SPACE_BEATS,
    OMEN_SPINE_ANCHOR,
    resolveOmenSpineScale,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { OMEN_SHADOW_RADIUS } from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.tsl.js';
import { GREAT_HOLE_LOCK } from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.tsl.js';
import { runChapterSteps } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-build-steps.js';
import { getActiveOdysseyChapterPositions } from '../../src/rendering/odyssey/path-utils.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

describe('the knots circling in the disk', () => {
    it('sit inside the disk, the inner ones lapping the outer (Kepler)', () => {
        GREAT_HOLE_KNOTS.forEach((k) => {
            expect(k.radius).toBeGreaterThan(GREAT_HOLE_HOLE.DISK_INNER);
            expect(k.radius).toBeLessThan(GREAT_HOLE_HOLE.DISK_OUTER);
        });
        expect(greatHoleOrbitSeconds(3)).toBeCloseTo(GREAT_HOLE_INNER_ORBIT_SECONDS, 9);
        expect(greatHoleOrbitSeconds(12) / greatHoleOrbitSeconds(3)).toBeCloseTo(8, 9);
        // Slow enough to follow, quick enough to see: every knot is round in under two minutes.
        GREAT_HOLE_KNOTS.forEach((k) => {
            expect(greatHoleOrbitSeconds(k.radius)).toBeGreaterThan(12);
            expect(greatHoleOrbitSeconds(k.radius)).toBeLessThan(120);
        });
        // One of them is a gap, the rest are light.
        expect(GREAT_HOLE_KNOTS.filter((k) => k.gain < 0)).toHaveLength(1);
    });

    it('only ever turn forward, and breathe without a step', () => {
        let prev = greatHoleLifeAt(0).knots;
        for (let t = 0.05; t < 240; t += 0.05) {
            const now = greatHoleLifeAt(t).knots;
            for (let i = 0; i < now.length; i += 1) {
                const k = now[i];
                const turned = (((k[1] - prev[i][1]) % 1) + 1) % 1;
                expect(turned, `knot ${i} at ${t.toFixed(2)}`).toBeLessThan(0.01);
                expect(Math.abs(k[2] - prev[i][2])).toBeLessThan(0.02);
                expect(Math.abs(k[2])).toBeLessThanOrEqual(Math.abs(GREAT_HOLE_KNOTS[i].gain) + 1e-9);
                expect(k[0]).toBe(GREAT_HOLE_KNOTS[i].radius);
            }
            prev = now;
        }
    });
});

describe('the stream and the flare', () => {
    const S = GREAT_HOLE_STREAM;
    const F = GREAT_HOLE_FLARE;

    it('winds in from the rim to the inner edge, once a period', () => {
        expect(S.from).toBeLessThan(GREAT_HOLE_HOLE.DISK_OUTER);
        expect(S.to).toBeGreaterThan(GREAT_HOLE_HOLE.DISK_INNER);
        expect(greatHoleStreamAt(0.001).radius).toBeCloseTo(S.from, 2);
        expect(greatHoleStreamAt(S.fall).radius).toBeCloseTo(S.to, 6);
        let prev = S.from + 1;
        for (let t = 0; t <= S.fall; t += 0.25) {
            const { radius } = greatHoleStreamAt(t);
            expect(radius).toBeLessThanOrEqual(prev);
            prev = radius;
        }
        // The spiral's pitch is what carries `from` to `to` in `turns`.
        expect(S.from * Math.exp(-greatHoleStreamAt(1).pitch * S.turns)).toBeCloseTo(S.to, 9);
    });

    it('comes from nothing and goes to nothing: no step in its light across a whole period, or the next', () => {
        expect(S.fall + S.drain).toBeLessThan(S.period);
        expect((S.fall - F.lead) + F.rise + F.fall).toBeLessThan(S.period);
        let prev = greatHoleStreamAt(0);
        expect(prev.gain).toBe(0);
        expect(prev.flare).toBe(0);
        for (let t = 0.02; t < S.period * 2.2; t += 0.02) {
            const now = greatHoleStreamAt(t);
            expect(Math.abs(now.gain - prev.gain), `gain at ${t.toFixed(2)}`).toBeLessThan(0.02);
            expect(Math.abs(now.flare - prev.flare), `flare at ${t.toFixed(2)}`).toBeLessThan(0.01);
            expect(Math.abs(now.length - prev.length)).toBeLessThan(0.01);
            expect(now.flare).toBeGreaterThanOrEqual(0);
            expect(now.flare).toBeLessThanOrEqual(1);
            // The head's place may only jump while the thread is dark (between streams).
            if (now.gain > 1e-3 && prev.gain > 1e-3) {
                expect(Math.abs(now.radius - prev.radius)).toBeLessThan(0.05);
            }
            prev = now;
        }
    });

    it('swells the inner disk as the head lands, slowly (a swell, never a flash)', () => {
        const peak = greatHoleStreamAt(S.fall - F.lead + F.rise);
        expect(peak.flare).toBeGreaterThan(0.95);
        expect(greatHoleStreamAt(S.fall - F.lead - 0.5).flare).toBe(0);
        expect(F.rise).toBeGreaterThanOrEqual(3);
        expect(F.fall).toBeGreaterThan(F.rise);
        // Each stream enters somewhere else on the rim.
        const first = greatHoleStreamAt(1).turn;
        const second = greatHoleStreamAt(S.period + 1).turn;
        expect(Math.abs(first - second)).toBeGreaterThan(0.1);
    });
});

describe('the hole wakes orb by orb', () => {
    const cp = getActiveOdysseyChapterPositions();
    const from = cp[5] + ((cp[6] - cp[5]) * DEEP_SPACE_BEATS.hole[0]);
    const to = cp[6];
    const { levelPositionsById } = getLevelRegistry().getPresentationLayout();

    it('is an ember at its first light and the full blaze at the last orb before the mouth', () => {
        const first = greatHoleWakeAt(from, from, to);
        expect(first.wake).toBe(0);
        expect(first.heat).toBeCloseTo(GREAT_HOLE_WAKE.heat, 9);
        expect(first.gain).toBeCloseTo(GREAT_HOLE_WAKE.gain, 9);
        const last = greatHoleWakeAt(levelPositionsById[48], from, to);
        expect(last.wake).toBeGreaterThan(0.999);
        expect(last.heat).toBeCloseTo(1, 3);
        expect(last.gain).toBeCloseTo(1, 3);
        expect(last.corona).toBeCloseTo(1, 3);
        // Every orb from 42 to 48 is its own step: each warmer and brighter than the last.
        let prev = -1;
        for (let id = 42; id <= 48; id += 1) {
            const { wake } = greatHoleWakeAt(levelPositionsById[id], from, to);
            expect(wake - prev, `orb ${id}`).toBeGreaterThan(0.04);
            prev = wake;
        }
    });

    it('never dims on the way in, without a step', () => {
        let prev = greatHoleWakeAt(from - 0.01, from, to);
        for (let p = from - 0.01; p <= to + 0.01; p += 0.0002) {
            const now = greatHoleWakeAt(p, from, to);
            expect(now.heat).toBeGreaterThanOrEqual(prev.heat - 1e-12);
            expect(now.gain).toBeGreaterThanOrEqual(prev.gain - 1e-12);
            expect(now.gain - prev.gain).toBeLessThan(0.004);
            expect(Math.abs(now.life - prev.life)).toBeLessThan(0.06);
            prev = now;
        }
    });

    it('hands the clock\'s life back to the plain disk before the mouth: the dive keeps its hole', () => {
        // Alive at every orb of the approach...
        for (let id = 42; id <= 48; id += 1) {
            expect(greatHoleWakeAt(levelPositionsById[id], from, to).life, `orb ${id}`).toBeGreaterThan(0.999);
        }
        // ...and the plain disk at full blaze from just before the mouth on (chapter 7's stretch).
        const dive = greatHoleWakeAt(to - GREAT_HOLE_WAKE.lifeOut[1], from, to);
        expect(dive.life).toBe(0);
        expect(dive.heat).toBe(1);
        expect(dive.gain).toBe(1);
        expect(dive.corona).toBe(1);
        // Without a journey (a chapter that never drives it): the plain disk at full blaze.
        expect(greatHoleWakeAt(Number.NaN, from, to)).toEqual({
            wake: 1, heat: 1, gain: 1, corona: 1, life: 0,
        });
    });

    it('comes up to chapter 7\'s size over the orbs where its light shows, steady before them', () => {
        const lockScale = GREAT_HOLE_LOCK.shadowRadius / OMEN_SHADOW_RADIUS;
        const A = OMEN_SPINE_ANCHOR;
        expect(resolveOmenSpineScale(1)).toBeCloseTo(lockScale, 9);
        expect(resolveOmenSpineScale(A.approachOver[1])).toBeCloseTo(lockScale, 9);
        expect(resolveOmenSpineScale(0)).toBeCloseTo(lockScale / (1 + A.approachGain), 9);
        expect(resolveOmenSpineScale(A.approachOver[0])).toBeCloseTo(resolveOmenSpineScale(0), 9);
        let prev = 0;
        for (let t = 0; t <= 1; t += 0.002) {
            const s = resolveOmenSpineScale(t);
            expect(s).toBeGreaterThanOrEqual(prev - 1e-12);
            expect(s - prev < lockScale * 0.004 || prev === 0).toBe(true);
            prev = s;
        }
        // Still a great hole from the first frame: no more than a quarter smaller there.
        expect(A.approachGain).toBeLessThanOrEqual(0.3);
    });
});

describe('the hole is found, then catches fire (GREAT_HOLE_ARRIVAL)', () => {
    // 2026-12-06, Olov: it "just pops up in front of the eyes from nowhere". Its whole picture
    // faded in see-through (37 % at orb 42) round a shadow growing out of a point.
    const A = GREAT_HOLE_ARRIVAL;
    const H = GREAT_HOLE_HOLE;

    it('is the hole as it was composed when everything is whole, and by default', () => {
        const whole = {
            shadow: 1, starlight: 0, ringFire: 1, front: A.frontTo, lit: 1,
        };
        expect(greatHoleArrivalAt({ dark: 1, found: 1, fire: 1 })).toEqual(whole);
        expect(greatHoleArrivalAt()).toEqual(whole);
        expect(greatHoleArrivalAt({ dark: Number.NaN, found: undefined, fire: 3 })).toEqual(whole);
        // Whole means every radius of the disk (the lens draws it to 1.08 of its rim) is past the
        // front by more than the burn: the shader's factors are exactly 1 there.
        expect(A.frontTo - (H.DISK_OUTER * 1.08)).toBeGreaterThan(A.burn);
        expect(A.burn).toBeGreaterThan(A.catch);
    });

    it('is nothing before the dark, and only a shadow in it: black on black, the lens not drawn', () => {
        expect(greatHoleArrivalAt({ dark: 0, found: 0, fire: 0 })).toEqual({
            shadow: 0, starlight: 0, ringFire: 0, front: A.frontFrom, lit: 0,
        });
        const dark = greatHoleArrivalAt({ dark: 1, found: 0, fire: 0 });
        expect(dark.shadow).toBe(1);
        expect(dark.lit).toBe(0);
        // No gas is alight with no fire: the front starts inside the innermost gas.
        expect(A.frontFrom).toBeLessThan(H.PLUNGE);
        // The shadow opens without a step.
        let prev = 0;
        for (let d = 0; d <= 1.0001; d += 0.01) {
            const { shadow } = greatHoleArrivalAt({ dark: d, found: 0, fire: 0 });
            expect(shadow).toBeGreaterThanOrEqual(prev);
            expect(shadow - prev).toBeLessThan(0.02);
            prev = shadow;
        }
    });

    it('is found by the Milky Way: a hairline of starlight, after the glow, and no fire', () => {
        const found = greatHoleArrivalAt({ dark: 1, found: 1, fire: 0 });
        expect(found).toEqual({
            shadow: 1, starlight: A.starlight, ringFire: 0, front: A.frontFrom, lit: 1,
        });
        // The absence shows in the glow first.
        expect(greatHoleArrivalAt({ dark: 1, found: A.starlightFrom, fire: 0 }).starlight).toBe(0);
        expect(greatHoleArrivalAt({ dark: 1, found: A.starlightFrom, fire: 0 }).lit).toBe(0);
        // A hairline, far under the flame ring (~2.2).
        expect(A.starlight).toBeLessThan(0.9);
        let prev = 0;
        for (let f = 0; f <= 1.0001; f += 0.01) {
            const { starlight } = greatHoleArrivalAt({ dark: 1, found: f, fire: 0 });
            expect(starlight).toBeGreaterThanOrEqual(prev);
            expect(starlight - prev).toBeLessThan(0.02);
            prev = starlight;
        }
    });

    it('catches fire from the inside out: the ring first, then a front through the disk', () => {
        let prev = greatHoleArrivalAt({ fire: 0 });
        for (let f = 0.002; f <= 1.0001; f += 0.002) {
            const now = greatHoleArrivalAt({ fire: f });
            expect(now.front, `front @${f.toFixed(3)}`).toBeGreaterThan(prev.front);
            // (No step: under a tenth of a Schwarzschild radius per 0.2 % of the beat.)
            expect(now.front - prev.front).toBeLessThan(0.1);
            expect(now.ringFire).toBeGreaterThanOrEqual(prev.ringFire);
            expect(now.ringFire - prev.ringFire).toBeLessThan(0.04);
            expect(now.starlight).toBeLessThanOrEqual(prev.starlight);
            expect(now.lit).toBe(1);
            prev = now;
        }
        // The ring is all flame, and the starlight gone, by a tenth of the beat...
        const caught = greatHoleArrivalAt({ fire: A.ringCatch });
        expect(caught.ringFire).toBe(1);
        expect(caught.starlight).toBe(0);
        // ...with the fire already out of the ring and on its way through the infalling gas...
        expect(caught.front).toBeGreaterThan(H.PLUNGE);
        expect(caught.front).toBeLessThan(H.DISK_INNER);
        // ...the inner disk alight at orb 42 (0.37 of the beat) and the outer still dark; orb 43
        // (0.61) is past the middle, orb 44 (0.83) at the rim, orb 45 whole.
        const at = (f) => greatHoleArrivalAt({ fire: f }).front;
        expect(at(0.37)).toBeGreaterThan(H.DISK_INNER + 1);
        expect(at(0.37)).toBeLessThan((H.DISK_INNER + H.DISK_OUTER) / 2);
        expect(at(0.61)).toBeGreaterThan((H.DISK_INNER + H.DISK_OUTER) / 2);
        expect(at(0.61)).toBeLessThan(H.DISK_OUTER);
        expect(at(0.83)).toBeGreaterThan(H.DISK_OUTER);
        expect(at(1)).toBe(A.frontTo);
    });

    it('wakes in time: a jumped wake is followed over seconds, and its shares go with it', () => {
        const positions = getActiveOdysseyChapterPositions();
        const from = positions[5] + ((positions[6] - positions[5]) * DEEP_SPACE_BEATS.hole[0]);
        const ids = getLevelRegistry().getPresentationLayout().levelPositionsById;
        const a = greatHoleWakeAt(ids[45], from, positions[6]);
        const b = greatHoleWakeAt(ids[46], from, positions[6]);
        expect(b.wake - a.wake).toBeGreaterThan(0.1);
        expect(followGreatHoleWake(null, b, 0.016)).toBe(b);
        const step = followGreatHoleWake(a, b, 1);
        expect(step.wake).toBeCloseTo(a.wake + (1 / GREAT_HOLE_WAKE_SECONDS), 9);
        expect(step.gain).toBeCloseTo(GREAT_HOLE_WAKE.gain + ((1 - GREAT_HOLE_WAKE.gain) * step.wake), 9);
        expect(step.heat).toBeGreaterThan(a.heat);
        expect(step.heat).toBeLessThan(b.heat);
        expect(step.life).toBe(b.life);
        expect(followGreatHoleWake(a, b, 0)).toEqual(a);
        expect(followGreatHoleWake(a, b, Number.NaN)).toEqual(a);
        // It lands on the target itself, and comes back down the same way.
        let shown = a;
        for (let i = 0; i < 40; i += 1) shown = followGreatHoleWake(shown, b, 0.25);
        expect(shown).toBe(b);
        expect(followGreatHoleWake(b, a, 1).wake).toBeCloseTo(b.wake - (1 / GREAT_HOLE_WAKE_SECONDS), 9);
        // The dive still begins from the full blaze: where the clock's life hands back to the plain
        // disk before the mouth, what is shown is drawn up to the wake there whatever the time.
        const mouth = positions[6];
        const [lifeFrom, lifeTo] = GREAT_HOLE_WAKE.lifeOut;
        const early = greatHoleWakeAt(ids[42], from, mouth);
        expect(early.wake).toBeLessThan(0.2);
        const handing = greatHoleWakeAt(mouth - ((lifeFrom + lifeTo) / 2), from, mouth);
        expect(handing.wake).toBe(1);
        expect(handing.life).toBeGreaterThan(0.2);
        expect(handing.life).toBeLessThan(0.8);
        expect(followGreatHoleWake(early, handing, 0.016).wake).toBeCloseTo(1 - handing.life, 9);
        const handed = greatHoleWakeAt(mouth - lifeTo, from, mouth);
        expect(followGreatHoleWake(early, handed, 0.016)).toBe(handed);
        // A target with no wake of its own (a caller without a journey: awake) is taken as it is.
        const awake = {
            heat: 1, gain: 1, corona: 1, life: 1,
        };
        expect(followGreatHoleWake(a, /** @type {any} */ (awake), 0.016)).toBe(awake);
        expect(followGreatHoleWake(/** @type {any} */ (awake), b, 0.016)).toBe(b);
        // Slow enough to be seen, quick enough that an orb's share is in before the eye has rested long.
        expect(GREAT_HOLE_WAKE_SECONDS).toBeGreaterThanOrEqual(8);
        expect((b.wake - a.wake) * GREAT_HOLE_WAKE_SECONDS).toBeLessThan(5);
    });

    [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]].forEach(([label, Builder]) => {
        it(`builds into the omen's lens only, and defaults whole (${label})`, () => {
            const omen = runChapterSteps(createGreatHoleLensSteps({
                shadowRadius: 24, uReveal: uniform(1), arrival: true,
            }));
            const great = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1) }));
            [omen, great].forEach((lens) => {
                expect(lens.uniforms.fireFront.value).toBe(GREAT_HOLE_ARRIVAL.frontTo);
                expect(lens.uniforms.ringFire.value).toBe(1);
                expect(lens.uniforms.starlight.value).toBe(0);
            });
            const outOmen = build(Builder, omen.mesh);
            const outGreat = build(Builder, great.mesh);
            [outOmen, outGreat].forEach((out) => {
                expect(out.thrown, `${out.thrown?.stack ?? ''}`).toBeUndefined();
                expect(out.heard).toEqual([]);
                expect(out.fragment).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
            });
            if (label === 'WGSL') expect(unassignedReads(outOmen.fragment)).toEqual([]);
            // Chapter 7's great hole never arrives: its shader does not carry the arrival.
            expect(outOmen.fragment.length).toBeGreaterThan(outGreat.fragment.length);
            omen.dispose();
            great.dispose();
        }, 60_000);
    });
});

describe('the lens with its life', () => {
    it('advances one shared clock and writes the wake', () => {
        const a = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1) }));
        const b = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1) }));
        const before = getGreatHoleLifeClock();
        a.update(null, 0.5, 1);
        const after = getGreatHoleLifeClock();
        expect(after - before).toBeCloseTo(0.5, 9);
        // The other lens updating in the same frame does not advance it again.
        b.update(null, 0.5, 1);
        expect(getGreatHoleLifeClock()).toBeCloseTo(after, 9);
        setGreatHoleWake({
            heat: 0.9, gain: 0.8, corona: 0.7, life: 1,
        });
        setGreatHoleWake({
            heat: 1, gain: 1, corona: 1, life: 0,
        });
        a.dispose();
        b.dispose();
    });

    [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]].forEach(([label, Builder]) => {
        it(`builds with the knots and the stream on High, and without them on Low (${label})`, () => {
            const high = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1) }));
            const low = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1), quality: 'low' }));
            const outHigh = build(Builder, high.mesh);
            const outLow = build(Builder, low.mesh);
            [outHigh, outLow].forEach((out) => {
                expect(out.thrown, `${out.thrown?.stack ?? ''}`).toBeUndefined();
                expect(out.heard).toEqual([]);
                expect(out.fragment).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
            });
            // The life is a tier's worth of shader: Low does not carry the knots' loop.
            expect(outHigh.fragment.length).toBeGreaterThan(outLow.fragment.length);
            high.dispose();
            low.dispose();
        }, 60_000);
    });
});
