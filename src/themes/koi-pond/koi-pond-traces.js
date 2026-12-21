/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Light caught in a crest. Each stroke is a row of short, tapered glints
 * tangent to the water. Schedule the flight once on the CPU. The draw then
 * needs only the pond clock and the same slope field as the reflection.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, clamp, exp, float, max, mix, positionGeometry, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { TAU, mulberry32 } from './koi-pond-core.js';

const STRIDE = 16;
const JADE = [0.09, 1.12, 0.84];
const PEARL = [0.56, 1.13, 1.52];
const GOLD = [1.73, 0.84, 0.17];
const ROSE = [1.84, 0.17, 0.46];
const COPPER = [1.64, 0.32, 0.056];

export class PondTraces {
    constructor(light, tier) {
        this.detail = tier.droplets < 300 ? 0.56 : 1;
        this.limit = Math.round(2304 * this.detail);
        this.data = new Float32Array(this.limit * STRIDE);
        this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
        this.buffer.setUsage(THREE.DynamicDrawUsage);
        const geometry = new THREE.InstancedBufferGeometry();
        this.geometry = geometry;
        const quad = new THREE.PlaneGeometry(1, 1);
        geometry.setIndex(quad.index);
        geometry.setAttribute('position', quad.attributes.position);
        geometry.setAttribute('uv', quad.attributes.uv);
        quad.dispose();
        ['aStroke', 'aFlow', 'aHue', 'aArc'].forEach((name, i) => {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
        });
        this.gain = uniform(1);
        const stroke = attribute('aStroke', 'vec4');
        const flow = attribute('aFlow', 'vec4');
        const hue = attribute('aHue', 'vec4');
        const arc = attribute('aArc', 'vec4');
        const material = new THREE.MeshBasicNodeMaterial({
            fog: false,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            premultipliedAlpha: true,
            forceSinglePass: true,
        });
        material.name = 'Koi Pond — light on the crests';
        const age = clamp(light.u.time.sub(flow.z).mul(flow.w), 0, 1);
        const envelope = smoothstep(0, 0.13, age).mul(smoothstep(0.39, 1, age).oneMinus());
        const brightness = varying(envelope.mul(arc.z), 'vTraceLight');
        material.positionNode = Fn(() => {
            const local = stroke.xy.add(flow.xy.mul(age)).toVar();
            const wave = light.surfaceAt(local).xy;
            const crest = sin(age.mul(Math.PI)).toVar();
            const tangent = stroke.zw;
            const normal = vec2(tangent.y.negate(), tangent.x).div(max(tangent.length(), 0.001));
            const offset = tangent.mul(positionGeometry.x).add(normal.mul(positionGeometry.y.mul(hue.w)));
            // Fade mostly in light so a closing stroke stays continuous along its length.
            const p = local.add(offset.mul(smoothstep(0, 0.22, envelope))).add(wave.mul(arc.w));
            return vec3(p.x, float(0.048).add(arc.x).add(crest.mul(arc.y)), p.y);
        })();
        material.outputNode = Fn(() => {
            const p = uv().mul(2).sub(1).toVar();
            const f = float(1).sub(smoothstep(0.14, 1, p.x.mul(p.x)));
            const core = exp(p.y.mul(p.y).mul(-24));
            const halo = exp(p.y.mul(p.y).mul(-4)).mul(0.32);
            const rgb = mix(hue.rgb, vec3(1.0, 0.95, 0.84), core.mul(0.21));
            return vec4(rgb.mul(core.add(halo)).mul(f).mul(brightness).mul(light.u.breath)
                .mul(this.gain), 0);
        })();
        this.material = material;
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = material.name;
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 4;
        this.reset();
    }

    reset() {
        this.cursor = 0;
        this.until = -Infinity;
        this.geometry.instanceCount = 0;
        this.random = mulberry32(7511);
    }

    update(now, gain) {
        this.gain.value = gain;
        if (now >= this.until && this.geometry.instanceCount) this.reset();
    }

