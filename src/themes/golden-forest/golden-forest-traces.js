/**
 * Flights of light over the two open stretches beside the board. Sample each curve once
 * on the CPU when it is called. A record is a point, tangent, birth, life and seed. The
 * vertex stage brings the grains in along the tangent, then the breeze takes them apart.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cos, dot, exp, max, mix, positionGeometry, saturate, sin, smoothstep,
    uniform, uv, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { seeded } from './golden-forest-crane-flight.js';

const STRIDE = 12;
const EMPTY = Object.freeze([]);
const list = (items) => (Array.isArray(items) ? items : EMPTY);
const NAMES = ['iTracePlace', 'iTraceFlight', 'iTraceLight'];

function traceMaterial(light, gain) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    material.name = 'GoldenForestTraces';
    material.forceSinglePass = true;
    const colour = varyingProperty('vec4', 'vTraceGlow');
    material.positionNode = Fn(() => {
        const a = attribute(NAMES[0], 'vec4'); // position, birth
        const b = attribute(NAMES[1], 'vec4'); // unit tangent, size, life
        const c = attribute(NAMES[2], 'vec4'); // seed, cool share, drift distance, brightness
        const t = saturate(light.uTime.sub(a.w).div(max(b.w, 0.01))).toVar();
        const lift = smoothstep(0.25, 1, t).toVar();
        const enter = smoothstep(0, 0.21, t).toVar();
        const visible = enter.mul(smoothstep(0.4, 1, t).oneMinus()).toVar();
        const phase = c.x.mul(41).add(t.mul(6.5)).toVar();
        const wind = vec2(sin(phase).mul(0.5).add(0.44), cos(phase).mul(0.38).add(c.x.sub(0.45)));
        const slip = wind.mul(lift).add(b.xy.mul(enter.sub(1)).mul(0.39)).mul(c.z);
        const across = vec2(b.y, b.x.negate());
        const flare = sin(phase).mul(0.32).add(0.78);
        const breadth = b.z.mul(visible).mul(flare);
        const quad = across.mul(positionGeometry.x)
            .add(b.xy.mul(positionGeometry.y).mul(c.x.mul(1.7).add(1).sub(lift.mul(0.8))));
        const hue = mix(vec3(2.4, 0.62, 0.05), vec3(0.67, 1.51, 2.05), c.y);
        colour.assign(vec4(hue, visible.mul(c.w).mul(gain)));
        return a.xyz.add(vec3(quad.mul(breadth).add(slip), 0));
    })();
    const st = uv().sub(0.5).mul(2);
    const r2 = dot(st, st);
    const shine = exp(r2.mul(-22)).add(exp(r2.mul(-4.5)).mul(0.23));
    material.colorNode = colour.rgb;
    material.opacityNode = shine.mul(colour.a);
    return material;
}

export class GoldenForestTraces {
    constructor({ light, tier, group }) {
        this.capacity = Math.round(tier.flurry * 1.6);
        this.gain = uniform(1);
        this.data = new Float32Array(this.capacity * STRIDE);
        this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
        this.ends = new Float64Array(this.capacity);
        this.point = new THREE.Vector3();
        const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
        NAMES.forEach((key, index) => {
            geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(this.buffer, 4, index * 4));
        });
        geometry.instanceCount = this.capacity;
        this.mesh = new THREE.Mesh(geometry, traceMaterial(light, this.gain));
        this.mesh.name = 'GoldenForestTraces';
        this.mesh.frustumCulled = false;
        this.mesh.matrixAutoUpdate = false;
        this.mesh.renderOrder = 43;
        group.add(this.mesh);
        this.warmFrames = 4;
        this.reset();
    }

    reset() {
        this.epoch = null;
        this.emitter = -1;
        this.lock = -1;
        this.lastLock = -Infinity;
        this.road = -1;
        this.flight = 0;
        this.fall = -1;
        this.cursor = 0;
        this.occupied = 0;
        this.until = 0;
        this.last = -Infinity;
        this.ends.fill(-Infinity);
        this.data.fill(0);
        this.buffer.needsUpdate = true;
    }

    // One full search per flight, including refusals. Never steal a live particle.
    mark(x, y, dx, dy, delay, life, width, tint, scatter) {
        while (this.scanned < this.capacity) {
            const i = this.cursor;
            this.cursor = (i + 1) % this.capacity;
            this.scanned += 1;
            if (this.ends[i] > this.time) continue;
            const { stage, side, rng } = this;
            const edge = side < 0 ? stage.board.x0 : stage.board.x1;
            const room = side < 0 ? edge : 1 - edge;
            const sx = edge + side * room * x;
            const depth = Math.min(13, 3.5 / Math.max(0.15, (y - 0.5) * 2 * stage.tanV + 0.015));
            const span = 2 * depth * stage.tanV;
            const pos = stage.point(sx, y, depth, this.point);
            const tx = side * dx * room * stage.tanH;
            const ty = -dy * stage.tanV;
            const length = Math.max(0.00001, Math.hypot(tx, ty));
            const seed = rng();
            const birth = this.time + delay;
            const at = i * STRIDE;
            const { data } = this;
            data[at] = pos.x;
            data[at + 1] = pos.y;
            data[at + 2] = pos.z;
            data[at + 3] = birth;
            data[at + 4] = tx / length;
            data[at + 5] = ty / length;
            data[at + 6] = span * width * (0.008 + seed * 0.013);
            data[at + 7] = life;
            data[at + 8] = seed;
            data[at + 9] = tint;
            data[at + 10] = scatter * span;
            data[at + 11] = 0.72 + rng() * 0.54;
            this.occupied = Math.max(this.occupied, i + 1);
            this.ends[i] = birth + life;
            this.until = Math.max(this.until, this.ends[i]);
            this.dirty = true;
            return;
        }
    }

    // A quadratic stroke in fractions of the margin and of the frame height.
    arc(count, a, b, c, start, draw, life, width, tint, scatter = 0.12) {
        const n = Math.round(count * this.scale);
        const { rng } = this;
        for (let k = 0; k < n; k += 1) {
            const u = (k + rng()) / n;
            const v = 1 - u;
            const jitter = rng() < 0.22 ? 0.043 : 0.009;
            const x = v * v * a[0] + 2 * u * v * b[0] + u * u * c[0] + jitter * (rng() - 0.5);
            const y = v * v * a[1] + 2 * u * v * b[1] + u * u * c[1] + jitter * (rng() - 0.5);
            const dx = v * (b[0] - a[0]) + u * (c[0] - b[0]);
            const dy = v * (b[1] - a[1]) + u * (c[1] - b[1]);
            this.mark(
                x,
                y,
                dx,
                dy,
                start + u * draw + 0.052 * rng(),
                life * (0.8 + 0.38 * rng()),
                width,
                tint * (0.72 + rng() * 0.28),
                scatter,
            );
        }
    }

    paint(kind, serial, stage, motion, source = null) {
        if (!stage || !stage.board || motion < 0.05) return;
        // Leave the wings room when a perfect clear coincides with a quad or a level.
        if (this.lastKind === 'perfect' && this.time - this.last < 0.35) return;
        if (kind === 'lock') {
            if (this.time - this.lastLock < 0.18) return;
            this.lastLock = this.time;
        } else {
            if (this.time - this.last < 0.16 && kind === this.lastKind) return;
            this.lastKind = kind;
            this.last = this.time;
        }
        this.stage = stage;
        this.rng = seeded(0x67a1 + serial * 977);
        this.scale = Math.min(this.capacity / 1000, Math.sqrt(this.capacity / 1600)) * motion;
        // Keep both sides of the figure even when a sequence of clears fills the pool.
        if (kind !== 'lock' && this.time < this.until) {
            let free = 0;
            for (let i = 0; i < this.capacity; i += 1) {
                if (this.ends[i] <= this.time) free += 1;
            }
            let limit = 300;
            if (kind === 4) limit = 620;
            if (kind === 'perfect') limit = 980;
            this.scale = Math.min(this.scale, free / limit);
        }
        const { y0, y1 } = stage.board;
        const height = y1 - (y1 - y0) * (Number.isFinite(source?.row) ? source.row : 0.18);
        this.scanned = 0;
        for (const side of [-1, 1]) {
            this.side = side;
            if ((side < 0 ? stage.board.x0 : 1 - stage.board.x1) < 0.055) continue;
            if (kind === 'lock') {
                // A brief scattering of sparks on the landing side.
                if (side !== source.side) continue;
                const lift = height - 0.06;
                this.arc(14, [0.01, height], [0.1, lift], [0.15, height - 0.04], 0, 0.21, 0.43, 1, 0.03, 0.064);
            } else if (kind === 1) {
                // A stone skipping out of the cleared row, coming down on the water.
                const end = Math.max(0.65, height - 0.045);
                this.arc(33, [0.01, height], [0.2, end + 0.022], [0.38, end - 0.064], 0, 0.35, 0.62, 1.16, 0.18, 0.072);
            } else if (kind === 'perfect') {
                // A pair of outstretched crane wings. The leading edge lifts, the primaries
                // unfurl in sequence, then individual barbs separate into the falling gold.
                this.arc(104, [0.015, 0.55], [0.14, 0.18], [0.88, 0.085], 0, 0.78, 2.46, 1.32, 0.2, 0.09);
                for (let j = 0; j < 11; j += 1) {
                    const u = j / 10;
                    const x = 0.88 - u * u * 0.64;
                    const y = 0.11 + u * 0.56;
                    this.arc(
                        44 - j * 2,
                        [0.04 + (1 - u) * 0.17, 0.59 - (1 - u) * 0.26],
                        [0.52 - u * 0.34, y + 0.045 - u * 0.14],
                        [x, y],
                        0.12 + u * 0.5,
                        0.86,
                        2.31,
                        1.18,
                        0.05 + u * 0.7,
                        0.13,
                    );
                }
            } else if (kind === 'level') {
                // A rising thermal with mirrored streams of sunlit dust.
                this.arc(110, [0.32, 0.66], [0.02, 0.32], [0.54, 0.03], 0, 1.6, 1.47, 1.17, 0.39, 0.22);
            } else if (kind === 'road') {
                for (let j = 0; j < 2; j += 1) {
                    this.arc(
                        72,
                        [0.17, 0.55],
                        [0.65, 0.65],
                        [0.4 + j * 0.21, 0.91],
                        0.18 + j * 0.29,
                        1.34,
                        0.86,
                        1.24,
                        j * 0.6,
                        0.077,
                    );
                }
            } else if (kind === 'streak') {
                this.arc(50, [0.02, 0.72], [0.72, 0.62], [0.73, 0.49], 0, 0.7, 0.94, 1, 0.09);
            } else if (kind === 2) {
                this.arc(66, [0.045, 0.78], [0.31, 0.4], [0.65, 0.66], 0, 0.55, 0.9, 1.14, 0.88, 0.08);
            } else if (kind === 3) {
                for (let j = 0; j < 3; j += 1) {
                    this.arc(
                        48,
                        [0.14, 0.77],
                        [0.06 + j * 0.14, 0.42],
                        [0.19 + j * 0.24, 0.25 + j * 0.12],
                        0.05 * j,
                        0.68,
                        1.18,
                        1.03,
                        j * 0.3,
                    );
                }
            } else if (kind === 4) {
                for (let j = 0; j < 4; j += 1) {
                    this.arc(
                        76,
                        [0.08 + j * 0.14, 0.73],
                        [0.32 + j * 0.13, 0.44],
                        [0.09 + j * 0.115, 0.08 + j * 0.052],
                        0.11 * j,
                        0.72 + j * 0.05,
                        1.52,
                        1.3,
                        j % 2 ? 0.07 : 0.52,
                        0.21,
                    );
                }
            }
        }
        this.stage = null;
    }

    update(frame, stage, time, motion, warming) {
        if (this.epoch !== frame.epoch) {
            this.reset();
            this.epoch = frame.epoch;
        }
        this.time = time;
        this.gain.value = flashScale() * motion;
        this.dirty = false;
        for (const entry of list(frame.flurries)) {
            if (entry?.kind === 'goldfall' && entry.strength > 0 && entry.serial > this.fall) {
                this.fall = entry.serial;
                this.paint('perfect', entry.serial, stage, motion);
            }
        }
        if (frame.flights > this.flight) {
            this.flight = frame.flights;
            if (frame.rush > 0) this.paint('level', frame.flights, stage, motion);
        }
        for (const road of list(frame.roads)) {
            if (road?.strength > 0 && road.serial > this.road) {
                this.road = road.serial;
                this.paint('road', road.serial, stage, motion);
            }
        }
        for (const entry of list(frame.emitters)) {
            if (entry?.kind === 'clear' && entry.side > 0 && entry.serial > this.emitter) {
                this.emitter = entry.serial;
                const shape = entry.lines === 1 && frame.streak >= 3 ? 'streak' : entry.lines;
                this.paint(shape, entry.serial, stage, motion, entry);
            } else if (entry?.kind === 'lock' && entry.serial > this.lock) {
                this.lock = entry.serial;
                this.paint('lock', entry.serial, stage, motion, entry);
            }
        }
        if (this.dirty) this.buffer.needsUpdate = true;
        if (time >= this.until) {
            this.cursor = 0;
            this.occupied = 0;
        }
        // Warm the same pipeline with a single collapsed quad. A lone lock then needs
        // only its handful of points, even on the most expensive tier.
        this.mesh.geometry.instanceCount = Math.max(1, this.occupied);
        this.mesh.visible = warming || this.warmFrames > 0 || time < this.until;
        if (this.warmFrames > 0) this.warmFrames -= 1;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.material.dispose();
        this.mesh.geometry.dispose();
    }
}
