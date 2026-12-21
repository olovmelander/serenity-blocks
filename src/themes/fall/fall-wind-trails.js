/**
 * The trails of sunlit seeds in a gust. One reusable strip buffer, projected just
 * outside the measured card. All paths are functions of the director's clock so a
 * seek or a missed frame produces the same ribbon and never leaves a stray tail.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, float, pow, saturate, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';

const {
    PI, sin, cos, min, max,
} = Math;
const clamp = (x) => min(1, max(0, x));
const GOLD = [2.4, 1.18, 0.27];
const RED = [2.1, 0.34, 0.09];
const PEARL = [1.8, 1.75, 1.1];
const MIST = [0.48, 1.32, 1.55];
const DEPTH = 3.8;
const delayed = (p, delay) => (p - delay) / (1 - delay);
const SIDES = [-1, 1];
// Half a maple leaf, from petiole to tip, in local coordinates.
const LOBES = [
    [0, 0], [0.36, -0.02], [0.33, 0.09], [0.66, 0.32], [0.55, 0.35],
    [0.59, 0.54], [0.4, 0.48], [0.37, 0.56], [0.22, 0.36], [0.28, 0.83],
    [0.15, 0.75], [0, 1.08],
];

export class WindTrails {
    constructor(budget) {
        this.steps = budget < 500 ? 22 : 44;
        this.limit = 24;
        const vertices = this.limit * (this.steps + 1) * 2;
        const indices = [];
        for (let i = 0; i < vertices; i += 2) {
            if ((i / 2 + 1) % (this.steps + 1)) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
        }
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setIndex(indices);
        this.geometry.setDrawRange(0, 3);
        const stream = (name, width) => {
            const buffer = new THREE.BufferAttribute(new Float32Array(vertices * width), width);
            buffer.setUsage(THREE.DynamicDrawUsage);
            this.geometry.setAttribute(name, buffer);
            return buffer;
        };
        this.points = stream('position', 3);
        this.tint = stream('trailTint', 4);
        this.material = new THREE.MeshBasicNodeMaterial({
            transparent: true,
            depthWrite: false,
            fog: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            forceSinglePass: true,
        });
        this.material.name = 'FallWindTrails';
        const tint = attribute('trailTint', 'vec4');
        const edge = saturate(float(1).sub(tint.w.abs()));
        this.material.fragmentNode = vec4(tint.rgb, pow(edge, 6).add(edge.mul(edge).mul(0.13)));
        this.point = new THREE.Vector3();
        this.curve = new Float32Array(2 * (this.steps + 1));
    }

    draw(frame, stage, motion) {
        const { emitters = [], fx = {}, streak = 0 } = frame || {};
        this.count = 0;
        if (!stage?.tanV || !stage.tanH || !motion) return;
        if (!emitters?.length && !fx?.light && !fx?.opening && !fx?.closing) return;
        this.stage = stage;
        this.gain = motion * flashScale();
        this.aspect = stage.tanH / stage.tanV;
        const events = Array.isArray(emitters) ? emitters : [];
        const crown = events.find((e) => e.kind === 'crown');
        for (const side of SIDES) {
            this.side = side;
            this.edge = side < 0 ? stage.board.x0 : stage.board.x1;
            this.room = min(0.75, (side < 0 ? this.edge : 1 - this.edge) * this.aspect);
            // On tall phones the board can touch the sides. Leave the celebration to the canopy.
            if (this.room < 0.064) continue;
            if (crown) this.maple(crown.progress);
            // Duplicate streaks (several waves in one tick) share a single stroke.
            for (const e of events) {
                if (e.kind === 'shower' || e.kind === 'crown' || (crown && e.serial < crown.serial)) continue;
                if (['lock', 'clear', 'spin'].includes(e.kind) && e.side !== side) continue;
                if (events.some((other) => other.serial > e.serial && other.kind === e.kind
                    && (e.kind !== 'clear' || e.side === other.side))) continue;
                this.gust(e, streak);
            }
            if (!crown && fx) this.breeze(fx);
        }
        if (!this.count) return;
        this.geometry.setDrawRange(0, this.count * this.steps * 6);
        for (const buffer of [this.points, this.tint]) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, this.count * (this.steps + 1) * 2 * buffer.itemSize);
            buffer.needsUpdate = true;
        }
    }

    /** x is distance across the free margin, y is distance down the screen. */
    stroke(age, colour, power, path, width = 0.008, length = 0.62) {
        if (!(age > 0 && age < 1) || this.count >= this.limit) return;
        const {
            steps, curve, room, stage, side, aspect, edge,
        } = this;
        const start = clamp((age - (1 - length)) / length);
        const end = clamp(1 - (1 - min(1, age / length)) ** 2);
        const light = this.gain * power * min(1, age * 10, (1 - age) * 3);
        for (let i = 0; i <= steps; i += 1) {
            const [x, y] = path(start + (end - start) * (i / steps));
            curve[i * 2] = edge + side * ((0.012 + (room - 0.024) * clamp(x)) / aspect);
            curve[i * 2 + 1] = y;
        }
        let vertex = this.count * 2 * (steps + 1);
        for (let i = 0; i <= steps; i += 1) {
            const a = 2 * max(0, i - 1);
            const b = 2 * min(steps, i + 1);
            const dx = (curve[b] - curve[a]) * aspect;
            const dy = curve[b + 1] - curve[a + 1];
            const t = i / steps;
            const taper = sin(t * PI) ** 0.45;
            const head = max(0, 1 - Math.abs(t - 0.95) * 12);
            const radius = min(width * (taper + head), 0.011) / max(0.00001, Math.hypot(dx, dy));
            const energy = light * ((0.7 + 0.09 * sin(35 * t + 11 * age)) * taper + 1.6 * head);
            for (const sign of SIDES) {
                const p = stage.point(
                    curve[2 * i] - sign * dy * (radius / aspect),
                    curve[2 * i + 1] + sign * dx * radius,
                    DEPTH,
                    this.point,
                );
                this.points.setXYZ(vertex, p.x, p.y, p.z);
                this.tint.setXYZW(vertex, colour[0] * energy, colour[1] * energy, colour[2] * energy, sign);
                vertex += 1;
            }
        }
        this.count += 1;
    }

    gust(e, streak) {
        const { board } = this.stage;
        const {
            progress: p, strength, lines, seed, kind,
        } = e;
        const y = board.y1 - e.row * (board.y1 - board.y0);
        const lift = y > 0.36 ? 1 : -1;
        if (kind === 'lock') {
            const hard = strength > 0.25;
            this.stroke(p, GOLD, strength, (t) => [t * (hard ? 0.3 : 0.11),
                y - lift * ((0.03 + strength * 0.12) * sin(t * PI) - t * 0.035)], 0.005);
            if (hard) this.stroke(delayed(p, 0.08), RED, strength, (t) => [t * 0.19, y - lift * 0.16 * t ** 0.6]);
        } else if (kind === 'clear') {
            const run = min(1, max(0, streak - 1) / 5);
            for (let i = 0; i < lines; i += 1) {
                const ink = i % 2 ? RED : GOLD;
                const wave = 0.02 * seed;
                this.stroke(delayed(p, i * 0.034), ink, strength + run * 0.3, (t) => {
                    let rise;
                    if (lines === 4) rise = (0.66 - i * 0.17) * t + 0.13 * sin(t * PI);
                    else if (lines === 3) rise = (i + 1) * 0.09 * t + 0.075 * sin(t * 6 - i * 0.4);
                    else if (lines === 2) rise = t * 0.18 + (i ? 1 : -1) * 0.058 * sin(t * 7);
                    else rise = t * (0.08 + run * 0.25) + 0.046 * sin(t * 5);
                    return [t * (0.29 + lines * 0.16 + run * 0.22), y - lift * (rise + wave * t)];
                }, 0.006 + lines * 0.0015);
            }
            if (run > 0.3) this.stroke(p, PEARL, run, (t) => [t * 0.6, y - lift * 0.23 * t * t], 0.004);
        } else if (kind === 'spin') {
            for (const sign of SIDES) {
                this.stroke(p, sign < 0 ? GOLD : PEARL, 1.1, (t) => {
                    const turn = t * 10 + sign * 0.14;
                    const radius = (1 - 0.92 * t) * (0.41 + sign * 0.03);
                    return [0.45 - radius * cos(turn), y - lift * (t * 0.28 + this.room * radius * sin(turn) * 0.66)];
                });
            }
        } else if (kind === 'combo') {
            for (const sign of SIDES) {
                this.stroke(p, sign < 0 ? MIST : GOLD, strength, (t) => [
                    0.18 + sign * 0.15 * sin(t * (8 + strength * 5) + p * 4),
                    board.y1 - t * (0.35 + strength * 0.54),
                ]);
            }
        } else if (kind === 'twin') {
            for (const sign of SIDES) {
                this.stroke(delayed(p, (sign + 1) * 0.055), sign < 0 ? RED : GOLD, strength, (t) => [
                    0.76 - 0.52 * t * t + sign * 0.067 * sin(t * 6), 0.89 - 0.83 * t,
                ], 0.013);
            }
        }
    }

    /** The petiole unwinds first. Serrations follow, with a second light climbing the veins. */
    maple(p) {
        const size = min(0.41, this.room * 0.66);
        const base = 0.7 - 0.16 * p;
        const leaf = (x, y) => [0.49 + (x + 0.09 * y) * (size / this.room), base - y * size];
        this.stroke(p, GOLD, 1.35, (t) => leaf(-0.46 * max(0, 1 - t * 3.8) ** 2, -0.39 + 1.47 * t), 0.01, 0.44);
        for (const sign of SIDES) {
            this.stroke((p - 0.03) * 1.05, GOLD, 1.6, (t) => {
                const k = t * (LOBES.length - 1);
                const i = min(Math.floor(k), LOBES.length - 2);
                const [x, y] = LOBES[i];
                const [nx, ny] = LOBES[i + 1];
                return leaf(sign * (x + (nx - x) * (k - i)), y + (ny - y) * (k - i));
            }, 0.009, 0.42);
            for (const i of [3, 5, 9]) {
                const [x, y] = LOBES[i];
                this.stroke(
                    (p - 0.09 - i * 0.009) * 1.32,
                    i === 5 ? PEARL : RED,
                    1.24,
                    (t) => leaf(sign * x * t, y * t + (1 - t) * (i === 9 ? 0.33 : 0.05)),
                    0.006,
                );
            }
        }
    }

    breeze({ light, opening, closing }) {
        if (light) {
            const p = 0.5 + light.position / 2.8;
            for (let i = 0; i < 3; i += 1) {
                this.stroke(
                    delayed(p, 0.055 * i),
                    i ? GOLD : PEARL,
                    0.8,
                    (t) => [0.04 + t * 0.85, 0.85 - (0.59 - i * 0.072) * Math.sqrt(t)],
                    0.008,
                );
            }
        }
        if (opening) this.stroke(opening, PEARL, 0.54, (t) => [0.68 * (1 - t) ** 2, 0.95 - 0.64 * t]);
        if (closing) {
            for (let i = 0; i < 3; i += 1) {
                this.stroke(delayed(closing, 0.05 * i), i === 1 ? MIST : GOLD, 0.38, (t) => [
                    0.25 + 0.25 * i + 0.09 * sin(t * 9 + 2 * i), 0.26 + 0.68 * t,
                ], 0.005);
            }
        }
    }
}
