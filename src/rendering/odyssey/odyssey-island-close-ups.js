import * as THREE from 'three/webgpu';

// Yaw east of north and pitch above the horizon, in degrees.
// The camera still adds its usual two units of eye height. Show
// the glade beyond the dolphins, then look across the flower banks
// to the grazing herd, and back towards the swans before the climb.
const VIEWS = new Map([
    [12, [-12, 4]], [13, [-7, 20]], // along the coast, then up over the beach
    [14, [2, 14]], [15, [2, 7]], // bring the blossom and double bow past the card
    [17, [9, 10]], [18, [-14, 1]],
    [21, [-5, 3]], [22, [-3, 10]], [23, [-4, 23]], // follow the thermal
    [25, [-3, 5]], [26, [-4, -4]], [27, [-7, -4]],
    [28, [3, 9]], [29, [9, 13]], [30, [14, 11]], // the windward shoulder
    [31, [9, 8]], [32, [-3, 4]], [33, [-6, -2]],
    [34, [-14, 5]], // over the cloud sea
]);

/** Direction from the eye to a seated orb. Unkeyed views use focusOnNode's default. */
export function resolveIslandCloseUp(levelId) {
    const view = VIEWS.get(levelId);
    if (!view) return null;
    const yaw = THREE.MathUtils.degToRad(view[0]);
    const pitch = THREE.MathUtils.degToRad(view[1]);
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}
