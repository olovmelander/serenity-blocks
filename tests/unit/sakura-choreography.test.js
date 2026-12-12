import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { SAKURA_CUES } from '../../src/themes/sakura-twilight/sakura-choreography.js';
import { layoutSakuraGrove, SAKURA_TORII, SAKURA_VIEWS } from '../../src/themes/sakura-twilight/sakura-composition.js';
import { SakuraPetalDirector } from '../../src/themes/sakura-twilight/sakura-petal-director.js';
import { SAKURA_TIERS } from '../../src/themes/sakura-twilight/sakura-quality.js';
import { SAKURA_CALM_MOTION, SakuraReactions } from '../../src/themes/sakura-twilight/sakura-reactions.js';
import { readSakuraHudRect, SakuraStage } from '../../src/themes/sakura-twilight/sakura-stage.js';

const dt = 1 / 60;
const fresh = () => new SakuraReactions({ rng: () => 0.4 });
function clear(r, lines = 1) {
    r.onPieceLock({});
    r.onLineClear(lines);
}
function drop(r) {
    r.onHardDrop({ distance: 18 });
    r.onPieceLock({});
}
function play(r, steps) {
    let frame;
    for (let i = 0; i < steps; i += 1) frame = r.advance(dt);
    return frame;
}

const events = {
    lock: (r) => r.onPieceLock({}),
    drop,
    skip: (r) => { drop(r); play(r, 27); drop(r); play(r, 14); },
    clear,
    double: (r) => clear(r, 2),
    triple: (r) => clear(r, 3),
    quad: (r) => clear(r, 4),
    turn: (r) => r.onTwist({ lineCount: 0 }),
    spin: (r) => r.onTwist({ lineCount: 2 }),
    combo: (r) => r.onCombo(4),
    streak: (r) => { clear(r); clear(r); },
    b2b: (r) => r.onBackToBack(),
    level: (r) => r.onLevelUp(),
    perfect: (r) => r.onPerfectClear(),
    fever: (r) => {
        for (let i = 0; i < 18; i += 1) {
            clear(r, 2);
            play(r, 27);
        }
    },
    over: (r) => r.onGameOver(),
};

function garden(tier = SAKURA_TIERS.High) {
    const camera = new THREE.PerspectiveCamera(50, 16 / 9);
    camera.position.set(0, 4.3, 16);
    const effects = Object.fromEntries([
        'ring', 'flash', 'star', 'floatLantern', 'skyLantern', 'splash', 'helix', 'gate', 'spirit',
    ].map((name) => [name, vi.fn()]));
    const director = new SakuraPetalDirector({ stage: new SakuraStage(camera), tier, effects });
    return { director, effects };
}

