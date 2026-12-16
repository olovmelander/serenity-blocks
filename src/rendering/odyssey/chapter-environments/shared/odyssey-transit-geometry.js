/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
import * as THREE from 'three/webgpu';
import {
    CONCOURSE_FACES, CONCOURSE_POINTS, EXPRESS_FACES, EXPRESS_POINTS,
} from './odyssey-transit-mesh.js';

// Map each triangle to the dominant face of the original instance. A
// window or door stays at one height all the way round the mouldings.
function shell(points, triangles, width, height, depth) {
    const pos = new Float32Array(triangles.length * 3);
    const uv = new Float32Array(triangles.length * 2);
    triangles.forEach((v, i) => {
        pos[i * 3] = points[v * 3] * width * 0.001;
        pos[i * 3 + 1] = points[v * 3 + 1] * height * 0.001;
        pos[i * 3 + 2] = points[v * 3 + 2] * depth * 0.001;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    triangles.forEach((v, i) => {
        const x = points[v * 3] * 0.001;
        const y = points[v * 3 + 1] * 0.001;
        const z = points[v * 3 + 2] * 0.001;
        const nx = normals.getX(i);
        const ny = normals.getY(i);
        const nz = normals.getZ(i);
        const side = Math.abs(nx) > Math.abs(nz);
        const top = Math.abs(ny) > Math.max(Math.abs(nx), Math.abs(nz));
        let u = side ? -Math.sign(nx) * z : Math.sign(nz) * x;
        if (top) u = x;
        uv[i * 2] = 0.5 + u;
        uv[i * 2 + 1] = 0.5 + (top ? -Math.sign(ny) * z : y);
    });
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geometry;
}

export const trainCarGeometry = () => shell(EXPRESS_POINTS, EXPRESS_FACES, 1, 1, 1);

export const concourseGeometry = (width, height, depth) => shell(CONCOURSE_POINTS, CONCOURSE_FACES, width, height, depth);
