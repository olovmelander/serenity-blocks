import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp,
    length, max, mix, sin, smoothstep, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { EJECTA } from './black-hole-director.js';

const TAU = Math.PI * 2;
const STRIDE = 12;
const ICE = [0.29, 0.66, 1];
const PEARL = [0.84, 0.91, 1];
const COPPER = [1, 0.21, 0.043];
const GOLD = [1, 0.62, 0.17];
const VIOLET = [0.53, 0.17, 1];
const { smoothstep: ease } = THREE.MathUtils;

/**
 * Short exposures of light sliding around the lens. One strip per path, in the
 * image plane at the hole's depth. Start and end radii are in Schwarzschild
 * units. A tight bundle can fan out, or gather to a single falling point.
 */
export class BlackHoleTrails {
    constructor(matter, detailed) {
        this.detailed = detailed;
        this.capacity = detailed ? 88 : 44;
        const u = matter.uniforms;
        const plane = new THREE.PlaneGeometry(1, 1, detailed ? 56 : 32, 1);
        const geometry = new THREE.InstancedBufferGeometry().copy(plane);
        plane.dispose();
        const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(this.capacity * STRIDE), STRIDE, 1);
        buffer.setUsage(THREE.DynamicDrawUsage);
        this.buffer = buffer;
        for (const [name, offset] of [['orbitPath', 0], ['orbitForm', 4], ['orbitLight', 8]]) {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, offset));
        }
        const path = attribute('orbitPath', 'vec4');
        const form = attribute('orbitForm', 'vec4');
        const light = attribute('orbitLight', 'vec4');
        const material = new THREE.MeshBasicNodeMaterial({
            side: THREE.DoubleSide,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
            fog: false,
        });
        material.forceSinglePass = true;
        material.name = 'Black Hole — light trails';
        material.vertexNode = Fn(() => {
            const centre = cameraViewMatrix.mul(vec4(u.holePosition, 1)).toVar();
            const t = uv().x.toVar();
            const az = path.x.add(path.y.mul(t));
            const radial = vec2(cos(az), sin(az)).toVar();
            const tangent = vec2(radial.y.negate(), radial.x);
            const radius = mix(path.z, path.w, t).toVar();
            const normal = radial.mul(radius.mul(path.y)).sub(tangent.mul(path.w.sub(path.z))).toVar();
            const pixel = centre.z.negate().mul(2).div(cameraProjectionMatrix.element(1).y.mul(u.viewHeight));
            const width = max(pixel.mul(1.7), form.x.mul(u.rs));
            const offset = normal.div(max(length(normal), 0.001)).mul(uv().y.mul(2).sub(1)).mul(width);
            const point = centre.xy.add(radial.mul(radius).mul(u.rs)).add(offset);
            return cameraProjectionMatrix.mul(vec4(point, centre.z, 1));
        })();
        const tint = varying(light);
        const style = varying(form);
        material.outputNode = Fn(() => {
            const t = clamp(uv().x, 0, 1).toVar();
            const cross = uv().y.mul(2).sub(1).toVar();
            const eddy = sin(t.mul(23).add(style.z)).mul(style.w);
            const axis = cross.sub(eddy.mul(0.13));
            const thread = exp(axis.mul(axis).mul(-31));
            const halo = exp(cross.mul(cross).mul(-5));
            const knot = t.sub(0.88);
            const core = exp(knot.mul(knot).mul(-1450)).mul(style.y);
            const edge = smoothstep(0, 0.58, t).mul(smoothstep(0.89, 1, t).oneMinus());
            const ray = thread.mul(eddy.mul(0.44).add(0.74)).add(halo.mul(0.11));
            const head = mix(tint.rgb, vec3(1), 0.48).mul(core).mul(halo).mul(halo);
            return vec4(tint.rgb.mul(ray).add(head).mul(tint.w).mul(edge), 0);
        })();
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = material.name;
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 32;
        matter.group.add(this.mesh);
        this.newest = [];
    }

    add(az, sweep, start, end, width, tint, gain, head = 0, ripple = 0) {
        if (gain < 0.002 || this.count >= this.capacity) return;
        const data = this.buffer.array;
        const i = this.count * STRIDE;
        data[i] = az;
        data[i + 1] = sweep;
        data[i + 2] = start;
        data[i + 3] = end;
        data[i + 4] = width;
        data[i + 5] = head;
        data[i + 6] = az * 3 + this.phase;
        data[i + 7] = ripple;
        data[i + 8] = tint[0];
        data[i + 9] = tint[1];
        data[i + 10] = tint[2];
        data[i + 11] = gain;
        this.count += 1;
    }

    ambient(time, energy) {
        // Differential rotation, with a warmer, faster inner population.
        const count = this.detailed ? 15 : 7;
        for (let i = 0; i < count; i += 1) {
            const seed = i * 2.39996;
            const r = 5.38 + Math.sin(seed * 3.1) * 1.65 + (i % 4) * 0.92;
            const az = seed + time * (0.046 + 1.21 / r);
            const pulse = 0.5 + 0.5 * Math.sin(time * 0.38 + seed);
            const power = (0.024 + 0.21 * pulse ** 4) * (1 + energy * 0.55);
            this.add(az, 0.32 + pulse * 0.86, r + 0.17, r, 0.056, r < 5.5 ? GOLD : ICE, power, 0.9);
        }
        // A distant star being stripped. Two neighbouring images accelerate
        // together as they round the lens, with a longer, cooler trailing fan.
        const cycle = time / 19.7 + 0.13;
        const k = cycle % 1;
        const strength = ease(k, 0, 0.2) * (1 - ease(k, 0.72, 1));
        const az = Math.floor(cycle) * 2.4 - 1.64 + k * 1.1 + k * k * 3.65;
        const radius = 12.5 - 8.95 * k;
        const tails = this.detailed ? 6 : 3;
        for (let i = 0; i < tails; i += 1) {
            const sweep = (0.6 + k * 1.45) * (1 + Math.cos(i * 1.92) * 0.21);
            this.add(
                az - sweep,
                sweep,
                radius + 1.35 + i * 0.35,
                radius + i * 0.044,
                i ? 0.098 : 0.18,
                i === 0 ? PEARL : ICE,
                strength * (i ? 0.16 : 0.75),
                i ? 0.4 : 3.8,
                0.42,
            );
        }
    }

    eruption(burst, director, light) {
        const {
            age, duration, seed, family,
        } = burst;
        const life = age / duration;
        const gain = ease(age, 0, 0.36) * (1 - ease(life, 0.24, 0.91)) * light;
        const travel = director.reducedMotion ? 0.64 : ease(life, 0, 0.77);
        const turn = director.reducedMotion ? 0 : age;
        const az = seed % TAU;
        if (family === EJECTA.CROWN) {
            // Uneven rays flare into a rotating, gold-edged corona. Longer
            // streamers leave the blaze first, the short interior ones linger.
            const count = this.detailed ? 42 : 21;
            for (let i = 0; i < count; i += 1) {
                const phi = i * 2.39996;
                const scatter = Math.cos(i * 7.61 + az);
                const reach = 0.5 + 0.34 * Math.cos(phi * 3 + az) + 0.16 * scatter;
                const start = 3.45 + travel * (2.1 + reach) + 0.44 * scatter;
                const end = start + (2.1 + reach * 4.7) * (0.36 + travel * 1.32);
                const angle = phi + az + turn * 0.33 + scatter * 0.24;
                this.add(
                    angle,
                    0.30 + 0.84 * reach,
                    start,
                    end,
                    0.092 + reach * 0.158,
                    i % 3 ? GOLD : COPPER,
                    gain * (0.22 + reach * 0.80),
                    0.81,
                    0.96,
                );
            }
        } else if (family === EJECTA.TWIST) {
            const arms = burst.clearing ? 2 : 1;
            for (let i = 0; i < arms; i += 1) {
                this.add(
                    az + i * Math.PI - turn * 1.4,
                    -2.91,
                    3.25,
                    4.65 + arms * 1.52,
                    0.28,
                    VIOLET,
                    gain * 1.5,
                    1.6,
                    0.55,
                );
            }
        } else if (family === EJECTA.B2B) {
            for (let i = 0; i < 2; i += 1) {
                const start = az + Math.PI * i + turn * 0.68;
                this.add(start, 2.5, 5 + travel, 8.5, 0.31, ICE, gain * 1.48, 1.8);
                this.add(start + 0.25, 2.2, 5.15 + travel, 8.86, 0.11, PEARL, gain * 0.87);
            }
        } else if (family === EJECTA.STREAK && director.streak >= 2) {
            const arms = Math.min(7, director.streak);
            for (let i = 0; i < arms; i += 1) {
                this.add(
                    (TAU * i) / arms + turn * 0.8,
                    1.75,
                    7.5 + travel * 3,
                    5.0 + travel,
                    0.14,
                    i % 2 ? GOLD : PEARL,
                    gain * 0.87,
                    2.2,
                );
            }
        }
    }

    update(director, time) {
        this.count = 0;
        this.phase = time * 1.6;
        this.ambient(time, director.energy);
        // One response per family, even if four boards clear on the same tick.
        this.newest.fill(null);
        for (const burst of director.bursts) {
            if (!burst.active) continue;
            const old = this.newest[burst.family];
            if (!old || old.age > burst.age) this.newest[burst.family] = burst;
        }
        const light = (0.45 + flashScale() * 0.55) * (director.reducedMotion ? 0.54 : 1);
        for (const burst of this.newest) {
            if (burst) this.eruption(burst, director, light);
        }
        this.mesh.geometry.instanceCount = this.count;
        this.buffer.needsUpdate = true;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
