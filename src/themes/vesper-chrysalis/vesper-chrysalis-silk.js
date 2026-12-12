/**
 * Spinning silk and its short echoes in play. Four continuous, tapering
 * filaments in the relic's own space. The tiny strips collapse to their axis
 * between events. Their reflection comes from the existing hero layer.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, cos, exp, float, fract, max, mix, positionGeometry,
    sin, varying, vec3, vec4,
} from 'three/tsl';
import {
    CHRYSALIS, TAU, chrysalisProfile, vcBell, vcPart,
} from './vesper-chrysalis-tsl.js';

export function createSilk(u, lite) {
    const geometry = new THREE.BufferGeometry();
    const points = [];
    const index = [];
    const steps = lite ? 68 : 148;
    for (let strand = 0; strand < 4; strand++) {
        for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const radius = chrysalisProfile(1 - t);
            const i = points.length / 4;
            points.push(t, -1, strand, radius, t, 1, strand, radius);
            if (k < steps) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
        }
    }
    // x = distance down the hanging jewel, y = across, z = strand.
    const stream = new THREE.InterleavedBuffer(new Float32Array(points), 4);
    geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(stream, 3, 0));
    geometry.setAttribute('aRadius', new THREE.InterleavedBufferAttribute(stream, 1, 3));
    geometry.setIndex(index);
    const mat = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
    });
    mat.name = 'VesperChrysalisSilk';
    mat.forceSinglePass = true;
    const yarn = varying(positionGeometry, 'vYarn');
    const light = varying(float(0), 'vSilkLight');
    const tint = varying(vec3(0), 'vSilkTint');
    const radius = attribute('aRadius', 'float');
    mat.positionNode = Fn(() => {
        const { x: t, y: edge, z: id } = positionGeometry;
        const spin = u.hatch.z;
        const twist = u.flies.w;
        const gold = clamp(u.heat.z, 0, 1).mul(float(1).sub(u.hatch.y));
        const active = max(spin, max(twist, gold)).toVar();
        const scale = u.shellPhase.w;
        const ph = id.mul(Math.PI / 2);
        const turn = t.mul(spin.mul(4.2).add(0.74)).mul(TAU).add(ph)
            .add(u.drift.mul(twist.mul(1.7).add(1.4)));
        const bow = sin(t.mul(Math.PI)).toVar();
        const circle = radius.mul(scale).add(bow.mul(float(1.46).add(twist.mul(4)).add(gold.mul(1.5))));
        const reach = circle.add(sin(t.mul(15).add(ph)).mul(bow).mul(0.43));
        const pitch = t.mul(-CHRYSALIS.length).mul(max(scale, spin.mul(0.28)))
            .add(sin(turn).mul(gold.mul(1.25)).mul(bow));
        const wide = edge.mul(0.085).mul(active).mul(bow);
        const off = vec3(cos(turn).mul(reach), pitch.add(wide), sin(turn).mul(reach));
        light.assign(active.mul(bow));
        tint.assign(mix(mix(u.whirlTint, u.silk, spin), vec3(1.8, 1.07, 0.26), gold));
        return u.relicAt.add(u.relicX.mul(off.x)).add(u.relicY.mul(off.y)).add(u.relicZ.mul(off.z));
    })();
    mat.colorNode = vec4(0, 0, 0, 1);
    mat.outputNode = Fn(() => {
        const head = vcBell(fract(yarn.x.mul(2).sub(u.drift.mul(1.03)).add(yarn.z.mul(0.24))).sub(0.5).div(0.12));
        const ribbon = exp(abs(yarn.y).mul(-2.2)).mul(head.mul(3.2).add(1.5));
        return vec4(tint.add(head).mul(ribbon).mul(light).mul(u.breath), 0);
    })();
    return vcPart('VesperChrysalisSilk', geometry, mat, 63);
}
