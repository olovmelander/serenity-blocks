/**
 * A brief fireball in the high sky of Space. One narrow quad, including
 * the fragments. The much slower comet has its own orbit and clock.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, clamp, exp, float, fract, mix, oneMinus, sin, smoothstep, uniform, uv, vec3, vec4,
} from 'three/tsl';
import { prefersReducedMotion } from '../../../themes/shared/reduced-motion.js';
import { flashScale } from '../../../utils/photosensitivity.js';

const HEAD = 0.86;
const ASPECT = 5.5;
const PERIOD = 17;
const { smoothstep: ease } = THREE.MathUtils;

function fireballLight(phase, gain) {
    return Fn(() => {
        // Distances back from the nose, in units of the quad's height.
        const x = float(HEAD).sub(uv().x).mul(ASPECT).toVar();
        const y = uv().y.sub(0.5).toVar();
        const d = clamp(x, 0, HEAD * ASPECT).toVar();
        const age = d.div(HEAD * ASPECT).toVar();
        const fuel = oneMinus(smoothstep(0, 1, age)).toVar();
        const r2 = x.mul(x).add(y.mul(y)).toVar();
        const bead = exp(r2.mul(-850));
        const shock = exp(r2.mul(-95)).add(exp(r2.mul(-17)).mul(0.13));
        const head = vec3(3.2, 5.7, 7.6).mul(bead).add(vec3(1.7, 0.54, 0.11).mul(shock));

        // The narrow white core cools through yellow to copper. The wider
        // wake rolls off the flight line as the gas expands behind it.
        const wave = d.mul(13).sub(phase.mul(47)).toVar();
        const eddy = sin(wave).add(sin(wave.mul(2.31)).mul(0.5)).toVar();
        const width = age.mul(0.069).add(0.035);
        const plumeY = y.add(eddy.mul(age).mul(0.034));
        const aft = smoothstep(-0.04, 0.01, x).mul(fuel).toVar();
        const spine = exp(y.div(fuel.mul(0.015).add(0.006)).pow2().negate()).mul(aft);
        const flame = exp(plumeY.div(width).pow2().negate()).mul(eddy.mul(0.21).add(0.84)).mul(aft);
        const hot = mix(vec3(3.7, 2.8, 1.15), vec3(0.68, 0.07, 0.012), smoothstep(0, 1.35, d));
        const wake = hot.mul(spine).add(vec3(1.2, 0.22, 0.023).mul(flame).mul(fuel))
            .add(vec3(0.17, 0.041, 0.064).mul(aft).mul(exp(y.mul(y).mul(-38))));

        // Fragments shed from the head, separate and lag behind. Each
        // fragment goes dark before its clock wraps back to the head.
        const sparks = float(0).toVar();
        for (let i = 0; i < 5; i += 1) {
            const t = fract(phase.mul(3.3 + i * 0.47).add(i * 0.37)).toVar();
            const offset = t.mul(t).mul((i % 2 ? -1 : 1) * (0.18 + i * 0.061));
            const dx = x.sub(t.mul(1.25 + i * 0.42));
            const dy = y.sub(offset);
            const streak = exp(dx.mul(dx).mul(-92).sub(dy.mul(dy).mul(6100)));
            sparks.addAssign(streak.mul(smoothstep(0, 0.29, t)).mul(oneMinus(smoothstep(0.35, 1, t))));
        }
        const light = head.add(wake).add(vec3(2.4, 0.85, 0.18).mul(sparks));
        return vec4(light.mul(gain), 0);
    })();
}

export function createStarfall() {
    const phase = uniform(0);
    const gain = uniform(0);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'Odyssey starfall';
    material.outputNode = fireballLight(phase, gain);
    material.transparent = true;
    material.premultipliedAlpha = true;
    material.blending = THREE.AdditiveBlending;
    material.depthWrite = false;
    material.fog = false;
    material.userData.emitsBloom = true;

    const geometry = new THREE.PlaneGeometry(ASPECT, 1);
    geometry.translate((0.5 - HEAD) * ASPECT, 0, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'space-starfall';
    mesh.renderOrder = -0.65; // over the starfield, behind Earth, the rail and its glass
    mesh.userData.odysseyFadeExempt = true; // gain already includes the chapter fade
    mesh.visible = false;

    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    let flight = -1;
    function update(camera, time, sky) {
        mesh.visible = false;
        if (!camera?.isPerspectiveCamera || !(sky > 0) || !Number.isFinite(time) || time < 0) return;

        // Jitter both timing and direction. Board time also runs at rest.
        const n = Math.floor(time / PERIOD);
        const delay = 4 + 2.7 * Math.sin(n * 2.4);
        const elapsed = time - n * PERIOD - delay;
        const seconds = 2.1 + 0.34 * Math.sin(n * 4.1);
        if (elapsed <= 0 || elapsed >= seconds || prefersReducedMotion()) return;
        if (flight !== n) {
            flight = n;
            // Fix a chord in the sky at launch, so turning the camera can
            // carry it out of view. Leave room for the tail on departure.
            const depth = 210;
            const projection = camera.projectionMatrix.elements;
            const height = (2 * depth) / projection[5];
            const width = (2 * depth) / projection[0];
            // Selecting an orb shifts the view to make room for its card.
            const cx = projection[8] * width * 0.5;
            const cy = projection[9] * height * 0.5;
            const side = Math.cos(2.1 * n) > 0 ? 1 : -1;
            const size = Math.min(height, width * 1.2) * (0.106 + 0.012 * Math.cos(n * 2.5));
            start.set(cx - side * width * 0.59, cy + height * (0.39 + 0.05 * Math.sin(n)), -depth);
            const exit = side * (width * 0.52 + size * ASPECT);
            end.set(cx + exit, cy + height * (0.035 + 0.09 * Math.sin(n * 1.7)), -depth);
            mesh.quaternion.copy(camera.quaternion);
            const angle = Math.atan2(end.y - start.y, end.x - start.x);
            start.applyQuaternion(mesh.quaternion);
            end.applyQuaternion(mesh.quaternion);
            mesh.rotateZ(angle);
            mesh.scale.setScalar(size);
        }

        const u = elapsed / seconds;
        const light = ease(u, 0, 0.18) * (1 - ease(u, 0.67, 1));
        const burn = 0.52 + 0.48 * ease(u, 0.19, 0.52);
        phase.value = u;
        gain.value = sky * light * burn * (0.36 + 0.64 * flashScale());
        mesh.position.lerpVectors(start, end, u).add(camera.position);
        if (mesh.parent) mesh.position.sub(mesh.parent.position);
        mesh.visible = gain.value > 0.001;
    }
    return { mesh, update };
}
