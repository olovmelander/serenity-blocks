/**
 * Map the terrain solver onto the Blender armature. One basis per segment, from its two
 * joints and the normal to its plane of flexion. A head can look right down the lens,
 * so the roll reference must turn with the jaw and ears, too.
 */
import { Matrix4, Vector3 } from 'three/webgpu';
import { CAPSULE_STRIDE, poseWolf } from './wolfhour-wolf-rig.js';

export const WOLF_BONES = [
    'spine', 'mane', 'skull', 'mandible', 'ear.L', 'ear.R',
    'arm.L', 'radius.L', 'wrist.L', 'arm.R', 'radius.R', 'wrist.R',
    'thigh.L', 'shin.L', 'hock.L', 'thigh.R', 'shin.R', 'hock.R',
    'brush', 'brush.mid', 'brush.tip', 'fore.L', 'fore.R', 'hind.L', 'hind.R',
];
const SEGMENTS = [0, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 27];
const WIDTHS = [
    'bulk', 'ruff', 'head', 'head', 'ear', 'ear',
    ...Array(12).fill('limb'), 'tail', 'tail', 'tail',
];

const axis = new Vector3();
const up = new Vector3();
const side = new Vector3();
const base = new Vector3();
const across = new Vector3();
const cheek = new Vector3();

export function boneFrames(rig, shape = {}, matrices = WOLF_BONES.map(() => new Matrix4())) {
    const {
        capsules: c, yaw, facing, roll, headAngle, soles,
    } = rig;
    const co = Math.cos(yaw);
    const si = Math.sin(yaw);
    across.set(-si, 0, co);
    const x = Math.sin(headAngle) * Math.sin(roll);
    cheek.set(
        x * Math.cos(facing) - Math.sin(facing) * Math.cos(roll),
        -Math.cos(headAngle) * Math.sin(roll),
        x * Math.sin(facing) + Math.cos(facing) * Math.cos(roll),
    );
    for (let i = 0; i < matrices.length; i++) {
        const id = SEGMENTS[i];
        if (id !== undefined) {
            const j = id * CAPSULE_STRIDE;
            base.set(c[j], c[j + 1], c[j + 8]);
            axis.set(c[j + 2], c[j + 3], c[j + 9]).sub(base);
            // End the pastern at the pad, not the toe of the old silhouette.
            if (id >= 13 && id <= 22 && (id - 13) % 3 === 0) axis.fromArray(soles[(id - 13) / 3]).sub(base);
        } else {
            const paw = soles[i - SEGMENTS.length];
            base.fromArray(paw);
            axis.set(co * Math.cos(paw[3]), Math.sin(paw[3]), si * Math.cos(paw[3]));
        }
        // Subtle chest and ruff expansion follows the same breath as the vapour.
        let radius = shape?.[WIDTHS[i]] ?? 1;
        if (i < 2) radius *= 1 + rig.breath * (i === 0 ? 0.023 : 0.016);
        up.crossVectors(id >= 6 && id <= 10 ? cheek : across, axis).setLength(radius);
        side.crossVectors(axis, up).setLength(radius);
        matrices[i].makeBasis(axis, up, side).setPosition(base);
    }
    return matrices;
}

export const WOLF_BIND = boneFrames(poseWolf({}));
