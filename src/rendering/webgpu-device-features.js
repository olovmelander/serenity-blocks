// @ts-check

/**
 * three r188's GPUFeatureName values (src/renderers/webgpu/utils/WebGPUConstants.js, not exported
 * from 'three/webgpu'). WebGPUBackend.init requests exactly those the adapter supports; each warm
 * path asks for the same set, so a theme gets the device its own init would have made.
 * tests/unit/theme-device-spare.test.js keeps this list equal to three's.
 */
export const THREE_GPU_FEATURES = Object.freeze([
    'core-features-and-limits', 'depth-clip-control', 'depth32float-stencil8', 'texture-compression-bc',
    'texture-compression-bc-sliced-3d', 'texture-compression-etc2', 'texture-compression-astc',
    'texture-compression-astc-sliced-3d', 'timestamp-query', 'indirect-first-instance', 'shader-f16',
    'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable',
    'clip-distances', 'dual-source-blending', 'subgroups', 'texture-formats-tier1', 'texture-formats-tier2',
]);

/**
 * @param {{features: ReadonlySet<string>}} adapter a GPUAdapter
 * @returns {string[]} the features three would request on this adapter
 */
export function threeFeatureList(adapter) {
    return THREE_GPU_FEATURES.filter((name) => adapter.features.has(name));
}
