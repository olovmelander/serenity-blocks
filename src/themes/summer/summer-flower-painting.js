/**
 * Summer — flower painting in the air. Fine strokes of light follow the petals,
 * using the same clock, anchors and seeds as the petal simulation. A single
 * instanced brush draws stems, leaves, flower heads and glints. Coordinates
 * are in screen heights so that circles stay round in any aspect ratio.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, float, length, max, mix, saturate, screenUV, smoothstep, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { uploadUsed } from '../shared/instance-upload.js';
import { summerPetalPalette } from './summer-petals.js';
import {
    BLOSSOM_RISE, SKIP_HOP, SKIP_SHORTEN, SKIP_START,
} from './summer-fx-director.js';

const TAU = Math.PI * 2;
const STRIDE = 12;
const GOLD = new THREE.Color(1, 0.53, 0.084);
const PEARL = new THREE.Color(1, 0.89, 0.59);
const LEAF = new THREE.Color(0.52, 0.89, 0.18);
const SKY = new THREE.Color(0.09, 0.5, 1);
const SPIRAL = [GOLD, SKY, PEARL];
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 2;
const fade = (x) => Math.sin(Math.PI * clamp(x));

function brushMaterial(aspect, board, hud) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide,
    });
    material.name = 'SummerFlowerPainting';
    const line = attribute('stroke', 'vec4');
    const ink = attribute('ink', 'vec4');
    const shape = attribute('brush', 'vec4'); // two end widths, petal fullness, light
    const st = uv().clamp(0, 1);
    const delta = line.zw.sub(line.xy);
    const normal = vec2(delta.y.negate(), delta.x).div(length(delta).max(0.00001));
    const across = st.y.mul(2).sub(1);
    // Lap adjacent segments slightly so a bend has no pinholes at the joins.
    const overlap = shape.z.oneMinus().mul(shape.x).mul(st.x.sub(0.5)).mul(0.4);
    const centre = mix(line.xy, line.zw, st.x).add(vec2(normal.y, normal.x.negate()).mul(overlap));
    const point = centre.add(normal.mul(across.mul(mix(shape.x, shape.y, st.x))));
    material.vertexNode = vec4(point.x.div(aspect).mul(2).sub(1), point.y.mul(-2).add(1), 0, 1);

    // Independent soft exclusion around the measured cards, including while
    // a previous flourish is still opening during a resize.
    const outside = (rect) => {
        const d = max(rect.xy.sub(screenUV), screenUV.sub(rect.zw));
        return smoothstep(0.003, 0.015, max(d.x.mul(aspect), d.y));
    };
    const round = st.x.mul(st.x.oneMinus()).mul(4);
    const edge = across.abs().add(round.oneMinus().mul(shape.z));
    const veil = saturate(float(1).sub(edge));
    const core = smoothstep(0.05, 0.5, edge).oneMinus();
    material.colorNode = ink.rgb.mul(shape.w).add(vec3(0.52, 0.31, 0.09).mul(core.pow2()).mul(shape.w));
    material.opacityNode = saturate(veil.pow2().mul(0.68).add(core.mul(0.74)))
        .mul(ink.w).mul(outside(board)).mul(outside(hud));
    return material;
}

export class SummerFlowerPainting {
    constructor(tier) {
        this.steps = [12, 16, 22][tier.sky] ?? 12;
        this.capacity = this.steps * 64;
        this.data = new Float32Array(this.capacity * STRIDE);
        const buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
        buffer.setUsage(THREE.DynamicDrawUsage);
        this.buffers = [buffer];
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        ['stroke', 'ink', 'brush'].forEach((key, index) => {
            geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, 4, index * 4));
        });
        this.aspect = uniform(1);
        this.board = uniform(new THREE.Vector4());
        this.hud = uniform(new THREE.Vector4());
        this.palette = summerPetalPalette();
        this.point = new THREE.Vector3();
        this.projected = { x: 0, y: 0, depth: 0 };
        this.mesh = new THREE.Mesh(geometry, brushMaterial(this.aspect, this.board, this.hud));
        this.mesh.name = 'SummerFlowerPainting';
        this.mesh.renderOrder = 45;
        this.mesh.frustumCulled = false;
        this.mesh.matrixAutoUpdate = false;
        this.warmFrames = 5;
        this.reset();
    }

    reset() {
        this.count = 0;
        this.mesh.geometry.instanceCount = 1;
        this.mesh.visible = false;
    }

    stroke(x, y, endX, endY, width, colour, opacity, round = 0, taper = 1) {
        if (this.count >= this.capacity || !(opacity > 0.005 && width > 0)) return;
        const { data } = this;
        const i = this.count * STRIDE;
        this.count += 1;
        data[i] = x;
        data[i + 1] = y;
        data[i + 2] = endX;
        data[i + 3] = endY;
        data[i + 4] = colour.r;
        data[i + 5] = colour.g;
        data[i + 6] = colour.b;
        data[i + 7] = opacity;
        data[i + 8] = width;
        data[i + 9] = width * taper;
        data[i + 10] = round;
        data[i + 11] = this.light;
    }

    // A fluted petal and a fine point, both from the same stroke.
    petal(x, y, angle, reach, width, colour, opacity) {
        this.stroke(x, y, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, width, colour, opacity, 1, 1.4);
    }

    glint(x, y, r, opacity) {
        this.stroke(x - r, y, x + r, y, r * 0.25, GOLD, opacity, 1);
        this.stroke(x, y - r, x, y + r, r * 0.23, PEARL, opacity, 1);
    }

    flower(x, y, radius, turn, colour, opacity, petals = 7) {
        for (let k = 0; k < petals; k += 1) {
            const a = turn + (k / petals) * TAU;
            this.petal(x, y, a, radius, radius * 0.36, colour || this.palette[k % 7], opacity);
        }
        this.glint(x, y, radius * 0.36, opacity);
    }

    // A single scything arc, a pair of crossed stems, a three-flowered spray,
    // or four long fronds turning back around a sun wheel.
    spray(e, origin, y, room, stems) {
        const n = Math.min(e.lines, 4);
        const { side } = e;
        const reach = Math.min(room * 0.84, 0.16 + n * 0.072) * this.travel;
        const height = Math.min(0.13 * n + 0.015, Math.max(0.09, y - 0.09)) * this.travel;
        const die = clamp((1 - e.progress) * 2.3) * stems;
        if (die <= 0.005) return;
        for (let k = 0; k < n; k += 1) {
            const u = n === 1 ? 0.5 : k / (n - 1);
            const open = ease((e.age - k * 0.062) / (0.44 + 0.1 * n));
            if (open <= 0) break;
            const colour = this.palette[(k * 2 + n + (side < 0 ? 1 : 0)) % 7];
            let px = origin;
            let py = y;
            for (let i = 1; i <= this.steps; i += 1) {
                const f = i / this.steps;
                const t = f * open;
                const braid = n === 2 ? Math.sin(t * Math.PI * 2.5) * (u - 0.5) * 0.35 : 0;
                const curl = n === 4 ? Math.sin(t * Math.PI * 1.7) * 0.16 : 0;
                const x = origin + side * reach * (t * (n === 2 ? 0.75 : 0.33 + 0.62 * u) + curl + braid * 0.5);
                const h = y - height * (t * (n === 2 ? 0.66 : 1 - u * 0.67) + fade(t) * 0.2 + braid);
                const width = (0.003 + 0.0035 * fade(f)) * die;
                this.stroke(px, py, x, h, width, k % 2 ? colour : GOLD, die, 0, 0.96);
                if (i % 5 === 3 && f < 0.93) {
                    const a = Math.atan2(h - py, x - px) + (i % 2 ? 0.65 : -0.65);
                    this.petal(x, h, a, 0.036 * open, 0.0085, i % 2 ? LEAF : PEARL, die);
                }
                px = x;
                py = h;
            }
            this.flower(px, py, (0.022 + n * 0.006) * open, e.seed * TAU + u, colour, die);
        }
        if (n === 4) {
            const r = Math.min(reach * 0.29, 0.103) * ease((e.age - 0.18) * 2.2);
            const x = origin + side * reach * 0.59;
            const h = Math.max(0.14, y - height * 0.83);
            const phase = side * e.age * this.motion;
            for (let j = 0; j < 16; j += 1) {
                const a = phase + (j / 16) * TAU;
                this.petal(x, h, a, r * (j % 2 ? 1.23 : 0.94), r * 0.1, j % 2 ? GOLD : PEARL, die);
            }
            this.flower(x, h, r * 0.57, -phase, null, die);
        }
    }

    // Trace the very same lobes as the petal burst. The contour opens
    // from the centre while the real petals slow down and drift through it.
    blossom(e, director) {
        const { stage } = director;
        const spot = stage.project(director.blossomSpot(e, this.point), this.projected);
        if (!spot) return;
        const x = spot.x * this.aspect.value;
        const { y } = spot;
        const open = ease((e.age - BLOSSOM_RISE) / 0.72);
        const radius = (director.blossomRadius(e) * director.blossomFit) / (2 * stage.tanV * spot.depth);
        if (e.age < BLOSSOM_RISE) {
            const rise = 1 - ease(e.age / BLOSSOM_RISE);
            this.glint(x, y + radius * 1.9 * rise, 0.025, 1 - rise);
            return;
        }
        const mixed = e.flower < 0 || e.flower >= 7;
        const n = mixed ? 7 : 5 + (e.flower % 4);
        const alpha = clamp((1 - e.progress) * 4.5);
        const steps = this.steps + 2;
        for (let k = 0; k < n; k += 1) {
            const a = -TAU * (e.seed + k / n);
            const tone = this.palette[mixed ? k : e.flower];
            let px = x;
            let py = y;
            for (let i = 1; i <= steps; i += 1) {
                const angle = TAU * (i / steps);
                const radial = (1 - Math.cos(angle)) * 0.5;
                const arc = a + Math.sin(angle) * (Math.PI / n) * 0.83;
                const r = radius * open * radial;
                const nx = x + r * Math.cos(arc);
                const ny = y + r * Math.sin(arc);
                this.stroke(px, py, nx, ny, 0.0044, i < steps / 2 ? tone : PEARL, alpha * 0.88);
                if (i === Math.floor(steps / 2)) this.glint(nx, ny, 0.015, alpha);
                px = nx;
                py = ny;
            }
        }
        this.flower(x, y, radius * 0.32 * open, e.seed, GOLD, alpha, n);
    }

    // The stone is visible between its real splashes, its hops getting shorter.
    skip(e, director) {
        const { stage, sun } = director;
        const flat = Math.hypot(sun.x, sun.z) || 1;
        const hops = Math.max(3, Math.min(8, e.lines));
        const total = 1 - SKIP_SHORTEN ** hops;
        for (let j = 0; j < hops; j += 1) {
            const scale = SKIP_SHORTEN ** j;
            const start = (1 - scale) / total;
            const travel = ((e.progress - start) * total) / (scale * (1 - SKIP_SHORTEN));
            if (travel < 0 || travel > 2.8) continue;
            const distance = SKIP_START + SKIP_HOP * ((1 - scale) / (1 - SKIP_SHORTEN));
            let px = 0;
            let py = 0;
            for (let i = 0; i <= 12; i += 1) {
                const f = Math.min(1, travel) * (i / 12);
                const d = distance + SKIP_HOP * scale * f;
                const spot = stage.project(this.point.set(
                    stage.origin.x + (sun.x / flat) * d,
                    0.12 + 19 * scale * f * (1 - f) * this.travel,
                    stage.origin.z + (sun.z / flat) * d,
                ), this.projected);
                if (!spot) break;
                const x = spot.x * this.aspect.value;
                const { y } = spot;
                const alpha = clamp(1.7 - travel);
                if (i) this.stroke(px, py, x, y, 0.005, SKY, alpha);
                if (i === 0) this.glint(x, y, 0.048 * scale, clamp(1 - travel / 2.8));
                if (i === 12) this.glint(x, y, 0.023, alpha);
                px = x;
                py = y;
            }
        }
    }

    flourish(e, origin, y, room, side) {
        const { age, progress } = e;
        const r = Math.min(room * 0.34, 0.125);
        const x = origin + side * r * 1.16;
        const h = Math.max(0.17, y - 0.1);
        const turn = age * 3.2 * this.motion;
        const alpha = fade(progress);
        if (e.kind === 'spin') {
            for (let k = 0; k < 3; k += 1) {
                let px = x;
                let py = h;
                for (let i = 1; i <= this.steps; i += 1) {
                    const t = i / this.steps;
                    const a = k * (TAU / 3) + side * (turn + t * 5.3);
                    const d = (0.08 + t) * r * ease(age * 2.9);
                    const nx = x + d * Math.cos(a);
                    const ny = h + d * Math.sin(a);
                    this.stroke(px, py, nx, ny, 0.004 + 0.009 * fade(t), SPIRAL[k], alpha);
                    px = nx;
                    py = ny;
                }
                this.glint(px, py, 0.026, alpha);
            }
            this.flower(x, h, r * 0.4, -turn, GOLD, alpha);
        } else if (e.kind === 'lock') {
            const reach = Math.min(room * 0.25, 0.096);
            const fx = origin + side * reach * (0.35 + ease(age * 2.5) * 0.65);
            this.flower(
                fx,
                y - reach * progress,
                reach * 0.37 * ease(age * 8),
                e.seed * TAU + side * turn * 0.36,
                this.palette[e.flower],
                clamp(1.15 - progress * 1.7),
            );
        } else if (e.kind === 'seeds') {
            for (let i = 0; i < 10; i += 1) {
                const t = i / 9;
                const a = ease(progress * 1.38);
                const dx = (0.15 + t) * a * Math.min(room * 0.68, 0.23) * this.travel;
                const dy = (0.25 - t * 0.16) * fade(progress * 0.84) * this.travel;
                const fx = origin + side * dx;
                this.stroke(fx - side * 0.014, y - dy + 0.054, fx, y - dy, 0.003, GOLD, alpha, 0, 0.2);
                this.glint(fx, y - dy, 0.015 - t * 0.007, alpha);
            }
        }
    }

    // Each successive clear sets another flower in a crown. It sits above the
    // spinning silk, separate from a cascade's vertical string of flowers.
    crown(side, origin, room, frame) {
        const alpha = clamp(frame.crown * 1.35);
        if (alpha < 0.02) return;
        const span = Math.min(room * 0.37, 0.19);
        const x = origin + side * room * 0.47;
        const y = 0.062 + span * (1.3 - 0.3 * alpha);
        const n = Math.min(9, frame.streak);
        const steps = n * 4;
        let px = x - span;
        let py = y;
        for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            const a = Math.PI * t;
            const nx = x - span * Math.cos(a);
            const ny = y - span * 0.8 * Math.sin(a);
            if (i) this.stroke(px, py, nx, ny, 0.0058, GOLD, alpha);
            if (i % 4 === 2) {
                this.flower(nx, ny, span * (0.13 + 0.1 * Math.sin(a)), a, this.palette[Math.floor(i / 4) % 7], alpha);
            } else if (i % 4 === 0) this.petal(nx, ny, a - Math.PI, span * 0.22, 0.01, LEAF, alpha);
            px = nx;
            py = ny;
        }
    }

    // Two loops of water-light interlock at the height of the skipping stone.
    // The tips sweep in opposite directions and scatter little beads.
    links(e, side, origin, room) {
        const r = Math.min(0.094, room * 0.23) * this.travel;
        const x = origin + side * room * 0.52;
        const alpha = fade(e.progress);
        const count = this.steps + 6;
        for (let sign = -1; sign <= 1; sign += 2) {
            const turn = sign * e.age * 4 * this.motion;
            let px = 0;
            let py = 0;
            for (let i = 0; i <= count; i += 1) {
                const f = i / count;
                const a = turn + sign * (f - 1) * TAU * ease(e.progress * 1.8);
                const nx = x + r * (Math.cos(a) + 0.67 * sign);
                const ny = 0.58 + r * (Math.sin(a) * 0.67 - sign * side * 0.24);
                if (i) this.stroke(px, py, nx, ny, 0.004 + f * 0.01, sign > 0 ? SKY : PEARL, alpha);
                if (i === count) this.glint(nx, ny, 0.033, alpha);
                else if (i % 4 === 0) this.glint(nx, ny - 0.04 * (1 - f), 0.011, alpha * 0.78);
                px = nx;
                py = ny;
            }
        }
    }

    // A soft flight out of the grass at the close of the game. Dusk is eased
    // by the world and held at one, so this breath dies away completely.
    fireflies(dusk, side, origin, room) {
        const t = dusk * dusk;
        for (let i = 0; i < this.steps; i += 1) {
            const seed = i * 2.4 + side;
            const x = origin + side * room * (0.5 + 0.42 * Math.sin(seed + t * 0.47 * this.motion));
            const y = 0.98 - t * this.travel * (0.51 + 0.32 * Math.cos(seed * 3.9));
            const light = fade(t) * (0.62 + 0.36 * Math.sin(t * 7 + seed));
            this.glint(x, y, 0.019 * light, light);
        }
    }

    chain(side, origin, room, top, bottom, amount, alpha, twist) {
        const n = Math.min(10, amount);
        const width = Math.min(room * 0.3, 0.092);
        for (let j = 0; j < n; j += 1) {
            const t = (j + 0.5) / n;
            const angle = twist + t * TAU;
            const x = origin + side * width * (1 + 0.48 * Math.sin(angle));
            const y = bottom + t * (top - bottom);
            const r = width * (0.22 + 0.16 * Math.cos(angle) ** 2);
            this.flower(x, y, r, angle, this.palette[j % 7], alpha);
            this.petal(x, y, -0.5 * Math.PI + side * 0.74, r * 1.44, r * 0.25, LEAF, alpha);
        }
    }

    update(frame, worn, director, warming = false) {
        this.count = 0;
        if (!warming && this.warmFrames <= 0 && !frame.emitters?.length && !(frame.wash >= 0)
            && !(frame.streak > 1 && frame.crown > 0) && !(frame.settled && worn.dusk < 0.998)) {
            this.mesh.visible = false;
            return;
        }
        const { stage } = director;
        const { board, hud } = stage;
        const aspect = stage.tanH / stage.tanV;
        this.aspect.value = aspect;
        this.motion = worn.motion;
        this.travel = 0.55 + 0.45 * this.motion;
        this.light = 0.81 + flashScale() * 1.43;
        this.board.value.set(board.x0, board.y0, board.x1, board.y1);
        if (hud) this.hud.value.set(hud.x0, hud.y0, hud.x1, hud.y1);
        else this.hud.value.set(-1, -1, -1, -1);
        const emitters = frame.emitters ?? [];
        // Openings are the rarest cue. Reserve their brushwork first. A rapid
        // streak draws only the newest pair of stems, keeping older petals free.
        let latest = -1;
        let combo = null;
        let skip = null;
        let stems = 1;
        for (const e of emitters) {
            if (e.age < 0) continue;
            if (e.kind === 'blossom') {
                this.blossom(e, director);
                // Pass the light from the last clear to the opening fireworks.
                if (e.lines >= 0) stems = Math.min(stems, clamp((0.93 - e.age) * 2.5));
            }
            if (e.kind === 'skip' && (!skip || e.serial > skip.serial)) skip = e;
            if (e.kind === 'clear') latest = Math.max(latest, e.serial);
            if (e.kind === 'combo' && (!combo || e.serial > combo.serial)) combo = e;
        }
        if (skip) this.skip(skip, director);
        for (let side = -1; side <= 1; side += 2) {
            const start = side < 0 ? Math.min(board.x0, hud?.x0 ?? 1) : Math.max(board.x1, hud?.x1 ?? 0);
            const room = (side < 0 ? start : 1 - start) * aspect;
            if (room < 0.035) continue;
            const x = start * aspect;
            for (const e of emitters) {
                if (e.age < 0 || (e.side !== side && e.kind !== 'seeds')) continue;
                const y = board.y1 + (board.y0 - board.y1) * e.row;
                if (e.kind === 'clear' && e.serial >= latest - 1) this.spray(e, x, y, room, stems);
                if (e.kind === 'lock' || e.kind === 'spin' || e.kind === 'seeds') {
                    this.flourish(e, x, y, room, side);
                }
            }
            if (skip) this.links(skip, side, x, room);
            if (combo) {
                this.chain(
                    side,
                    x,
                    room,
                    board.y0,
                    board.y1,
                    combo.lines,
                    fade(combo.progress),
                    side * combo.progress * TAU * this.motion,
                );
            } else if (frame.streak > 1) this.crown(side, x, room, frame);
            if (frame.settled && worn.dusk < 0.998) this.fireflies(worn.dusk, side, x, room);
            if (frame.wash >= 0) {
                const t = frame.wash;
                const y = 0.95 - ease(t) * 0.82;
                this.chain(side, x + side * room * 0.26, room, y, y + 0.32, 7, fade(t), t * TAU * this.motion);
                this.glint(x + side * room * 0.45, y, 0.07, fade(t));
            }
        }
        // Keep a degenerate stroke for the initial pipeline warm-up. No idle draw.
        const warm = warming || this.warmFrames > 0;
        if (this.warmFrames > 0) this.warmFrames -= 1;
        this.mesh.visible = warm || this.count > 0;
        this.mesh.geometry.instanceCount = Math.max(1, this.count);
        if (warm && !this.count) this.data.fill(0, 0, STRIDE);
        uploadUsed(this.buffers, this.mesh.visible ? this.mesh.geometry.instanceCount * STRIDE : 0);
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.removeFromParent();
    }
}
