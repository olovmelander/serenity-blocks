/**
 * The paths of luminous pollen released by the bark. The four control points
 * are fractions of a free lane beside the board, reprojected at draw time.
 * One strip per stroke, one draw for all live strokes and no draw at rest.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, cos, exp, float, max, mix, positionGeometry,
    sin, smoothstep, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { rbFxMaterial, rbPart, TAU } from './rainbark-tsl.js';

const STRIDE = 20;
const SUN = [3.8, 1.94, 0.38];
const SAP = [1.32, 3.35, 0.35];
const DEW = [0.26, 2.64, 2.32];
const SKY = [0.48, 1.12, 4.1];
const ORCHID = [2.4, 0.49, 3.25];
const CORAL = [3.78, 0.38, 0.35];
const SPECTRUM = [SUN, SAP, DEW, SKY, ORCHID, CORAL];

function trailMaterial(u, strength, lanes) {
    const m = rbFxMaterial('RainbarkPollen');
    const ab = attribute('aStart', 'vec4');
    const cd = attribute('aEnd', 'vec4');
    const life = attribute('aLife', 'vec4');
    const tint = attribute('aTint', 'vec4');
    const twist = attribute('aTurn', 'vec4');
    const light = varying(vec3(0), 'rbPollen');
    const uv = varying(vec2(0), 'rbPollenUV');
    m.positionNode = Fn(() => {
        const f = clamp(u.time.sub(life.x).div(max(0.01, life.y)), 0, 1).toVar();
        const head = f.mul(twist.w.add(1));
        const s = positionGeometry.y;
        const t = clamp(head.sub(twist.w.mul(float(1).sub(s))), 0, 1).toVar();
        const a = mix(ab.xy, ab.zw, t);
        const b = mix(ab.zw, cd.xy, t);
        const c = mix(cd.xy, cd.zw, t);
        const q = mix(a, b, t).toVar();
        const r = mix(b, c, t).toVar();
        const phi = t.mul(twist.z).add(twist.y);
        const wave = vec2(cos(phi), sin(phi).mul(0.23)).toVar();
        const spin = vec2(sin(phi).negate(), cos(phi).mul(0.23)).toVar();
        const center = mix(q, r, t).add(wave.mul(twist.x)).toVar();
        const tangent = r.sub(q).mul(3).add(spin.mul(twist.x.mul(twist.z))).toVar();
        const lane = mix(lanes.xy, lanes.zw, life.z);
        const x = mix(lane.x, lane.y, center.x);
        const scale = vec2(lane.y.sub(lane.x).mul(u.tanHalf.x), u.tanHalf.y.negate());
        const dir = tangent.mul(scale).toVar();
        const side = vec2(dir.y.negate(), dir.x).div(max(0.00001, dir.length()));
        // Wide soft edge, a fine filament and a bead just behind the tip.
        const bead = exp(s.sub(0.925).mul(s.sub(0.925)).mul(-460)).toVar();
        const away = max(u.cardRect.x.sub(x), x.sub(u.cardRect.z));
        const envelope = smoothstep(0, 0.1, f).mul(float(1).sub(smoothstep(0.65, 1, f)))
            .mul(smoothstep(0, 0.035, away)).mul(smoothstep(0, 0.75, s));
        const width = max(life.w.mul(u.tanHalf.y).mul(2 / 1080), u.pixelAngle.mul(2));
        const tip = smoothstep(0.99, 1, s);
        const offset = side.mul(positionGeometry.x.mul(width).mul(bead.mul(0.76).add(0.7)).mul(float(1).sub(tip)));
        const ndc = vec2(x, float(1).sub(center.y)).mul(2).sub(1).mul(u.tanHalf)
            .add(offset);
        const ray = u.camFwd.add(u.camRight.mul(ndc.x)).add(u.camUp.mul(ndc.y));
        light.assign(tint.xyz.mul(tint.w).mul(strength).mul(envelope).mul(bead.mul(1.3).add(0.77)));
        uv.assign(vec2(positionGeometry.x, s));
        // Behind the flowered bough and its visitor, just ahead of the bark.
        return u.camPos.add(ray.mul(6.12));
    })();
    m.colorNode = Fn(() => {
        const x = abs(uv.x);
        const width = x.mul(x);
        const core = exp(width.mul(-46));
        const glow = exp(width.mul(-4)).mul(0.23);
        const dust = sin(uv.y.mul(42)).mul(0.12).add(0.88);
        return vec4(max(light, vec3(0)).mul(core.add(glow)).mul(dust), 0);
    })();
    return m;
}

export function createTrails(u, tier) {
    const capacity = Math.min(60, Math.max(20, Math.ceil(tier.sparks * 0.12)));
    const segments = capacity > 30 ? 52 : 32;
    const geometry = new THREE.InstancedBufferGeometry();
    const vertex = [];
    const index = [];
    for (let i = 0; i <= segments; i++) {
        const j = i * 2;
        vertex.push(-1, i / segments, 0, 1, i / segments, 0);
        if (i) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertex, 3));
    geometry.setIndex(index);
    const data = new Float32Array(STRIDE * capacity);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    ['aStart', 'aEnd', 'aLife', 'aTint', 'aTurn'].forEach((key, i) => {
        geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    });
    const lanes = uniform(new THREE.Vector4(0, 0.34, 1, 0.76));
    const strength = uniform(1);
    const part = rbPart('RainbarkPollen', geometry, trailMaterial(u, strength, lanes), 69);
    let used = 0;
    let dirty = false;
    const reset = () => {
        used = 0;
        geometry.instanceCount = 0;
    };
    reset();
    // Saturation drops an extra accent. A travelling stroke is never cut off.
    function draw(t, duration, side, color, path, width, gain, tail, radius = 0, turns = 0, phase = 0) {
        if (used >= capacity) return;
        const o = used * STRIDE;
        data.set(path, o);
        data.set([t, duration, side, width, ...color, gain, radius, phase, turns * TAU, tail], o + 8);
        used += 1;
        dirty = true;
    }

    part.reset = reset;
    part.update = (time, hud, intensity) => {
        const card = u.cardRect.value;
        const right = hud && hud.x0 >= card.z ? Math.min(hud.x1, 1) : card.z;
        lanes.value.set(0, card.x, 1, right);
        strength.value = intensity;
        for (let i = used - 1; i >= 0; i--) {
            const o = i * STRIDE;
            if (data[o + 8] + data[o + 9] > time) continue;
            used -= 1;
            data.copyWithin(o, used * STRIDE, (used + 1) * STRIDE);
            dirty = true;
        }
        geometry.instanceCount = used;
        if (dirty) buffer.needsUpdate = true;
        dirty = false;
    };

    // The impact sends a fan of amber jets back up the bole.
    part.knock = (t, side, y, power) => {
        for (let i = -2; i <= 2; i++) {
            const k = i / 2;
            const lift = (0.32 - 0.13 * Math.abs(k)) * power;
            draw(
                t,
                0.88,
                side,
                i ? SUN : CORAL,
                [0.53, y, 0.53 + 0.105 * k, y - lift,
                    0.55 + 0.22 * k, y - lift * 0.89, 0.54 + 0.29 * k, y - lift * 0.46],
                7,
                0.84,
                0.48,
            );
        }
    };
    part.clear = (t, lines, y, cascade) => {
        for (let side = 0; side < 2; side++) {
            for (let i = 0; i < lines; i++) {
                const delay = t + 0.065 * i + 0.04 * side;
                const wave = Math.min(cascade - 1, 4);
                const lift = (i + 1) * 0.105 + 0.065 * wave;
                // Single: one unfurling edge. Double: two parting leaves.
                // Triple: a high fan which carries three hues into the air.
                const end = lines === 1 ? 0.92 : 0.16 + 0.36 * ((2 * i) / (lines - 1));
                const color = lines === 1 ? SAP : SPECTRUM[(i * 2 + wave) % 6];
                draw(
                    delay,
                    1.2 + 0.23 * lines,
                    side,
                    color,
                    [0.53, y, 0.91, y - lift * 0.43, end, y - lift * 1.4, end, y - lift * 0.79],
                    5 + lines,
                    0.8,
                    0.53,
                );
            }
        }
    };
    part.spin = (t, side, y, turns) => {
        for (let i = 0; i < 3; i++) {
            draw(
                t + i * 0.04,
                1.75,
                side,
                [ORCHID, SUN, CORAL][i],
                [0.53, y + 0.1, 0.58, y, 0.45, y - 0.27, 0.57, y - 0.43],
                7,
                1,
                0.48,
                0.31 - 0.055 * i,
                turns,
                i * 2.09,
            );
        }
    };
    part.fall = (t, peak) => {
        const n = Math.min(6, peak);
        for (let i = 0; i < n; i++) {
            const x = (0.5 + i) / n;
            draw(
                t + i * 0.09,
                2.9,
                i % 2,
                i % 3 ? SUN : DEW,
                [x, -0.02, 1 - x, 0.33, x, 0.54, 1 - x, 1.02],
                6,
                0.75,
                0.39,
            );
        }
    };
    // A four-line clear opens the spectrum in two cascades. A perfect
    // clear answers from the river with unfurling, forked fronds.
    part.crown = (t, rising) => {
        const n = capacity < 30 ? 4 : 7;
        for (let side = 0; side < 2; side++) {
            for (let i = 0; i < n; i++) {
                const k = i / (n - 1);
                const x = 0.065 + 0.87 * k;
                const start = t + i * 0.058;
                if (rising) {
                    const y = 0.59 - 0.43 * Math.sin(Math.PI * k);
                    draw(
                        start,
                        4.8,
                        side,
                        i % 2 ? DEW : SUN,
                        [0.65, 1.03, 0.4, 0.68, x, y + 0.26, x, y],
                        11,
                        1.1,
                        0.68,
                    );
                    draw(
                        start + 1.45,
                        3.6,
                        side,
                        i % 2 ? SAP : CORAL,
                        [0.56, 1.03, x, 0.54, 1 - x, 0.39, 1 - x, y - 0.16],
                        7,
                        0.84,
                        0.45,
                    );
                } else {
                    draw(
                        start + 0.14,
                        3.12,
                        side,
                        SPECTRUM[i % 6],
                        [0.28 + 0.42 * k, -0.07, 0.16 + 0.26 * k, 0.44, 1.01, 0.65, x, 1.07],
                        11,
                        1.23,
                        0.64,
                    );
                }
            }
        }
    };
    return part;
}
