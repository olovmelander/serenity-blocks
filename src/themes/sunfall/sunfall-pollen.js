/** Luminous seeds in the downdraft and the return current above the pool.
 * A single fixed population. The spiral follows the sun's axis as the light moves. */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cameraPosition, clamp, cos, cross, exp, float, floor, fract, length, max, mix,
    normalize, positionGeometry, select, sin, smoothstep, uv, vec3, vec4,
} from 'three/tsl';
import { mulberry32, OCULUS_CENTER } from './sunfall-core.js';
import { flatVarying } from '../shared/flat-varying.js';

export function buildPollen(world) {
    const { u, preset } = world;
    const count = Math.floor(420 * preset.crownShare);
    const rng = mulberry32(world.seed ^ 0xf06);
    const geometry = world._track(new THREE.PlaneGeometry(1, 1));
    geometry.deleteAttribute('normal');
    const seeds = Float32Array.from({ length: count * 4 }, () => rng());
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    const material = world._track(new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
    }));
    const S = attribute('aSeed', 'vec4');
    const on = flatVarying(S, 'sfPollen');
    material.positionNode = Fn(() => {
        const wind = u.windClock;
        const motion = u.blossomWave.w;
        const phase = S.x.mul(63.0);
        const t = wind.mul(0.42).add(phase);
        // Fireflies hover among the leaves, brightest in the dark.
        const depth = S.z.mul(254.0).add(88.0);
        const hover = vec3(
            S.x.sub(0.5).mul(depth).mul(1.82).add(sin(t).mul(6.7)),
            S.y.mul(S.y).mul(98.0).sub(90.0).add(sin(t.mul(1.6)).mul(4.0)),
            depth.negate().add(cos(t).mul(7.0)),
        );
        // A twist gathers the seeds into a double helix.
        const k = fract(S.x.add(wind.mul(0.055).mul(motion)));
        const y = k.mul(228.0).sub(95.0);
        const axis = vec3(...OCULUS_CENTER).sub(u.sunDir.mul(float(OCULUS_CENTER[1]).sub(y).div(u.sunDir.y)));
        const turn = k.mul(10.0).add(wind.mul(1.28).mul(motion)).add(S.y.mul(0.37))
            .add(select(S.z.lessThan(0.5), 0.0, Math.PI));
        const radius = S.w.mul(15.0).add(55.0).add(sin(k.mul(13.0)).mul(7.0));
        const helix = axis.add(vec3(cos(turn).mul(radius), S.y.mul(9.0), sin(turn).mul(radius)));
        // At a clear the flower fronts throw up rising rings of pollen. A
        // cascade echoes out in successive ripples. Use the same seeds for
        // the wider, slower plume riding a released combo's mist.
        const wave = u.blossomWave;
        const plume = u.exhalePulse.greaterThan(0.055);
        const echo = floor(S.y.mul(wave.z.min(3.0))).mul(0.31);
        const age = select(plume, u.exhaleAge.mul(0.54), wave.x.sub(echo)).max(0.0);
        const life = clamp(age.mul(0.46).sub(S.w.mul(0.2)), 0.0, 1.0);
        const sweep = sin(life.mul(Math.PI));
        const height = select(plume, 4.0, wave.y).mul(17.0).add(14.0);
        const rise = sweep.mul(S.z.mul(0.87).add(0.17)).mul(height).mul(motion);
        const theta = S.x.mul(6.283).add(age.mul(0.24));
        const rad = life.mul(112.0).mul(motion).add(20.0).add(S.w.mul(30.0));
        const spray = u.foot.add(vec3(cos(theta).mul(rad), rise.add(7.0), sin(theta).mul(rad)));
        const coil = max(u.turningPulse, u.zenithPulse);
        const winding = coil.greaterThan(0.028);
        const active = select(winding, smoothstep(0.02, 0.3, coil), sweep);
        const inner = S.w.lessThan(0.53);
        const centre = select(inner, select(winding, helix, spray), hover).toVar();
        const toEye = cameraPosition.sub(centre);
        const right = normalize(cross(vec3(0, 1, 0), toEye));
        const up = normalize(cross(toEye, right));
        const size = length(toEye).mul(u.pixelAngle).mul(S.z.mul(12.0).add(13.0))
            .mul(select(inner, active, 1.0));
        return centre.add(right.mul(positionGeometry.x.mul(size))).add(up.mul(positionGeometry.y.mul(size)));
    })();
    material.outputNode = Fn(() => {
        const r = length(uv().sub(0.5)).mul(2.0);
        const core = exp(r.mul(r).mul(-128.0)).mul(3.2);
        const haze = exp(r.mul(r).mul(-7.0)).mul(0.127);
        const pulse = sin(u.time.mul(on.x.add(0.55)).add(on.y.mul(47.0)));
        const dusk = max(u.overCloudClose, u.sunShade);
        const tint = mix(vec3(1.0, 0.61, 0.11), vec3(0.14, 0.95, 0.76), max(dusk, smoothstep(0.62, 0.76, on.x)));
        const insects = smoothstep(0.43, 0.99, pulse).mul(dusk.mul(0.7).add(0.28)
            .add(u.comboLift.mul(0.36)).add(u.sunrise.mul(0.79)));
        const coil = max(u.turningPulse.mul(2.65), u.zenithPulse);
        const scatter = select(u.exhalePulse.greaterThan(0.055), 1.7, u.blossomWave.y.mul(0.21).add(1.05));
        const spark = select(max(u.turningPulse, u.zenithPulse).greaterThan(0.028), coil, scatter)
            .mul(pulse.mul(0.36).add(0.84));
        const light = select(on.w.lessThan(0.53), spark, insects).mul(u.blossomWave.w);
        return vec4(tint.mul(core.add(haze)).mul(light), 0.0);
    })();
    const mesh = world._track(new THREE.InstancedMesh(geometry, material, count));
    mesh.name = 'sunfall-pollen';
    mesh.renderOrder = 46;
    mesh.frustumCulled = false;
    world.partGroups.get('beam').add(mesh);
    return mesh;
}
