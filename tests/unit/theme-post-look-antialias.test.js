import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { postLookWithAntialias, sceneFxaa } from '../../src/themes/shared/scene-antialias.js';
import * as aetherTides from '../../src/themes/aether-tides/aether-tides-post.js';
import * as astralWeave from '../../src/themes/astral-weave/astral-weave-post.js';
import * as bioluminescence from '../../src/themes/bioluminescence/bioluminescence-post.js';
import { BlackHolePost } from '../../src/themes/black-hole/black-hole-post.js';
import { QUALITY_PRESETS as BLACK_HOLE_PRESETS } from '../../src/themes/black-hole/black-hole-quality.js';
import * as chiralGold from '../../src/themes/chiral-gold/chiral-gold-post.js';
import * as chromaticImpasto from '../../src/themes/chromatic-impasto/chromatic-impasto-post.js';
import * as cinderDrift from '../../src/themes/cinder-drift/cinder-drift-post.js';
import * as cosmicNoir from '../../src/themes/cosmic-noir/cosmic-noir-post.js';
import { CrystalCavePost } from '../../src/themes/crystal-cave/crystal-cave-post.js';
import * as fluidDreams from '../../src/themes/fluid-dreams/fluid-dreams-post.js';
import * as galaxy from '../../src/themes/galaxy/galaxy-post.js';
import * as geode from '../../src/themes/geode/geode-post.js';
import * as halcyonApex from '../../src/themes/halcyon-apex/halcyon-apex-post.js';
import * as himalayanPeak from '../../src/themes/himalayan-peak/himalayan-peak-post.js';
import * as iceTemple from '../../src/themes/ice-temple/ice-temple-post.js';
import * as kaleidosonic from '../../src/themes/kaleidosonic/kaleidosonic-post.js';
import * as koiPond from '../../src/themes/koi-pond/koi-pond-post.js';
import * as lunara from '../../src/themes/lunara/lunara-post.js';
import * as moonlitGreenhouse from '../../src/themes/moonlit-greenhouse/moonlit-greenhouse-post.js';
import * as nebulaFlow from '../../src/themes/nebula-flow/nebula-flow-post.js';
import * as neonDistrict from '../../src/themes/neon-district/neon-district-post.js';
import * as ocean from '../../src/themes/ocean/ocean-post.js';
import * as rainbark from '../../src/themes/rainbark/rainbark-post.js';
import * as rainbowTerraces from '../../src/themes/rainbow-terraces/rainbow-terraces-post.js';
import * as serenityWarp from '../../src/themes/serenity-warp/serenity-warp-post.js';
import * as solarEclipse from '../../src/themes/solar-eclipse/solar-eclipse-post.js';
import * as starlight from '../../src/themes/starlight/starlight-post.js';
import * as stellarDrift from '../../src/themes/stellar-drift/stellar-drift-post.js';
import * as stellarVelocity from '../../src/themes/stellar-velocity/stellar-velocity-post.js';
import * as stillwater from '../../src/themes/stillwater/stillwater-post.js';
import * as sunset from '../../src/themes/sunset/sunset-post.js';
import * as supernova from '../../src/themes/supernova/supernova-post.js';
import * as thermalBloom from '../../src/themes/thermal-bloom/thermal-bloom-post.js';
import * as tornado from '../../src/themes/tornado/tornado-post.js';
import * as vesperChrysalis from '../../src/themes/vesper-chrysalis/vesper-chrysalis-post.js';
import * as voidEmber from '../../src/themes/void-ember/void-ember-post.js';
import * as voltageStorm from '../../src/themes/voltage-storm/voltage-storm-post.js';
import * as waves from '../../src/themes/waves/waves-post.js';
import * as winter from '../../src/themes/winter/winter-post.js';

