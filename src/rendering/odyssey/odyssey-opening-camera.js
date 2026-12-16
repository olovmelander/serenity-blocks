/**
 * The last shot of the opening flight. The rail looks up the path, the close-up
 * across it. Interpolating two points of aim can pass through the eye or its
 * vertical, sending the horizon round in a few frames. Turn the whole frame
 * together. Carry the orb in view space so its image glides into the centre.
 */
import * as THREE from 'three/webgpu';

export function createOpeningFocus(controller) {
    const {
        animationStartPos: eye, animationStartLookAt: aim,
        animationEndPos: seat, animationEndLookAt: orb, followCameraUp: normal,
    } = controller;
    const basis = new THREE.Matrix4();
    const from = new THREE.Quaternion().setFromRotationMatrix(basis.lookAt(eye, aim, normal));
    const to = new THREE.Quaternion().setFromRotationMatrix(basis.lookAt(seat, orb, normal));
    const turn = new THREE.Quaternion();
    const start = eye.clone().sub(orb).applyQuaternion(turn.copy(from).invert());
    const end = seat.clone().sub(orb).applyQuaternion(turn.copy(to).invert());
    // Keep the ordinary eye path for seats around a bend. In the deep
    // shaft, close the distance before the turn swings wide of the walls.
    const carry = start.z > 3 && Math.hypot(start.x, start.y) < start.z;
    const approach = Math.max(1, start.z / 13);
    const up = normal.clone();
    const depth = eye.distanceTo(aim);
    return {
        up,
        // Large turns get more time. Small turns keep the usual settle.
        duration: Math.min(1650, Math.round(THREE.MathUtils.radToDeg(from.angleTo(to)) * 11)),
        sample(t, position, target) {
            turn.slerpQuaternions(from, to, t);
            if (carry) {
                const push = (t * approach) / (1 + t * (approach - 1));
                position.lerpVectors(start, end, push).applyQuaternion(turn).add(orb);
            } else {
                position.lerpVectors(eye, seat, t);
            }
            up.set(0, 1, 0).applyQuaternion(turn);
            target.set(0, 0, -THREE.MathUtils.lerp(depth, end.z, t)).applyQuaternion(turn).add(position);
        },
    };
}
