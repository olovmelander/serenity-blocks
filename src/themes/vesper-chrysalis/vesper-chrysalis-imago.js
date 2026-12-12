/**
 * The Blender skin is evaluated once per frame. Both cameras share the same
 * joint palette. Only the four tips need to be evaluated on the CPU, to drop
 * scales from the actual margins instead of from the animal's centre.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, cos, dot, float, fract, fwidth, int, length, max, min, mix,
    positionGeometry, sin, smoothstep, step, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import rig from './assets/emergence.json';
import { vcBell, vcPart, TAU } from './vesper-chrysalis-tsl.js';

function palette(clip) {
    const rows = Array.from({ length: clip[0].length / 4 }, () => new THREE.Vector4());
    const table = uniformArray(rows, 'vec4');
    let last = -1;
    function pose(frame) {
        if (last === frame) return;
        last = frame;
        const f = Math.max(0, Math.min(clip.length - 1, frame));
        const start = Math.floor(f);
        const a = clip[start];
        const b = clip[Math.min(clip.length - 1, start + 1)];
        const t = f - start;
        const at = (i) => (a[i] + (b[i] - a[i]) * t) * 0.0001;
        for (let i = 0; i < rows.length; i++) {
            const j = i * 4;
            rows[i].set(at(j), at(j + 1), at(j + 2), at(j + 3));
        }
    }
    pose(0);
    function deform(joint, p) {
        const base = int(joint.mul(3).add(0.5)).toVar();
        return vec3(
            dot(table.element(base), p),
            dot(table.element(base.add(1)), p),
            dot(table.element(base.add(2)), p),
        );
    }
    return { rows, pose, deform };
}

/** The stem and six whole sections of cut glass hinge away from the animal. */
export function bindValves(geometry, u) {
    const joint = new THREE.Float32BufferAttribute(rig.valves.flatMap((id) => [id, id, id]), 1);
    geometry.setAttribute('aValve', joint);
    const skin = palette(rig.split);
    const panel = attribute('aValve', 'float');
    const position = Fn(() => {
        const turned = skin.deform(panel, vec4(positionGeometry, 1));
        return turned.mul(max(u.shellPhase.w, 0.001));
    })();
    const normal = varying(Fn(() => skin.deform(panel, vec4(attribute('normal', 'vec3'), 0)))(), 'vValveNormal');
    return { position, normal, pose: (fraction) => skin.pose(fraction * (rig.split.length - 1)) };
}

