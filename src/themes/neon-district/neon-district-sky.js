/**
 * Neon District — the sky over the canyon.
 *
 * A dome that follows the camera. At the horizon it is exactly the haze the street fades into
 * (ndHaze), so the far end of the canyon and the feet of the megatowers dissolve into it. Above:
 * a ceiling of smog lit from below by the city (two fetches of the baked noise, drifting), a moon
 * that never quite gets through, and sheet lightning that the gameplay drives (`storm`).
 *
 * In a clear spell (`u.sky`: neon-district-night.js, and a perfect clear's crown) the smog parts:
 * the gaps widen and deepen to indigo, a few stars stand in them, and the moon comes through.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    sin,
    cameraPosition,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    pow,
    smoothstep,
    step,
    vec2,
    vec3,
} from 'three/tsl';
import { ndHash21, ndHaze } from './neon-district-tsl.js';

/** Unit direction to the veiled moon (over the avenue, between the towers). */
export const MOON_DIR = Object.freeze((() => {
    const az = -3.4 * (Math.PI / 180);
    const el = 31 * (Math.PI / 180);
    return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
})());

/**
 * @param {object} u  shared district uniforms
 * @returns {{ mesh: THREE.Mesh, material: THREE.Material, geometry: THREE.BufferGeometry }}
 */
export function createSky(u) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NeonDistrictSky';
    material.fog = false;
    material.side = THREE.BackSide;
    material.depthWrite = false;
    material.depthTest = true;

    material.colorNode = Fn(() => {
        const d = normalize(positionWorld.sub(cameraPosition));
        const up = max(d.y, 0.0);
        const base = ndHaze(u, d).toVar();

        // ── Smog ceiling: the view ray meets a slab overhead ──
        const cuv = vec2(d.x, d.z).div(up.add(0.14));
        const drift = u.time.mul(0.0032);
        const n1 = u.noise(cuv.mul(0.11).add(vec2(drift, drift.mul(0.6)))).r;
        const n2 = u.noise(cuv.mul(0.29).add(vec2(drift.mul(-1.7), drift.mul(0.9)))).g;
        const body = n1.mul(0.64).add(n2.mul(0.36));
        // The clearer the night, the less of the ceiling is cloud.
        const cloud = smoothstep(u.sky.mul(0.24).add(0.34), u.sky.mul(0.16).add(0.72), body);
        const veil = smoothstep(0.02, 0.22, up);

        // The city lights the cloud bottoms: rose over one bank, cyan over the next.
        const tint = mix(u.accentB, u.accentA, smoothstep(0.35, 0.65, u.noise(cuv.mul(0.045).add(3.7)).b));
        const underlight = mix(u.hazeLow.mul(2.2), tint.mul(0.085), 0.42)
            .mul(exp(up.mul(-1.25)).mul(1.5).add(0.22))
            .mul(float(1.0).add(u.power.mul(0.35)));
        // The gaps: night sky, a deeper indigo when it clears, with the brighter stars in it.
        const cells = cuv.mul(21.0);
        const cellId = floor(cells);
        const seedOf = ndHash21(cellId.add(vec2(17.0, 43.0)));
        const spot = fract(cells).sub(vec2(seedOf, fract(seedOf.mul(7.31))).mul(0.6).add(0.2));
        const twinkle = fract(seedOf.mul(13.7)).mul(3.0).add(1.2);
        const star = step(0.72, seedOf)
            .mul(exp(length(spot).mul(-26.0)))
            .mul(u.time.mul(twinkle).add(seedOf.mul(40.0)).sin().mul(0.3)
                .add(0.7));
        const gap = vec3(0.004, 0.005, 0.014).add(vec3(0.004, 0.009, 0.03).mul(u.sky))
            .add(vec3(0.75, 0.85, 1.0).mul(star).mul(u.sky).mul(0.55));
        const ceiling = mix(gap, underlight, cloud);
        base.assign(mix(base, ceiling, veil));

        // ── The moon behind the smog ──
        const moon = vec3(MOON_DIR[0], MOON_DIR[1], MOON_DIR[2]);
        const md = max(dot(d, moon), 0.0);
        // A copper moon through broken cloud. The low rings catch the colour
        // of the signs on the eastern bank, the upper limb stays cool.
        const disc = smoothstep(0.9976, 0.99794, md);
        const corona = pow(md, 62.0).mul(0.19).add(pow(md, 390.0).mul(0.31));
        const rock = u.noise(d.xy.mul(3.3));
        const maria = smoothstep(0.41, 0.61, rock.r.mul(0.74).add(rock.b.mul(0.26)));
        const vapour = u.noise(d.xy.mul(vec2(0.61, 4.7)).add(vec2(u.drift.mul(0.016), 0))).g;
        const shadow = smoothstep(0.51, 0.72, vapour).mul(0.38).add(cloud.mul(0.62));
        const surface = mix(vec3(1.0, 0.33, 0.19), vec3(1.0, 0.87, 0.64), smoothstep(0.45, 0.57, d.y));
        const arc = exp(abs(md.sub(0.9947)).mul(-1100.0)).mul(0.15);
        const thin = float(1.0).sub(shadow);
        const moonlit = surface.mul(disc).mul(maria.mul(0.64).add(0.34)).mul(thin)
            .add(mix(u.accentB, vec3(1.0, 0.42, 0.22), 0.62).mul(corona.add(arc)));
        base.addAssign(moonlit.mul(veil).mul(u.sky.mul(0.87).add(0.64)));
        const driftX = sin(u.drift.mul(0.35)).mul(0.075);
        const beam = abs(abs(d.x.add(driftX)).sub(up.mul(0.28).sub(0.23)));
        const cones = exp(beam.mul(-65.0)).mul(veil).mul(cloud.mul(0.45).add(0.55));
        base.addAssign(mix(u.west, u.east, smoothstep(-0.08, 0.08, d.x)).mul(cones).mul(0.11));

        // ── Sheet lightning inside the smog ──
        const cell = u.noise(cuv.mul(0.05).add(vec2(u.time.mul(0.011), 1.3))).a;
        const sheet = smoothstep(0.52, 0.8, cell).mul(cloud.mul(0.7).add(0.3));
        base.addAssign(mix(vec3(0.55, 0.7, 1.0), tint, 0.25).mul(sheet).mul(u.storm).mul(veil)
            .mul(2.4));
        return base;
    })();

    const geometry = new THREE.SphereGeometry(1250, 32, 16);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'NeonDistrictSky';
    mesh.frustumCulled = false;
    mesh.renderOrder = 100;
    return { mesh, material, geometry };
}
