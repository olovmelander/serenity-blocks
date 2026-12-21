import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp,
    length, max, mul, sin, smoothstep, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { DIRECTOR_LIMITS } from './black-hole-director.js';

// A pressure front illuminates gas above the plane. Each strip is an incomplete crest whose
// angular extent is in radians, radial distance is in Schwarzschild radii, and delay is seconds.
// Scales and bearings differ between crests so their profiles stay legible even exactly edge-on.
const ECHOES = {
    single: {
        tint: [1, 0.46, 0.14],
        from: 4.8,
        to: 9.2,
        life: 1.35,
        width: 0.56,
        arcs: [[0.22, 2.51, 1, 0]],
        profile: [1, 0.34, 1.82, 1.5],
    },
    double: {
        tint: [0.29, 0.76, 1],
        from: 3.75,
        to: 8.6,
        life: 1.48,
        width: 0.49,
        arcs: [[-0.94, 2.14, 1, 0], [2.13, 2.3, 1.07, 0.11]],
        profile: [0.94, 0.31, -2.35, 1.3],
    },
    triple: {
        tint: [1, 0.3, 0.10],
        from: 3.68,
        to: 9.65,
        life: 1.55,
        width: 0.59,
        arcs: [[0.02, 2.06, 1.1, 0], [2.3, 1.94, 1, 0.09], [4.24, 1.90, 1.0, 0.18]],
        profile: [0.93, 0.87, 3.75, 1.28],
    },
    cascade: {
        tint: [0.59, 0.71, 1],
        from: 3.8,
        to: 7.7,
        life: 1.19,
        width: 0.44,
        arcs: [[2.32, 3.72, 1, 0], [3.38, 1.62, 0.87, 0.12]],
        profile: [0.91, 0.49, -2.9, 1.17],
    },
    level: {
        tint: [0.20, 1, 0.80],
        from: 10.4,
        to: 4.2,
        life: 1.89,
        width: 0.8,
        arcs: [[0.06, 3.0, 1, 0.02], [2.97, 3.0, 1.02, 0.19], [0.75, 2.62, 0.83, 0.30]],
        profile: [0.99, 0.17, 0.25, 1.18],
    },
    over: {
        tint: [0.97, 0.18, 0.075],
        from: 9.5,
        to: 3.28,
        life: 2.62,
        width: 0.73,
        arcs: [[2.96, 3.14, 1, 0], [3.56, 2.37, 0.76, 0.13]],
        profile: [0.96, 0.39, -1.6, 1.12],
    },
    release: {
        tint: [0.79, 0.52, 0.33],
        from: 4.2,
        to: 9.2,
        life: 2,
        width: 0.69,
        arcs: [[3.3, 2.76, 1, 0], [0, 1.5, 1.06, 0.16]],
        profile: [0.79, 1.15, 2.3, 1.23],
    },
};
const STRIDE = 12;
const TAU = Math.PI * 2;
const NAME = 'Black Hole — caustic echoes';

