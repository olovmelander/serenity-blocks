/**
 * "Is this a front face?" for a material that three draws in two passes, answered by ONE shader.
 *
 * WHY. three draws a transparent DoubleSide material in two passes, the back faces and then the
 * front faces, by setting `material.side` to BackSide and then to FrontSide for the same object.
 * Its own `frontFacing` node writes the constant `false` into the shader of a BackSide draw, so
 * the two passes' fragment shaders differ in that one word and three compiles the material's
 * shader twice. For the sea that was its 145 KB fragment shader, the largest in the game, made
 * twice: 44-47 ms each on the browser's GPU thread, where nothing can be presented meanwhile,
 * and two runs of the driver's compiler (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md, section 14).
 *
 * WHAT. The same shader text in both passes: the rasteriser's own front-facing bit, turned over
 * in the back-face pass by a uniform that each pass sets for itself. three keeps one program per
 * shader text (Pipelines.getForRender), so both passes then share one shader module.
 *
 * WHY THE BIT MUST BE TURNED OVER. three does not draw back faces by culling the front ones: it
 * declares the other winding to be the front and culls "back" as always (WebGPUPipelineUtils.
 * _getPrimitiveState: `flipSided = material.side === BackSide`, frontFace CW, cullMode back; the
 * WebGL2 backend's WebGLState.setMaterial does the same). So in a BackSide pass the rasteriser
 * calls every fragment it draws FRONT-facing, though each is a back face of the mesh: which is
 * why three's own node cannot use the bit there and writes `false`. Read as it is, the bit shaded
 * the sea's underside as its top (seen in the first cut of this change, 2026-12-10).
 * tests/unit/odyssey-sea-one-shader.test.js pins those lines of three.
 */
import { BackSide, Node } from 'three/webgpu';
import { nodeImmutable, uniform } from 'three/tsl';

class RasterFrontFacingNode extends Node {
    static get type() {
        return 'SerenityRasterFrontFacingNode';
    }

    constructor() {
        super('bool');
        this.isRasterFrontFacingNode = true;
    }

    /** As three's FrontFacingNode: the builtin is read in place, never copied to a variable. */
    isCacheable() {
        return false;
    }

    generate(builder) {
        if (builder.shaderStage !== 'fragment') return 'true';
        return builder.getFrontFacing();
    }
}

/**
 * The rasteriser's front-facing bit as it is, whichever side the material is drawn with. In a
 * BackSide pass it is TRUE for every fragment (see the file header): not the mesh's facing.
 */
export const rasterFrontFacing = /* @__PURE__ */ nodeImmutable(RasterFrontFacingNode);

/** @returns {number} 1 while `material` is drawn as BackSide (three's back-face pass), else 0 */
export function backFacePassOf(material) {
    return material?.side === BackSide ? 1 : 0;
}

/**
 * Whether the fragment belongs to a front face of the mesh, with one shader text for both passes
 * of a material three draws in two (transparent, DoubleSide, not `forceSinglePass`). Use it in
 * place of three's `frontFacing` there. One call makes one uniform: call it once per material.
 * @returns {object} a bool node
 */
export function frontFacingInBothPasses() {
    // Object scope: each pass is a render object of its own with its own uniform buffer, and
    // three updates the value just before each draw, while `material.side` is the pass's.
    const backFacePass = uniform(0).onObjectUpdate(({ material }) => backFacePassOf(material));
    return rasterFrontFacing.notEqual(backFacePass.greaterThan(0.5));
}