    /** Overwrite the oldest marks on overflow. A quiet pond submits no instances. */
    mark(x, z, tx, tz, dx, dz, at, life, rgb, width, height, lift, strength, scatter) {
        const d = this.data;
        const o = this.cursor * STRIDE;
        d[o] = x;
        d[o + 1] = z;
        d[o + 2] = tx;
        d[o + 3] = tz;
        d[o + 4] = dx;
        d[o + 5] = dz;
        d[o + 6] = at;
        d[o + 7] = 1 / life;
        d[o + 8] = rgb[0];
        d[o + 9] = rgb[1];
        d[o + 10] = rgb[2];
        d[o + 11] = width;
        d[o + 12] = height;
        d[o + 13] = lift;
        d[o + 14] = strength;
        d[o + 15] = scatter;
        this.until = Math.max(this.until, at + life);
        this.geometry.instanceCount = Math.max(this.geometry.instanceCount, this.cursor + 1);
        this.cursor = (this.cursor + 1) % this.limit;
    }

    /**
     * The stroke unrolls over 'draw' seconds. Broader, slower sparks slip off
     * the bright edge and the current pulls them out as the light sinks.
     */
    stroke(at, path, count, colour, draw, life, width, power = 1, spray = 0.32) {
        const { random } = this;
        const steps = Math.ceil(this.detail * count);
        let last = path(0);
        for (let i = 1; i <= steps; i += 1) {
            const t = i / steps;
            const p = path(t);
            const tx = p[0] - last[0];
            const tz = p[1] - last[1];
            const x = p[0] - tx * 0.5;
            const z = p[1] - tz * 0.5;
            const stamp = at + t * draw;
            const taper = 0.24 + 0.76 * Math.sin(Math.PI * t);
            const w = width * taper * (0.72 + random() * 0.56);
            const strength = power * (0.36 + random() * 0.56);
            const h = p[2] || 0;
            this.mark(
                x,
                z,
                tx * 1.95,
                tz * 1.95,
                p[3] || 0,
                p[4] || 0,
                stamp,
                life,
                colour,
                w,
                h,
                0.027,
                strength,
                0.42,
            );
            if (random() < spray) {
                const a = random() * TAU;
                const d = 0.09 + random() * 0.46;
                const size = width * (0.22 + random() * 0.52);
                this.mark(
                    x,
                    z,
                    size,
                    size * 0.27,
                    Math.cos(a) * d,
                    Math.sin(a) * d,
                    stamp,
                    life * 1.28,
                    colour,
                    size,
                    h,
                    random() * 0.38,
                    strength * 1.73,
                    0.65,
                );
            }
            last = p;
        }
        this.buffer.needsUpdate = true;
    }

    /** The three stones of a hard drop rake a fork into the water. */
    rake(at, x, z, side, tint, distance) {
        for (let k = -1; k <= 1; k += 1) {
            this.stroke(at + Math.abs(k) * 0.045, (t) => [
                x + side * distance * t, z + k * t * (0.19 + t * 0.32), Math.sin(t * Math.PI) * 0.13,
                side * 0.18, k * 0.11,
            ], 20, tint, 0.32, 0.53, 0.095, 0.75);
        }
    }

