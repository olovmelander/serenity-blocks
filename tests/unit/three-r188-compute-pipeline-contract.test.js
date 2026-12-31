import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Private contracts used by the native compiler's readiness and dispatch guards.
// Check the shipped bundle AND source. On an upgrade, re-audit rather than loosening the pin.
const read = (rel) => readFileSync(new URL('../../node_modules/three/' + rel, import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n');
// r188: three.webgpu.js imports the node system from three.nodes.js; both ship.
const build = `${read('build/three.webgpu.js')}\n${read('build/three.nodes.js')}`;
const renderer = read('src/renderers/common/Renderer.js');
const pipelines = read('src/renderers/common/Pipelines.js');
const backend = read('src/renderers/webgpu/WebGPUBackend.js');
const utils = read('src/renderers/webgpu/utils/WebGPUPipelineUtils.js');

function method(source, signature) {
    const start = source.indexOf(signature);
    expect(start, signature).toBeGreaterThanOrEqual(0);
    const end = source.indexOf('\n\t}', start);
    expect(end, signature).toBeGreaterThan(start);
    return source.slice(start, end);
}

const bothMethods = (source, signature) => [method(source, signature), method(build, signature)];

describe('three r188 native compute-pipeline contract', () => {
    it('pins both the manifest and installed library to 0.188.0', () => {
        expect(JSON.parse(read('package.json')).version).toBe('0.188.0');
        const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
        expect(manifest.dependencies.three).toBe('0.188.0');
    });

    it('native compilation owns onInit, disposal listeners and the node updates before pipeline creation', () => {
        for (const body of bothMethods(renderer, 'async compileComputeAsync( computeNodes, onProgress = null ) {')) {
            expect(body).toContain('const compiling = this._compilingComputeNodes;');
            expect(body).toContain('compiling.get( computeNode )?.version === computeNode.version');
            expect(body).toContain('await Promise.all( [ promise, ...pending ] );');
            expect(body).toContain('if ( compiling.get( computeNode )?.promise === promise ) compiling.delete( computeNode );');
        }
        for (const body of bothMethods(renderer, 'async _compileComputeAsync( computeList, onLoaded ) {')) {
            expect(body).toMatch(/if \( pipelines\.has\( computeNode \) === false \)[\s\S]*computeNode\.addEventListener\( 'dispose', dispose \);[\s\S]*onInitFn\.call\( computeNode, \{ renderer: this \} \);/);
            expect(body).toContain('pipelines.delete( computeNode );');
            expect(body).toContain('bindings.deleteForCompute( computeNode );');
            expect(body).toContain('nodes.delete( computeNode );');
            expect(body).toMatch(/nodes\.updateBeforeForCompute\( computeNode \);[\s\S]*nodes\.updateForCompute\( computeNode \);[\s\S]*bindings\.updateForCompute\( computeNode \);[\s\S]*const compilationPromises = \[\];[\s\S]*pipelines\.getForCompute\( computeNode, computeBindings, compilationPromises \);[\s\S]*const promise = Promise\.all\( compilationPromises \)\.then\([\s\S]*await Promise\.all\( compilingPipelines \);/);
            expect(body).not.toContain('backend.compute(');
        }
    });

    it('native GPU compilation fills the guarded slot but resolves even on failure', () => {
        for (const body of bothMethods(utils, 'createComputePipeline( pipeline, bindings, promises = null ) {')) {
            expect(body).toContain('const pipelineGPU = backend.get( pipeline );');
            expect(body).toMatch(/device\.createComputePipelineAsync\( _computePipelineDescriptor \);[\s\S]*pipelineGPU\.pipeline = await pipelinePromise;[\s\S]*if \( errorScope !== null \|\| asyncError !== null \)[\s\S]*pipelineGPU\.error = true;/);
            expect(body).toMatch(/finally \{[\s\S]*resolve\(\);/);
            expect(body).toContain('promises.push( promise );');
        }
    });

    it('cached node data exposes the pipeline and native creation receives the promise sink', () => {
        for (const source of [pipelines, build]) {
            expect(source).toContain('data.pipeline = pipeline;');
            expect(source).toMatch(/this\.caches\.set\( cacheKey, pipeline \);\s*this\.backend\.createComputePipeline\( pipeline, bindings, promises \)/);
            expect(source).toContain('return data.pipeline === undefined || data.version !== computeNode.version;');
        }
        const map = read('src/renderers/common/DataMap.js');
        expect(map).toContain('this.data.set( object, map );');
        expect(map).toContain('return this.data.has( object );');
    });

    it('live compute can still create synchronously and dispatch an unguarded GPU slot', () => {
        for (const source of [renderer, build]) {
            expect(source).toContain('const computePipeline = pipelines.getForCompute( computeNode, computeBindings );');
            expect(source).toContain('backend.compute( computeNodes, computeNode, computeBindings, computePipeline, dispatchSize );');
        }
        for (const body of bothMethods(backend, 'compute( computeGroup, computeNode, bindings, pipeline, dispatchSize = null ) {')) {
            expect(body).toContain('const pipelineData = this.get( pipeline );');
            expect(body).toContain('if ( pipelineData.error === true ) return;');
            expect(body).toContain('const pipelineGPU = pipelineData.pipeline;');
            expect(body).toContain('passEncoderGPU.setPipeline( pipelineGPU );');
        }
        for (const source of [backend, build]) {
            expect(source).toContain('this.pipelineUtils.createComputePipeline( computePipeline, bindings, promises );');
        }
    });
});
