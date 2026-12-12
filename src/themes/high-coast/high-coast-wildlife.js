/** Two tiny indexed Blender meshes. Decoder shared by the heath and the gull flock. */
import * as THREE from 'three/webgpu';
import models from './assets/coastal-life.json';

export function coastalGeometry(name) {
    const { vertices, indices } = models[name];
    const count = vertices.length / 4;
    const pos = new Float32Array(count * 3);
    const region = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) pos[3 * i + k] = vertices[4 * i + k] / 1000;
        region[i] = vertices[4 * i + 3];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('aRegion', new THREE.BufferAttribute(region, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