    /** The origin is a patch of open water, chosen against the live HUD. */
    play(kind, at, centre, side, scale = 1, wave = 0) {
        const { x, z } = centre;
        const s = scale;
        const point = (a, r, h = 0, drift = 0.18, dx = 0, dz = 0) => {
            const ca = Math.cos(a) * side;
            const sa = Math.sin(a);
            return [x + (dx + ca * r) * s, z + (dz + sa * r) * s, h * s, ca * drift * s, sa * drift * s];
        };
        const curl = (offset, start, span, r, grow, tint, draw, life, width, power, dz = 0) => {
            this.stroke(
                at + offset,
                (t) => point(start + span * t, r + grow * t, 0.04, 0.24, 0, dz),
                Math.ceil(12 + Math.abs(span) * 10),
                tint,
                draw,
                life,
                width * s,
                power,
            );
        };
        switch (kind) {
        case 'single':
            curl(0, 0.96, -3.58, 0.33, 0.29, PEARL, 0.33, 0.83, 0.135, 0.9);
            break;
        case 'double':
            curl(0, -2.63, 3.93, 0.74, -0.44, JADE, 0.43, 0.93, 0.15, 1);
            curl(0.09, 0.51, 3.93, 0.74, -0.44, PEARL, 0.43, 0.93, 0.13, 1);
            break;
        case 'triple':
            for (let k = 0; k < 3; k += 1) {
                curl(
                    k * 0.17,
                    2.85,
                    -3.16,
                    0.31 + k * 0.17,
                    0.16,
                    [COPPER, ROSE, GOLD][k],
                    0.41,
                    1.02,
                    0.17,
                    1.14,
                    0.55 - k * 0.36,
                );
            }
            break;
        case 'spin':
            curl(0, 0, -TAU * 1.26, 0.045, 0.56, ROSE, 0.51, 0.78, 0.13, 0.95);
            break;
        case 'twist':
            for (let k = 0; k < 3; k += 1) {
                curl(0, (k * TAU) / 3, 4.65, 0.07, 0.97, k === 0 ? GOLD : ROSE, 0.67, 1.1, 0.13, 1.09);
            }
            break;
        case 'b2b':
            for (const k of [-1, 1]) {
                this.stroke(
                    at,
                    (t) => point(k * (0.6 + t * 5.85), 0.64, 0.1, 0.28, 0, k * 0.41),
                    60,
                    k === 1 ? GOLD : ROSE,
                    0.64,
                    1.32,
                    0.17 * s,
                    1.06,
                );
            }
            break;
        case 'cascade':
            for (let k = 0; k < Math.min(5, wave + 2); k += 1) {
                this.stroke(at + k * 0.13, (t) => [
                    x + side * s * (t - 0.5) * 1.76, z + s * (k * 0.39 - 0.63 + 0.21 * Math.sin(t * TAU)),
                    0.22 * Math.sin(t * Math.PI), side * 0.15, 0.43,
                ], 32, k % 2 ? PEARL : JADE, 0.45, 0.96, 0.16 * s, 1);
            }
            break;
        case 'chain':
            // Paired currents travel with the circling school.
            for (let k = 0; k < 2; k += 1) {
                curl(
                    k * 0.18,
                    side * 1.53,
                    -side * 3.18,
                    1.16 + k * 0.24,
                    -0.39,
                    k ? JADE : GOLD,
                    0.86,
                    1.28,
                    0.12,
                    0.88,
                );
            }
            break;
        case 'release':
            curl(0, -2.85, 3.93, 0.34, 0.96, GOLD, 0.84, 1.2, 0.1, 0.65);
            break;
        case 'quad':
            // Two great breaking waves, each folding back into a foam curl.
            for (let k = 0; k < 4; k += 1) {
                this.stroke(at + k * 0.082, (t) => {
                    const a = 1.93 - t * (7.38 + k * 0.18);
                    const r = (1 - t) ** 1.45 * (2.12 - 0.21 * k) + 0.16;
                    return point(a, r, 0.63 * Math.sin(t * Math.PI), 0.42, 0, -0.44);
                }, 84, [JADE, PEARL, GOLD, GOLD][k], 0.84, 1.42, (0.21 - k * 0.025) * s, 1.11, 0.56);
            }
            break;
        case 'crown':
            // Each outlined petal blooms from the heart, cups upward, then opens.
            for (let k = 0; k < 9; k += 1) {
                const a = (k * TAU) / 9;
                this.stroke(at + k * 0.042, (t) => {
                    const r = Math.sin(t * Math.PI);
                    const angle = a + (t - 0.5) * 0.86;
                    return point(angle, 0.16 + r * 1.13, r * r * 0.34, 0.48 * r);
                }, 32, k % 3 === 0 ? GOLD : ROSE, 0.52, 2.23, 0.19 * s, 1.08, 0.59);
            }
            break;
        case 'farewell':
            curl(0, -1.27, 8.86, 1.34, -1.29, GOLD, 2.17, 0.95, 0.105, 0.75);
            break;
        default: break;
        }
    }
}
