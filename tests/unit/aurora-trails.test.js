import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import {
    afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import { AuroraDirector } from '../../src/themes/aurora/aurora-director.js';
import { ExcitationMap } from '../../src/themes/aurora/aurora-field.js';
import { createRandom } from '../../src/themes/aurora/aurora-noise.js';
import { QUALITY_PRESETS } from '../../src/themes/aurora/aurora-quality.js';
import { AuroraTrails } from '../../src/themes/aurora/aurora-trails.js';

describe('Aurora event trails', () => {
    let sky;
    let trails;
    let time;
    const lock = { piece: { x: 1, shape: [[1]], color: '#ff0000' } };
    const tick = (dt = 1 / 60) => {
        time += dt;
        sky.update(dt);
        trails.update(time, sky, 0.9);
    };

    beforeEach(() => {
        time = 0;
        sky = new AuroraDirector({ excitation: new ExcitationMap(), ambient: false });
        const uniforms = { time: uniform(0), viewHeight: uniform(720), aspect: uniform(16 / 9) };
        trails = new AuroraTrails(new THREE.Group(), QUALITY_PRESETS.Minimal, uniforms, createRandom(1));
        trails.mesh.onAfterRender();
    });

    afterEach(() => trails.dispose());

    it.each([
        ['lock', 0, 1],
        ['drop', 0, 1],
        ['spin', 0, 1],
        ['clear', 1, 1],
        ['clear', 2, 2],
        ['clear', 3, 3],
        ['quad', 4, 4],
        ['twist', 2, 2],
        ['cascade', 1, 5],
        ['pair', 4, 4],
        ['perfect', 4, 8],
        ['level', 0, 2],
    ])('resolves %s with %i lines to a single cue with %i paths', (kind, lines, count) => {
        if (kind === 'drop') sky.onHardDrop({ distance: 18 });
        if (kind !== 'level') sky.onPieceLock(lock);
        if (lines) sky.onLineClear({ lineCount: lines });
        if (kind === 'level' || kind === 'twist') sky.onLevelUp({ level: 2 });
        if (kind === 'spin' || kind === 'twist') sky.onTwist({ lineCount: lines });
        if (kind === 'pair' || kind === 'perfect') sky.onBackToBack({ active: true });
        if (kind === 'cascade') sky.onCascade({ comboCount: 9 });
        if (kind === 'perfect') sky.onPerfectClear({});
        tick();
        expect(sky.traceCount).toBe(1);
        expect(sky.traces[0].kind).toBe(kind);
        expect(trails.mesh.count).toBe(count * trails.grains);
        if (kind === 'twist') expect(sky.pillarLevel).toBeGreaterThan(0);
        tick();
        expect(sky.traceCount).toBe(0);
        expect(trails.mesh.visible).toBe(true);
        tick(5);
        expect(trails.mesh.visible).toBe(false);
    });

    it('keeps the direction and colour of each player and recognises a streak', () => {
        sky.setBoard(0, -0.3, 0.14);
        sky.setBoard(1, 0.3, 0.14);
        sky.onPieceLock(lock);
        sky.onLineClear({ lineCount: 1 });
        sky.onPieceLock({ player: 1, piece: { x: 8, shape: [[1]], color: '#0000ff' } });
        tick();
        expect(sky.traceCount).toBe(2);
        expect(sky.traces[0]).toMatchObject({ side: -1, azimuth: -0.3, color: [1, 0, 0] });
        expect(sky.traces[1]).toMatchObject({ side: 1, azimuth: 0.3, color: [0, 0, 1] });
        sky.onPieceLock(lock);
        sky.onLineClear({ lineCount: 1 });
        tick();
        expect(sky.traces[0].kind).toBe('streak');
    });

    it('keeps a full gold train through a lock and makes the pool idle on reset', () => {
        sky.onPerfectClear({});
        tick();
        const end = trails.end.slice();
        expect(end.every((t) => t > time)).toBe(true);
        sky.onPieceLock(lock);
        tick();
        expect(trails.end).toEqual(end);
        sky.reset();
        trails.reset();
        tick();
        expect(trails.mesh.visible).toBe(false);
        expect(sky.traceCount).toBe(0);
    });

    it('leaves disabled locks and inactive bonuses quiet and gives game over its last star', () => {
        sky.onHardDrop({ distance: 10 });
        sky.onPieceLock(lock, false);
        sky.onBackToBack({ active: false });
        tick();
        expect(sky.traceCount).toBe(0);
        expect(trails.mesh.visible).toBe(false);
        sky.flashing = 0;
        tick();
        expect(trails.gain.value).toBeLessThan(0.4);
        sky.onGameOver();
        tick();
        expect(sky.meteorCount).toBe(1);
        expect(sky.meteors[0].kind).toBe(2);
        expect(sky.traceCount).toBe(0);
    });
});
