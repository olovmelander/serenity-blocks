/**
 * The sheltered water between the jetty and the island. Meshes come from the shore GLB.
 * The two birds follow nested ellipses, with the smaller bird leading. World-space tangents
 * drive both the birds' headings and the wakes in the mirror.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, cameraPosition, color, cos, dot, float, mix, modelPosition, normalize, normalWorld,
    positionLocal, positionWorld, pow, saturate, sin, smoothstep, vec3,
} from 'three/tsl';

const RAFTS = [
    // x, z, width scale, yaw. Keep a gap along the path of the sun and under the card.
    [4.25, 5.35, 1.42, 0.6], [-4.25, 4.65, 1.25, 2.9], [5.82, 2.8, 1.02, 0.1],
    [-5.6, 3.8, 0.86, 0.6], [3.36, 5.71, 0.7, 2.1], [6.45, 1.66, 0.82, 3],
    [4.98, 4.51, 0.94, 1.63], [-4.87, 4.18, 0.74, 3.9], [6.95, 1.32, 0.55, 1.2],
    [-2.88, 6.53, 1.08, 1.8], [-15.6, -40, 1.28, 1.3], [-16.75, -40.75, 1.32, 0.3],
];

export function loonPose(time, mate, out) {
    const turn = 0.41 + time * 0.037 + 0.09 * Math.sin(time * 0.145)
        + mate * (0.28 + 0.07 * Math.cos(time * 0.26));
    const a = 8.22 - mate * 1.25;
    const b = 6.1 - mate * 1.25;
    const dx = -a * Math.sin(turn);
    const dz = b * Math.cos(turn);
    const speed = Math.hypot(dx, dz);
    return out.set(a * Math.cos(turn), -10.4 + b * Math.sin(turn), dx / speed, dz / speed);
}

function lilyMaterial(light) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    material.name = 'GoldenForestWhiteLilies';
    const paint = attribute('color', 'vec4');
    const phase = positionLocal.x.mul(1.7).add(positionLocal.z).add(light.uTime.mul(1.45));
    material.positionNode = positionLocal.add(vec3(0, sin(phase).mul(0.008), 0));
    const world = positionWorld;
    const leaf = mix(color(0x1e4b39), color(0x779342), paint.r);
    const flower = mix(color(0xffc7ba), color(0xfffbe6), smoothstep(0.045, 0.118, world.y));
    const tissue = mix(
        leaf,
        mix(flower, color(0xff9618), smoothstep(0.8, 1, paint.a)),
        smoothstep(0.2, 0.45, paint.a),
    );
    const n = normalize(normalWorld);
    const shine = pow(saturate(dot(n, normalize(cameraPosition.sub(world)).add(light.uSunDir).normalize())), 21);
    const lit = tissue.mul(light.ambient(n).mul(1.45).add(light.uSunColor.mul(light.sunlight())
        .mul(dot(n, light.uSunDir).abs().mul(0.45).add(0.21)))).mul(paint.b.mul(0.72).add(0.28));
    material.colorNode = light.haze(lit.add(light.uSunColor.mul(shine).mul(0.19)), { world });
    return material;
}

function loonMaterial(light) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = 'GoldenForestLoonPlumage';
    const paint = attribute('color', 'vec4');
    const p = positionLocal;
    // Rotate the head about the neck. Each bird watches the shore, then dips its bill.
    const head = smoothstep(0.14, 0.3, p.y);
    const beat = light.uTime.add(modelPosition.x.mul(0.43));
    const yaw = sin(beat.mul(0.88)).mul(0.57).mul(head);
    const pitch = pow(saturate(cos(beat.mul(0.49))), 10).mul(0.97).mul(head);
    const x = p.x.sub(0.24);
    const y = p.y.sub(0.21);
    const forward = x.mul(cos(pitch)).add(y.mul(sin(pitch)));
    material.positionNode = vec3(
        forward.mul(cos(yaw)).sub(p.z.mul(sin(yaw))).add(0.24),
        y.mul(cos(pitch)).sub(x.mul(sin(pitch))).add(0.21),
        forward.mul(sin(yaw)).add(p.z.mul(cos(yaw))),
    );
    const n = normalize(normalWorld);
    const view = normalize(cameraPosition.sub(positionWorld));
    const dark = mix(color(0x081120), color(0x254751), n.y.mul(0.5).add(0.5));
    const white = color(0xf6f2dc);
    const mantle = smoothstep(0.58, 0.85, sin(p.x.mul(105)).mul(sin(p.z.mul(133))));
    const bib = smoothstep(0.19, 0.2, p.y).mul(smoothstep(0.24, 0.27, p.y).oneMinus())
        .mul(smoothstep(0.019, 0.045, p.z.abs()));
    const marks = mix(mantle, bib, smoothstep(0.38, 0.43, paint.a));
    const feathers = mix(dark, white, mix(float(1), marks, smoothstep(0.16, 0.29, paint.a)));
    const grey = mix(color(0x616d7c), color(0x101324), smoothstep(0.76, 0.8, paint.a));
    const coat = mix(feathers, grey, smoothstep(0.55, 0.62, paint.a));
    const body = mix(coat, color(0xcb3420), smoothstep(0.92, 0.98, paint.a));
    const edge = pow(saturate(dot(view, n)).oneMinus(), 3);
    const sun = light.uSunColor.mul(light.sunlight());
    const lit = body.mul(light.ambient(n).mul(1.35).add(sun.mul(saturate(dot(n, light.uSunDir)))))
        .mul(paint.b.mul(0.6).add(0.4)).add(sun.mul(edge).mul(0.14));
    material.colorNode = light.haze(lit);
    return material;
}

export class GoldenForestInlet {
    constructor(shore) {
        const {
            light, props: { meshes }, tier, group,
        } = shore;
        this.birds = [];
        this.wakes = [];
        if (meshes.lilies) {
            const count = tier.post ? RAFTS.length : 6;
            const pads = new THREE.InstancedMesh(meshes.lilies, shore.own(lilyMaterial(light)), count);
            pads.name = 'GoldenForestLilies';
            const dummy = new THREE.Object3D();
            for (let i = 0; i < count; i += 1) {
                const [x, z, size, yaw] = RAFTS[i];
                dummy.position.set(x, 0, z);
                dummy.scale.setScalar(size);
                dummy.rotation.y = yaw;
                dummy.updateMatrix();
                pads.setMatrixAt(i, dummy.matrix);
            }
            group.add(pads);
        }
        if (!meshes.loon || !tier.birds) return;
        const material = shore.own(loonMaterial(light));
        for (let i = 0; i < 2; i += 1) {
            const mesh = new THREE.Mesh(meshes.loon, material);
            mesh.name = `GoldenForestLoon ${i}`;
            mesh.scale.setScalar(i ? 1.15 : 1.35);
            mesh.matrixAutoUpdate = false;
            group.add(mesh);
            this.birds.push(mesh);
            this.wakes.push(new THREE.Vector4());
        }
        this.update(0);
    }

    update(time) {
        for (let i = 0; i < this.birds.length; i += 1) {
            const pose = loonPose(time, i, this.wakes[i]);
            const bird = this.birds[i];
            bird.position.set(pose.x, Math.sin(time * 1.9 + i * 2.4) * 0.011, pose.y);
            bird.rotation.y = Math.atan2(-pose.w, pose.z);
            bird.rotation.z = Math.sin(time * 1.17 + i) * 0.028;
            bird.updateMatrix();
        }
    }
}