function wingMaterial(u, skin, detail) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false });
    material.name = 'VesperChrysalisSwallowtail';
    const joint = attribute('aBind', 'vec3');
    const dorsal = varying(positionGeometry.xy, 'vDorsal');
    const vein = varying(attribute('aVein', 'vec3'), 'vImago');
    material.positionNode = Fn(() => {
        const p = vec4(positionGeometry, 1).toVar();
        return mix(skin.deform(joint.x, p), skin.deform(joint.y, p), joint.z);
    })();
    material.fragmentNode = Fn(() => {
        const a = clamp(vein.x, 0, 1).toVar();
        const r = clamp(vein.y, 0, 1).toVar();
        const hind = step(0.5, vein.z);
        const ink = vec3(0.004, 0.002, 0.016);
        const gilt = vec3(1.6, 0.89, 0.28);
        const pearl = vec3(1.85, 1.53, 1.04);
        const { pattern } = u;
        const annulus = step(0.5, pattern.w).sub(step(1.5, pattern.w));
        const tiger = step(1.5, pattern.w);
        // The vein fields follow the original curved membrane through each stroke.
        const cells = a.mul(pattern.x.add(hind)).add(sin(r.mul(4.4).add(a.mul(9))).mul(0.15)).toVar();
        const scallop = cos(cells.mul(TAU)).mul(0.5).add(0.5).toVar();
        const veinDist = abs(fract(cells.add(0.5)).sub(0.5));
        const line = float(1).sub(smoothstep(0.023, fwidth(cells).mul(0.68).add(0.068), veinDist));
        const branch = abs(fract(cells.mul(2).add(0.5)).sub(0.5));
        const ribs = line.max(float(1).sub(smoothstep(0.01, 0.083, branch)).mul(smoothstep(0.62, 0.88, r)).mul(0.62));
        const sweep = r.add(sin(a.mul(7).add(hind)).mul(pattern.z)).add(scallop.mul(0.036)).toVar();
        const border = max(smoothstep(0.794, 0.831, sweep), smoothstep(0.434, 0.494, abs(a.sub(0.5))));
        const fire = sin(sweep.mul(7.7).sub(a.mul(2.4)).add(u.drift.mul(1.4))).mul(0.16);
        const band = vcBell(sweep.sub(0.555).div(0.36)).add(fire).add(0.11).clamp();
        const grain = detail ? u.noise(vec2(a.mul(0.57), r.mul(0.68))).b : float(0.45);
        const colour = mix(u.velvet, u.silk, band).mul(grain.mul(0.86).add(0.4)).toVar();
        const band2 = vcBell(sweep.sub(tiger.mul(0.16).add(0.29)).div(0.091));
        colour.assign(mix(colour, u.jewel, band2.mul(annulus.mul(0.51).add(0.33))));
        const lace = vcBell(sweep.sub(0.43).add(scallop.mul(0.066)).div(0.019));
        // Some broods wear a band of ivory windows, others a tiger's broad
        // black bars broken by gold. Both are pinned to the membrane.
        const fan = vcBell(sweep.sub(0.59).add(a.mul(0.16)).div(0.16))
            .mul(smoothstep(0.086, 0.43, veinDist)).mul(annulus);
        colour.assign(mix(colour, pearl, fan.mul(0.94)));
        const stripes = sin(cells.mul(Math.PI).add(r.mul(6.7))).mul(0.5).add(0.5);
        const bars = smoothstep(0.54, 0.84, stripes.add(a.mul(0.19))).mul(tiger).mul(0.87);
        colour.addAssign(gilt.mul(tiger).mul(vcBell(stripes.sub(0.48).div(0.15))).mul(0.81));
        const cellEdge = max(max(border, bars), max(ribs, lace.mul(0.46)));
        colour.assign(mix(colour, ink, cellEdge));
        colour.addAssign(gilt.mul(line).mul(0.05).mul(float(1).sub(border)));
        // A chain of ivory lunules, a second scale row and a gilded outer cut.
        const lunule = length(vec2(veinDist.sub(0.5).mul(2.85), sweep.sub(0.877).mul(24)));
        const dots = length(vec2(veinDist.sub(0.5).mul(3.54), r.sub(0.946).mul(38)));
        colour.addAssign(u.jewel.mul(float(1).sub(smoothstep(0.55, 1, lunule))).mul(1.15));
        colour.addAssign(pearl.mul(float(1).sub(smoothstep(0.36, 0.93, dots))));
        colour.addAssign(gilt.mul(smoothstep(0.974, 0.996, r)));
        colour.addAssign(gilt.mul(vcBell(sweep.sub(0.79).div(0.015))).mul(0.76));
        const ocellus = () => {
            // Place eyes on the spread wing, so the long tails cannot stretch them.
            const centre = mix(
                vec2(0.655, float(1.237).sub(pattern.y.mul(1.47))),
                vec2(float(0.83).sub(pattern.y.mul(0.85)), -0.317),
                hind,
            );
            const q = vec2(abs(dorsal.x), dorsal.y).sub(centre).mul(hind.mul(0.36).add(0.96)).toVar();
            const d = length(q).toVar();
            const aa = min(fwidth(d), 0.036).add(0.003);
            const disk = (s) => float(1).sub(smoothstep(float(s).sub(aa), float(s).add(aa), d));
            const eye = mix(gilt, ink, disk(0.123)).toVar();
            eye.assign(mix(eye, u.jewel, disk(0.108)));
            eye.assign(mix(eye, u.silk.mul(1.23), disk(0.08)));
            eye.assign(mix(eye, ink, disk(0.062)));
            // A blue crescent under the pupil and radial scales in the iris.
            const crescent = vcBell(length(q.add(vec2(0, 0.044))).div(0.029));
            eye.addAssign(u.silk.mul(crescent).mul(0.64));
            eye.mulAssign(grain.mul(0.44).add(0.76));
            eye.addAssign(pearl.mul(vcBell(length(q.sub(vec2(0.023, 0.02))).div(0.025))).mul(2.3));
            return vec4(eye, disk(0.132));
        };
        const eye = ocellus();
        const mask = eye.a.mul(max(hind, float(1).sub(max(tiger, annulus))));
        colour.assign(mix(colour, eye.rgb, mask));
        const satellite = length(vec2(a.sub(0.73).mul(1.8), r.sub(0.632)));
        const necklace = length(vec2(veinDist.sub(0.5).mul(2.9), sweep.add(a.mul(0.15)).sub(0.77).mul(29)));
        colour.addAssign(u.jewel.mul(vcBell(satellite.sub(0.052).div(0.024))).mul(annulus));
        colour.addAssign(pearl.mul(vcBell(necklace)).mul(max(annulus, tiger)).mul(float(1).sub(mask)));
        if (detail) {
            const sheen = vcBell(sweep.sub(fract(u.drift.mul(0.23)).mul(1.7).sub(0.35)).div(0.18));
            colour.addAssign(u.silk.mul(sheen).mul(grain).mul(0.67).mul(float(1).sub(mask)));
        }
        // The dark axial silhouette keeps the two halves readable against bloom.
        const abdomen = step(2.5, vein.z).sub(step(3.5, vein.z));
        const fur = detail ? u.noise(vec2(a.mul(1.38), r.mul(0.21))).r : float(0.53);
        const tuft = sin(r.mul(11)).mul(0.013).add(fur.mul(0.044));
        const ridge = abs(a.sub(0.25)).add(tuft);
        const thorax = vcBell(ridge.sub(0.095).div(0.052))
            .mul(mix(u.velvet, u.silk, fur).mul(fur).mul(0.49));
        const goldDust = vcBell(ridge.sub(0.163).div(0.017)).mul(smoothstep(0.36, 0.82, fur));
        const body = ink.add(thorax).add(gilt.mul(smoothstep(0.65, 1, cos(r.mul(47)))).mul(abdomen).mul(0.68))
            .add(gilt.mul(goldDust).mul(0.74))
            .add(u.silk.mul(smoothstep(0.88, 1, cos(a.mul(15)))).mul(0.39))
            .add(pearl.mul(step(4.5, vein.z)));
        const lit = mix(colour.mul(0.77), body, step(1.5, vein.z));
        return vec4(lit.mul(u.butterfly.w).mul(u.breath), 1);
    })();
    return material;
}