export class BlackHoleEchoes {
    constructor(parent, u) {
        const capacity = DIRECTOR_LIMITS.waves * 3 + 2;
        const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1, 64, 1));
        const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE, 1);
        buffer.setUsage(THREE.DynamicDrawUsage);
        this.buffer = buffer;
        for (const [name, offset] of [['crestArc', 0], ['crestTint', 4], ['crestShape', 8]]) {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, offset));
        }
        const arc = attribute('crestArc', 'vec4'); // radius, width, start angle, sweep
        const tint = attribute('crestTint', 'vec4'); // HDR colour and local intensity
        const shape = attribute('crestShape', 'vec4'); // profile phase, ellipticity, radial warp, winding
        const light = varying(tint.rgb.mul(tint.w));
        const phase = varying(shape.x);
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true,
            depthTest: false,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending,
            premultipliedAlpha: true,
            side: THREE.DoubleSide,
        });
        material.name = NAME;
        material.forceSinglePass = true;
        material.vertexNode = Fn(() => {
            const t = uv().x.toVar();
            const az = arc.z.add(t.mul(arc.w)).toVar();
            const bearing = cameraViewMatrix.mul(vec4(u.diskToWorld.mul(vec3(0, 1, 0)), 0)).xy.add(vec2(0, 0.025));
            const up = bearing.div(max(length(bearing), 0.001)).toVar();
            const across = vec2(up.y, up.x.negate());
            const warp = sin(az.mul(3).add(shape.x)).mul(0.44)
                .add(sin(az.mul(7).sub(shape.x.mul(1.1))).mul(0.13)).mul(shape.z)
                .add(t.sub(0.5).mul(shape.w));
            const shift = arc.y.lessThan(0).select(t.sub(0.5).mul(0.062), warp);
            const radius = arc.x.add(shift).add(uv().y.mul(2).sub(1).mul(arc.y));
            const direction = across.mul(cos(az)).add(up.mul(sin(az).mul(shape.y)));
            const centre = cameraViewMatrix.mul(vec4(u.holePosition, 1));
            const offset = direction.mul(radius).mul(u.rs);
            const clip = cameraProjectionMatrix.mul(vec4(centre.xy.add(offset), centre.z, 1));
            // A negative width marks a touch. Its spiral is in screen heights
            // about the fingertip, independent of the camera's zoom and roll.
            const touch = vec2(shape.z, shape.w).add(direction.mul(radius).div(vec2(u.aspect, 1)));
            return arc.y.lessThan(0).select(vec4(touch, 0, 1), clip);
        })();
        material.outputNode = Fn(() => {
            const t = clamp(uv().x, 0, 1).toVar();
            const cross = clamp(uv().y.mul(2).sub(1), -1, 1).toVar();
            const ys = mul(cross, cross).toVar();
            const tips = smoothstep(0, 0.16, t).mul(smoothstep(0, 0.24, t.oneMinus()));
            const filaments = sin(t.mul(52).add(phase).add(sin(t.mul(23).sub(phase)).mul(2.3))).toVar();
            const ribs = filaments.mul(0.24).add(0.76);
            const crest = cross.sub(filaments.mul(0.093));
            const knot = smoothstep(0.1, 0.93, sin(t.mul(17).add(phase)));
            const fork = cross.sub(0.36).sub(filaments.mul(0.14));
            const bright = exp(crest.mul(crest).mul(-66)).mul(1.32)
                .add(exp(ys.mul(-7.5)).mul(0.26))
                .add(exp(fork.mul(fork).mul(-63)).mul(knot).mul(0.41));
            const wake = abs(cross.add(0.52).add(sin(t.mul(14).add(phase)).mul(0.05)));
            const lightAcross = bright.add(exp(wake.mul(wake).mul(-62)).mul(0.15));
            const gleam = t.sub(0.74).add(sin(phase).mul(0.14));
            const flare = exp(gleam.mul(gleam).mul(-176)).mul(bright);
            return vec4(light.mul(lightAcross.add(flare.mul(0.79))).mul(tips).mul(ribs), 0);
        })();
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = NAME;
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 34;
        this.mesh.visible = false;
        geometry.instanceCount = 1; // one zero-energy strip during warmup
        parent.add(this.mesh);
    }

    update(director) {
        const { array } = this.buffer;
        const motion = director.reducedMotion ? 0.22 : 1;
        const exposure = 0.66 + 0.34 * flashScale();
        let count = 0;
        for (const wave of director.waves) {
            const look = ECHOES[wave.cue];
            if (!wave.active || !look) continue;
            const [flatten, warp, winding, power] = look.profile;
            const energy = exposure * power * (0.65 + Math.min(1.3, wave.peak) * 0.5);
            for (const [start, span, scale, delay] of look.arcs) {
                const t = (wave.age - delay) / look.life;
                if (t <= 0 || t >= 1) continue;
                const ease = 1 - (1 - t) ** 1.5;
                const at = motion * ease + (1 - motion) * 0.44;
                const i = count * STRIDE;
                array[i] = (look.from + (look.to - look.from) * at) * scale;
                array[i + 1] = look.width * (0.77 + t * 0.72);
                const turn = wave.cue === 'cascade' ? wave.spread * 7 + t * 1.58 : t * 0.38;
                array[i + 2] = start + motion * turn;
                array[i + 3] = span;
                array[i + 4] = look.tint[0];
                array[i + 5] = look.tint[1];
                array[i + 6] = look.tint[2];
                // The crest rises over several frames, then disappears into the surrounding gas.
                const rise = Math.min(1, t / 0.16);
                array[i + 7] = energy * rise * rise * (3 - 2 * rise) * (1 - t ** 2) ** 1.8;
                array[i + 8] = start * 2 + motion * t * TAU * 0.32;
                array[i + 9] = flatten;
                array[i + 10] = warp;
                array[i + 11] = winding;
                count += 1;
            }
        }
        const { touch } = director;
        if (touch.age < 1.55) {
            const t = touch.age / 1.55;
            const fade = THREE.MathUtils.smoothstep(t, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(t, 0.25, 1));
            for (let arm = 0; arm < 2; arm += 1) {
                const i = count * STRIDE;
                array[i] = 0.043 + t * motion * 0.15;
                array[i + 1] = -0.024;
                array[i + 2] = arm * Math.PI + t * motion * 3.6;
                array[i + 3] = 2.78;
                array[i + 4] = 0.22;
                array[i + 5] = 0.77;
                array[i + 6] = 1;
                array[i + 7] = fade * exposure;
                array[i + 8] = t * TAU * motion;
                array[i + 9] = 1;
                array[i + 10] = touch.x * 2 - 1;
                array[i + 11] = 1 - touch.y * 2;
                count += 1;
            }
        }
        this.mesh.visible = count > 0;
        this.mesh.geometry.instanceCount = Math.max(1, count);
        if (count) this.buffer.needsUpdate = true;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.removeFromParent();
    }
}
