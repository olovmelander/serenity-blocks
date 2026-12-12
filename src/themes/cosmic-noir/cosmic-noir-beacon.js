/**
 * The light station. One indexed Blender mesh in the lamp's frame, lit against
 * the same air and through the same lens as the water behind it.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, atan, attribute, clamp, cos, dot, exp, float, floor, fract, length, max, mix,
    normalize, positionGeometry, positionWorld, pow, reflect, screenUV, sin, smoothstep,
    varying, vec3,
} from 'three/tsl';
import model from './assets/beacon.json';
import { CAGE, TAU, cnPart } from './cosmic-noir-tsl.js';
import { cnOptics, stationVeil } from './cosmic-noir-optics.js';

const SHUTTER = 6;
const PITCH = TAU / CAGE.slats;
const decode = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));

/** Packed by scripts/blender/cosmic_noir_beacon.py. The two sides of each
 * shutter move on the very same pitch as cnCage in the air and on the water. */
export function beaconGeometry() {
    const data = new DataView(decode(model.vertices).buffer);
    const count = data.byteLength / 11;
    const pos = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const finish = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        const at = i * 11;
        for (let j = 0; j < 3; j++) {
            pos[i * 3 + j] = data.getInt16(at + j * 2, true) / 3200;
            normal[i * 3 + j] = data.getInt8(at + 6 + j) / 127;
        }
        finish[i * 4] = data.getUint8(at + 9);
        finish[i * 4 + 1] = data.getUint8(at + 10) / 255;
        if (finish[i * 4] === SHUTTER) {
            const angle = Math.atan2(pos[i * 3 + 2], -pos[i * 3]) / PITCH;
            const start = Math.floor(angle);
            // The broad face follows its leading edge, the trailing edge folds in.
            finish[i * 4 + 2] = (angle - start) * PITCH;
            finish[i * 4 + 3] = angle - start > 0.5 ? PITCH : 0;
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('finish', new THREE.BufferAttribute(finish, 4));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(decode(model.indices).buffer), 1));
    return geometry;
}

