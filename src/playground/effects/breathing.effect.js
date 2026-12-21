/**
 * Breathing worlds in the playground: the shipping host and world modules, driven by a
 * deterministic breath so `?t=` shots are phase-locked.
 *
 * URL parameters (all optional):
 *   world=<technique id>   which world (default deep-relaxation)
 *   mood=<index or id>     which of its moods (default 0, the poster's)
 *   seed=0..1              the visit's own variation (default 0.5)
 *   air=<seconds>          pin the air clock: how long the practice has run, which is what turns
 *                          a world's airs (without it the air clock follows the scene clock)
 *   breath=0..1            pin the lung fill instead of following the pattern
 *   pattern=5,2,7,2        seconds for inhale, hold, exhale, hold
 *   session=retention      session phase (stillness) to preview
 *   sessionProgress=0..1   position in integration for previewing the closing light
 *   quality=High           render tier
 *   focus=0.14             hero height above screen centre
 *   reduce=1               reduced-motion behaviour
 *   stage=1                draw at the size the game's stage draws this tier at (its pixel ratio
 *                          and pixel budget) instead of the playground's; with the playground's
 *                          antialias=0 the renderer then matches the stage's (for measurements)
 */
import * as THREE from 'three/webgpu';
import { BreathWorldHost, breathPixelRatio } from '../../ui/effects/breathing/stage/breath-world-host.js';
import { resolveBreath } from '../../ui/effects/breathing/breath-clock.js';
import { BREATH_WORLD_MOODS } from '../../ui/effects/breathing/worlds/index.js';

export const meta = {
    id: 'breathing',
    title: 'Breathing worlds',
    description: 'The twelve breathing worlds: ?world=<id>&mood=<n>&breath=<0..1>',
};

export function create({
    scene, camera, renderer, params,
}) {
    const host = new BreathWorldHost({
        renderer, scene, camera, quality: params.get('quality') || 'High',
    });
    const number = (key, fallback) => {
        const value = Number(params.get(key) ?? fallback);
        return Number.isFinite(value) ? value : fallback;
    };
    const pattern = (params.get('pattern') || '5,2,7,2').split(',').map(Number);
    let pinned = params.has('breath')
        ? { breath: number('breath', 0.5), phase: number('phase', 0), progress: number('progress', 0.5) } : null;
    host.setReducedMotion(params.get('reduce') === '1');
    host.setSessionPhase(params.get('session'), number('sessionProgress', 0));
    host.setFocus(number('focus', 0.14));
    if (params.has('air')) host.setAirClock(number('air', 0));
    let seed = number('seed', 0.5);
    let mood = params.get('mood') ?? 0;
    host.setWorld(params.get('world') || 'deep-relaxation', { mood, seed });
    const drawingSize = new THREE.Vector2();
    const stageSized = params.get('stage') === '1';
    const sync = () => {
        if (stageSized) {
            const { innerWidth: width, innerHeight: height } = window;
            renderer.setPixelRatio(breathPixelRatio(host.quality, width, height, window.devicePixelRatio));
            renderer.setSize(width, height, false);
        }
        renderer.getDrawingBufferSize(drawingSize);
        host.setSize(window.innerWidth, window.innerHeight, drawingSize.y || window.innerHeight);
    };
    sync();
    const follow = (time) => host.setBreath(pinned || resolveBreath(pattern, time));
    // Contact sheets switch world and breath in one page; see docs/BREATHING_OVERHAUL_2026-10.md.
    window.__BREATH_LAB__ = {
        setWorld: (id, nextMood = mood, nextSeed = seed) => {
            mood = nextMood;
            seed = nextSeed;
            return host.setWorld(id, { mood, seed });
        },
        setBreath: (state) => { pinned = state; },
        setSession: (type, progress) => host.setSessionPhase(type, progress),
        // Seconds into the practice (a world's airs turn by it); null lets it follow the clock.
        setAir: (seconds) => host.setAirClock(seconds),
        setFocus: (focus) => host.setFocus(focus),
        moods: (id) => (BREATH_WORLD_MOODS[id] || []).map(({ id: moodId, name }) => ({ id: moodId, name })),
        host,
    };
    return {
        camera() { /* the host owns the lens */ },
        update(time, dt) {
            follow(time);
            host.step(dt);
        },
        seek(time) {
            follow(time);
            host.seek(time);
        },
        render() { host.render(); },
        resize() { sync(); },
        getDiagnostics: () => host.getDiagnostics(),
        dispose() {
            delete window.__BREATH_LAB__;
            host.dispose();
        },
    };
}
