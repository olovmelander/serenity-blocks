import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { postLookWithAntialias } from '../../src/themes/shared/scene-antialias.js';
import * as bioluminescence from '../../src/themes/bioluminescence/bioluminescence-post.js';
import * as chiralGold from '../../src/themes/chiral-gold/chiral-gold-post.js';
import * as cinderDrift from '../../src/themes/cinder-drift/cinder-drift-post.js';
import * as fluidDreams from '../../src/themes/fluid-dreams/fluid-dreams-post.js';
import * as geode from '../../src/themes/geode/geode-post.js';
import * as halcyonApex from '../../src/themes/halcyon-apex/halcyon-apex-post.js';
import * as himalayanPeak from '../../src/themes/himalayan-peak/himalayan-peak-post.js';
import * as iceTemple from '../../src/themes/ice-temple/ice-temple-post.js';
import * as koiPond from '../../src/themes/koi-pond/koi-pond-post.js';
import * as lunara from '../../src/themes/lunara/lunara-post.js';
import * as neonDistrict from '../../src/themes/neon-district/neon-district-post.js';
import * as ocean from '../../src/themes/ocean/ocean-post.js';
import * as rainbark from '../../src/themes/rainbark/rainbark-post.js';
import * as rainbowTerraces from '../../src/themes/rainbow-terraces/rainbow-terraces-post.js';
import * as serenityWarp from '../../src/themes/serenity-warp/serenity-warp-post.js';
import * as stellarDrift from '../../src/themes/stellar-drift/stellar-drift-post.js';
import * as sunset from '../../src/themes/sunset/sunset-post.js';
import * as thermalBloom from '../../src/themes/thermal-bloom/thermal-bloom-post.js';
import * as tornado from '../../src/themes/tornado/tornado-post.js';
import * as vesperChrysalis from '../../src/themes/vesper-chrysalis/vesper-chrysalis-post.js';
import * as voidEmber from '../../src/themes/void-ember/void-ember-post.js';
import * as voltageStorm from '../../src/themes/voltage-storm/voltage-storm-post.js';
import * as winter from '../../src/themes/winter/winter-post.js';

// The themes whose post look table carries the scene pass's MSAA and that take the game's
// antialiasing switch through postLookWithAntialias() (the other post themes read it themselves).
const LOOKS = {
    bioluminescence,
    'chiral-gold': chiralGold,
    'cinder-drift': cinderDrift,
    'fluid-dreams': fluidDreams,
    geode,
    'halcyon-apex': halcyonApex,
    'himalayan-peak': himalayanPeak,
    'ice-temple': iceTemple,
    'koi-pond': koiPond,
    lunara,
    'neon-district': neonDistrict,
    ocean,
    rainbark,
    'rainbow-terraces': rainbowTerraces,
    'serenity-warp': serenityWarp,
    'stellar-drift': stellarDrift,
    sunset,
    'thermal-bloom': thermalBloom,
    tornado,
    'vesper-chrysalis': vesperChrysalis,
    'void-ember': voidEmber,
    'voltage-storm': voltageStorm,
    winter,
};
// FXAA only on every tier: the switch has no MSAA to turn off there.
const FXAA_ONLY = new Set(['fluid-dreams', 'koi-pond', 'sunset']);
const TIERS = ['Extreme', 'Ultra', 'High', 'Medium', 'Low', 'Minimal'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('postLookWithAntialias', () => {
    it('hands the tier\'s look back as it is with antialiasing on', () => {
        const look = Object.freeze({ msaa: 4, fxaa: false, bloom: true });
        expect(postLookWithAntialias(look, true)).toBe(look);
        expect(postLookWithAntialias(look)).toBe(look);
    });

    it('single-samples the scene pass with antialiasing off and keeps everything else', () => {
        const count = Object.freeze({
            msaa: 4, fxaa: true, bloom: true, shafts: 14,
        });
        expect(postLookWithAntialias(count, false)).toEqual({
            msaa: 0, fxaa: true, bloom: true, shafts: 14,
        });
        const flag = Object.freeze({ msaa: true, fxaa: false, bloom: true });
        expect(postLookWithAntialias(flag, false)).toEqual({ msaa: false, fxaa: false, bloom: true });
        expect(count.msaa).toBe(4); // the tier's own table is never written
    });

    it('leaves a look with no MSAA (FXAA only) and a missing look alone', () => {
        const fxaaOnly = Object.freeze({ fxaa: true, bloom: true });
        expect(postLookWithAntialias(fxaaOnly, false)).toBe(fxaaOnly);
        expect(postLookWithAntialias(null, false)).toBeNull();
        expect(postLookWithAntialias(undefined, false)).toBeUndefined();
    });
});

describe.each(Object.entries(LOOKS))('%s post look and the antialiasing switch', (id, mod) => {
    it('keeps every tier as it is with the switch on, and drops only its MSAA with it off', () => {
        for (const tier of TIERS) {
            const look = mod.POST_LOOK[tier];
            expect(look, `${id} ${tier}`).toBeTruthy();
            expect(postLookWithAntialias(look, true)).toBe(look);
            const off = postLookWithAntialias(look, false);
            expect(Boolean(off.msaa), `${id} ${tier}`).toBe(false);
            const { msaa: _a, ...rest } = look;
            const { msaa: _b, ...restOff } = off;
            expect(restOff, `${id} ${tier}`).toEqual(rest);
        }
    });

    const kind = FXAA_ONLY.has(id)
        ? 'has no MSAA on any tier (FXAA only)'
        : 'draws with MSAA on some tier, so the switch reaches it';
    it(kind, () => {
        const withMsaa = TIERS.filter((tier) => Boolean(mod.POST_LOOK[tier].msaa));
        if (FXAA_ONLY.has(id)) expect(withMsaa).toEqual([]);
        else expect(withMsaa.length).toBeGreaterThan(0);
    });

    it('passes its look through the switch where the theme builds its post', () => {
        const source = fs.readFileSync(path.join(ROOT, 'src/themes', id, `${id}-theme.js`), 'utf8');
        expect(source).toContain("import { postLookWithAntialias } from '../shared/scene-antialias.js';");
        const call = 'postLookWithAntialias(POST_LOOK[this.quality] || POST_LOOK.High, this.getAntialiasEnabled())';
        expect(source).toContain(call);
    });
});

describe('the scene pass follows the switch (three kinds of look table)', () => {
    const owned = [];
    afterEach(() => {
        while (owned.length) owned.pop()?.dispose?.();
    });
    const fakeRenderer = () => ({
        toneMapping: THREE.NoToneMapping,
        toneMappingExposure: 1,
        outputColorSpace: THREE.SRGBColorSpace,
        render: vi.fn(),
    });
    const build = (Post, look) => {
        const post = new Post(fakeRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera(), { look });
        owned.push(post);
        return post;
    };

    it.each([
        ['winter (a sample count)', winter.WinterPost, winter.POST_LOOK.High],
        ['thermal-bloom (a flag, Ultra)', thermalBloom.ThermalBloomPost, thermalBloom.POST_LOOK.Ultra],
        ['rainbow-terraces (a count, ||)', rainbowTerraces.RainbowTerracesPost, rainbowTerraces.POST_LOOK.High],
    ])('%s: 4 samples with the switch on, 0 with it off', (_name, Post, look) => {
        expect(build(Post, postLookWithAntialias(look, true)).scenePass.options.samples).toBe(4);
        expect(build(Post, postLookWithAntialias(look, false)).scenePass.options.samples).toBe(0);
    });
});
