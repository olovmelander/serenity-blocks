import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { warmPmremPipelines } from '../../src/themes/shared/pmrem-warm.js';

const source = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const extras = 'node_modules/three/src/renderers/common/extras';

/**
 * shared/pmrem-warm.js compiles three's reflection-map pipelines ahead of a theme's first frame by
 * recording the real PMREMGenerator conversion on a private instance. If an upgrade
 * renames them the warm quietly does nothing (it never throws), so this test is what notices.
 */
describe('the PMREM warm', () => {
    it('finds the PMREMGenerator internals it drives', () => {
        const generator = new THREE.PMREMGenerator({});
        const cube = generator._cubeMapGenerator ?? generator;
        const draw = cube === generator ? '_renderCube' : 'render';
        expect(typeof cube[draw]).toBe('function');
        expect(Object.hasOwn(cube, draw)).toBe(false);
        expect(cube._boxMesh?.isMesh).toBe(true);
        expect(cube._cubeCamera?.children?.[0]?.isPerspectiveCamera).toBe(true);
        const src = source(`${extras}/PMREMGenerator.js`);
        expect(src).toContain('this._setSize( texture.image.width / 4 );');
        expect(src).toContain('this._applyPMREM( pmremTarget );');
        expect(src).toContain('if ( this._sourceTarget !== null ) this._sourceTarget.dispose();');
        const owner = cube === generator ? 'this' : 'this._cubeMapGenerator';
        if (cube === generator) {
            expect(src).toContain('this._renderCube( this._getSourceTarget(), 0, material );');
            expect(src.match(/cubeCamera\.update\(/g)).toHaveLength(2);
        } else {
            const common = source(`${extras}/CubeMapGenerator.js`);
            expect(src).toContain('this._cubeMapGenerator.fromTexture( texture, this._getSourceTarget() );');
            expect(common).toContain('this.render( renderTarget, 0, material );');
            expect(common.match(/cubeCamera\.update\(/g)).toHaveLength(1);
            expect(src.match(/cubeCamera\.update\(/g)).toHaveLength(1);
        }
        for (const material of ['_ggxMaterial', '_integrationMaterial']) {
            expect(src).toContain(`${owner}.${draw}( pmremTarget, lod, this.${material} );`);
        }
        generator.dispose();
        const node = source('node_modules/three/src/nodes/pmrem/PMREMNode.js');
        expect(node).toContain('renderTarget = generator.fromEquirectangular( texture, renderTarget );');
    });

    it('leaves a WebGL2 renderer or a texture without an image alone', async () => {
        await expect(warmPmremPipelines({ backend: { isWebGPUBackend: false } }, { image: {} })).resolves.toBeNull();
        await expect(warmPmremPipelines({ backend: { isWebGPUBackend: true } }, {})).resolves.toBeNull();
    });

    it('records the conversion\'s passes and compiles each once into its target, drawing nothing', async () => {
        const compiled = [];
        let bound = { target: 'canvas', face: 0, level: 0 };
        const renderer = {
            backend: { isWebGPUBackend: true },
            init: async () => {},
            hasInitialized: () => true,
            getRenderTarget: () => bound.target,
            getActiveCubeFace: () => bound.face,
            getActiveMipmapLevel: () => bound.level,
            setRenderTarget(target, face = 0, level = 0) { bound = { target, face, level }; },
            async compileAsync(mesh) {
                compiled.push({ target: bound.target, level: bound.level, material: mesh.material.name });
            },
            render: () => { throw new Error('the warm must not draw'); },
        };
        const release = await warmPmremPipelines(renderer, { image: { width: 2048, height: 1024 } });
        expect(typeof release).toBe('function');
        // The equirect pass into the source cube; GGX and integration into the PMREM (3 rough levels).
        expect(compiled.map((c) => c.material)).toEqual(THREE.REVISION === '187'
            ? ['PMREM_equirect', 'PMREM_ggx', 'PMREM_integration']
            : ['PMREM / Equirect', 'PMREM / GGX', 'PMREM / Integration']);
        expect(compiled[0].target.isCubeRenderTarget).toBe(true);
        expect(compiled[1].target).toBe(compiled[2].target);
        expect(compiled[1].target.texture.isPMREMTexture).toBe(true);
        expect(compiled[2].level).toBeGreaterThan(compiled[1].level);
        expect(bound).toEqual({ target: 'canvas', face: 0, level: 0 });
        release();
        release();
    });

    it('always restores the caller and frees both temporary targets if compilation fails', async () => {
        const original = { name: 'live' };
        let bound = [original, 3, 2];
        const disposed = [];
        const renderer = {
            backend: { isWebGPUBackend: true },
            hasInitialized: () => true,
            getRenderTarget: () => bound[0],
            getActiveCubeFace: () => bound[1],
            getActiveMipmapLevel: () => bound[2],
            setRenderTarget(...next) { bound = next; },
            async compileAsync() {
                const [target] = bound;
                target.addEventListener('dispose', () => disposed.push(target));
                if (target.texture.isPMREMTexture) throw new Error('compile rejected');
            },
        };
        expect(await warmPmremPipelines(renderer, { image: { width: 2048 } })).toBeNull();
        expect(bound).toEqual([original, 3, 2]);
        expect(disposed).toHaveLength(2);
        expect(new Set(disposed).size).toBe(2);
    });

    it('exposes the live target between async passes and respects later target changes', async () => {
        let binding = ['initial', 3, 1];
        const seen = [];
        const renderer = {
            backend: { isWebGPUBackend: true },
            hasInitialized: () => true,
            getRenderTarget: () => binding[0],
            getActiveCubeFace: () => binding[1],
            getActiveMipmapLevel: () => binding[2],
            setRenderTarget(target, face = 0, mip = 0) { binding = [target, face, mip]; },
            async compileAsync() {
                expect(binding[0].isCubeRenderTarget).toBe(true);
                await Promise.resolve();
                seen.push(binding);
                this.setRenderTarget('live', 5, 2);
            },
        };
        const release = await warmPmremPipelines(renderer, { image: { width: 2048, height: 1024 } });
        release?.();
        expect(seen).toEqual([['initial', 3, 1], ['live', 5, 2], ['live', 5, 2]]);
        expect(binding).toEqual(['live', 5, 2]);
    });

    it('is released with Chiral Gold\'s runtime', () => {
        const theme = source('src/themes/chiral-gold/chiral-gold-theme.js');
        expect(theme).toContain(
            'this.releasePmremWarm = await warmPmremPipelines(renderer, this.world.textures.studio);',
        );
        expect(theme).toContain('this.releasePmremWarm?.();');
    });
});