export function createBeacon(u, detail) {
    const geometry = beaconGeometry();
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'CosmicNoirBeacon';
    material.fog = false;
    const finish = attribute('finish', 'vec4');
    const moving = abs(finish.x.sub(SHUTTER)).lessThan(0.5);
    const turn = moving.select(finish.w.mul(u.cageFill).sub(finish.z).sub(u.cageTurn), 0.0);
    const rotate = (p) => vec3(
        p.x.mul(cos(turn)).add(p.z.mul(sin(turn))),
        p.y,
        p.z.mul(cos(turn)).sub(p.x.mul(sin(turn))),
    );
    material.positionNode = rotate(positionGeometry).add(u.pulsar);
    const normal = varying(rotate(attribute('normal', 'vec3')));
    const surface = varying(finish.xy);
    material.colorNode = Fn(() => {
        const kind = floor(surface.x.add(0.5)).toVar();
        const ao = clamp(surface.y, 0.0, 1.0).toVar();
        const p = positionWorld.sub(u.pulsar).toVar();
        const n = normalize(normal).toVar();
        const ray = normalize(positionWorld.sub(u.camPos)).toVar();
        const h = p.y;
        const iron = kind.equal(0).or(kind.equal(6)).or(kind.equal(7)).toVar();
        const radius = max(length(p), 0.1).toVar();
        const l = p.div(radius).negate().toVar();
        const toGalaxy = u.galaxyDir;
        const key = clamp(dot(n, toGalaxy).add(0.26), 0.0, 1.0).toVar();
        const glancing = float(1).sub(clamp(dot(n, ray.negate()), 0.0, 1.0)).toVar();
        const angle = atan(p.z, p.x).toVar();
        const granite = detail ? u.smoke(p.mul(vec3(0.39, 0.13, 0.39))).r.toVar() : float(0.48);
        const grain = detail ? u.smoke(p.mul(vec3(1.7, 1.25, 1.7))).g.toVar() : float(0.45);
        const albedo = float(0.055).toVar();
        If(kind.equal(1), () => {
            // Staggered courses of salt-pitted whitewash, two broad black daymarks.
            const up = h.add(8.15).toVar();
            const mortar = up.mul(4.5).add(grain.mul(0.051)).toVar();
            const seam = fract(angle.mul(2.865).add(floor(mortar).mul(0.5)));
            const joints = smoothstep(0.0, 0.14, fract(mortar)).mul(smoothstep(0.0, 0.065, seam));
            const wave = cos(up.mul(2.85).sub(1.6)).add(grain.sub(0.45).mul(0.15));
            albedo.assign(mix(0.052, 0.91, smoothstep(-0.15, 0.02, wave))
                .mul(joints.mul(0.36).add(0.64)).mul(grain.mul(0.55).add(granite.mul(0.55)).add(0.46)));
        }).ElseIf(kind.equal(2), () => {
            albedo.assign(granite.mul(0.18).add(0.025));
        }).ElseIf(kind.equal(3), () => {
            albedo.assign(grain.mul(0.32).add(0.38));
        }).ElseIf(kind.equal(7), () => {
            albedo.assign(0.29);
        });
        // The gallery casts a scalloped shadow. Under it a moving reflection
        // from the sea lifts the foot of the shaft between the waves.
        const shadow = float(1).sub(smoothstep(-4.83, -3.2, h).mul(0.79))
            .add(smoothstep(-2.39, -1.9, h).mul(0.79)).toVar();
        const under = smoothstep(-3.65, -1.95, h).mul(float(1).sub(smoothstep(-1.32, -0.5, h)));
        const scatter = u.coreGain.mul(0.034).mul(under)
            .mul(cos(angle.mul(18)).mul(0.38).add(0.62)).mul(ao);
        const swept = dot(u.beam.xz, n.xz).toVar();
        const bounce = u.skyGlow.mul(1.25).add(u.seaRoll.w.mul(0.026))
            .mul(clamp(n.y.negate().add(0.44), 0.0, 1.0));
        const cell = u.coreGain.div(radius.mul(radius).add(0.22))
            .mul(clamp(dot(l, n).mul(0.96).add(0.04), 0.0, 1.0))
            .mul(float(0.36).add(swept.mul(swept)));
        const fill = u.ambient.mul(2.7).add(bounce).add(scatter)
            .add(key.mul(u.galaxy.mul(0.53).add(u.skyGlow.mul(0.55))).mul(shadow));
        const gloss = iron.select(0.89, 0.16);
        const mirror = reflect(ray, n).toVar();
        const wet = pow(clamp(dot(mirror, toGalaxy), 0, 1), 22).mul(u.galaxy.mul(0.72))
            .add(pow(clamp(dot(mirror, l), 0, 1), 12).mul(u.coreGain).mul(0.85))
            .add(pow(glancing, 4).mul(key).mul(0.52));
        const light = albedo.mul(fill.add(cell)).mul(ao.mul(0.8).add(0.2))
            .add(wet.mul(gloss).mul(ao.mul(0.75).add(0.25))).toVar();
        // Window panes, optic and lamp. The prisms have bright cutting edges
        // with a white filament seen through the dark edge of each rib.
        If(kind.equal(4), () => {
            light.assign(granite.mul(0.38).add(0.54).mul(h.lessThan(-6.0).select(0.56, 1.3))
                .add(u.finale.w.mul(1.7)));
        }).ElseIf(kind.equal(5), () => {
            const rib = fract(h.mul(1 / 0.123).add(0.5));
            const glass = smoothstep(0.06, 0.28, rib).mul(float(1).sub(smoothstep(0.65, 1, rib)));
            const filament = exp(p.x.mul(p.x).mul(-15).sub(h.mul(h).mul(3.2)));
            light.assign(u.coreGain.mul(filament.mul(3.5).add(glass.mul(0.69)).add(0.075)));
        });
        const room = float(1).sub(smoothstep(0.8, 1.52, abs(h)));
        light.addAssign(room.mul(u.coreGain).mul(p.z.lessThan(0).select(0.32, 0.009)));
        const smoke = u.smokeAt(screenUV).toVar();
        const scene = light.mul(u.breath).mul(smoke.a).add(stationVeil(smoke.r)).toVar();
        return vec3(cnOptics(u, screenUV, ray, smoke, scene));
    })();
    return cnPart('CosmicNoirBeacon', geometry, material, -110);
}
