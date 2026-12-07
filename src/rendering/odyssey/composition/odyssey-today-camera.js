// @ts-check
/**
 * TODAY'S CAMERA (2026-12-07, chapter 6 is longer in space: odyssey-space-stretch.js).
 *
 * Chapter 6's rail is today's re-paced (odyssey-space-repaced-curve.js): at every progress it points where
 * today's points, and the eye on it stands `carry` from where it would stand on today's rail
 * (OdysseyCameraController.js railCarry, path-utils resolveRailCarry). The chapter's far scene keeps
 * pace with the eye: its update draws for TODAY'S CAMERA, a stand-in for the render camera moved
 * back by the carry, and its group is then moved on by the carry as a whole, so from every eye the
 * far scene is today's picture, while the rail, the orbs and the near dust are where the longer
 * rail has them.
 *
 * The stand-in is the render camera's pose and lens moved back by the carry. The cameras the board
 * hangs on it (userData.aimCamera, .heroCamera, .railCamera: _syncHeroCamera, _syncRailCamera) are
 * moved back with it, and it carries nothing itself (userData.railCarry is zero). Every other
 * userData key reads and writes the render camera's own, so a flag the chapter clears
 * (settleDeepSpace) is cleared there.
 */
import * as THREE from 'three/webgpu';

/** The cameras the board hangs on the render camera, moved back with the stand-in. */
const CAMERA_KEYS = Object.freeze(['aimCamera', 'heroCamera', 'railCamera']);
/** The userData keys the stand-in holds itself; every other one is the render camera's. */
const OWN_KEYS = Object.freeze([...CAMERA_KEYS, 'railCarry']);

/**
 * `target` posed as `source` moved back by `carry` (position, orientation, up and lens).
 * @param {THREE.PerspectiveCamera} target
 * @param {THREE.Camera} source
 * @param {THREE.Vector3} carry
 * @returns {THREE.PerspectiveCamera} `target`
 */
function poseBack(target, source, carry) {
    target.position.copy(source.position).sub(carry);
    target.quaternion.copy(source.quaternion);
    target.scale.copy(source.scale);
    target.up.copy(source.up);
    const lens = /** @type {THREE.PerspectiveCamera} */ (source);
    if (lens.isPerspectiveCamera) {
        target.fov = lens.fov;
        target.aspect = lens.aspect;
        target.near = lens.near;
        target.far = lens.far;
        target.zoom = lens.zoom;
        target.focus = lens.focus;
        target.filmGauge = lens.filmGauge;
        target.filmOffset = lens.filmOffset;
    }
    target.projectionMatrix.copy(source.projectionMatrix);
    target.projectionMatrixInverse.copy(source.projectionMatrixInverse);
    target.layers.mask = source.layers.mask;
    target.updateMatrixWorld(true);
    return target;
}

export class OdysseyTodayCamera {
    constructor() {
        /** The stand-in itself (one object for the chapter's life, so nothing keyed on it resets). */
        this.camera = new THREE.PerspectiveCamera();
        this.camera.name = 'odyssey-today-camera';
        /** @type {Record<string, THREE.PerspectiveCamera>} */
        this._cameras = Object.fromEntries(CAMERA_KEYS.map((key) => [key, new THREE.PerspectiveCamera()]));
        /** @type {Record<string|symbol, any>|null} the render camera's userData */
        this._source = null;
        /** @type {Record<string|symbol, any>} */
        this._own = {
            aimCamera: null, heroCamera: null, railCamera: null, railCarry: new THREE.Vector3(),
        };
        const own = this._own;
        const ownKey = (/** @type {string|symbol} */ key) => typeof key === 'string' && OWN_KEYS.includes(key);
        const source = () => this._source;
        this.camera.userData = new Proxy({}, {
            get: (_, key) => (ownKey(key) ? own[key] : source()?.[key]),
            set: (_, key, value) => {
                const seen = source();
                if (ownKey(key)) own[key] = value;
                else if (seen) seen[key] = value;
                return true;
            },
            has: (_, key) => {
                const seen = source();
                return ownKey(key) || Boolean(seen && key in seen);
            },
            deleteProperty: (_, key) => {
                const seen = source();
                if (!ownKey(key) && seen) delete seen[key];
                return true;
            },
            ownKeys: () => {
                const seen = source();
                return [...new Set([...OWN_KEYS, ...(seen ? Reflect.ownKeys(seen) : [])])];
            },
            getOwnPropertyDescriptor: (_, key) => {
                const seen = source();
                const mine = ownKey(key);
                if (!mine && !(seen && Object.prototype.hasOwnProperty.call(seen, key))) return undefined;
                return {
                    value: mine ? own[key] : seen?.[key], writable: true, enumerable: true, configurable: true,
                };
            },
        });
    }

    /**
     * Pose the stand-in for `camera` moved back by `carry`, with the cameras hung on it.
     * @param {THREE.Camera} camera the render camera
     * @param {THREE.Vector3} carry the eye's offset from today's rail (path-utils resolveRailCarry)
     * @returns {THREE.PerspectiveCamera} the stand-in
     */
    pose(camera, carry) {
        const seen = camera.userData ?? null;
        this._source = seen;
        poseBack(this.camera, camera, carry);
        for (const key of CAMERA_KEYS) {
            const held = seen?.[key];
            this._own[key] = held?.isCamera ? poseBack(this._cameras[key], held, carry) : (held ?? null);
        }
        this._own.railCarry.set(0, 0, 0);
        return this.camera;
    }
}
