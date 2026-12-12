/**
 * Snow imprints stay on their own ridge, even when the camera moves. One instanced
 * batch per occupied near ridge holds both the soft shadows and the fading tracks.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, dot, exp, float, mix, smoothstep, uv, vec2, vec3,
} from 'three/tsl';
import { CAPSULE_STRIDE, GAITS } from './wolfhour-wolf-rig.js';

const LIFE = 13;
const STAMPS = 12;
// Hip, withers, skull, and base of the brush in the packed joint array.
const SHADOW_POINTS = [0, 2, 6 * CAPSULE_STRIDE, 23 * CAPSULE_STRIDE + 2];

function markMaterial() {
    const material = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour • blue shadows and paw prints', transparent: true, depthWrite: false,
    });
    const data = attribute('mark', 'vec2');
    const p = uv().sub(0.5).mul(2);
    const r2 = dot(p, p);
    const shadow = exp(r2.mul(-3.2)).mul(float(1).sub(smoothstep(0.63, 1, r2)));
    // A heel, paired inner and outer toe pads, and the sunken edge catching cold light.
    const footprint = vec2(p.y, p.x.mul(data.y));
    const side = vec2(footprint.x.abs(), footprint.y);
    const pad = footprint.add(vec2(0, 0.21)).mul(vec2(1.7, 2.1)).length();
    const inside = side.sub(vec2(0.23, 0.48)).mul(vec2(4.5, 3.2)).length();
    const outer = side.sub(vec2(0.64, 0.21)).mul(vec2(4.9, 3.7)).length();
    const paw = pad.min(inside).min(outer);
    const edge = smoothstep(0.78, 1.26, paw);
    material.colorNode = mix(vec3(0.002, 0.009, 0.028), vec3(0.16, 0.26, 0.48), data.y.abs().mul(edge));
    material.opacityNode = mix(shadow, float(1).sub(smoothstep(0.73, 1.5, paw)), data.y.abs()).mul(data.x);
    return material;
}

export function createSnowMarks(group, wolves, budget, shared = null) {
    const capacity = STAMPS * wolves.length + budget;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const marks = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    marks.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('mark', marks);
    const material = shared ?? markMaterial();
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'Wolfhour • tracks';
    mesh.renderOrder = -2;
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    const matrix = new THREE.Matrix4();
    const tracks = Array.from({ length: budget }, () => ({ at: -Infinity }));
    let head = 0;
    let last = -Infinity;
    let index = 0;
    const stamp = (x, y, w, h, slope, alpha, print = 0) => {
        matrix.set(w, 0, 0, x, slope * w, h, 0, y, 0, 0, 1, -8, 0, 0, 0, 1);
        mesh.setMatrixAt(index, matrix);
        marks.setXY(index, alpha, print);
        index += 1;
    };
    const reset = () => {
        for (const track of tracks) track.at = -Infinity;
        for (const wolf of wolves) wolf.contacts = 0;
    };
    return {
        mesh,
        reset,
        update(t, ground) {
            if (t < last || t - last > LIFE) reset();
            last = t;
            index = 0;
            for (const wolf of wolves) {
                if (!wolf.visible) {
                    wolf.contacts = 0;
                    continue;
                }
                const {
                    mesh: body, facing, fade, rig, cycle, gaitKind,
                } = wolf;
                const s = body.scale.y;
                const { x } = body.position;
                const drop = wolf.spec.drop ?? 0;
                const { capsules: c } = rig;
                // Project the haunches, shoulders and head away from the moon, down
                // the near face. Each footprint follows the tangent of the crest.
                for (let k = 0; k < 4; k++) {
                    const j = SHADOW_POINTS[k];
                    const y = Math.max(0, c[j + 1]);
                    const at = x + s * (facing * c[j] + y * 0.44);
                    const width = (k < 2 ? 31 : 17) * s;
                    const slope = (ground(at + width * 0.45) - ground(at - width * 0.45)) / (width * 0.9);
                    stamp(
                        at,
                        ground(at) - drop - s * (1.1 + 0.19 * y),
                        width,
                        (k < 2 ? 11 : 7) * s,
                        slope,
                        fade * 0.61,
                    );
                }
                let contacts = 0;
                const gait = GAITS[gaitKind];
                for (let i = 0; i < 4; i++) {
                    const [px, py] = rig.paws[i];
                    const at = x + (px + 0.55) * s * facing;
                    const lift = Math.max(0, py - wolf.ridge(px) - 0.8);
                    const y = ground(at) - drop;
                    const slope = (ground(at + s) - ground(at - s)) / (2 * s);
                    stamp(at, y - 0.65 * s, 7 * s, 2.9 * s, slope, (fade * 0.92) / (1 + lift));
                    stamp(at + 1.6 * s, y + s * (1.6 * slope - 1.5), 10 * s, 4 * s, slope, fade * 0.46);
                    if (!budget || !wolf.moving || lift > 0.12 || fade < 0.5
                        || ((cycle + gait.offsets[i]) % 1) >= gait.stance) continue;
                    contacts |= 1 << i;
                    if ((wolf.contacts & (1 << i)) !== 0) continue;
                    const track = tracks[head];
                    head = (head + 1) % budget;
                    track.at = t;
                    track.x = at;
                    // Successive runners follow the leader in slightly different lanes.
                    const lane = wolf.spec.role === 'scout' ? (wolf.row % 3) * 0.68 : 0;
                    track.y = y - (lane + ((i % 2) === 0 ? 2.45 : 1.24)) * s;
                    track.scale = s;
                    track.facing = facing;
                    track.slope = slope;
                }
                wolf.contacts = contacts;
            }
            for (const track of tracks) {
                const f = (t - track.at) / LIFE;
                if (f >= 1) continue;
                stamp(track.x, track.y, 2.96 * track.scale, 2.18 * track.scale, track.slope, 0.34 * (1 - f * f), track.facing);
            }
            mesh.count = index;
            mesh.instanceMatrix.needsUpdate = true;
            marks.needsUpdate = true;
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            if (!shared) material.dispose();
            mesh.dispose();
        },
    };
}
