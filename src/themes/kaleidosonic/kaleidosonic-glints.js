/**
 * Dust in the eye's lane and shards struck from a pearl. The same seeds
 * repeat in each strike slot, so packing the loudest notes first never
 * changes a flight in progress. One draw, trimmed to the live rows.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, atan, attribute, clamp, cos, dot, exp, float, fract, int, length, max, min, mix,
    positionGeometry, sin, smoothstep, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    EYE, STRIKE_ROWS, TAU, moodColour, mulberry32,
} from './kaleidosonic-tsl.js';

export function createGlints(u, tier) {
    const { motes, fragments, strikes } = tier;
    const plane = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.attributes.position);
    const seeds = new Float32Array(4 * (motes + fragments * strikes));
    const rng = mulberry32(0x54f62a);
    for (let i = 0; i < seeds.length / 4; i++) {
        const j = i - motes;
        for (let c = 0; c < 3; c++) {
            seeds[i * 4 + c] = j < fragments ? rng() : seeds[(motes + (j % fragments)) * 4 + c];
        }
        seeds[i * 4 + 3] = j < 0 ? -1 : Math.floor(j / fragments);
    }
    geometry.instanceCount = motes;
    geometry.setAttribute('ksSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    const tint = varying(vec4(0), 'ksGlint');
    const local = varying(positionGeometry.xy);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        premultipliedAlpha: true,
        blending: THREE.AdditiveBlending,
        fog: false,
    });
    material.vertexNode = Fn(() => {
        const seed = attribute('ksSeed', 'vec4').toVar();
        const scale = clamp(u.scout.y.div(800), 0.7, 2.4).toVar();
        const origin = u.camWorld[3].xyz.toVar();
        const right = u.camWorld[0].xyz.toVar();
        const up = u.camWorld[1].xyz.toVar();
        const forward = u.camWorld[2].xyz.negate().toVar();
        const p = vec3(0).toVar();
        const size = float(0).toVar();
        const stretch = float(1).toVar();
        const heading = float(0).toVar();
        const radiance = vec3(0).toVar();
        const mist = float(0).toVar();
        If(seed.w.lessThan(0), () => {
            const wheel = seed.x.mul(41).add(seed.z.mul(37)).toVar();
            const theta = wheel.add(u.breath.mul(0.125)).toVar();
            // The points move by exactly one depth interval per lattice
            // period. Fade both ends before wrapping in the near field.
            const z = fract(seed.z.sub(u.drift.x).sub(u.breath.mul(0.025 / TAU))).toVar();
            const dx = seed.x.sub(0.5).mul(3.35).add(cos(theta).mul(0.12));
            const dy = seed.y.sub(0.5).mul(2.35).add(sin(theta).mul(0.12));
            const front = z.mul(2.15).add(0.29);
            p.assign(vec3(EYE.x, EYE.y, EYE.z).sub(origin)
                .add(vec3(EYE.dir[0], 0, EYE.dir[2]).mul(front))
                .add(vec3(-EYE.dir[2], 0, EYE.dir[0]).mul(dx))
                .add(vec3(0, dy, 0)));
            const phase = cos(wheel.add(u.breath.mul(1.75))).mul(0.5).add(0.5).toVar();
            const high = phase.mul(phase).mul(phase).toVar();
            const close = float(1).sub(smoothstep(0.02, 0.48, z));
            const soft = smoothstep(0.87, 0.97, seed.y.add(seed.z).fract()).mul(close).toVar();
            const sparkle = sin(wheel.mul(17)).mul(0.5).add(0.5).toVar();
            size.assign(sparkle.mul(4.5).add(3.2).add(soft.mul(23)).mul(scale));
            const col = mix(moodColour(u, 'heart', u.moodMix), moodColour(u, 'neonC', u.moodMix), sparkle);
            const fade = smoothstep(0, 0.13, z).mul(float(1).sub(smoothstep(0.68, 1, z)));
            const energy = high.mul(0.64).add(0.065).mul(fade).mul(float(1).sub(soft.mul(0.86)));
            radiance.assign(col.add(vec3(0.32, 0.21, 0.12)).mul(energy).mul(u.state.x.mul(0.56).add(0.88)));
            mist.assign(soft);
            const along = vec3(EYE.dir[0], 0, EYE.dir[2]);
            const across = vec2(dot(right, p), dot(up, p)).mul(dot(forward, along))
                .sub(vec2(dot(right, along), dot(up, along)).mul(dot(forward, p))).toVar();
            heading.assign(atan(across.y, across.x.add(1e-6)));
            stretch.addAssign(u.drift.w.mul(11));
        }).Else(() => {
            const row = int(seed.w).mul(STRIKE_ROWS).toVar();
            const a = u.strikes.element(row).toVar();
            const b = u.strikes.element(row.add(1)).toVar();
            const c = u.strikes.element(row.add(2)).toVar();
            const hard = c.z;
            const age = a.w;
            const start = a.xyz.sub(origin).toVar();
            const distance = clamp(dot(start, forward), 0.32, 1.15).toVar();
            const angle = seed.x.mul(TAU).add(c.w.mul(1.7)).toVar();
            const radial = vec2(cos(angle), sin(angle)).toVar();
            const life = seed.y.mul(0.6).add(0.56).toVar();
            const t = clamp(age.div(life), 0, 1).toVar();
            const fall = seed.y.mul(0.42).add(0.23).mul(c.w.mul(0.56).add(0.44)).toVar();
            const velocity = vec2(radial.x.mul(0.38), fall.add(radial.y.mul(0.14))).toVar();
            const arc = velocity.mul(t).sub(vec2(0, t.mul(t).mul(0.42)));
            const halo = radial.mul(sin(t.mul(1.57))).mul(seed.z.mul(0.045).add(0.074));
            const jump = mix(halo, arc, hard).mul(distance).mul(u.drift.z).toVar();
            p.assign(start.add(right.mul(jump.x)).add(up.mul(jump.y)));
            const slope = velocity.y.sub(t.mul(0.84));
            heading.assign(mix(angle, atan(slope, velocity.x.add(1e-6)), hard));
            stretch.addAssign(hard.mul(float(1).sub(t)).mul(3.4).mul(u.drift.z));
            size.assign(seed.z.mul(5.1).add(4.6).mul(scale));
            const fade = smoothstep(0, 0.09, t).mul(float(1).sub(smoothstep(0.25, 1, t)));
            const quiet = float(1).div(max(u.counts.x.mul(0.35), 1).sqrt());
            radiance.assign(b.xyz.add(vec3(0.46, 0.32, 0.15).mul(seed.z)).mul(fade)
                .mul(min(b.w, 1.6)).mul(quiet)
                .mul(u.drift.z));
        });
        const depth = max(dot(p, forward), 0.02).toVar();
        const centre = vec2(dot(p, right), dot(p, up)).div(depth).div(vec2(u.projInv[0].x, u.projInv[1].y));
        const axis = vec2(cos(heading), sin(heading)).toVar();
        const perpendicular = vec2(axis.y.negate(), axis.x);
        const corner = axis.mul(positionGeometry.x.mul(stretch)).add(perpendicular.mul(positionGeometry.y));
        const offset = corner.mul(size).mul(2).div(u.scout.xy);
        const fade = smoothstep(0.05, 0.23, depth).mul(float(1).sub(u.heartState.z.mul(0.9)));
        tint.assign(vec4(radiance.mul(fade).div(stretch.sqrt()), mist));
        return vec4(centre.add(offset), 0.5, 1);
    })();
    material.outputNode = Fn(() => {
        const r = length(local).toVar();
        const cut = abs(local.x).add(abs(local.y));
        const star = exp(cut.mul(-7)).mul(2.1).add(exp(r.mul(r).mul(-5.4)).mul(0.14));
        const lens = float(1).sub(smoothstep(0.26, 0.89, r)).add(exp(abs(r.sub(0.58)).mul(-19)).mul(0.6));
        return vec4(tint.xyz.mul(mix(star, lens, tint.w)), 0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'KaleidosonicGlints';
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return {
        mesh,
        update() {
            geometry.instanceCount = motes + fragments * u.counts.value.x;
        },
        dispose() {
            geometry.dispose();
            plane.dispose();
            material.dispose();
        },
    };
}
