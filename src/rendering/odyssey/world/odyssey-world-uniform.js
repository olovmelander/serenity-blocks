/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * A value the whole world reads the same: the sun, the sky's colours, the clock, the mists.
 *
 * A plain `uniform()` sits in the block of uniforms each drawn OBJECT owns, and three compares and
 * uploads that block object by object, every frame. The One World's materials read some seventy
 * such values, and on a travel a dozen of them change every frame, so every object's block was
 * uploaded again in a dozen small pieces.
 *
 * In three's render group the value sits in a block that objects SHARE (the camera's matrices live
 * there too; one block for every material that reads the same set of such values): it is compared
 * and uploaded once a render call. The values, the shaders' arithmetic and the picture are the same.
 *
 * Measured on the map at 240 Hz (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md, §14): over the meadow
 * 890 buffer writes a frame became 230, and the frame's work on the page's thread 2.5 ms became
 * 2.3 ms; in the lava and under the sea, where few objects read these values, nothing changed.
 *
 * A value an object sets for itself (`onObjectUpdate`: a swimmer's phase, a pass's face) must stay
 * a plain `uniform()`: in the shared block the first object's value would be everyone's. So must a
 * value that is changed while a render call is under way: the block is read once, at the first
 * object that uses it.
 */
import { renderGroup, uniform } from 'three/tsl';

/**
 * A uniform every object of a render reads the same, uploaded once a render.
 * @param {*} value a number, a Color, a Vector2, 3 or 4
 * @returns {*} the uniform node (its `.value` is set as any uniform's)
 */
export function worldUniform(value) {
    return uniform(value).setGroup(renderGroup);
}
