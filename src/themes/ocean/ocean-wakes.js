/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Sinuous wakes in the plankton. Each is a moving crest travelling along a tapered
 * helix in an arbitrary plane. One instanced draw, six vec4s written per new trail.
 * The arch of a leap, bubbles twisting up, a spiral around the bait ball and the
 * long prism arcs all use the same strips. No texture, history or extra render pass.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix,
    cos, cross, exp, float, fract, length, max, mix, normalize, positionGeometry, sin,
    smoothstep, varying, vec3, vec4,
} from 'three/tsl';
import { ocPart, ocThrough } from './ocean-tsl.js';
import { additive } from './ocean-fx.js';
import { TAU } from './ocean-core.js';

const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];
const MINT = [0.19, 1.15, 0.79];
const ICE = [0.32, 0.81, 1.4];
const GOLD = [1.65, 0.87, 0.27];
const ROSE = [1.5, 0.35, 0.79];

export function createWakes(u, count) {
    const geometry = new THREE.PlaneGeometry(1, 1, 1, count < 32 ? 48 : 80);
    const buffers = [];
    const channel = (name) => {
        const buffer = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        buffer.setUsage(THREE.DynamicDrawUsage);
        buffers.push(buffer);
        geometry.setAttribute(name, buffer);
        return attribute(name, 'vec4');
    };
    const a = channel('aLaunch');
    const b = channel('aLand');
    const curve = channel('aCoil');
    const right = channel('aRight');
    const up = channel('aRise');
    const light = channel('aWake');
    const material = additive('OceanWakes');
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    const vTint = varying(vec3(0), 'vWakeTint');
    const vCoord = varying(vec3(0), 'vWakeCoord');
    material.vertexNode = Fn(() => {
        const q = positionGeometry.y.add(0.5);
        const age = u.time.sub(a.w).div(max(b.w, 0.01));
        const lag = age.sub(q).toVar();
        const fade = smoothstep(-0.025, 0.045, lag)
            .mul(float(1).sub(smoothstep(0.055, up.w, lag)))
            .mul(smoothstep(0, 0.08, q)).mul(smoothstep(0, 0.06, float(1).sub(q)))
            .toVar();
        const angle = q.mul(curve.z).add(curve.w).toVar();
        const radial = right.xyz.mul(cos(angle)).add(up.xyz.mul(sin(angle))).toVar();
        const turn = up.xyz.mul(cos(angle)).sub(right.xyz.mul(sin(angle)));
        const r = mix(curve.x, curve.y, q).toVar();
        const p = mix(a.xyz, b.xyz, q).add(radial.mul(r)).toVar();
        const tangent = b.xyz.sub(a.xyz).add(turn.mul(curve.z).mul(r))
            .add(radial.mul(curve.y.sub(curve.x)));
        const eye = cameraPosition.sub(p).toVar();
        const normal = normalize(cross(tangent, eye).add(vec3(0, 1e-4, 0)));
        const dist = length(eye);
        const signal = fade.mul(smoothstep(1.8, 6, dist)).mul(u.school.w.mul(0.8).add(0.2));
        vTint.assign(light.xyz.mul(ocThrough(u, dist.mul(0.38))).mul(signal));
        vCoord.assign(vec3(positionGeometry.x.mul(2), q.mul(39).add(light.w), lag));
        p.addAssign(normal.mul(positionGeometry.x).mul(right.w).mul(smoothstep(0, 0.28, fade)));
        return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)));
    })();
    material.outputNode = Fn(() => {
        const d = abs(vCoord.x);
        const core = exp(d.mul(d).mul(-56));
        const soft = exp(d.mul(d).mul(-4));
        const pearls = smoothstep(0.32, 0.5, abs(fract(vCoord.y).sub(0.5)));
        const flow = sin(vCoord.y.mul(1.96).sub(u.time.mul(3.2))).mul(0.43).add(0.57);
        const crest = float(1).sub(smoothstep(0.04, 0.22, vCoord.z));
        const specks = pearls.mul(flow).mul(2.1);
        const shine = core.mul(crest.mul(0.75).add(0.36).add(specks))
            .add(soft.mul(crest.mul(0.27).add(0.1).add(specks.mul(0.31))));
        return vec4(vTint.mul(shine).mul(u.breath), 0);
    })();
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    const part = ocPart('OceanWakes', geometry, material, 66, { mesh });
    const expires = new Float64Array(count);
    let used = 0;
    let lastEnd = -Infinity;
    part.reset = () => {
        lastEnd = -Infinity;
        expires.fill(-Infinity);
        used = 0;
        buffers[0].array.fill(-1e4);
        buffers[0].needsUpdate = true;
        mesh.count = 1; // Warm the same pipeline before the first event.
    };
    part.reset();
    part.expire = (time) => {
        if (used && time > lastEnd) {
            mesh.count = 1;
            used = 0;
        }
    };
    const trail = (at, seconds, color, width, {
        from, to, radius, turns, angle = 0, axis = X, lift = Z, tail = 0.58,
    }) => {
        // Reclaim the earliest ending wake so a rapid sequence preserves its long finale.
        let i = used;
        if (used < count) used++;
        else {
            i = 0;
            for (let k = 1; k < count; k++) if (expires[k] < expires[i]) i = k;
        }
        expires[i] = at + seconds * (1 + tail);
        lastEnd = Math.max(lastEnd, expires[i]);
        mesh.count = used;
        buffers[0].setXYZW(i, ...from, at);
        buffers[1].setXYZW(i, ...to, seconds);
        buffers[2].setXYZW(i, radius[0], radius[1], turns * TAU, angle);
        buffers[3].setXYZW(i, ...axis, width);
        buffers[4].setXYZW(i, ...lift, tail);
        buffers[5].setXYZW(i, ...color, i * 0.37);
        for (const buffer of buffers) buffer.needsUpdate = true;
    };

    part.land = (at, flight, from, to, rgb, drop, streak, squeeze) => {
        trail(at, flight, rgb, 0.15, {
            from,
            to,
            radius: [0.44, 0.44],
            turns: 0.5,
            axis: [0, 0, 0],
            lift: Y,
            tail: 0.46,
        });
        if (!drop) return;
        const rush = streak >= 4;
        const side = streak % 2 ? 1 : -1;
        const high = rush ? [side * squeeze * 9, 9.5, 0] : [to[0], to[1] + 3.25, to[2]];
        if (rush) {
            // Alternating bow waves race up the two walls of the canyon.
            trail(at, 1.15, rgb, 0.34, {
                from: [side * squeeze * 2.4, 1.9, 3],
                to: high,
                radius: [0, 2.1],
                turns: 0.74,
                axis: [side * squeeze, 0, 0],
                tail: 0.72,
            });
        } else {
            for (let i = 0; i < 2; i++) {
                trail(at + flight, 1.28, i ? ICE : rgb, 0.22, {
                    from: to,
                    to: high,
                    radius: [0.12, 1.05],
                    turns: 0.85,
                    angle: i * Math.PI,
                });
            }
        }
    };
    part.clear = (at, n, wave, dir, twist, echo, sc, squeeze) => {
        const across = [squeeze, 0, 0];
        const { side, depth, pitch } = sc.course;
        if (echo) {
            for (let i = 0; i < 2; i++) {
                const mid = [0, 5.3, 1.3 - i];
                trail(at + i * 0.21, 1.92, i ? ICE : GOLD, 0.44, {
                    from: mid,
                    to: mid,
                    radius: [0.85, 7.5],
                    turns: i ? -1.52 : 1.52,
                    angle: Math.PI * i,
                    axis: across,
                    lift: Y,
                    tail: 0.9,
                });
            }
        }
        if (n === 4) {
            for (let i = 0; i < 3; i++) {
                trail(at + 0.25 + 0.38 * i, 3.45, i === 1 ? GOLD : ICE, 0.29, {
                    from: [0, 1.55, -0.5],
                    to: [0, 10.2, -3.2],
                    radius: [2.4, 5.95],
                    turns: -1.48 * sc.course.twist,
                    angle: i * 2.094,
                    axis: across,
                });
            }
        } else if (wave >= 10) {
            for (let i = 0; i < 4; i++) {
                trail(at + 0.12 * i, 2.85, i % 2 ? GOLD : MINT, 0.37, {
                    from: [0, 11, -3],
                    to: [0, 1.3, 0.6],
                    radius: [7.6, 0.55],
                    turns: 1.15 * sc.course.twist,
                    angle: i * Math.PI * 0.5,
                    axis: across,
                });
            }
        } else if (twist || wave >= 6) {
            const x = side * (4.8 + 1.3 * depth) * squeeze;
            const y = 5.65 + pitch * 1.25;
            const z = 0.6 - 4.2 * depth;
            if (twist) {
                for (let i = 0; i < 3; i++) {
                    trail(at + 0.19 * i, 2.65, i === 2 ? ICE : ROSE, 0.27, {
                        from: [x, y + 0.6, z],
                        to: [x, y, z + 1.6],
                        radius: [4.35, 0.32],
                        turns: 1.52,
                        angle: i * 2.094,
                        axis: across,
                        lift: Y,
                    });
                }
            } else {
                for (const hand of [-1, 1]) {
                    const edge = hand * 5.8 * squeeze;
                    trail(at, 2.45, hand > 0 ? ROSE : ICE, 0.29, {
                        from: [edge, 2.5, 0],
                        to: [edge, 10.3, -3],
                        radius: [2.5, 0.42],
                        turns: hand * 1.34,
                        angle: wave,
                        axis: across,
                    });
                }
            }
        } else if (wave > 1 || n === 3) {
            const reach = 9.1 * squeeze;
            const arcs = wave > 1 ? 1 : 3;
            for (let i = 0; i < arcs; i++) {
                trail(at + i * 0.2, 2.42, wave > 1 ? MINT : GOLD, 0.25, {
                    from: [-dir * reach, 2.8 + i * 0.5, -2 - i],
                    to: [dir * reach, 3.4, -5 + i],
                    radius: [3 + wave * 0.59, 4.2 + i * 1.3],
                    turns: 0.5,
                    axis: Z,
                    lift: Y,
                });
            }
        } else {
            for (let i = 0; i < n; i++) {
                const reach = (n === 1 ? 7.9 : 11) * squeeze * dir;
                const y = n === 1 ? 1.75 : 4.15 + i * 1.64;
                trail(at + 0.28 * i, n === 1 ? 1.45 : 2.25, n === 1 ? MINT : ICE, 0.29, {
                    from: [-reach, y, -2.5],
                    to: [reach, y + 0.8, -1],
                    radius: [n * 0.77, n * 1.3],
                    turns: 0.83,
                    angle: i * Math.PI,
                    axis: Z,
                    lift: Y,
                });
            }
        }
    };
    part.chain = (at, n, rgb, squeeze) => {
        const side = n % 2 ? 1 : -1;
        const x = side * squeeze * 5.45;
        const y = 2.55 + Math.min(n, 6) * 0.86;
        const fever = n >= 7;
        trail(at, fever ? 2.5 : 1.7, rgb, 0.31, {
            from: [x, y, 0],
            to: [fever ? -x : x, y + 0.6, -2],
            radius: [0.18, fever ? 3.1 : 1.86],
            turns: 1.09 * side,
            axis: [squeeze, 0, 0],
            lift: Y,
            tail: 0.8,
        });
    };
    part.crown = (at, palette, squeeze) => {
        palette.forEach((rgb, i) => {
            const dir = i % 2 ? -1 : 1;
            const x = dir * (4.85 + 0.67 * i) * squeeze;
            trail(at + i * 0.11, 3.5, rgb, 0.48, {
                from: [-x, 1.75, -0.85],
                to: [x, 1.75, -0.85],
                radius: [6.4 + i * 0.61, 6.4 + i * 0.61],
                turns: 0.5,
                axis: [0, 0, 0.29],
                lift: Y,
                tail: 0.87,
            });
        });
    };
    part.tide = (at, color, squeeze) => {
        for (let i = 0; i < 9; i++) {
            const k = i - 4;
            const x = k * 2.6 * squeeze;
            trail(at + 0.14 * Math.abs(k), 3.05, i % 2 ? color : MINT, 0.36, {
                from: [x * 0.75, 1.1, -6.5],
                to: [x, 11.6, 1.8],
                radius: [0.2, 1.3],
                turns: 0.7,
                angle: k * 0.55,
                tail: 0.72,
            });
        }
    };
    return part;
}
