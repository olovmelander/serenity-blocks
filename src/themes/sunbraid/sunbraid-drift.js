/**
 * Gypsum, rain and chips of prismatic salt. One instanced sheet. The last
 * rows follow the same packed pulses as the tile shader, so no emitter has
 * to be created, advanced or retired separately.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, attribute, clamp, cos, dot, float, fract, int, length, max, min, mix,
    positionGeometry, sin, smoothstep, step, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { mulberry32, TAU } from './sunbraid-core.js';
import { MAX_PULSES } from './sunbraid-tsl.js';

export function createDrift(u, population) {
    const motes = population * 60;
    const drops = population * 81;
    const perRing = population * 12;
    const plane = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.attributes.position);
    // Seed by the grain within a ring. Packing the table never changes
    // the scatter of a pulse already in flight.
    const rng = mulberry32(0x5bdb);
    const data = new Float32Array((motes + drops + MAX_PULSES * perRing) * 4);
    for (let i = 0; i < data.length / 4; i++) {
        const j = i - motes - drops;
        let k = 4 * i;
        if (j < perRing) {
            data[k++] = rng();
            data[k++] = rng();
            data[k++] = rng();
        } else {
            const from = 4 * (motes + drops + (j % perRing));
            data[k++] = data[from];
            data[k++] = data[from + 1];
            data[k++] = data[from + 2];
        }
        if (i < motes) data[k] = -2;
        else data[k] = j < 0 ? -1 : Math.floor(j / perRing);
    }
    geometry.setAttribute('aGrain', new THREE.InstancedBufferAttribute(data, 4));
    const clock = uniform(0);
    const motion = uniform(1);
    const pixel = uniform(0.001);
    const tint = varying(vec4(0), 'sbGrainLight');
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false,
    });
    material.positionNode = Fn(() => {
        const g = attribute('aGrain', 'vec4');
        const seed = g.xyz.toVar();
        const roll = seed.z.mul(TAU).toVar();
        const p = positionGeometry.xy;
        const centre = vec3(0).toVar();
        const radius = float(0).toVar();
        const streak = float(1).toVar();
        const lean = float(0).toVar();
        const colour = vec3(0).toVar();
        const strength = float(0).toVar();
        If(g.w.lessThan(-0.5), () => {
            const raining = step(-1.5, g.w);
            const depth = seed.z.mul(seed.z).mul(325).add(55);
            const x = fract(seed.x.add(clock.mul(0.019)).add(sin(roll.add(clock.mul(0.36))).mul(0.035))).sub(0.5);
            const dust = seed.y.add(sin(roll.add(clock.mul(0.49))).mul(0.068));
            const rain = fract(seed.y.sub(clock.mul(seed.z.mul(0.25).add(0.65))));
            const y = mix(dust, rain, raining).sub(0.5);
            const aim = u.lensAhead.add(u.lensRight.mul(x.mul(u.aspect).mul(1.34)))
                .add(u.lensUp.mul(y.mul(1.32)));
            centre.assign(u.eye.add(aim.mul(depth)));
            const size = max(pixel.mul(1.2), seed.y.mul(seed.y).mul(0.0018).add(0.001));
            radius.assign(depth.mul(mix(size, pixel.mul(1.02), raining)));
            streak.assign(raining.mul(motion).mul(seed.x.mul(4).add(3.2)).add(1));
            lean.assign(raining.mul(-0.22));
            const phase = sin(clock.mul(1.45).add(seed.x.mul(92)).add(roll)).mul(0.5).add(0.5);
            const dark = mix(u.zenith, u.horizon, 0.18);
            const glint = mix(vec3(1.5, 0.78, 0.34), vec3(1.4, 2.1, 2.4), seed.y);
            colour.assign(mix(mix(dark, glint, phase.mul(phase)), vec3(0.72, 0.94, 1.24), raining));
            const density = u.wind.mul(0.45).add(0.41).mul(phase.mul(0.7).add(0.3));
            strength.assign(mix(density, u.rain.mul(0.32), raining)
                .mul(float(1).sub(u.stars.mul(0.77))).mul(smoothstep(0, 9, centre.y)));
        }).Else(() => {
            const slot = int(g.w).mul(2);
            const A = u.pulses.element(slot).toVar();
            const B = u.pulses.element(slot.add(1)).toVar();
            // A ridge-only pulse has negative width. Locks are 11 metres
            // wide and hard drops 14 (VALLEY_EVENTS in sunbraid-world).
            const lock = step(A.w, 0);
            const hard = step(A.w, -13);
            const angle = seed.x.mul(TAU).add(dot(A.xy, vec2(0.2, 0.08)));
            const distance = A.z.mul(seed.y.mul(0.22).add(0.78));
            const swing = clamp(A.z.div(abs(A.w).mul(5.8).max(1)), 0, 1);
            const lift = sin(swing.mul(3.14)).mul(hard.mul(11).add(4)).add(0.48);
            const height = mix(seed.y.mul(12).add(B.w.mul(30)), lift, lock);
            const along = A.xy.add(vec2(cos(angle), sin(angle)).mul(distance));
            centre.assign(vec3(along.x, height.mul(seed.z).mul(motion).add(1), along.y));
            const range = length(centre.sub(u.eye)).max(1);
            radius.assign(range.mul(max(pixel.mul(1.4), seed.z.mul(0.0032).add(0.001))));
            streak.assign(hard.mul(1.12).add(1));
            lean.assign(cos(angle).mul(-0.62));
            const peak = max(B.x, max(B.y, B.z)).max(0.001);
            colour.assign(B.xyz.div(peak).mul(2.15).add(vec3(0.47, 0.35, 0.13)));
            const keep = mix(1, hard.mul(0.45).add(0.21), lock);
            strength.assign(min(peak, 1).mul(step(seed.z, keep)).mul(motion)
                .mul(float(1).sub(smoothstep(430, 2100, range))));
        });
        tint.assign(vec4(colour, strength));
        const dx = p.x.add(p.y.mul(lean).mul(streak)).mul(radius);
        const dy = p.y.mul(radius).mul(streak);
        return centre.add(u.lensRight.mul(dx)).add(u.lensUp.mul(dy));
    })();
    material.outputNode = Fn(() => {
        const p = positionGeometry.xy;
        const d = dot(p, p);
        const soft = max(float(1).sub(d), 0);
        const cover = soft.mul(soft).mul(tint.w);
        return vec4(tint.xyz.mul(cover), cover);
    })();
    geometry.instanceCount = motes;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Sunbraid salt and rain';
    mesh.frustumCulled = false;
    mesh.renderOrder = 25;
    return {
        mesh,
        update(time, dt, world) {
            motion.value = world.reducedMotion ? 0.24 : 1;
            clock.value = (time + world.stir * 0.16) * motion.value;
            const fov = world._camera?.fov || 48;
            pixel.value = (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, world.viewportHeight);
            const count = u.pulseCount.value;
            geometry.instanceCount = motes + (u.rain.value > 0 || count ? drops : 0) + perRing * count;
        },
        dispose() {
            geometry.dispose();
            plane.dispose();
            material.dispose();
        },
    };
}