describe('Sakura Twilight in play', () => {
    it.each(Object.keys(SAKURA_CUES))('gives %s a bounded entrance, peak and release', (name) => {
        const r = fresh();
        events[name](r);
        const start = r.advance(dt);
        expect(start.lead).toBe(name);
        const plan = SAKURA_CUES[name];
        let peak = start.power;
        let frame = start;
        for (let i = 0; i < Math.ceil(plan.duration / dt) + 2; i += 1) {
            frame = r.advance(dt);
            peak = Math.max(peak, frame.power);
            expect(frame.emitters).toHaveLength(0);
            expect(frame.fronts).toHaveLength(0);
            expect(frame.power).toBeLessThanOrEqual(1);
        }
        expect(peak).toBeGreaterThan(0.95);
        expect(frame.lead).toBeNull();
        expect(frame.power).toBe(0);
    });

    it('never sends the suppressed launches to the world, even for one busy lock', () => {
        const r = fresh();
        const { director, effects } = garden();
        drop(r);
        r.onLineClear(4);
        r.onCombo(8);
        r.onTwist({ lineCount: 3 });
        r.onBackToBack();
        r.onLevelUp();
        r.onPerfectClear();
        for (let i = 0; i < 480; i += 1) {
            const frame = r.advance(dt);
            const env = director.apply(frame, dt);
            expect(env.fields).toHaveLength(0);
            expect(env.swarm).toBe(0);
            expect(frame.blizzard + frame.foxfire + frame.corona + frame.figures).toBe(0);
        }
        expect(effects.spirit).toHaveBeenCalledOnce();
        for (const [key, fn] of Object.entries(effects)) {
            if (key !== 'spirit') expect(fn, key).not.toHaveBeenCalled();
        }
    });

    it('dissolves the current effect before giving the best queued event its turn', () => {
        const r = fresh();
        clear(r, 3);
        expect(play(r, 67).power).toBeCloseTo(1);
        clear(r, 4);
        const first = r.advance(dt);
        r.onBackToBack();
        r.onPerfectClear();
        const midway = play(r, 6);
        expect(midway.lead).toBe('triple');
        expect(midway.power).toBeLessThan(first.power);
        expect(r.choreography.next.name).toBe('perfect');
        const next = play(r, 8);
        expect(next.lead).toBe('perfect');
        expect(next.power).toBeLessThan(0.04);
        expect(r.choreography.next).toBeNull();
        r.onGameOver();
        expect(play(r, 15).lead).toBe('over');
        expect(play(r, 300).lead).toBeNull();
        r.reset();
        expect(r.advance(dt)).toMatchObject({
            lead: null, level: 0, power: 0, hush: 0,
        });
    });

    it.each(Object.keys(SAKURA_TIERS))('keeps launches finite on %s through 30 seconds of cascades', (quality) => {
        const tier = SAKURA_TIERS[quality];
        const r = new SakuraReactions({ quality, rng: () => 0.25 });
        const { director, effects } = garden(tier);
        const leads = new Set();
        let maxFigures = 0;
        let maxAir = 0;
        let frame;
        for (let i = 0; i < 2400; i += 1) {
            if (i < 1800 && i % 12 === 0) {
                drop(r);
                r.onLineClear(1 + ((i / 12) % 4));
                if (i % 48 === 0) r.onCombo(6);
                if (i % 180 === 0) r.onLevelUp();
                if (i % 360 === 0) r.onPerfectClear();
            }
            frame = r.advance(dt);
            const env = director.apply(frame, dt);
            if (frame.lead) leads.add(frame.lead);
            maxFigures = Math.max(maxFigures, [frame.blizzard, env.swarm, frame.foxfire,
                frame.figures, frame.corona, frame.crown].filter((v) => v > 0).length);
            maxAir = Math.max(maxAir, frame.emitters.length + env.fields.length);
        }
        expect(leads.has('perfect')).toBe(true);
        expect(leads.size).toBeGreaterThan(1);
        expect(maxFigures).toBe(1);
        expect(maxAir).toBe(0);
        expect(effects.spirit.mock.calls.length).toBeLessThanOrEqual(5);
        expect(frame).toMatchObject({
            lead: null, power: 0, blizzard: 0, glow: 0, foxfire: 0,
        });
        expect(tier.petals).toBeLessThanOrEqual(2800);
        expect(tier.blizzard).toBeLessThanOrEqual(760);
    });

    it('releases fewer paper lanterns with reduced motion and never relaunches a held cue', () => {
        function count(motion) {
            const { director, effects } = garden();
            const r = fresh();
            r.setMotion(motion);
            r.onLevelUp();
            for (let i = 0; i < 330; i += 1) director.apply(r.advance(dt), dt);
            return effects.skyLantern.mock.calls.length;
        }
        expect(count(1)).toBe(8);
        expect(count(SAKURA_CALM_MOTION)).toBeLessThan(8);
    });

    it('excludes hidden score panels and protects the whole gate across seeded groves', () => {
        const box = {
            width: 200, height: 300, left: 620, top: 100, bottom: 400, right: 820,
        };
        const doc = { querySelectorAll: () => [{ getBoundingClientRect: () => box }] };
        const win = { innerWidth: 1000, innerHeight: 500 };
        expect(readSakuraHudRect(doc, win)).toEqual({
            x0: 0.62, x1: 0.82, y0: 0.2, y1: 0.8,
        });
        expect(readSakuraHudRect(doc, { ...win, getComputedStyle: () => ({ display: 'none' }) })).toBeNull();
        const [eyeX, , eyeZ] = SAKURA_VIEWS.landscape.position;
        let state = 101;
        const random = () => {
            state = (state * 16807) % 2147483647;
            return state / 2147483647;
        };
        for (let n = 0; n < 100; n += 1) {
            const trees = layoutSakuraGrove(random);
            for (const tree of trees) {
                const scale = (eyeZ - SAKURA_TORII.z) / (eyeZ - tree.z);
                if (scale >= 1) expect(Math.abs((tree.x - eyeX) * scale - SAKURA_TORII.x)).toBeGreaterThan(11);
            }
        }
    });
});
