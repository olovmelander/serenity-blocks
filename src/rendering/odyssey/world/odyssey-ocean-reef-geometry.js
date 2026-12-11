/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE REEF'S ARRAYS AS GEOMETRIES (2026-12-11). odyssey-ocean-reef.js plants the island's
 * underwater flank and computes its meshes' arrays, with no three in it, so the world's bake can
 * run it in a worker (odyssey-world-bake-reef.js). This file is the page's half: it wraps arrays,
 * whoever made them, as the geometries odyssey-ocean-scenery.js draws.
 *
 * The typed arrays are wrapped, not copied: a reef that came with the world's bake is drawn from
 * the bake's own arrays, which the session keeps (odyssey-world-bake-loader.js). Nothing writes
 * to them after they are made.
 */
import * as THREE from 'three/webgpu';
import { buildReefKelpData, buildReefPoolData, buildReefRockData } from './odyssey-ocean-reef.js';

/**
 * The rock and its life: position, normal, color, aLife, aLight.
 * @param {ReturnType<typeof buildReefRockData>} data
 * @returns {THREE.BufferGeometry}
 */
export function reefRockGeometry(data) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colours, 3));
    geometry.setAttribute('aLife', new THREE.BufferAttribute(data.life, 3));
    geometry.setAttribute('aLight', new THREE.BufferAttribute(data.light, 4, true));
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 4;
    return geometry;
}

/**
 * The gardens' light on the sand: position, color, aPool (indexed).
 * @param {ReturnType<typeof buildReefPoolData>} data
 * @returns {THREE.BufferGeometry}
 */
export function reefPoolGeometry(data) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colours, 3));
    geometry.setAttribute('aPool', new THREE.Float32BufferAttribute(data.pool, 3));
    geometry.setIndex(data.index);
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 2;
    return geometry;
}

/**
 * The kelp: position, color, aKelp.
 * @param {ReturnType<typeof buildReefKelpData>} data
 * @returns {THREE.BufferGeometry}
 */
export function reefKelpGeometry(data) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colours, 3));
    geometry.setAttribute('aKelp', new THREE.BufferAttribute(data.kelp, 4));
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 8;
    return geometry;
}

/**
 * The rock's geometry, computed here.
 * @param {Parameters<typeof buildReefRockData>[0]} plan
 * @param {number[]} [toLight] unit vector up the shafts, toward the light (default: straight up)
 */
export function buildReefRockGeometry(plan, toLight = [0, 1, 0]) {
    return reefRockGeometry(buildReefRockData(plan, toLight));
}

/**
 * The pools' geometry, computed here.
 * @param {Parameters<typeof buildReefPoolData>[0]} plan
 * @param {(x: number, z: number) => number} heightAt
 */
export function buildReefPoolGeometry(plan, heightAt) {
    return reefPoolGeometry(buildReefPoolData(plan, heightAt));
}

/**
 * The kelp's geometry, computed here.
 * @param {Parameters<typeof buildReefKelpData>[0]} plan
 */
export function buildReefKelpGeometry(plan) {
    return reefKelpGeometry(buildReefKelpData(plan));
}
