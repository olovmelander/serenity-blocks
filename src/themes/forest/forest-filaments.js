/**
 * Luminous paths left in the mist by the fireflies. One reusable strip batch,
 * in fractions of the viewport height so a curl stays round on a wide screen.
 * The two banks start just outside the measured well, behind falling spores.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, exp, positionGeometry, saturate, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';

const GOLD = [1.7, 0.96, 0.28];
const PEARL = [1.12, 1.35, 1.54];
const MINT = [0.18, 1.4, 1.02];
const IRIS = [0.66, 0.54, 1.85];
const SIDES = [-1, 1];
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
const TAU = Math.PI * 2;

export class ForestFilaments {
    constructor(tier) {
        this.steps = tier.post ? 56 : 28;
        this.limit = tier.post ? 36 : 18;
        this.feathers = tier.post ? 11 : 6;
        const capacity = this.limit * (this.steps + 1) * 2;
        const indices = [];
        for (let i = 0; i < this.limit; i += 1) {
            for (let j = 0; j < this.steps; j += 1) {
                const k = (i * (this.steps + 1) + j) * 2;
                indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
            }
        }
        this.xy = new Float32Array((this.steps + 1) * 2);
        this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
        this.tint = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', this.position);
        geometry.setAttribute('filament', this.tint);
        geometry.setIndex(indices);
        const material = new THREE.MeshBasicNodeMaterial({
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
            forceSinglePass: true,
        });
        material.name = 'ForestFilaments';
        const ink = attribute('filament', 'vec4');
        const d = ink.w.abs();
        material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
        material.colorNode = ink.rgb;
        material.opacityNode = exp(d.mul(d).mul(-72)).mul(0.8).add(saturate(d.oneMinus()).pow2().mul(0.26));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'ForestFilaments';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 35;
        this.reset();
    }

    reset() {
        this.mesh.visible = false;
        this.shower = 0;
        this.crown = Infinity;
        this.count = 0;
    }

    // Sample a cubic, then extrude along its normal. The moving tip draws
    // first and the tail lifts off the ground as the thread dissolves.
    strand(side, y, age, tint, width, gain, curve, turn = 0, phase = 0) {
        if (age <= 0 || age >= 1 || this.count >= this.limit) return;
        const {
            board, aspect, steps, xy,
        } = this;
        const x = side < 0 ? board.x0 : board.x1;
        const space = (side < 0 ? x : 1 - x) * aspect;
        if (space < 0.017) return;
        const spread = Math.min(1, space / 0.59);
        const start = ease(clamp((age - 0.49) * 1.96)) * 0.82;
        const end = 1 - (1 - clamp(age * 1.74)) ** 2;
        const [ax, ay, bx, by, cx, cy, dx, dy] = curve;
        const light = gain * this.scale * Math.sqrt(spread) * ease(clamp(age * 8))
            * (1 - ease(clamp((age - 0.43) / 0.57)));
        for (let i = 0; i <= steps; i += 1) {
            const t = start + ((end - start) * i) / steps;
            const s = 1 - t;
            const a = s ** 3;
            const b = 3 * s * s * t;
            const c = 3 * s * t * t;
            const d = t ** 3;
            const sway = Math.sin(t * turn + phase) * Math.sin(t * Math.PI) * (turn ? 0.052 : 0);
            // Reserve the entire half-width of the brightest flare, even when
            // the inner bend of a twisting strand sweeps toward the card.
            const offset = Math.max(width * 1.35, (ax * a + bx * b + cx * c + dx * d + sway) * spread);
            xy[i * 2] = x * aspect + side * offset;
            xy[i * 2 + 1] = y - ay * a - by * b - cy * c - dy * d;
        }
        let k = this.count * (steps + 1) * 2;
        for (let i = 0; i <= steps; i += 1) {
            const before = Math.max(0, i - 1) * 2;
            const after = Math.min(steps, i + 1) * 2;
            const nx = xy[after + 1] - xy[before + 1];
            const ny = xy[before] - xy[after];
            const u = i / steps;
            const taper = Math.sin(Math.PI * u);
            const spark = Math.exp(-(((u - 0.88) * 33) ** 2));
            const radius = width * (0.5 + 0.5 * spread) * (0.26 + 0.7 * taper + 0.78 * spark);
            const r = radius / (Math.sqrt(nx * nx + ny * ny) || 1);
            const glint = light * Math.sqrt(taper) * (0.44 + u * u + 3.3 * spark);
            for (let edge = -1; edge <= 1; edge += 2) {
                const px = (xy[i * 2] + nx * r * edge) / aspect;
                const py = xy[i * 2 + 1] + ny * r * edge;
                this.position.setXYZ(k, px * 2 - 1, 1 - py * 2, 0);
                this.tint.setXYZW(k, glint * tint[0], glint * tint[1], glint * tint[2], edge);
                k += 1;
            }
        }
        this.count += 1;
    }

    // A perfect clear opens two fans of flight feathers from the sides of the well.
    wings(age) {
        const y = this.board.y0 * 0.28 + this.board.y1 * 0.72;
        const count = this.aspect < 0.8 ? 4 : this.feathers;
        for (let i = 0; i < count; i += 1) {
            const t = i / (count - 1);
            const lift = 0.06 * Math.sin(age * TAU - t * 2);
            for (const side of SIDES) {
                this.strand(
                    side,
                    y,
                    age - t * 0.14,
                    i % 3 ? GOLD : PEARL,
                    0.014,
                    1.06 - t * 0.33,
                    [0, -t * 0.062, 0.17, 0.44 + lift - t * 0.56, 0.54 - t * 0.21, 0.17 - t * 0.25,
                        0.55 - 0.24 * t * t, 0.54 + lift - t * 0.47],
                    6,
                    t * 2 - age * 3,
                );
                if (i % 3 === 0) {
                    this.strand(
                        side,
                        y,
                        age - 0.06 - t * 0.14,
                        MINT,
                        0.024,
                        0.5,
                        [0, -0.04, 0.12, 0.31 - t * 0.49, 0.51 - t * 0.18, 0.28 - t * 0.39,
                            0.57 - 0.27 * t, 0.42 + lift - t * 0.48],
                        7,
                        t * 2 - age * 3,
                    );
                }
            }
        }
    }

    answer(e, streak) {
        const {
            side, progress: t, seed, strength, lines,
        } = e;
        const { y0, y1 } = this.board;
        const y = y1 - (y1 - y0) * e.row;
        const drift = (seed - 0.5) * 0.08;
        if (e.kind === 'lock') {
            // A short gold flick at the lock. A hard drop also shakes down silver dew.
            this.strand(side, y, t * 1.8, GOLD, 0.004, strength, [0, 0, 0.044, 0.01, 0.05, 0.07, 0.103, 0.054 + drift]);
            if (strength > 0.41) {
                this.strand(
                    side,
                    y,
                    t * 1.52,
                    PEARL,
                    0.006,
                    0.6,
                    [0.045, 0.35, 0.038, 0.23, 0, 0.012, 0.085, -0.035],
                );
            }
        } else if (e.kind === 'clear') {
            const high = Math.min(1, y + 0.2);
            const reach = 0.16 + 0.07 * lines + drift;
            for (let i = 0; i < lines; i += 1) {
                const f = i / lines;
                const age = t - i * 0.046;
                if (lines === 2) {
                    // Opposed petal arcs, paired with the opening wood stars.
                    this.strand(
                        side,
                        y,
                        age,
                        i ? MINT : PEARL,
                        0.006,
                        0.85,
                        [0, 0, 0.08, i ? -0.1 : 0.19, 0.22, i ? 0.12 : 0, reach, 0.19 + drift],
                    );
                } else if (lines === 3) {
                    this.strand(
                        side,
                        y,
                        age,
                        i === 1 ? PEARL : MINT,
                        0.008,
                        0.78,
                        [0, 0, 0.27, 0.08, 0.055 + f * 0.18, 0.2, 0.12 + f * 0.35, (0.47 - f * 0.08) * high],
                        7,
                        f * TAU + t,
                    );
                } else {
                    this.strand(
                        side,
                        y,
                        age,
                        i % 2 ? MINT : GOLD,
                        0.006,
                        strength,
                        [0, 0, reach * 0.46, 0.12 + f * 0.3, reach * 0.82, 0.02 + f * 0.5,
                            reach + f * 0.07, high * (0.17 + f * 0.54)],
                    );
                }
            }
            if (streak >= 2 && lines === 1) {
                this.strand(
                    side,
                    y,
                    t,
                    MINT,
                    0.005,
                    0.64,
                    [0, 0, 0.1, -0.08, 0.2, 0.06, 0.16 + drift, 0.11 + 0.034 * Math.min(streak, 8)],
                );
            }
        } else if (e.kind === 'spin') {
            for (const sign of SIDES) {
                this.strand(
                    side,
                    y,
                    t,
                    sign < 0 ? IRIS : PEARL,
                    0.013,
                    0.86,
                    [0.096, -0.05, 0.18, 0.07, 0.13, 0.28, 0.19 + drift, 0.44],
                    11,
                    sign * (Math.PI / 2) - 5 * t,
                );
            }
        } else if (e.kind === 'combo') {
            for (const sign of SIDES) {
                this.strand(
                    sign,
                    y,
                    t,
                    sign === side ? GOLD : MINT,
                    0.009,
                    strength,
                    [0.01, 0, 0.16, 0.18, 0.044, 0.3, 0.13, strength * 0.78],
                    9 + strength * 3,
                    2 * t + seed,
                );
            }
        }
    }

    update(frame, stage, dt) {
        this.count = 0;
        this.mesh.visible = false;
        this.crown += dt;
        if (frame.shower > this.shower) this.crown = 0;
        this.shower = frame.shower || 0;
        if (frame.settled || frame.motion === 0 || (this.crown > 3.8 && !frame.emitters?.length)) return;
        this.board = stage.board;
        this.aspect = stage.camera.aspect;
        this.scale = flashScale() * (frame.motion ?? 1);
        if (this.crown < 3.8) this.wings(this.crown / 3.3);
        // Prioritise the crown over the clear that triggered it.
        const events = frame.emitters || [];
        for (let i = events.length - 1; i >= 0; i -= 1) this.answer(events[i], frame.streak);
        if (!this.count) return;
        this.mesh.geometry.setDrawRange(0, this.count * this.steps * 6);
        this.mesh.visible = true;
        for (const attr of [this.position, this.tint]) {
            attr.clearUpdateRanges();
            attr.addUpdateRange(0, this.count * (this.steps + 1) * 2 * attr.itemSize);
            attr.needsUpdate = true;
        }
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
