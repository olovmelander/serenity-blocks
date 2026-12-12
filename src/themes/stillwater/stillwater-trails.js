/**
 * Moving threads of light on the tarn. One reusable strip buffer for all the tails,
 * drawn again by the water's camera. Points follow the live positions of the two
 * figures, including on the way across. The width is in metres, so the tips of the
 * ribbons narrow with distance and the reflected light stays attached to its source.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, exp, float, fract, fwidth, max, mix, sin, smoothstep, uv, vec4,
} from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import {
    EYE, MOON, PULSE_SPEED, TAU, clamp01, lerp, smooth, swPart,
} from './stillwater-tsl.js';

const MAX_TRAILS = 32;
const COLD = [0.19, 0.91, 1.0];
const GOLD = [1, 0.49, 0.085];
const ROSE = [1, 0.48, 0.37];
const GREEN = [0.21, 1.0, 0.58];
const SILVER = [0.87, 0.91, 1.0];

function trailMaterial(u) {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = 'StillwaterTrails';
    m.transparent = true;
    m.blending = THREE.AdditiveBlending;
    m.premultipliedAlpha = true;
    m.side = THREE.DoubleSide;
    m.forceSinglePass = true;
    m.depthWrite = false;
    m.fog = false;
    m.toneMapped = false;
    m.colorNode = vec4(0, 0, 0, 1);
    m.outputNode = Fn(() => {
        const c = attribute('aLight', 'vec4');
        const across = abs(uv().y).toVar();
        const width = max(fwidth(across), 0.11);
        const silk = float(1).sub(smoothstep(0.0, width.mul(1.35), across)).div(width.add(0.14));
        const glow = exp(across.mul(across).mul(-7.3));
        // Pearls drift towards the tip. Their contact with the moving water glitters.
        const phase = uv().x.sub(u.drift.mul(1.15));
        const scatter = phase.add(sin(phase.mul(1.85)).mul(0.33));
        const bead = abs(fract(scatter).sub(0.5));
        const shine = sin(uv().x.mul(3.55).add(u.drift.mul(1.72))).mul(0.39).add(0.61);
        const spark = float(1).sub(smoothstep(0.0, 0.125, bead)).mul(shine);
        const shade = mix(c.rgb, c.rgb.mul(0.48).add(0.52), spark.mul(0.7));
        const light = silk.mul(0.25).add(glow.mul(spark.mul(2.25).add(0.18)));
        return vec4(shade.mul(light).mul(c.a).mul(u.breath), 0);
    })();
    return m;
}

export function createTrails(u, lite) {
    const steps = lite ? 24 : 52;
    const capacity = (steps + 1) * 2 * MAX_TRAILS;
    const data = new THREE.InterleavedBuffer(new Float32Array(capacity * 9), 9);
    data.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    const pos = new THREE.InterleavedBufferAttribute(data, 3, 0);
    const tex = new THREE.InterleavedBufferAttribute(data, 2, 3);
    const light = new THREE.InterleavedBufferAttribute(data, 4, 5);
    geometry.setAttribute('position', pos);
    geometry.setAttribute('uv', tex);
    geometry.setAttribute('aLight', light);
    const indices = [];
    for (let i = 0; i < capacity; i += 2) {
        if ((i / 2) % (steps + 1) < steps) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
    geometry.setIndex(indices);
    geometry.setDrawRange(0, 0);
    const part = swPart('StillwaterTrails', geometry, trailMaterial(u), 74);
    const points = new Float32Array((steps + 1) * 3);
    const waterline = [0, 0, 0];
    let count = 0;
    let intensity = 1;

    // Face the ribbon across its projected tangent, including the portions running
    // towards the eye. Keep the two edges above the plane of the lake.
    function stroke(path, a, b, power, width, head = 1, tail = 0, beads = 10) {
        if (count === MAX_TRAILS || power < 0.003 || head <= tail) return;
        const first = count * (steps + 1) * 2;
        count += 1;
        for (let i = 0; i <= steps; i++) path(lerp(tail, head, i / steps), points, i * 3);
        for (let i = 0; i <= steps; i++) {
            const j = i * 3;
            const prev = Math.max(0, j - 3);
            const next = Math.min(steps * 3, j + 3);
            const x = points[j];
            const y = points[j + 1];
            const z = points[j + 2];
            const dz = (points[next + 2] - points[prev + 2]) / Math.max(0.25, EYE.z - z);
            const dx = points[next] - points[prev] + x * dz;
            const dy = points[next + 1] - points[prev + 1] + (y - EYE.y) * dz;
            const f = i / steps;
            const t = lerp(tail, head, f);
            const glow = smooth(0, 0.24, f) * (1 - smooth(0.92, 1, f));
            // Limit the apparent width as a thread comes close to the camera.
            const size = width * Math.min(1, (EYE.z - z) / 8);
            const w = (size * (0.25 + 0.75 * glow)) / Math.max(0.0001, Math.hypot(dx, dy));
            const k = smooth(0.19, 0.81, t);
            const r = lerp(a[0], b[0], k);
            const g = lerp(a[1], b[1], k);
            const blue = lerp(a[2], b[2], k);
            for (let side = 0; side < 2; side++) {
                const v = first + i * 2 + side;
                const sign = side * 2 - 1;
                pos.setXYZ(v, x - sign * dy * w, Math.max(0.008, y + sign * dx * w), z);
                tex.setXY(v, t * beads, sign);
                light.setXYZW(v, r, g, blue, power * glow * intensity);
            }
        }
    }

    // The light bows toward the viewer when the card stands between them. Once she
    // comes near, the span shortens and it curls up between her hands and his flame.
    function exchange(world) {
        const a = u.spiritAt.value;
        const b = u.lanternAt.value;
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const wide = smooth(2.7, 9.5, span / world.squeeze);
        const { drift } = world;
        // Pass below a single board, curving in depth. Interpolate the bearings
        // from the eye as well, or the near end swings out of frame on the right.
        const cards = world.layout?.cards;
        const card = world.layoutLive && cards?.length === 1 ? cards[0] : null;
        const at = card && wide > 0 && world.screenToWater(0.5, Math.min(0.958, card.y1 + 0.066), waterline);
        const depth = lerp((a.z + b.z) * 0.5 + 0.6, -3.4, wide);
        const near = at ? (EYE.z - at[2]) * 0.89 : 0;
        const blend = Math.min(1, world.flare + world.story.path + world.conversation);
        const gain = Math.min(0.78, blend * 0.56 + world.story.gaze * 0.16);
        const { time } = world;
        for (let i = 0; i < (world.reducedMotion ? 1 : 2); i++) {
            const source = i === 0 ? a : b;
            const target = i === 0 ? b : a;
            const pulse = i === 0 ? world.pulses.spirit : world.pulses.troll;
            const age = (time - pulse.time) / Math.max(0.95, span / PULSE_SPEED);
            const hot = age >= 0 && age < 1.45 ? pulse.strength * (1 - smooth(1, 1.45, age)) : 0;
            if (gain < 0.003 && hot < 0.003) continue;
            const path = (t, p, j) => {
                const rise = Math.sin(t * Math.PI);
                const bend = rise * rise;
                const phase = TAU * t * 1.65 + drift * 0.83 + i * 1.9;
                const base = lerp(source.y, target.y, t);
                const wave = Math.sin(phase) * rise;
                const sway = Math.cos(phase) * rise;
                const low = lerp(base * 0.54, 0.34, wide);
                const z = lerp(source.z, target.z, t);
                p[j] = lerp(source.x, target.x, t) + 0.23 * sway * world.squeeze;
                p[j + 1] = Math.max(0.06, lerp(base, low, rise) + wave * lerp(0.19, 0.28, wide));
                p[j + 2] = lerp(z, depth, bend) + sway * 0.41;
                if (at) {
                    const down = 1 - (1 - bend) ** 4;
                    const toward = 1 / lerp(1 / (EYE.z - z), 1 / near, down);
                    const bearing = lerp(source.x / (EYE.z - source.z), target.x / (EYE.z - target.z), t);
                    // Ease back into the short curl as they come together.
                    p[j] = lerp(p[j], bearing * toward + 0.09 * sway * world.squeeze, wide);
                    p[j + 1] = lerp(p[j + 1], lerp(base, 0.17, down) + wave * 0.065, wide);
                    p[j + 2] = lerp(p[j + 2], EYE.z - toward, wide);
                }
            };
            const col = i === 0 ? COLD : GOLD;
            const mixCol = i === 0 ? GOLD : COLD;
            stroke(path, col, mixCol, gain, 0.072, 1, 0, 19 + 3 * i);
            if (hot > 0 && !world.reducedMotion) {
                stroke(path, col, SILVER, hot * 1.48, 0.096, clamp01(age), clamp01(age - 0.4), 11);
            }
        }
    }

    // A fan of drops, the petals of a lily opening, or three shafts curling up
    // into the trees. The stroke table already owns the timing and accumulation.
    function smallEvents(world) {
        const s = world.squeeze;
        for (const drop of world.splashes) {
            const age = (world.time - drop.time) / 0.83;
            if (age <= 0 || age > 1) continue;
            for (let i = 0; i < 5; i++) {
                const angle = i * 2.4 + drop.time;
                const r = 0.52 + i * 0.17;
                stroke((t, p, j) => {
                    p[j] = drop.x + r * Math.cos(angle) * t;
                    p[j + 1] = 0.02 + (2.5 - i * 0.33) * t * (1 - t);
                    p[j + 2] = drop.z + r * Math.sin(angle) * t;
                }, drop.rgb, SILVER, 0.63 * (1 - age), 0.043, age, Math.max(0, age - 0.54), 3);
            }
        }
        for (const wave of world.strokes) {
            const n = wave.lines;
            const cascade = Math.max(0, wave.fronts - n);
            const offset = Math.sin(wave.time * 2.24) * 0.57;
            const t0 = world.time - wave.time;
            if (!n || n === 4 || t0 <= 0 || t0 > 3.2 || wave.twist) continue;
            for (let side = -1; side <= 1; side += 2) {
                for (let i = 0; i < n; i++) {
                    const age = (t0 - i * 0.09) / (1.35 + n * 0.42);
                    const power = smooth(0, 0.17, age) * (1 - smooth(0.47, 1, age));
                    if (power < 0.01) continue;
                    const path = (t, p, j) => {
                        const bend = Math.sin(t * Math.PI);
                        if (n === 1) {
                            p[j] = side * s * (1.23 + t * 3.8);
                            p[j + 1] = 0.035 + 0.22 * bend;
                            p[j + 2] = -1.35 - t * 5 + bend * 1.6;
                        } else if (n === 2) {
                            p[j] = side * s * (2.85 + (i - 0.5) * 1.8 * bend + t * 0.6);
                            p[j + 1] = 0.025 + 1.08 * bend * (0.7 + 0.5 * t);
                            p[j + 2] = -2.2 - t * 1.2;
                        } else {
                            p[j] = side * s * (3.4 + i * 1.1 + (i - 1) * t * 1.8 + bend * 0.75);
                            p[j + 1] = 0.03 + t * (4.8 + 1.6 * Math.sin(i * 2.1));
                            p[j + 2] = -5.3 - i * 1.8 + bend * 0.7;
                        }
                        p[j] += s * offset * side;
                        p[j + 1] += cascade * 0.45 * bend;
                        p[j + 2] -= cascade * 0.38 + offset;
                    };
                    const a = n === 2 ? ROSE : wave.rgb;
                    const b = n === 3 || cascade > 0 ? GOLD : SILVER;
                    stroke(
                        path,
                        a,
                        b,
                        Math.min(1, wave.strength * 0.74) * power,
                        n === 3 ? 0.132 : 0.084,
                        smooth(0, 0.59, age),
                        smooth(0.44, 1, age),
                        8,
                    );
                }
            }
        }
    }

    function greatClear(world) {
        const { time, pale, strength } = world.pillarsAt;
        const age = world.time - time;
        if (age < 0 || age > 5.5) return;
        const full = lite ? 4 : 7;
        const n = world.reducedMotion ? 2 : full;
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < n; i++) {
                const a = age - i * 0.08;
                const life = smooth(0, 0.42, a) * (1 - smooth(1.2, 4.8, a));
                if (!life) continue;
                const k = i / (n - 1);
                const path = (t, p, j) => {
                    const arc = Math.sin(t * Math.PI);
                    const phase = t * TAU + k * 3.4 + world.drift * 0.42;
                    const x = 4.1 + 1.3 * k;
                    const sway = Math.sin(phase) * arc;
                    const fountain = x + (k - 0.5) * 7.5 * t + 0.8 * sway;
                    const arch = x * Math.cos(Math.PI * t) + sway;
                    p[j] = side * world.squeeze * lerp(fountain, arch, pale);
                    p[j + 1] = 0.05 + arc * (lerp(2.9, 4.7, pale) + k * 1.8 + 0.42 * Math.cos(phase));
                    p[j + 2] = -6.5 - k * 4.4 - t * 2 + arc * Math.sin(phase);
                };
                const shore = side > 0 ? GREEN : COLD;
                stroke(
                    path,
                    pale ? shore : GOLD,
                    pale ? SILVER : ROSE,
                    life * strength * 0.64,
                    0.078 + k * 0.03,
                    smooth(0.03, 1.28, a),
                    smooth(1.35, 4.85, a),
                    13 + i * 0.9,
                );
            }
        }
    }

    // The hour turns in a sweep around the moon. Work in its tangent plane
    // so the arcs track its disc even when the camera breathes or the stage narrows.
    function moonrise(world) {
        const age = world.time - world.turn.time;
        if (age <= 0 || age > 4 || world.reducedMotion) return;
        const m = u.moonDir.value;
        const h = Math.hypot(m.x, m.z);
        const x = -m.z / h;
        const z = m.x / h;
        for (let i = 0; i < 3; i++) {
            const a = age - i * 0.18;
            const life = smooth(0, 0.65, a) * (1 - smooth(1.6, 3.6, a));
            if (!life) continue;
            const path = (t, p, j) => {
                const angle = TAU * t + i * 2.1 + world.turn.to;
                const r = 22 * MOON.radius * u.moonSize.value * (1.25 + 0.33 * i + a * 0.32);
                const along = Math.cos(angle) * r;
                const up = Math.sin(angle) * r;
                p[j] = EYE.x + 22 * m.x + along * x - up * z * m.y;
                p[j + 1] = EYE.y + 22 * m.y + up * h;
                p[j + 2] = EYE.z + 22 * m.z + along * z + up * x * m.y;
            };
            stroke(path, i === 1 ? COLD : SILVER, GOLD, life * 0.86, 0.13, smooth(0, 2.16, a), smooth(0.9, 3.4, a), 14);
        }
    }

    // On the last placement two little flocks of light return to the forest.
    // They dwindle as the whole lake darkens and survive the session reset.
    function farewell(world) {
        const age = world.time - world.duskAt;
        if (age <= 0 || age > 5.5 || world.reducedMotion) return;
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < (lite ? 3 : 5); i++) {
                const a = (age - 0.18 * i) / 4.65;
                const life = smooth(0, 0.1, a) * (1 - smooth(0.42, 0.96, a));
                if (!life) continue;
                const path = (t, p, j) => {
                    const sway = Math.sin(t * TAU + 0.6 * i);
                    p[j] = side * world.squeeze * (3.4 + i * 0.46 - 0.6 * t + sway * t * 1.7);
                    p[j + 1] = 0.035 + t * (4 + 0.8 * Math.sin(i * 2.1));
                    p[j + 2] = -3.4 - i * 2.1 - t * 4.5;
                };
                stroke(path, side < 0 ? COLD : GOLD, SILVER, life * 0.75, 0.08, a, Math.max(0, a - 0.21), 17);
            }
        }
    }

    part.update = (world) => {
        count = 0;
        intensity = flashScale() * (world.reducedMotion ? 0.43 : 1);
        exchange(world);
        greatClear(world);
        moonrise(world);
        farewell(world);
        smallEvents(world);
        geometry.setDrawRange(0, count * steps * 6);
        if (count) {
            data.clearUpdateRanges();
            data.addUpdateRange(0, count * (steps + 1) * 18);
            data.needsUpdate = true;
        }
        return count;
    };
    return part;
}
