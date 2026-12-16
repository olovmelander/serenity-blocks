/**
 * Vesper's silk in flight. One pool of cubic curves for the whole lake,
 * including its mirror. The controls are written only at the event. The
 * vertex shader trims each curve to its moving length and extrudes it
 * relative to the camera that is drawing it, including the reflected eye.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, exp, float, fract,
    int, length, max, min, mix, positionGeometry, smoothstep, uniform, uniformArray,
    varying, vec2, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { vcBell } from './vesper-chrysalis-tsl.js';

const PEARL = [1, 0.79, 0.42];
const DAWN = [1, 0.26, 0.42];
const SKY = [0.26, 0.78, 1];
const IRIS = [0.58, 0.29, 1];
const SPECTRUM = [DAWN, PEARL, SKY, IRIS];
const STRIDE = 5;

function makeMesh(u, table, capacity, steps, gain) {
    const geometry = new THREE.PlaneGeometry(1, 2, steps, 1);
    const ids = Float32Array.from({ length: capacity }, (_, i) => i * STRIDE);
    geometry.setAttribute('aTrail', new THREE.InstancedBufferAttribute(ids, 1));
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.name = 'VesperChrysalisTrails';
    mat.transparent = true;
    mat.premultipliedAlpha = true;
    mat.blending = THREE.AdditiveBlending;
    mat.depthWrite = false;
    mat.toneMapped = false;
    mat.fog = false;
    mat.side = THREE.DoubleSide;
    mat.forceSinglePass = true;
    mat.colorNode = vec4(0, 0, 0, 1);
    const rows = uniformArray(table, 'vec4');
    const vAt = varying(vec4(0), 'vSilkTrailAt');
    const tint = varying(vec4(0), 'vSilkTrailTint');
    mat.vertexNode = Fn(() => {
        const i = int(attribute('aTrail', 'float').add(0.5));
        const a = rows.element(i).toVar();
        const b = rows.element(i.add(1)).toVar();
        const c = rows.element(i.add(2)).toVar();
        const d = rows.element(i.add(3)).toVar();
        tint.assign(rows.element(i.add(4)));
        const age = clamp(u.time.sub(a.w).div(max(b.w, 0.1)), 0, 1).toVar();
        const head = age.mul(float(1).add(d.w));
        const stop = min(1, head);
        const start = max(0, head.sub(d.w));
        const f = positionGeometry.x.add(0.5);
        const t = mix(start, stop, f).toVar();
        const p = mix(mix(a.xyz, b.xyz, t), mix(b.xyz, c.xyz, t), t).toVar();
        const q = mix(mix(b.xyz, c.xyz, t), mix(c.xyz, d.xyz, t), t).toVar();
        const view = cameraViewMatrix.mul(vec4(mix(p, q, t), 1)).toVar();
        const tangent = cameraViewMatrix.mul(vec4(q.sub(p), 0));
        const line = tangent.xy.sub(view.xy.mul(tangent.z).div(min(view.z, -0.5))).toVar();
        const across = vec2(line.y.negate(), line.x).div(max(length(line), 0.0001));
        const live = smoothstep(0, 0.11, age).mul(float(1).sub(smoothstep(0.58, 1, age)));
        const width = c.w.mul(u.viewport.y.div(850)).max(1.65).mul(live).mul(positionGeometry.y);
        const clip = cameraProjectionMatrix.mul(view).toVar();
        const edge = across.mul(width).mul(2).div(u.viewport).mul(clip.w);
        vAt.assign(vec4(positionGeometry.y, f, t, live));
        return vec4(clip.xy.add(edge), clip.z, clip.w);
    })();
    mat.outputNode = Fn(() => {
        const x = abs(vAt.x);
        const spine = exp(x.mul(x).mul(-38)).mul(1.1).add(exp(x.mul(-3.8)).mul(0.49));
        const dust = vcBell(fract(vAt.z.mul(19)).sub(0.5).div(0.16)).mul(exp(x.mul(-1.9)));
        const pen = vcBell(vAt.y.sub(0.944).div(0.096));
        const envelope = smoothstep(0, 0.76, vAt.y).mul(float(1).sub(smoothstep(0.94, 1, vAt.y)));
        const light = spine.add(dust.mul(0.76)).add(pen.mul(1.7)).mul(envelope)
            .mul(float(1).sub(smoothstep(0.67, 1, x)))
            .mul(vAt.w)
            .mul(tint.w);
        return vec4(mix(tint.rgb, vec4(1, 0.94, 0.81, 1).rgb, pen.mul(0.66))
            .mul(light).mul(gain).mul(u.breath), 0);
    })();
    const mesh = new THREE.InstancedMesh(geometry, mat, capacity);
    mesh.frustumCulled = false;
    mesh.renderOrder = 65;
    return mesh;
}

export class SilkTrails {
    constructor(u, tier) {
        this.capacity = tier.glitter ? 56 : 36;
        if (tier.lite) this.capacity = 24;
        this.table = Array.from({ length: this.capacity * STRIDE }, () => new THREE.Vector4(0, 0, 0, 0));
        this.gain = uniform(1);
        this.viewport = u.viewport;
        this.mesh = makeMesh(u, this.table, this.capacity, tier.lite ? 16 : 32, this.gain);
        this.reset();
    }

    reset() {
        this.cursor = 0;
        this.end = -Infinity;
        for (let i = 0; i < this.table.length; i += STRIDE) this.table[i].w = -100;
    }

    update(time, reduced) {
        this.gain.value = (reduced ? 0.36 : 1) * (0.32 + flashScale() * 0.68);
        // Keep a degenerate strip at rest so the pipeline is already warm.
        this.mesh.count = time < this.end ? this.capacity : 1;
    }

    add(time, life, rgb, a, b, c, d, width = 4, amount = 0.92, tail = 0.66, anchored = false) {
        // The visible flanks on a portrait screen are much nearer the axis.
        // Leave paths attached to the actual chrysalis in world space.
        const aspect = this.viewport.value.x / Math.max(1, this.viewport.value.y);
        const narrow = anchored ? 0 : THREE.MathUtils.clamp((0.93 - aspect) / 0.36, 0, 1);
        const centre = Math.sign(a[0]) * aspect * 0.57;
        const lateral = ([x, , z]) => x + (centre * -z + (x + Math.sign(a[0]) * z * 0.44) * 0.28 - x) * narrow;
        const i = this.cursor * STRIDE;
        this.cursor = (this.cursor + 1) % this.capacity;
        this.end = Math.max(this.end, time + life);
        this.table[i].set(lateral(a), a[1], a[2], time);
        this.table[i + 1].set(lateral(b), b[1], b[2], life);
        this.table[i + 2].set(lateral(c), c[1], c[2], width);
        this.table[i + 3].set(lateral(d), d[1], d[2], tail);
        this.table[i + 4].set(rgb[0], rgb[1], rgb[2], amount);
    }

    /** Three streaks strike the water beside the card, in the dropped piece's colour. */
    impact(t, side, rgb) {
        for (let i = -1; i <= 1; i++) {
            const x = side * (19 + i * 1.12);
            this.add(
                t + 0.049 * (i + 1),
                0.69,
                rgb,
                [x + i, 17 - i * i * 5, -44],
                [x + i, 7, -44],
                [x, 0, -44],
                [x + side * 4, 0.2, -43],
                i ? 3 : 6,
                i ? 0.64 : 1,
                0.52,
            );
        }
    }

    /** Two linked scallops on a spin. A twist sends two contrary spirals up the glass. */
    curl(t, [x, y, z], twist) {
        const arms = twist ? 2 : 1;
        const count = twist ? 5 : 2;
        for (let j = 0; j < arms; j++) {
            for (let i = 0; i < count; i++) {
                const sign = (i + j) % 2 ? -1 : 1;
                const r = (twist ? 10.1 - i * 1.18 : 6.7) * sign;
                const h = y + (i - count / 2) * 4;
                const off = 1.33 * r;
                const tint = twist ? PEARL : SKY;
                this.add(
                    t + 0.154 * i + j * 0.045,
                    1.28,
                    j ? DAWN : tint,
                    [x - r, h, z],
                    [x - r, h + 1.34, z + off],
                    [x + r, h + 2.67, z + off],
                    [x + r, h + 4, z],
                    4.7,
                    1.32,
                    1.4,
                    true,
                );
            }
        }
    }

    /** A single skips across the surface. The two banks answer a double.
     * A triple lifts three sprays, a cascade climbs in alternating steps. */
    clear(t, lines, depth, rgb, turn) {
        const side = turn % 2 ? 1 : -1;
        if (depth > 0) {
            for (let i = 0; i < Math.min(7, depth + 3); i++) {
                const x = (i % 2 ? -side : side) * (24 + 3 * i);
                this.add(
                    t + 0.105 * i,
                    1.15,
                    SPECTRUM[i % 4],
                    [x, 0.28, -63],
                    [x * 1.26, 5 + i * 3, -64],
                    [x * 0.75, 4 + i * 2.3, -68],
                    [x * 0.65, 0.24, -66],
                    3.8,
                    1.24,
                );
            }
        } else if (lines === 1) {
            this.add(
                t,
                0.97,
                rgb,
                [side * 9, 0.2, -38],
                [side * 14, 3.9, -38],
                [side * 18, 1.6, -45],
                [side * 25, 0.23, -52],
                3,
                0.94,
            );
        } else if (lines === 2) {
            for (const s of [-1, 1]) {
                this.add(
                    t + (s === side ? 0 : 0.28),
                    1.29,
                    s === side ? PEARL : SKY,
                    [s * 25, 0.24, -64],
                    [s * 48, 0.8, -79],
                    [s * 41, 12, -90],
                    [s * 62, 24 + s * 2, -94],
                    5.2,
                    1.19,
                );
            }
        } else if (lines === 3) {
            for (let i = 0; i < 3; i++) {
                const x = (i === 1 ? -side : side) * (i === 2 ? 26 : 17);
                for (let j = -1; j <= 1; j++) {
                    const h = (j ? 5 : 9) + i * 1.5;
                    this.add(
                        t + 0.17 * i,
                        1.46,
                        j ? rgb : PEARL,
                        [x, 0.4, -44],
                        [x, h, -45],
                        [x + j * 4, h, -43],
                        [x + j * 6 + 1, 0.4, -41],
                        3.5,
                        0.94,
                        0.48,
                    );
                }
            }
        }
    }

    /** Four sweeping arcs unfurl from open water on each side. */
    fan(t, turn) {
        for (const s of [-1, 1]) {
            for (let i = 0; i < 4; i++) {
                const x = 33 + Math.sin(turn * 2.4) * 3;
                this.add(
                    t + i * 0.058,
                    1.89,
                    SPECTRUM[(turn + i) % 4],
                    [s * x, 0.25, -72],
                    [s * (20 + 4 * i), 18, -75],
                    [s * (57 - 7 * i), 14 + i * 9, -74],
                    [s * 57, 34 - 4.4 * i, -76],
                    8.7 - 0.86 * i,
                    1.8,
                    1.17,
                );
            }
        }
    }

    /** Paired golden paths leave the tips of the crystal stands. */
    gold(t, [x, y, z]) {
        for (const s of [-1, 1]) {
            for (let i = 0; i < 2; i++) {
                this.add(
                    t + i * 0.095,
                    1.88,
                    PEARL,
                    [s * 62, 24 + s * 2, -94],
                    [s * 35, i ? 3 : 34, -85],
                    [x + s * 16, y + (i ? 14 : -13), z],
                    [x, y, z],
                    4.4,
                    1.35,
                    0.47,
                    true,
                );
            }
        }
    }

    /** Great pointed petals surround both shores, growing in staggered whorls. */
    crown(t, reduced) {
        const count = reduced || this.capacity < 36 ? 5 : 9;
        for (const s of [-1, 1]) {
            const centre = 34 * s;
            for (let i = 0; i < count; i++) {
                const f = (i / (count - 1) - 0.5) * 2;
                const x = centre + s * f * 23;
                const h = 36 - 24 * f * f;
                for (const j of [-1, 1]) {
                    const dx = (x - centre) * 0.48 + j * 4.4;
                    const z = -78 + f * 5;
                    this.add(
                        t + Math.abs(f) * 0.41,
                        3.5,
                        j > 0 ? PEARL : SPECTRUM[i % 4],
                        [centre, 0.23, -78],
                        [centre + dx * 0.48, h * 0.18, z],
                        [centre + dx * 1.52, h * 0.65, z],
                        [x, h, z],
                        5.9,
                        1.23,
                        1.5,
                    );
                }
            }
        }
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.dispose();
    }
}