// The themes whose post look table carries their smoothing (the scene pass's MSAA, FXAA) and that take
// the game's antialiasing switch through postLookWithAntialias() (the other post themes read it themselves).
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
    'moonlit-greenhouse': moonlitGreenhouse,
    'neon-district': neonDistrict,
    ocean,
    rainbark,
    'rainbow-terraces': rainbowTerraces,
    'serenity-warp': serenityWarp,
    'stellar-drift': stellarDrift,
    stillwater,
    sunset,
    'thermal-bloom': thermalBloom,
    tornado,
    'vesper-chrysalis': vesperChrysalis,
    'void-ember': voidEmber,
    'voltage-storm': voltageStorm,
    waves,
    winter,
};
// No MSAA in the look table (Waves takes its scene pass's samples from sceneSamples() instead).
const FXAA_ONLY = new Set(['fluid-dreams', 'koi-pond', 'sunset', 'waves']);
const TIERS = ['Extreme', 'Ultra', 'High', 'Medium', 'Low', 'Minimal'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IMPORT_LOOK = /import \{[^}]*\bpostLookWithAntialias\b[^}]*\} from '\.\.\/shared\/scene-antialias\.js';/;

describe('every post look that turns MSAA on reaches the switch', () => {
    // The whole fleet, so a new look table cannot skip it: through postLookWithAntialias(), or
    // the theme hands its scene pass `getAntialiasEnabled() ? look.msaa : 0` itself.
    const TAKES = /postLookWithAntialias\(|getAntialiasEnabled\(\) \? (?:this\.)?look\.msaa : 0/;
    const themesDir = path.join(ROOT, 'src/themes');
    const withMsaa = fs.readdirSync(themesDir).filter((id) => {
        const post = path.join(themesDir, id, `${id}-post.js`);
        if (!fs.existsSync(post)) return false;
        const src = fs.readFileSync(post, 'utf8');
        return src.includes('export const POST_LOOK') && /\bmsaa: (?:true|[1-9])/.test(src);
    });

    it('finds the look tables with MSAA', () => {
        expect(withMsaa.length).toBeGreaterThan(20);
    });

    it.each(withMsaa)('%s', (id) => {
        const theme = fs.readFileSync(path.join(themesDir, id, `${id}-theme.js`), 'utf8');
        expect(theme).toMatch(TAKES);
    });
});

describe('postLookWithAntialias', () => {
    it('hands the tier\'s look back as it is with antialiasing on', () => {
        const look = Object.freeze({ msaa: 4, fxaa: false, bloom: true });
        expect(postLookWithAntialias(look, true)).toBe(look);
        expect(postLookWithAntialias(look)).toBe(look);
    });

    it('drops the MSAA and the FXAA with antialiasing off and keeps everything else', () => {
        const count = Object.freeze({
            msaa: 4, fxaa: true, bloom: true, shafts: 14,
        });
        expect(postLookWithAntialias(count, false)).toEqual({
            msaa: 0, fxaa: false, bloom: true, shafts: 14,
        });
        const flag = Object.freeze({ msaa: true, fxaa: false, bloom: true });
        expect(postLookWithAntialias(flag, false)).toEqual({ msaa: false, fxaa: false, bloom: true });
        const fxaaOnly = Object.freeze({ fxaa: true, bloom: true });
        expect(postLookWithAntialias(fxaaOnly, false)).toEqual({ fxaa: false, bloom: true });
        expect(count.msaa).toBe(4); // the tier's own table is never written
        expect(fxaaOnly.fxaa).toBe(true);
    });

    it('leaves a look with no smoothing of its own and a missing look alone', () => {
        const plain = Object.freeze({ bloom: true });
        expect(postLookWithAntialias(plain, false)).toBe(plain);
        expect(postLookWithAntialias(null, false)).toBeNull();
        expect(postLookWithAntialias(undefined, false)).toBeUndefined();
    });
});

describe('sceneFxaa (the shader-drawn themes)', () => {
    it('closes the picture with FXAA from Medium up, and only with the game\'s antialiasing on', () => {
        expect(TIERS.map((tier) => sceneFxaa(tier))).toEqual([true, true, true, true, false, false]);
        expect(TIERS.map((tier) => sceneFxaa(tier, true))).toEqual([true, true, true, true, false, false]);
        expect(TIERS.map((tier) => sceneFxaa(tier, false))).toEqual([false, false, false, false, false, false]);
        expect(sceneFxaa('constructor')).toBe(false);
        expect(sceneFxaa(undefined)).toBe(false);
    });
});

describe.each(Object.entries(LOOKS))('%s post look and the antialiasing switch', (id, mod) => {
    it('keeps every tier as it is with the switch on, and drops only its MSAA and FXAA with it off', () => {
        for (const tier of TIERS) {
            const look = mod.POST_LOOK[tier];
            expect(look, `${id} ${tier}`).toBeTruthy();
            expect(postLookWithAntialias(look, true)).toBe(look);
            const off = postLookWithAntialias(look, false);
            expect(Boolean(off.msaa), `${id} ${tier}`).toBe(false);
            expect(Boolean(off.fxaa), `${id} ${tier}`).toBe(false);
            const { msaa: _a, fxaa: _c, ...rest } = look;
            const { msaa: _b, fxaa: _d, ...restOff } = off;
            expect(restOff, `${id} ${tier}`).toEqual(rest);
        }
    });

    const kind = FXAA_ONLY.has(id)
        ? 'carries no MSAA in its look table (FXAA only there)'
        : 'draws with MSAA on some tier, so the switch reaches it';
    it(kind, () => {
        const withMsaa = TIERS.filter((tier) => Boolean(mod.POST_LOOK[tier].msaa));
        if (FXAA_ONLY.has(id)) expect(withMsaa).toEqual([]);
        else expect(withMsaa.length).toBeGreaterThan(0);
    });

    it('passes its look through the switch where the theme builds its post', () => {
        const source = fs.readFileSync(path.join(ROOT, 'src/themes', id, `${id}-theme.js`), 'utf8');
        expect(source).toMatch(IMPORT_LOOK);
        const call = 'postLookWithAntialias(POST_LOOK[this.quality] || POST_LOOK.High, this.getAntialiasEnabled())';
        expect(source).toContain(call);
    });
});

// The shader-drawn themes: one screen-filling surface, nothing for MSAA to resolve, so the switch
// reaches them as FXAA on the finished picture (sceneFxaa(), passed to the post as `fxaa`).
const SHADER_DRAWN = {
    galaxy,
    'aether-tides': aetherTides,
    supernova,
    'astral-weave': astralWeave,
    'stellar-velocity': stellarVelocity,
    'cosmic-noir': cosmicNoir,
    'chromatic-impasto': chromaticImpasto,
    kaleidosonic,
    'nebula-flow': nebulaFlow,
    'solar-eclipse': solarEclipse,
    starlight,
};
/** The post class a shader-drawn theme's module exports (GalaxyPost, ...). */
const postClass = (mod) => {
    const found = Object.entries(mod)
        .filter(([name, value]) => /^[A-Z]\w*Post$/.test(name) && typeof value === 'function');
    expect(found).toHaveLength(1);
    return found[0][1];
};
// Edge-only FXAA (shared/edge-fxaa.js) where one-pixel stars and painted texture carry the look: three's
// FXAA blends them into their neighbours. Three's own where thin lit lines do (Kaleidosonic, Astral Weave).
const FXAA_EDGES = new Set([
    'galaxy', 'aether-tides', 'supernova', 'stellar-velocity', 'cosmic-noir', 'black-hole', 'chromatic-impasto',
    'nebula-flow', 'solar-eclipse', 'starlight',
]);
/** 0 for edge-only FXAA, null for three's own (which has no such setting). */
const subpixel = (node) => node?.subpixelBlending ?? null;
const FXAA_CALL = 'fxaa: sceneFxaa(this.quality, this.getAntialiasEnabled()),';
const IMPORT_FXAA = "import { sceneFxaa } from '../shared/scene-antialias.js';";

describe.each([...Object.keys(SHADER_DRAWN), 'black-hole'])('%s takes the switch as FXAA', (id) => {
    it('hands the post sceneFxaa() where the theme builds it', () => {
        const source = fs.readFileSync(path.join(ROOT, 'src/themes', id, `${id}-theme.js`), 'utf8');
        expect(source).toContain(IMPORT_FXAA);
        expect(source).toContain(FXAA_CALL);
    });
});

// The posts that add FXAA themselves (Medium's single-sampled pass, or every tier) and are told the
// switch: the forest family and Crystal Cave.
describe.each(['fall', 'forest', 'golden-forest', 'sakura-twilight', 'summer', 'verdant-hills', 'crystal-cave'])(
    '%s tells its post the switch',
    (id) => {
        it('passes the game\'s antialiasing to the post it builds', () => {
            const source = fs.readFileSync(path.join(ROOT, 'src/themes', id, `${id}-theme.js`), 'utf8');
            expect(source).toContain('antialias: this.getAntialiasEnabled(),');
        });
    },
);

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

    it.each([
        ['sunset (FXAA only)', sunset.SunsetPost, sunset.POST_LOOK.High],
        ['koi-pond (FXAA only)', koiPond.KoiPondPost, koiPond.POST_LOOK.High],
    ])('%s: FXAA closes the picture with the switch on, none with it off', (_name, Post, look) => {
        expect(look.fxaa).toBe(true);
        expect(nodeType(build(Post, postLookWithAntialias(look, true)).pipeline.outputNode)).toBe('FXAANode');
        expect(nodeType(build(Post, postLookWithAntialias(look, false)).pipeline.outputNode)).not.toBe('FXAANode');
    });

    it.each(Object.entries(SHADER_DRAWN))('%s: FXAA from Medium up with the switch on, none with it off', (id, mod) => {
        const Post = postClass(mod);
        for (const tier of ['High', 'Medium']) {
            const make = (antialias) => new Post(fakeRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera(), {
                look: mod.POST_LOOK[tier], fxaa: sceneFxaa(tier, antialias),
            });
            const on = make(true);
            const off = make(false);
            owned.push(on, off);
            expect(nodeType(on.pipeline.outputNode), `${id} ${tier} on`).toBe('FXAANode');
            expect(subpixel(on.pipeline.outputNode), `${id} ${tier} kind`).toBe(FXAA_EDGES.has(id) ? 0 : null);
            expect(nodeType(off.pipeline.outputNode), `${id} ${tier} off`).not.toBe('FXAANode');
        }
    });

    it('black-hole: FXAA from Medium up with the switch on, none with it off', () => {
        for (const tier of ['High', 'Medium']) {
            const make = (antialias) => new BlackHolePost({
                renderer: fakeRenderer(),
                scene: new THREE.Scene(),
                camera: new THREE.PerspectiveCamera(),
                preset: BLACK_HOLE_PRESETS[tier],
                fxaa: sceneFxaa(tier, antialias),
            });
            const on = make(true);
            const off = make(false);
            owned.push(on, off);
            expect(nodeType(on.pipeline.outputNode), `${tier} on`).toBe('FXAANode');
            expect(subpixel(on.pipeline.outputNode), `${tier} kind`).toBe(0);
            expect(nodeType(off.pipeline.outputNode), `${tier} off`).not.toBe('FXAANode');
        }
    });

    it('crystal-cave: FXAA on every tier with a post, none with the switch off', () => {
        for (const quality of ['High', 'Medium']) {
            const make = (antialias) => new CrystalCavePost({
                renderer: fakeRenderer(),
                scene: new THREE.Scene(),
                camera: new THREE.PerspectiveCamera(),
                quality,
                antialias,
            });
            const on = make(true);
            const off = make(false);
            owned.push(on, off);
            expect(nodeType(on.pipeline.outputNode), `${quality} on`).toBe('FXAANode');
            expect(nodeType(off.pipeline.outputNode), `${quality} off`).not.toBe('FXAANode');
        }
    });
});

/** The node a pipeline outputs, unwrapped from TSL's proxy: its class's type name. */
function nodeType(node) {
    return node?.constructor?.type ?? null;
}
