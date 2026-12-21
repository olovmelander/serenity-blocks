/**
 * Curved reflections cast into the air in front of the stones. Each strip follows
 * a polar arc about the projected heart. A change of radius turns it into a spiral,
 * a bow splits it into a petal. All events share one bounded, instanced draw.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp,
    float, fract, max, mix, positionGeometry, sin, smoothstep, step, varying, vec2, vec4,
} from 'three/tsl';
import {
    CROWN_COLORS, TAU, gdBell, gdFxMaterial, gdPart,
} from './geode-tsl.js';

const STEPS = 40;
const STRIDE = 12;
const GOLD = [1, 0.53, 0.15];
const ICE = [0.35, 0.86, 1];
const ROSE = [1, 0.16, 0.52];

const TWIST = [ROSE, ICE, GOLD];

export function createTrails(u, detailed) {
    const capacity = detailed ? 112 : 64;
    const geometry = new THREE.InstancedBufferGeometry();
    const points = [];
    const indices = [];
    for (let i = 0; i <= STEPS; i++) {
        const a = i * 2;
        points.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
        if (i < STEPS) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    const data = new Float32Array(STRIDE * capacity);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
    buffer.setUsage(THREE.DynamicDrawUsage);
    const bind = (name, offset) => {
        geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, offset));
        return attribute(name, 'vec4');
    };
    const arc = bind('aArc', 0); // initial angle, sweep, radius, radial travel
    const cue = bind('aCue', 4); // birth, inverse lifetime, half width, angular bow
    const ink = bind('aInk', 8); // scene-linear RGB and gain
    const material = gdFxMaterial('GeodeTrails', { depthTest: false });
    const k = positionGeometry.x;
    const cross = positionGeometry.y;
    const raw = u.time.sub(cue.x).mul(cue.y);
    const age = clamp(raw, 0.0, 1.0);
    const live = step(0.0, raw).mul(step(raw, 1.0));
    const env = smoothstep(0.0, 0.12, age).mul(float(1).sub(smoothstep(0.52, 1, age))).mul(live);
    const angle = arc.x.add(arc.y.mul(k)).add(sin(k.mul(Math.PI)).mul(cue.w));
    const radius = arc.z.add(arc.w.mul(k));
    const radial = vec2(cos(angle), sin(angle));
    const azimuth = vec2(radial.y.negate(), radial.x);
    const da = arc.y.add(cos(k.mul(Math.PI)).mul(Math.PI).mul(cue.w));
    const tangent = radial.mul(arc.w).add(azimuth.mul(radius.mul(da)));
    const normal = vec2(tangent.y.negate(), tangent.x).div(max(dot(tangent, tangent), 1e-6).sqrt());
    const centre = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(u.heartPos, 1));
    const halfWidth = max(cue.z, float(2.4).div(u.viewport.y)).mul(live);
    const offset = radial.mul(radius).add(normal.mul(cross.mul(halfWidth)));
    const scale = vec2(u.viewport.y.div(u.viewport.x), 1).mul(2);
    material.vertexNode = vec4(centre.xy.div(max(centre.w, 0.1)).add(offset.mul(scale)), 0.5, 1);
    const st = varying(vec4(k, cross, age, arc.x), 'gdTrailCoord');
    const light = varying(ink.rgb.mul(ink.w).mul(env).mul(u.flashScale).mul(u.breath), 'gdTrailLight');
    material.colorNode = Fn(() => {
        const s = st.x;
        const x = abs(st.y);
        // The glint races ahead. A thin second reflection and chips of light
        // linger in the coloured wake as it peels away from the mineral.
        const head = st.z.mul(1.48).sub(s).toVar();
        const tail = smoothstep(-0.02, 0.03, head).mul(float(1).sub(smoothstep(0.07, 0.78, head)))
            .mul(smoothstep(0.0, 0.15, s)).mul(float(1).sub(smoothstep(0.92, 1.0, s)));
        const line = exp(x.mul(x).mul(-95.0));
        const halo = exp(x.mul(x).mul(-4.6));
        const chip = gdBell(fract(s.mul(13).add(st.w)).sub(0.5).mul(6.0));
        const edge = gdBell(st.y.sub(0.43).mul(6)).mul(chip.mul(1.2).add(0.14));
        const spark = gdBell(abs(head).mul(18).add(x.mul(1.5))).mul(5.5);
        const hue = mix(light, light.gbr, smoothstep(0.15, 0.85, x).mul(0.4));
        const glow = hue.mul(line.mul(1.8).add(halo.mul(0.34)).add(edge)).mul(tail);
        return vec4(glow.add(light.add(light.gbr.mul(0.6)).mul(spark)), 0);
    })();
    const part = gdPart('GeodeTrails', geometry, material, 28);
    // Keep an empty strip through warm-up. Upload only on a cue or reset.
    let cursor = 0;
    let end = -Infinity;
    part.reset = () => {
        data.fill(0);
        cursor = 0;
        end = -Infinity;
        geometry.instanceCount = 1;
        buffer.needsUpdate = true;
    };
    part.reset();
    part.tick = (time) => {
        if (time > end && cursor) part.reset();
    };

    // Radii and widths are fractions of the frame height. The strip mesh
    // remains in the scene pass, under the same board mask as every other light.
    const trace = (at, life, rgb, gain, width, [angle0, sweep, r, travel, bow = 0]) => {
        const i = cursor % capacity;
        cursor += 1;
        data.set([angle0, sweep, r, travel, at, 1 / life, width, bow, ...rgb, gain], i * STRIDE);
        end = Math.max(end, at + life);
        geometry.instanceCount = Math.min(capacity, cursor);
        buffer.needsUpdate = true;
    };

    part.drop = (time, color, side, angle0, r) => {
        for (let j = -1; j <= 1; j++) {
            trace(time, 0.68, color, 0.82, 0.009, [angle0, side * (0.32 + j * 0.3), r, 0.29, side * 0.08]);
        }
    };
    part.clear = (time, n, color, depth, turn) => {
        if (n === 4) {
            // Alternating long and short spears open between the cracks before
            // the physical crystal lances travel back towards the heart.
            const count = detailed ? 24 : 16;
            for (let i = 0; i < count; i++) {
                const odd = i % 2;
                trace(time + odd * 0.15, 1.65, odd ? ICE : GOLD, 1.55, odd ? 0.013 : 0.024, [
                    turn * 0.31 + (i * TAU) / count, 0, 0.09, odd ? 0.6 : 0.94,
                ]);
            }
        } else {
            for (const side of [-1, 1]) {
                const a = side < 0 ? Math.PI : 0;
                if (n === 1) {
                    // A short gold cut curling away from each side of the board.
                    trace(time, 0.91, color, 1, 0.012, [a - side * 0.58, side * 0.88, 0.19, 0.32, side * 0.21]);
                } else if (n === 2) {
                    // Two arcs cross at the centre of each wall.
                    for (const sign of [-1, 1]) {
                        trace(time, 1.23, sign < 0 ? color : ICE, 1.22, 0.015, [a - sign, sign * 2, 0.24, 0.23]);
                    }
                } else {
                    // Three plumes of spectral fire, opening from a common stem.
                    const plumes = [ROSE, color, ICE];
                    for (let j = 0; j < 3; j++) {
                        trace(time + 0.083 * j, 1.36, plumes[j], 1.36, 0.019, [
                            a - side * 0.64, side * (0.48 + 0.51 * j), 0.2, 0.51 - j * 0.058, side * 0.16,
                        ]);
                    }
                }
                if (depth > 0) {
                    for (let j = 0; j < Math.min(5, depth + 1); j++) {
                        trace(time + 0.13 * j, 1.18, CROWN_COLORS[(depth + j) % 8], 1.04, 0.011, [
                            a + side * 1.25, -side * 2.45, 0.32 + 0.042 * j, 0.05,
                        ]);
                    }
                }
            }
        }
    };
    part.whirl = (time, arms, sense) => {
        for (let i = 0; i < arms; i++) {
            const a = (i * TAU) / arms;
            const large = arms === 3;
            trace(time, large ? 1.86 : 1.18, TWIST[i], 1.55, large ? 0.021 : 0.012, [
                a, sense * (large ? 4.9 : 2.9), 0.155, large ? 0.6 : 0.34,
            ]);
            if (large) trace(time + 0.12, 1.85, ICE, 0.85, 0.012, [a, sense * 4.9, 0.18, 0.6]);
        }
    };
    part.braid = (time) => {
        for (const sign of [-1, 1]) {
            for (let i = 0; i < 6; i++) {
                trace(time + i * 0.09, 1.25, sign > 0 ? GOLD : ROSE, 1.2, 0.014, [
                    (i * TAU) / 6, TAU / 6, 0.42 - sign * 0.07, sign * 0.14,
                ]);
            }
        }
    };
    part.combo = (time, ring, broken) => {
        for (let i = 0; i < 6; i++) {
            trace(time, broken ? 0.95 : 1.45, CROWN_COLORS[ring - 1], 0.98, 0.011, [
                ring * 0.37 + (i * TAU) / 6, broken ? -0.3 : TAU / 6, 0.29 + ring * 0.025, broken ? 0.38 : 0,
            ]);
        }
    };
    part.level = (time, color) => {
        for (const side of [-1, 1]) {
            for (let i = 0; i < 5; i++) {
                trace(time + i * 0.18, 1.75, i % 2 ? ICE : color, 1.42, 0.016, [
                    -Math.PI / 2, side * Math.PI, 0.27 + i * 0.054, 0.08, side * 0.15,
                ]);
            }
        }
    };
    part.settle = (time) => {
        // The last light sinks gently towards the floor after a run ends.
        for (const side of [-1, 1]) {
            for (let i = 0; i < 4; i++) {
                const start = side > 0 ? 0.82 : Math.PI - 0.82;
                const inkColor = i % 2 ? ROSE : ICE;
                trace(time + i * 0.18, 2.45, inkColor, 0.54, 0.013, [start, -side * 2.24, 0.6 - i * 0.07, 0.06]);
            }
        }
    };
    part.perfect = (time) => {
        // Each split ray meets again in a point. Fire opal opens first,
        // followed by a second, counter-turning corona of spectral petals.
        const count = detailed ? 14 : 10;
        for (let i = 0; i < count; i++) {
            const a = (i * TAU) / count;
            for (const sign of [-1, 1]) {
                trace(time + 0.12, 2.1, sign > 0 ? GOLD : ROSE, 1.65, 0.018, [a, 0.25, 0.09, 0.54, sign * 0.17]);
                trace(time + 0.73, 2.55, CROWN_COLORS[i % 8], 1.6, 0.021, [
                    a + Math.PI / count, -0.48, 0.17, 0.65, sign * 0.21,
                ]);
            }
        }
    };
    return part;
}
