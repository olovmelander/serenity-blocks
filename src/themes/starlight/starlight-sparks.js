/**
 * Short exposures. One pool for the grains that fall away from a burning
 * meteor, a constellation's first light, and displaced water. A particle
 * carries its path, so a replay needs no integration or frame history.
 */
import * as THREE from 'three/webgpu';
import {
    abs, attribute, cameraPosition, clamp, exp, float, max, mix, normalize, positionGeometry,
    sin, smoothstep, step, uv, varying, vec3, vec4,
} from 'three/tsl';
import { mulberry32, TAU } from './starlight-core.js';
import { SKY_RADIUS, sized } from './starlight-tsl.js';
import { aboveHills } from './starlight-range.js';
import { uploadUsed } from '../shared/instance-upload.js';

const STRIDE = 12;
const ICE = [0.26, 0.72, 1];
const SUN = [1, 0.49, 0.12];

function materialFor(u) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
    });
    const origin = attribute('slOrigin', 'vec4');
    const travel = attribute('slTravel', 'vec4');
    const light = attribute('slLight', 'vec4');
    // Positive lifetimes are angular paths. Negative lifetimes are splashes
    // in world metres, with a parabolic height returning exactly to the water.
    const water = step(travel.w, 0);
    const t = clamp(u.time.sub(origin.w).div(max(abs(travel.w), 0.001)), 0, 1);
    const speed = mix(t.mul(float(2).sub(t)), t, water);
    const pos = origin.xyz.add(travel.xyz.mul(speed));
    const height = mix(pos.y, t.mul(t.oneMinus()).mul(travel.y).mul(4), water);
    const point = vec3(pos.x, height, pos.z).sub(cameraPosition.mul(water));
    const ray = normalize(point.add(vec3(0, 0, 1e-6)));
    const sky = aboveHills(u, ray);
    const life = smoothstep(0, 0.075, t).mul(smoothstep(1, 0.38, t));
    const shown = mix(sky, float(1), water).mul(life);
    const span = sized(u, light.w, 2.4).mul(step(0.001, shown));
    const corner = u.camRight.mul(positionGeometry.x).add(u.camUp.mul(positionGeometry.y));
    material.positionNode = cameraPosition.add(ray.add(corner.mul(span)).mul(SKY_RADIUS));
    const pulse = sin(origin.w.mul(167).add(t.mul(7))).mul(0.32).add(0.85);
    const colour = varying(light.rgb.mul(shown).mul(pulse));
    const q = uv().sub(0.5).mul(2);
    const r2 = q.dot(q);
    const gleam = exp(r2.mul(-12)).mul(1.7).add(exp(r2.mul(-4)).mul(0.22));
    material.outputNode = vec4(colour.mul(gleam), 0);
    return material;
}

export class StarlightSparks {
    constructor(u, tier) {
        this.scale = tier.detail ? 1 : 0.44;
        this.limit = Math.ceil(1152 * this.scale);
        this.ends = new Float64Array(this.limit);
        this.data = new Float32Array(this.limit * STRIDE);
        const buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
        buffer.setUsage(THREE.DynamicDrawUsage);
        this.buffers = [buffer];
        const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
        ['slOrigin', 'slTravel', 'slLight'].forEach((name, i) => {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
        });
        this.mesh = new THREE.Mesh(geometry, materialFor(u));
        this.mesh.name = 'starlight-sparks';
        this.mesh.renderOrder = 32;
        this.mesh.frustumCulled = false;
        this.reset();
    }

    reset() {
        this.count = 0;
        this.ends.fill(0);
        this.next = 0;
        this.random = mulberry32(318033);
        this.dirty = false;
        this.mesh.geometry.instanceCount = 0;
    }

    add(x, y, z, at, dx, dy, dz, span, rgb, power, size) {
        const i = this.next;
        this.next = (i + 1) % this.limit;
        this.count = Math.max(this.count, i + 1);
        this.ends[i] = at + Math.abs(span);
        const k = i * STRIDE;
        const a = this.data;
        a[k] = x;
        a[k + 1] = y;
        a[k + 2] = z;
        a[k + 3] = at;
        a[k + 4] = dx;
        a[k + 5] = dy;
        a[k + 6] = dz;
        a[k + 7] = span;
        a[k + 8] = rgb[0] * power;
        a[k + 9] = rgb[1] * power;
        a[k + 10] = rgb[2] * power;
        a[k + 11] = size;
        this.dirty = true;
    }

    /** The brightest droplets rise highest. A fish disturbs only a few silver beads. */
    splash(x, z, at, rgb, strength, count) {
        const rand = this.random;
        for (let i = 0; i < count * this.scale; i += 1) {
            const a = rand() * TAU;
            const h = (0.045 + rand() ** 2 * 0.71) * strength;
            const r = (0.15 + rand() * 1.6) * strength;
            const duration = Math.sqrt((8 * h) / 9.81);
            this.add(
                x,
                0,
                z,
                at + rand() * 0.12,
                Math.cos(a) * r,
                h,
                Math.sin(a) * r,
                -duration,
                rgb,
                0.38 + h * 1.4,
                3.2 + rand() * 6,
            );
        }
    }

    /** Project a burst onto a tangent plane at a direction. A perfect clear
     * resolves into fluted, expanding shells of gold and ice around the radiant. */
    burst(d, at, rgb, radius, count, crown = false) {
        const rand = this.random;
        const n = Math.hypot(d[0], d[2]) || 1;
        const x = -d[2] / n;
        const z = d[0] / n;
        const phase = rand() * TAU;
        for (let i = 0; i < count * this.scale; i += 1) {
            const a = rand() * TAU;
            const gold = i % 3 === 0;
            const petal = Math.cos(7 * a + phase);
            const shell = gold ? 0.71 + petal * 0.26 : 0.68 - petal * 0.2;
            const r = radius * (crown ? shell * (0.9 + rand() * 0.19) : 0.16 + rand() ** 2);
            const across = Math.cos(a) * r;
            const up = Math.sin(a) * r;
            const shellColour = gold ? SUN : ICE;
            const colour = crown && i % 5 !== 0 ? shellColour : rgb;
            const life = crown ? 2.4 + rand() * 1.4 : 0.56 + rand() * 0.77;
            const delay = crown ? rand() * 0.45 + (gold ? 0.42 : 0) : rand() * 0.15;
            this.add(
                d[0],
                d[1],
                d[2],
                at + delay,
                x * across - z * d[1] * up,
                n * up,
                z * across + x * d[1] * up,
                life,
                colour,
                0.42 + rand() ** 2 * 1.85,
                3 + rand() ** 3 * 8,
            );
        }
    }

    /** A slow train shedding fragments along a great circle. */
    trail(from, to, start, duration, rgb, count) {
        const rand = this.random;
        for (let i = 0; i < count * this.scale; i += 1) {
            const t = rand();
            const p = 1 - t;
            this.add(
                from[0] * p + to[0] * t,
                from[1] * p + to[1] * t,
                from[2] * p + to[2] * t,
                start + t * duration,
                (rand() - 0.5) * 0.025,
                -(rand() ** 2) * 0.042,
                0,
                0.42 + rand() * 1.07,
                i % 4 ? rgb : SUN,
                rand() * 1.42,
                3.5 + rand() * 4.5,
            );
        }
    }

    update(time) {
        while (this.count && this.ends[this.count - 1] <= time) this.count -= 1;
        if (!this.count) this.next = 0;
        this.mesh.geometry.instanceCount = this.count;
        if (this.dirty) uploadUsed(this.buffers, this.count * STRIDE);
        this.dirty = false;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
