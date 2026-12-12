/** The night market's round signs. Three colours of glass and a fourth circuit
 * for the moving glints, packed with the same bender as the campaign logos. */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, exp, float, floor, fwidth, length, max, mix, positionGeometry,
    positionWorld, sin, smoothstep, step, texture, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { marketAtlas } from './neon-district-logos.js';
import {
    ndAtmosphere, ndClearLight, ndLockLight, ndQuadGeometry, ndWrapZ,
} from './neon-district-tsl.js';

export function createMarquees(u, signs) {
    const { data, size } = marketAtlas();
    const sheet = new THREE.DataTexture(data, size, size);
    sheet.magFilter = THREE.LinearFilter;
    sheet.minFilter = THREE.LinearMipmapLinearFilter;
    sheet.generateMipmaps = true;
    sheet.needsUpdate = true;

    const centres = new Float32Array(signs.length * 4);
    const lights = new Float32Array(signs.length * 4);
    signs.forEach((s, i) => {
        centres.set([s.x, s.y, s.z, s.radius], i * 4);
        lights.set([...s.rgb, s.art], i * 4);
    });
    const geometry = ndQuadGeometry(signs.length, { aCentre: [centres, 4], aLamp: [lights, 4] });
    const at = attribute('aCentre', 'vec4');
    const lamp = attribute('aLamp', 'vec4');
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
    material.name = 'NeonDistrictMarquees';
    material.fog = false;
    const z = ndWrapZ(at.z.add(u.scroll));
    const centre = vec3(at.xy, z);
    const local = positionGeometry.xy.mul(at.w.mul(2.6));
    material.positionNode = centre.add(vec3(local, 0));
    const pulse = varying(ndClearLight(u, z).rgb.add(ndLockLight(u, centre)), 'ndMarketPulse');
    const p = uv().sub(0.5).mul(2.6);
    const r = length(p);
    const bracket = step(0, p.x.mul(at.x)).mul(step(abs(abs(p.y).sub(0.38)), 0.042));
    material.opacityNode = max(step(r, 1), bracket);
    material.colorNode = Fn(() => {
        const cell = floor(lamp.w.add(0.5));
        const top = floor(cell.mul(0.5));
        const st = clamp(p.mul(0.5).add(0.5), 0.01, 0.99).add(vec2(cell.sub(top.mul(2)), top)).mul(0.5);
        const field = texture(sheet, st).toVar();
        const d = vec4(1).sub(field);
        const aa = clamp(fwidth(d).mul(0.46), 0.045, 0.3);
        const hot = vec4(1).sub(smoothstep(vec4(0.155).sub(aa), vec4(0.155).add(aa), d));
        const tube = hot.mul(1.95).add(field.mul(field).mul(0.68));
        const a = mix(lamp.rgb, u.accentB, u.power.mul(0.33));
        const b = mix(vec3(1, 0.57, 0.09), vec3(1, 0.05, 0.28), step(0.8, lamp.g));
        const c = mix(vec3(0.03, 0.86, 1.0), u.accentA, 0.39);
        const phase = at.z.mul(0.4).add(u.drift.mul(5.2)).sub(p.y.mul(3.2));
        const chase = sin(phase).mul(0.37).add(0.63);
        const logo = a.mul(tube.x).add(b.mul(tube.y)).add(c.mul(tube.z))
            .add(vec3(1.0, 0.83, 0.55).mul(tube.w).mul(chase));
        const ring = abs(r.sub(0.925));
        const rim = exp(ring.mul(-25)).mul(0.43).add(float(1).sub(smoothstep(0.008, 0.024, ring)).mul(1.5));
        const broken = smoothstep(0.055, 0.12, abs(p.y)).mul(smoothstep(0.035, 0.1, abs(p.x)));
        const trim = mix(a, c, smoothstep(-0.4, 0.4, p.y)).mul(rim).mul(broken);
        const metal = vec3(0.006, 0.007, 0.016).add(a.mul(0.026))
            .add(vec3(0.115, 0.081, 0.05).mul(smoothstep(0.95, 0.98, r)).mul(p.y.mul(0.5).add(0.56)));
        const lit = logo.add(trim).mul(u.neon).add(pulse.mul(0.85).mul(rim.add(field.r)));
        return ndAtmosphere(u, metal.add(lit), positionWorld);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    return {
        mesh, material, geometry, dispose: () => sheet.dispose(),
    };
}
