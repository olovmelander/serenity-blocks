/**
 * Light in suspended ice. A single batch of camera-facing haloes and oblique
 * curtains of moonlight, depth tested against the nave. The ice already mirrors
 * the emissive faces themselves, so the virtual camera skips this air layer.
 */
import {
    Fn, If, attribute, cameraProjectionMatrix, cameraViewMatrix, exp, float,
    length, max, min, mix, positionGeometry, pow, sin, smoothstep, step, uv,
    varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { NAVE, TAU, mulberry32 } from './ice-temple-core.js';
import { pierStone } from './ice-temple-plan.js';
import {
    itClearLight, itFxMaterial, itLockLight, itPart, itQuadGeometry,
} from './ice-temple-tsl.js';

function fixtures(plan, detail) {
    const lights = [];
    const shapes = [];
    const rand = mulberry32(7419);
    // Radii in metres. Kind 0 is a pin, 1 a pier, 2 the heart, 3 a shaft.
    const add = (point, kind, width, height, hue) => {
        lights.push(...point, kind);
        shapes.push(width, height, hue, rand() * TAU);
    };
    add([0.26, NAVE.heartY, NAVE.heartZ + 6], 2, 20, 19, 0.6);
    for (const column of plan.columns) {
        if (column.kind !== 'nave') continue;
        const {
            front, centre, size, bay,
        } = pierStone(column);
        add(centre.map((v, k) => v + front[k] * size * 0.78), 1, size * 6.4, size * 8.6, bay % 2 ? 0.24 : 0.82);
    }
    for (const tooth of plan.icicles) {
        if (tooth.length < 2.45 || tooth.z < -74 || tooth.seed > detail * 0.29) continue;
        add([tooth.x, tooth.y - tooth.length, tooth.z + 0.17], 0, 0.87, 1.32, tooth.seed);
    }
    for (const crystal of plan.crystals) {
        if (crystal.kind === 'heart' || crystal.base[2] < -47 || crystal.seed > detail * 0.19) continue;
        const reach = crystal.length / Math.hypot(...crystal.dir);
        const tip = crystal.base.map((v, k) => v + reach * crystal.dir[k]);
        tip[2] += crystal.radius * 0.36;
        add(tip, 0, 0.47, 0.72, crystal.seed);
    }
    if (detail >= 2) {
        for (const z of [-14, -34, -54, -74]) {
            add([-5.3, 10.1, z], 3, 4.1, 10.4, 0.81);
            if (detail >= 3) add([5.8, 10.1, z - 7], 3, 2.65, 10.4, 0.21);
        }
    }
    return itQuadGeometry(lights.length / 4, {
        aLamp: [new Float32Array(lights), 4],
        aLens: [new Float32Array(shapes), 4],
    });
}

export function createRadiance(u, plan, detail) {
    const geometry = fixtures(plan, detail);
    const material = itFxMaterial('IceTempleRadiance');
    const lamp = attribute('aLamp', 'vec4');
    const lens = attribute('aLens', 'vec4');
    const tint = varyingProperty('vec3', 'itHaloHue');
    const shape = varyingProperty('vec3', 'itHaloShape');
    material.vertexNode = Fn(() => {
        const point = lamp.xyz;
        const shaft = step(2.5, lamp.w);
        const heart = step(1.5, lamp.w).sub(shaft);
        const stone = step(0.5, lamp.w).sub(step(1.5, lamp.w));
        const wave = itClearLight(u, point.z).toVar();
        const lock = itLockLight(u, point);
        const dz = point.z.sub(u.tide.x).div(u.tide.y);
        const sweep = exp(dz.mul(dz).negate()).toVar();
        const phase = sin(u.auroraClock.mul(0.69).add(lens.w)).mul(0.5).add(0.5).toVar();
        const twinkle = pow(phase, 19);
        const colour = mix(mix(u.auroraC, u.auroraB, lens.z), u.auroraA, sweep.mul(0.65));
        const hue = mix(colour, u.heartColor, heart);
        const power = mix(twinkle.mul(1.6), sweep.mul(0.6).add(phase.mul(0.37)).add(0.46), step(0.5, lamp.w));
        const base = hue.mul(u.ambient).mul(power).mul(heart.mul(u.heartPower).add(1));
        const pulse = wave.rgb.mul(0.62).add(lock.mul(1.12)).add(u.resColor.mul(u.resonance).mul(0.52));
        const light = base.add(pulse.mul(stone.add(shaft.mul(0.32)).add(0.14)));
        tint.assign(light.div(max(max(light.r, light.g), light.b).mul(0.33).add(1)));
        shape.assign(vec3(shaft, phase, heart));
        const extent = positionGeometry.xy.mul(lens.xy).mul(2);
        const view = cameraViewMatrix.mul(vec4(point, 1)).toVar();
        const slant = shaft.mul(extent.y).mul(phase.mul(0.1).add(0.51));
        return cameraProjectionMatrix.mul(vec4(view.xy.add(extent).sub(vec2(slant, 0)), view.z, 1));
    })();
    material.fragmentNode = Fn(() => {
        const q = uv().mul(2).sub(1).toVar();
        const d = q.abs().toVar();
        const gain = float(0).toVar();
        If(shape.x.greaterThan(0.5), () => {
            const m = q.x.add(shape.y.mul(0.17));
            const beams = sin(m.mul(14)).mul(0.35).add(sin(m.mul(33)).mul(0.19)).add(0.68);
            const taper = float(1).sub(smoothstep(0.0, 0.98, d.x)).mul(float(1).sub(smoothstep(0.52, 1, d.y)));
            gain.assign(taper.mul(beams).mul(q.y.mul(0.032).add(0.073)));
        }).Else(() => {
            const r = length(q).toVar();
            const axis = min(d.x.mul(0.76), d.y).toVar();
            const rays = exp(axis.mul(-110)).mul(exp(r.mul(-5.4)));
            const core = exp(r.mul(-7.3)).mul(0.49).add(exp(r.mul(-36)).mul(2.1));
            const veil = exp(r.mul(r).mul(-5.3)).mul(0.13);
            gain.assign(core.add(veil).add(rays.mul(shape.y.add(0.54)))
                .mul(float(1).sub(smoothstep(0.65, 1, r))).mul(shape.z.mul(0.52).add(1)));
        });
        return vec4(tint.mul(gain), 0);
    })();
    return itPart('IceTempleRadiance', geometry, material, 19, false);
}
