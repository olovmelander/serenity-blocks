/**
 * Molten threads thrown clear of a vent. Each strip samples the recent path of
 * one droplet. Its head follows a parabola, its tail tears and cools to red.
 * The same pool carries the silver sparks of the skylight.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, exp, float,
    length, max, mix, positionGeometry, sin, smoothstep, step, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    cdFxMaterial, cdPart, cdQuadGeometry, mulberry32,
} from './cinder-drift-tsl.js';
import { markSpatterSlots } from './cinder-drift-fx.js';
import { flashScale } from '../../utils/photosensitivity.js';

export function createTrails(u, tier) {
    const capacity = Math.min(256, Math.max(40, tier.spatter / 16));
    const roots = new Float32Array(capacity * 4);
    const arcs = new Float32Array(capacity * 4);
    const sparks = new Float32Array(capacity * 4);
    const geometry = cdQuadGeometry(capacity, {
        aRoot: [roots, 4], aArc: [arcs, 4], aSpark: [sparks, 4],
    }, tier.lakeFine ? 14 : 8);
    const attrs = ['aRoot', 'aArc', 'aSpark'].map((key) => geometry.getAttribute(key).setUsage(THREE.DynamicDrawUsage));
    const root = attribute('aRoot', 'vec4');
    const arc = attribute('aArc', 'vec4');
    const spark = attribute('aSpark', 'vec4');
    const material = cdFxMaterial('CinderTrails');
    const age = u.time.sub(root.w).div(max(arc.w, 0.01));
    const tail = uv().y;
    const phase = clamp(age.sub(tail.mul(0.29)), 0, 1);
    const point = root.xyz.add(vec3(arc.x, 0, arc.y).mul(phase))
        .add(vec3(0, arc.z.mul(4).mul(phase).mul(float(1).sub(phase)), 0));
    const vp = cameraProjectionMatrix.mul(cameraViewMatrix);
    const clip = vp.mul(vec4(point, 1));
    const tangent = vp.mul(vec4(arc.x, arc.z.mul(4).mul(float(1).sub(phase.mul(2))), arc.y, 0));
    const projected = tangent.xy.mul(clip.w).sub(clip.xy.mul(tangent.w)).mul(u.viewport);
    const across = vec2(projected.y.negate(), projected.x).div(max(length(projected), 0.001));
    const halfWidth = spark.w.mul(u.viewport.y).mul(float(1).sub(tail.mul(0.54)))
        .mul(float(1).sub(smoothstep(0.015, 0.15, tail)).mul(0.75).add(0.76));
    const live = step(0, age).mul(step(age, 1.35));
    const offset = across.mul(positionGeometry.x.mul(4)).mul(halfWidth).div(u.viewport).mul(live);
    material.vertexNode = vec4(clip.xy.add(offset.mul(clip.w)), clip.zw);
    const fade = smoothstep(0, 0.07, phase).mul(float(1).sub(smoothstep(0.73, 1, phase)));
    const glow = varying(spark.rgb.mul(fade).mul(live), 'cdTrailGlow');
    const track = varying(vec2(phase, root.w.mul(22).add(root.x.mul(3))), 'cdTrailTrack');
    material.colorNode = Fn(() => {
        const d = abs(uv().x.sub(0.5)).mul(2);
        const t = clamp(uv().y, 0, 1);
        const grains = sin(track.x.mul(437).add(track.y)).mul(0.5).add(0.5);
        const tear = mix(float(1), grains.mul(grains), smoothstep(0.024, 0.44, t));
        const core = exp(d.mul(d).mul(-13)).add(exp(d.mul(-4)).mul(0.26));
        const heat = float(1).sub(smoothstep(0.06, 1, t));
        const head = float(1).sub(smoothstep(0.015, 0.11, t));
        const light = glow.mul(core).mul(heat).mul(tear).mul(head.mul(2.31).add(0.69))
            .mul(smoothstep(0, 0.039, t));
        return vec4(light.mul(mix(vec3(1), vec3(1, 0.38, 0.18), t)), 0);
    })();
    const part = cdPart('CinderTrails', geometry, material, 33);
    let cursor = 0;
    let last = -Infinity;
    let seed = 0;
    part.reset = () => {
        cursor = 0;
        last = -Infinity;
        seed = 0;
        sparks.fill(0);
        attrs[2].clearUpdateRanges();
        attrs[2].addUpdateRange(0, sparks.length);
        attrs[2].needsUpdate = true;
        geometry.instanceCount = 1;
    };
    part.update = (time) => {
        if (time > last) {
            geometry.instanceCount = 1;
            cursor = 0;
        }
    };
    // Span and height are in metres, width is a fraction of viewport height.
    // Flight time scales with the square root of height for uniform gravity.
    part.spray = ({
        x, z, time, height, span, travel = 0, seconds, count, colour,
        delay = 0.15, width = 0.0031, reduced = false,
    }) => {
        const first = cursor;
        const rand = mulberry32(3721 + seed++ * 211);
        const gain = (reduced ? 0.53 : 1) * flashScale();
        const scale = reduced ? 0.55 : 1;
        const n = Math.min(capacity, Math.max(3, Math.round(count * Math.sqrt(capacity / 256) * scale)));
        for (let i = 0; i < n; i++) {
            const f = ((i + rand() * 0.72) / n) * 2 - 1;
            const size = (0.55 + rand() * 0.54) * (1 - 0.42 * f * f);
            const flight = seconds * Math.sqrt(size);
            const birth = time + delay * (rand() * 0.57 + Math.abs(f) * 0.43);
            const reach = height * size * scale;
            const light = (0.91 + 1.68 * rand()) * gain;
            roots.set([x, 0.12, z, birth], cursor * 4);
            arcs.set([(travel + span * f) * scale, reach * (rand() - 0.35) * 0.44, reach, flight], cursor * 4);
            sparks.set([colour[0] * light, colour[1] * light, colour[2] * light, width * (0.68 + rand() * 0.55)], cursor * 4);
            geometry.instanceCount = Math.max(geometry.instanceCount, cursor + 1);
            cursor = (cursor + 1) % capacity;
            last = Math.max(last, birth + flight * 1.35);
        }
        attrs.forEach((attr) => markSpatterSlots(attr, first, n, capacity));
    };
    part.reset();
    return part;
}
