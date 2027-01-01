// Both early warm-up and the pipeline manager load this entry. Returning all of
// three/webgpu from a dynamic import keeps the entire TSL namespace in the build.
// Keep this file in Vite's three chunk so warming it still costs one request.
export { Renderer, WebGPUBackend } from 'three/webgpu';
