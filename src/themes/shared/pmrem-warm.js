/**
 * Warm three's reflection map (PMREM) pipelines before a theme's first frame.
 *
 * A material that samples an equirectangular environment (scene.environment) makes three's
 * PMREMNode turn it into a PMREM the first time it builds: its passes compile synchronously on the
 * GPU process then (they draw into cube targets, which the app's async pipelines leave synchronous),
 * a stall of the theme still playing in an in-play switch. On r186 that was 21 + 39 ms in Chiral
 * Gold, and its worst load frame went 84-96 -> 38 ms with the warm. Compiling the same draws
 * asynchronously first, into targets of the same size and format, leaves those pipelines cached for
 * that first build.
 *
 * Use the real equirectangular conversion to set up its shaders, uniforms and targets.
 * Record the cube passes on this private generator instead of drawing them. Three moved
 * the box, camera and draw method into CubeMapGenerator in r188. Each unique target and
 * material pair only needs one compile, even when drawn into several mip levels.
 *
 * three frees a pipeline when the last material using it is disposed, so the warm materials are
 * kept until the theme lets them go (the returned release, at its dispose); their render targets
 * are freed at once (a pipeline does not hold them).
 *
 * tests/unit/pmrem-warm.test.js checks the cube hooks and the real pass list.
 * A failed warm leaves the ordinary first build in charge.
 */
import * as THREE from 'three/webgpu';

/**
 * @param {THREE.WebGPURenderer} renderer  an initialised renderer (WebGPU; WebGL2 is left alone)
 * @param {THREE.Texture} texture  the equirectangular environment the scene will use
 * @returns {Promise<?Function>} a release for the warm materials (null when nothing was warmed);
 *   never rejects
 */
export async function warmPmremPipelines(renderer, texture) {
    if (!renderer?.backend?.isWebGPUBackend || !texture?.image) return null;
    if (typeof renderer.getRenderTarget !== 'function' || typeof renderer.compileAsync !== 'function') return null;
    const generator = new THREE.PMREMGenerator(renderer);
    const cube = generator._cubeMapGenerator ?? generator;
    const draw = cube === generator ? '_renderCube' : 'render';
    const previous = {
        target: renderer.getRenderTarget(),
        face: renderer.getActiveCubeFace?.() ?? 0,
        level: renderer.getActiveMipmapLevel?.() ?? 0,
    };
    let pmrem = null;
    let warmed = false;
    try {
        await renderer.init?.();
        /** target → the materials drawn into it (and the first level each is drawn at) */
        const draws = new Map();
        if (typeof cube[draw] !== 'function') throw new Error('Missing PMREM cube renderer');
        cube[draw] = (target, lod, material) => {
            if (!draws.has(target)) draws.set(target, new Map());
            const materials = draws.get(target);
            if (!materials.has(material)) materials.set(material, lod);
        };
        pmrem = generator.fromEquirectangular(texture);
        const mesh = cube._boxMesh;
        const camera = cube._cubeCamera.children[0];
        for (const [target, materials] of draws) {
            for (const [material, lod] of materials) {
                mesh.material = material;
                renderer.setRenderTarget(target, 0, lod);
                // eslint-disable-next-line no-await-in-loop -- one pass at a time, as the build draws them
                await renderer.compileAsync(mesh, camera);
                warmed = true;
            }
        }
    } catch {
        warmed = false;
    } finally {
        renderer.setRenderTarget(previous.target, previous.face, previous.level);
        delete cube[draw];
        pmrem?.dispose();
        generator._sourceTarget?.dispose();
        generator._sourceTarget = null;
    }
    if (!warmed) {
        generator.dispose();
        return null;
    }
    let released = false;
    return () => {
        if (released) return;
        released = true;
        generator.dispose();
    };
}