export function createImago(u, detail) {
    const geo = new THREE.BufferGeometry();
    const bind = [];
    const pos = [];
    const uv = [];
    for (const [x, y, z, a, r, part, bone, flex, weight] of rig.vertices) {
        pos.push(x / 10000, y / 10000, z / 10000);
        uv.push(a / 10000, r / 10000, part);
        bind.push(bone, flex, weight / 10000);
    }
    geo.setIndex(rig.indices);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aVein', new THREE.Float32BufferAttribute(uv, 3));
    geo.setAttribute('aBind', new THREE.Float32BufferAttribute(bind, 3));
    const skin = palette(rig.flight);
    const part = vcPart('VesperChrysalisImago', geo, wingMaterial(u, skin, detail), 9);
    part.pose = (frame) => skin.pose(frame - 1);
    const p = new THREE.Vector4();
    const tip = new THREE.Vector3();
    part.tip = (index, out) => {
        const i = rig.tips[index] * 3;
        p.set(pos[i], pos[i + 1], pos[i + 2], 1);
        const { rows } = skin;
        const get = (k) => p.dot(rows[bind[i] * 3 + k]) * (1 - bind[i + 2]) + p.dot(rows[bind[i + 1] * 3 + k]) * bind[i + 2];
        return tip.set(get(0), get(1), get(2)).applyMatrix4(part.mesh.matrix).toArray(out);
    };
    return part;
}
