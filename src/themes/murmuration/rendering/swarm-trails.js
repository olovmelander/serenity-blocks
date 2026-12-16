/* eslint-disable import/no-unresolved */
/**
 * Long filaments shed by the flock. A curve is a cubic spine, a wash of light
 * beneath it and a few fine strands that bank around the spine. All the curves,
 * including those from play, share one instanced strip. Only the live control points and
 * colours cross the bus. No previous-frame image or per-mote history is needed.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, clamp, dot, emissive, exp, float, fract, max, mix, positionGeometry, sin, smoothstep,
    uniform, uv, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import {
    FIRE, heatWarmth, samplePalette, turnHue,
} from '../composition/swarm-palette.js';
import { FRONT } from '../composition/swarm-fronts.js';
import { flashScale } from '../../../utils/photosensitivity.js';

const TIERS = {
    Minimal: [32, 3], Low: [40, 4], Medium: [48, 6], High: [64, 8], Ultra: [72, 10], Extreme: [80, 12],
};
const STRIDE = 20;
const TAU = Math.PI * 2;
const saturate = (x) => Math.min(1, Math.max(0, x));
const GOLD = [1, 0.47, 0.065];
const PEARL = [1, 0.87, 0.54];
const ICE = [0.25, 0.87, 1];
const PINK = [1, 0.09, 0.42];

function makeMaterial() {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
    });
    material.forceSinglePass = true;
    const uClock = uniform(0);
    const uPixel = uniform(0.015);
    const vTint = varyingProperty('vec3', 'vTrailTint');
    const vFlight = varyingProperty('vec4', 'vTrailFlight');
    material.positionNode = Fn(() => {
        const ab = attribute('trailAB', 'vec4').toVar();
        const cd = attribute('trailCD', 'vec4').toVar();
        const start = attribute('trailStart', 'vec4').toVar();
        const end = attribute('trailEnd', 'vec4').toVar();
        const path = attribute('trailPath', 'vec4').toVar();
        const t = positionGeometry.x.add(0.5).toVar();
        const m = float(1).sub(t).toVar();
        // de Casteljau gives the position and tangent at the same time.
        const bc = mix(ab.zw, cd.xy, t).toVar();
        const left = mix(mix(ab.xy, ab.zw, t), bc, t).toVar();
        const right = mix(bc, mix(cd.xy, cd.zw, t), t).toVar();
        const tangent = right.sub(left).toVar();
        const normal = vec2(tangent.y.negate(), tangent.x).div(max(dot(tangent, tangent), float(1e-6)).sqrt());
        const bell = t.mul(m).mul(4).toVar();
        // The outer fibres fan out, trade places, then gather into a point.
        const wave = path.y.add(t.mul(path.w)).toVar();
        const bank = sin(wave).add(sin(wave.mul(1.73).add(uClock.mul(0.51))).mul(0.26)).toVar();
        const lane = bank.mul(path.x).mul(bell).toVar();
        const width = start.w.mul(bell.mul(0.84).add(0.16)).toVar();
        const footprint = max(width, uPixel.mul(1.15)).toVar();
        const offset = positionGeometry.y.mul(2).mul(footprint).add(lane);
        const sheen = sin(t.mul(14).sub(uClock.mul(1.88)).add(path.y)).mul(0.32).add(0.77);
        vTint.assign(mix(start.rgb, end.rgb, smoothstep(0.1, 0.92, t))
            .mul(width.div(footprint)).mul(sheen).mul(bell));
        vFlight.assign(vec4(path.z, end.w, path.y, start.w));
        return vec3(mix(left, right, t).add(normal.mul(offset)), path.x.mul(0.75).mul(bell));
    })();
    material.emissiveNode = Fn(() => {
        const p = clamp(uv(), 0, 1).toVar();
        const cross = p.y.mul(2).sub(1).toVar();
        const filament = exp(cross.mul(cross).mul(-5.3)).toVar();
        // A travelling tip and its afterglow. A zero flag lights the entire arc.
        const run = fract(uClock.mul(0.174).add(vFlight.z.mul(0.069))).mul(1.46);
        const gap = mix(run, vFlight.x, vFlight.y).sub(p.x).toVar();
        const pulse = exp(gap.mul(gap).mul(-780)).mul(2.4)
            .add(smoothstep(-0.02, 0.025, gap).mul(float(1).sub(smoothstep(0.04, 0.63, gap))));
        const light = mix(pulse.mul(0.76).add(0.96), pulse, vFlight.y);
        // Keep the pinpoint round on the broad wash. Its narrow companions
        // supply the streamer, so motion remains smooth on a small buffer.
        const head = gap.mul(41).toVar();
        const d2 = head.mul(head).add(cross.mul(cross)).toVar();
        const spark = exp(d2.mul(-150)).mul(8).add(exp(d2.mul(-17)).mul(0.89))
            .mul(smoothstep(0.12, 0.26, vFlight.w));
        const facets = sin(p.x.mul(181).sub(uClock.mul(6.7)).add(vFlight.z.mul(53)));
        const glitter = smoothstep(0.91, 1, facets).mul(0.28);
        return max(vTint, vec3(0)).mul(filament.mul(light).mul(glitter.add(1)).add(spark));
    })();
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = vec4(emissive, 0);
    material.userData.emitsBloom = true;
    return { material, uClock, uPixel };
}

export class SwarmTrails {
    constructor(quality = 'High') {
        const [steps, fibres] = TIERS[quality] || TIERS.High;
        this.fibres = fibres;
        this.capacity = 196 + 12 * fibres;
        const geometry = new THREE.PlaneGeometry(1, 1, steps, 1);
        this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(this.capacity * STRIDE), STRIDE);
        this.buffer.setUsage(THREE.DynamicDrawUsage);
        ['trailAB', 'trailCD', 'trailStart', 'trailEnd', 'trailPath'].forEach((name, i) => {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
        });
        const { material, uPixel, uClock } = makeMaterial();
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'Murmuration • filaments';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 4;
        this.mesh.count = 0;
        this.uPixel = uPixel;
        this.uClock = uClock;
        this.rgb = [0, 0, 0];
        this.cool = [0, 0, 0];
        this.warm = [0, 0, 0];
        this.points = new Float32Array(8);
    }

    // One curve in world units on the focal plane, tail first.
    path(ax, ay, bx, by, cx, cy, dx, dy) {
        const p = this.points;
        p[0] = ax; p[1] = ay; p[2] = bx; p[3] = by;
        p[4] = cx; p[5] = cy; p[6] = dx; p[7] = dy;
    }

    stroke(a, b, gain, width, lane, phase, turns, tip = null) {
        if (gain < 0.002 || this.mesh.count >= this.capacity) return;
        const data = this.buffer.array;
        const k = this.mesh.count * STRIDE;
        data.set(this.points, k);
        for (let i = 0; i < 3; i += 1) {
            data[k + 8 + i] = a[i] * gain;
            data[k + 12 + i] = b[i] * gain;
        }
        data[k + 11] = width;
        data[k + 15] = tip === null ? 0 : 1;
        data[k + 16] = lane;
        data[k + 17] = phase;
        data[k + 18] = tip ?? 0;
        data[k + 19] = turns;
        this.mesh.count += 1;
    }

    plume(a, b, gain, spread, phase, turns, tip = null, fibres = this.fibres) {
        this.stroke(a, b, gain * 0.14, 0.25 + spread * 0.47, spread * 0.12, phase, turns, tip);
        this.stroke(a, b, gain * 0.46, 0.097, spread * 0.12, phase, turns, tip);
        for (let i = 0; i < fibres; i += 1) {
            const f = (i + 0.5) / fibres;
            const strand = i === 0 ? 1.28 : (0.32 + 0.32 * Math.sin(i * 2.4) ** 2) * (1 - 0.58 * f);
            this.stroke(
                a,
                b,
                gain * strand,
                i === 0 ? 0.029 : 0.016,
                spread * (f * 1.1 - 0.35),
                phase + f * 2.5,
                turns + f * 0.86,
                tip,
            );
        }
    }

    // Long strokes swept out by the gyre. Each bank drifts at its own rate.
    current(show) {
        const {
            sim, mood, shapeColor, roosting,
        } = show;
        const { x: w, y: h } = sim.uExtent.value;
        const time = this.uClock.value;
        const phase = show.tintPhase + show.flockClock * 0.006;
        const heat = heatWarmth(show.heat);
        const fade = show.frame.aspect < 0.85 ? 0.55 : 0.83 + show.gold * 0.16;
        const gain = (1 - shapeColor * fade) * (1 - roosting) * (1 + show.surgeState.level * 0.34);
        const roll = Math.sin(time * 0.153) * 0.21;
        const pitch = Math.sin(time * 0.099 + 0.72) * 0.18;
        for (let i = 0; i < 7; i += 1) {
            const a = i * 2.4 + time * (0.069 + 0.017 * (i % 3));
            const sweep = 2.25 + 0.72 * Math.sin(1.57 * i + time * 0.16);
            const b = a + sweep;
            const ax = Math.cos(a); const ay = Math.sin(a);
            const bx = Math.cos(b); const by = Math.sin(b);
            const radius = 0.68 + 0.22 * Math.sin(i * 1.73 + time * 0.11);
            const exit = 0.69 + 0.34 * Math.cos(i * 2.13 + time * 0.153);
            const arc = (4 / 3) * Math.tan(sweep * 0.25);
            const twist = 0.28 * Math.sin(i * 3.1 + time * 0.2);
            const x0 = ax * radius; const y0 = ay * radius;
            const x3 = bx * exit; const y3 = by * exit;
            const x1 = x0 - ay * arc * (radius + twist); const y1 = y0 + ax * arc * (radius + twist);
            const x2 = x3 + by * arc * (exit - twist); const y2 = y3 - bx * arc * (exit - twist);
            this.path(x0, y0, x1, y1, x2, y2, x3, y3);
            // Flatten the same axis the simulation parts. Allow a few tips to
            // reach beyond the turning mass into the surrounding night.
            const k = 1 + mood.lean * (0.65 * Math.cos(time * 0.031 + 0.6 - a) - 0.55);
            for (let j = 0; j < 8; j += 2) {
                const x = this.points[j]; const y = this.points[j + 1];
                this.points[j] = w * (x + y * pitch) * k;
                this.points[j + 1] = h * ((1 - mood.wings) * y + x * roll) * k;
            }
            const tint = phase + 0.4 * x0 + 0.15 * y0;
            const start = samplePalette(tint, this.cool);
            const end = samplePalette(tint + 0.19, this.warm);
            turnHue(start, FIRE.ember, heat, start);
            turnHue(end, FIRE.gold, heat, end);
            const light = 1.18 + 0.73 * Math.cos(time * 0.44 + i * 2.1);
            this.plume(
                start,
                end,
                gain * light,
                0.9 + 0.53 * Math.cos(i * 1.5),
                i * 2.37 - time * 0.41,
                5 + i * 0.36,
            );
        }
    }

    // The projected rows are shared with the mote fronts. Staggered lines
    // separate a fan into one stroke per row even where the star field is bare.
    beams(f, age, w, h, light) {
        const back = f.kind === FRONT.answer;
        const tip = (age * f.speed * 1.27) / f.reach;
        const { y } = f;
        const rise = f.dy * f.reach;
        const x = f.dx * f.reach;
        const cascade = f.trail === 'cascade';
        const turn = cascade ? -1.72 : 1;
        const color = this.rgb;
        color[0] = f.r; color[1] = f.g; color[2] = f.b;
        for (let side = -1; side <= 1; side += 2) {
            const from = f.x;
            const to = from + side * x;
            const bend = Math.min(1.35, h * 0.23) * turn;
            const end = y + rise;
            if (w < h * 0.85) {
                // Reach the strip of night at the edge of a phone's card.
                this.path(
                    side * w * 0.38,
                    y,
                    side * w * 0.94,
                    y + 0.4,
                    side * w * (0.66 + 0.27 * f.dy),
                    1.6,
                    side * w * 0.97,
                    h,
                );
            } else {
                this.path(
                    from,
                    y,
                    from + side * x * 0.31,
                    y + rise * 0.27 + bend,
                    from + side * x * 0.63,
                    end - rise * 0.32 - bend,
                    to,
                    end,
                );
            }
            if (back) {
                const p = this.points;
                this.path(p[6], p[7], p[4], p[5], p[2], p[3], p[0], p[1]);
            }
            if (cascade) {
                this.plume(ICE, PINK, light * 0.93, 1.26, side * f.dy - age, 8, tip - 0.17, 3);
            }
            this.plume(
                back ? GOLD : color,
                back ? PEARL : ICE,
                light * 1.8,
                0.32,
                side * f.dy + age,
                4.2,
                tip,
                3,
            );
        }
    }

    // A small curled quill of the piece's colour. A hard drop splits it
    // in two and throws both tips high, like water parting at a bow.
    landing(f, age, w, h, light, board) {
        const hard = f.kind === FRONT.chevron;
        const near = f.x < 0 ? -1 : 1;
        const color = this.rgb;
        color[0] = f.r; color[1] = f.g; color[2] = f.b;
        const tip = age * 1.65 + 0.12;
        for (let j = 0; j < (hard ? 2 : 1); j += 1) {
            const side = j ? -near : near;
            const { y } = f;
            const edge = Math.max(side * f.x, Math.min(board || 2.1, w * 0.8));
            const dx = Math.max(0.7, w * 0.98 - edge) * (hard ? 1 : 0.58);
            const x = edge * side;
            const high = hard ? Math.min(h * 0.93, y + h * 1.32) : y + h * 0.46;
            this.path(
                x,
                y,
                x + side * dx * 0.38,
                y - 0.18,
                x + side * dx * 1.16,
                y + (high - y) * 0.36,
                x + side * dx * 0.84,
                high,
            );
            this.plume(
                color,
                hard ? ICE : PEARL,
                light * (hard ? 1.85 : 1.95),
                hard ? 0.62 : 0.31,
                side + age * 2,
                4.5,
                tip,
                4,
            );
        }
    }

    whirl(f, age, w, h, light) {
        const arms = Math.abs(f.shape);
        const turn = Math.sign(f.shape);
        const tip = age * (arms === 2 ? 1.27 : 0.93);
        for (let i = 0; i < arms; i += 1) {
            const a = (i * TAU) / arms + turn * age * 1.62;
            const c = Math.cos(a); const s = Math.sin(a);
            const span = arms === 2 ? 0.75 : 0.98;
            this.path(
                w * 0.06 * c,
                h * 0.06 * s,
                w * (0.16 * c + 0.75 * s * turn),
                h * (0.16 * s - 0.75 * c * turn),
                w * (1.1 * c + 0.6 * s * turn),
                h * (1.1 * s - 0.6 * c * turn),
                w * span * (0.48 * c - 0.88 * s * turn),
                h * span * (0.48 * s + 0.88 * c * turn),
            );
            this.plume(i === 1 ? ICE : PINK, i === 1 ? PINK : ICE, light * 1.64, 0.54, a, 6, tip, 5);
        }
    }

    // Sunrise unfurls from the bottom. The flock settles in much longer,
    // flatter folds in the opposite direction at the end of the run.
    horizon(f, age, w, h, light) {
        const up = f.trail === 'lift';
        const k = age / f.life;
        const y = h * (up ? 2.4 * k - 0.92 : 0.86 - 2 * k);
        for (let side = -1; side <= 1; side += 2) {
            const x = side * w;
            this.path(0, y, 0.52 * x, y - 0.47 * h, 0.69 * x, y + 0.52 * h, x * 1.18, y + 0.14 * h);
            this.plume(up ? PINK : ICE, up ? ICE : PINK, light * 1.56, 1.02, side + k * 5, 6.7);
        }
    }

    // Trace the edges of each petal as the motes settle. The two sides
    // meet at each point, leaving the space between branches dark.
    corona(show, light) {
        const { sim, shape } = show;
        const twin = sim.uShapeTwin.value;
        const bloom = saturate((show.time - shape.since - 0.56) / 1.24);
        if (!bloom) return;
        const y = sim.uShapeLift.value;
        // The simulation floors its span for safe normalisation. A portrait
        // crown can be smaller still, tucked between the queue and the bezel.
        const span = y ? Math.min(sim.uShapeSpan.value, (show.frame.halfHeight - Math.abs(y)) * 0.69)
            : sim.uShapeSpan.value;
        const r = span * shape.scale * (0.53 + 0.47 * (1 - (1 - bloom) ** 3));
        const time = this.uClock.value;
        const lotus = shape.name === 'lotus';
        const rays = lotus ? 8 : 6;
        for (let side = 1; side >= (twin.x ? -1 : 1); side -= 2) {
            const x = side * twin.y;
            const rx = side * r * sim.uShapeRot.value.x;
            const ry = r * (lotus ? 0.86 : 1);
            for (let i = 0; i < rays; i += 1) {
                const a = (TAU * (i + (lotus ? 0.5 : 0))) / rays;
                const c = Math.cos(a); const s = Math.sin(a);
                const reach = 1.05 + Math.sin(time + i * 2.13) * 0.045;
                for (let k = -1; k <= 1; k += 2) {
                    const open = k * (0.27 + 0.045 * Math.sin(time * 1.6 + a));
                    this.path(
                        x + rx * c * 0.018,
                        y + ry * s * 0.018,
                        x + rx * (0.48 * c - open * s),
                        y + ry * (0.48 * s + open * c),
                        x + rx * (0.82 * c - open * s),
                        y + ry * (0.82 * s + open * c),
                        x + rx * c * reach,
                        y + ry * s * reach,
                    );
                    this.plume(
                        k === 1 ? GOLD : PINK,
                        PEARL,
                        light * bloom * 0.72,
                        0.09,
                        a + k + time * 0.37,
                        5.2,
                        null,
                        2,
                    );
                }
            }
        }
    }

    // On a phone the queue leaves little room for a figure. Its light
    // cascades down both sides of the well in two interlacing streams.
    streamers(show, light) {
        const { halfWidth: w, halfHeight: h } = show.frame;
        const crown = show.shape.priority === 3;
        const time = this.uClock.value;
        const fold = Math.sin(time * 1.3) * 0.145;
        const edge = Math.min(0.96, 0.47 + (show.sim.uBoardHalfExtents.value.x * 0.5) / w);
        for (let side = -1; side <= 1; side += 2) {
            const x = side * w;
            for (let i = -1; i <= 1; i += 2) {
                this.path(
                    x * (edge - 0.09),
                    -h,
                    x * (edge + i * fold),
                    -h * 0.38,
                    x * (edge - i * fold + 0.13),
                    h * 0.69,
                    x * (edge - 0.27),
                    h * 1.12,
                );
                this.plume(
                    crown ? GOLD : ICE,
                    i > 0 ? PEARL : PINK,
                    light * (crown ? 1.22 : 0.86),
                    0.31,
                    i * 1.56 - time * 0.68,
                    9.5,
                    null,
                    3,
                );
            }
            if (crown) {
                this.path(x * edge, h * 0.12, x, h * 0.89, x * 0.86, h * 0.95, 0, h * 0.91);
                this.plume(PINK, GOLD, light * 0.95, 0.2, side - time, 6, null, 3);
            }
        }
    }

    // A meditation touch opens exactly at the pointer in the unoccupied sky.
    touch(f, age, light) {
        for (let i = 0; i < 5; i += 1) {
            const a = (TAU * i) / 5 + age * 0.62;
            const x = Math.cos(a); const y = Math.sin(a);
            this.path(
                f.x,
                f.y,
                f.x + x - y,
                f.y + y + x,
                f.x + x * 3.8,
                f.y + y * 3.8,
                f.x + x * 3 + y * 3,
                f.y + y * 3 - x * 3,
            );
            this.plume(PINK, ICE, light, 0.52, a, 5, age * 1.34, 3);
        }
    }

    events(show) {
        const { halfWidth: w, halfHeight: h } = show.frame;
        const { fronts } = show.fronts;
        const scale = flashScale() * (show.reducedMotion ? 0.36 : 1);
        for (let i = 0; i < fronts.length; i += 1) {
            const f = fronts[i];
            const age = show.time - f.at;
            if (!f.live || age <= 0 || f.now < 0.002) continue;
            const light = Math.min(1.65, f.now) * scale;
            if (f.trail === 'touch') this.touch(f, age, light);
            else if (f.kind === FRONT.beam || f.kind === FRONT.answer) this.beams(f, age, w, h, light);
            else if (f.kind === FRONT.chevron || f.trail === 'lock') {
                this.landing(f, age, w, h, light, show.sim.uBoardHalfExtents.value.x);
            } else if (f.kind === FRONT.pinwheel) this.whirl(f, age, w, h, light);
            else if (f.trail === 'lift' || f.trail === 'roost') this.horizon(f, age, w, h, light);
            else if (f.trail === 'crown') {
                // An outward rush in the interval before the flower resolves.
                for (let k = 0; k < 12; k += 1) {
                    const a = (TAU * k) / 12;
                    const x = Math.cos(a) * w; const y = Math.sin(a) * h;
                    this.path(
                        0,
                        0,
                        x * 0.45 - y * 0.41,
                        y * 0.45 + x * 0.14,
                        x * 0.8 - y * 0.3,
                        y * 0.8 + x * 0.17,
                        x * 1.25,
                        y * 1.25,
                    );
                    this.plume(GOLD, PEARL, light * 0.94, 0.47, k, 5, age * 1.08, 3);
                }
            }
        }
        if (show.shape.priority === 3 && show.gold > 0) this.corona(show, show.gold * show.shapeColor * 0.95 * scale);
        if (w < h && show.sim.uBoardHalfExtents.value.x > w * 0.53
            && show.shape.name !== 'roost' && show.shapeColor > 0.01) {
            this.streamers(show, show.shapeColor * scale);
        }
        const fuse = show.fuseProgress;
        if (fuse >= 0 && fuse < 1) {
            const energy = 0.8 + saturate(show.comboCount / 9);
            for (let side = -1; side <= 1; side += 2) {
                const x = w * side;
                this.path(0, -h * 0.62, 1.1 * x, -h, 1.16 * x, 0.81 * h, 0, 0.6 * h);
                this.plume(PINK, PEARL, scale * energy, 0.72, side + fuse * 3, 5.3, fuse * 1.58, 4);
            }
        }
        const wipe = show.wipeProgress;
        if (wipe >= 0 && wipe < 1) {
            const tint = samplePalette(show.palettePhase + show.flockClock * 0.006, this.rgb);
            const axis = (wipe * 2 - 1) * ((w < 0.85 * h ? h : w) + 2.6);
            const crest = Math.sin(wipe * Math.PI) * scale;
            if (w < 0.85 * h) this.path(-w, axis, -w * 0.2, axis + 1.8, 0.2 * w, axis - 1.8, w, axis);
            else this.path(axis, -1.2 * h, axis + 1.9, -0.5 * h, axis - 1.9, h * 0.5, axis, h * 1.2);
            this.plume(tint, ICE, crest * 2.4, 1.35, wipe * 3, 6.7);
        }
    }

    update(show, pixelHeight) {
        this.mesh.count = 0;
        const { halfHeight } = show.frame;
        this.uPixel.value = (2 * halfHeight) / Math.max(1, pixelHeight);
        this.uClock.value = show.flightClock;
        this.mesh.position.copy(show.focal);
        this.current(show);
        this.events(show);
        this.mesh.visible = this.mesh.count > 0;
        if (!this.mesh.visible) return;
        this.buffer.clearUpdateRanges();
        this.buffer.addUpdateRange(0, this.mesh.count * STRIDE);
        this.buffer.needsUpdate = true;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
