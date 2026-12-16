import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, cos, float, fract, fwidth, length, max, min, mix,
    positionGeometry, select, sin, smoothstep, vec2, vec3, vec4,
} from 'three/tsl';
import { LUNA_VERTICES, LUNA_FACES } from './moonlit-greenhouse-luna-mesh.js';

const unpack = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Reflect the sculpt about the thorax. Each wing hinges separately from the body and antennae. */
export function lunaGeometry(count) {
    const data = new DataView(unpack(LUNA_VERTICES).buffer);
    const triangles = new Uint16Array(unpack(LUNA_FACES).buffer);
    const position = [];
    const marks = [];
    const index = [];
    const mirror = [];
    for (const sign of [1, -1]) {
        for (let i = 0; i < data.byteLength; i += 9) {
            const kind = data.getUint8(i + 8);
            if (sign < 0 && kind === 3) continue;
            mirror[i / 9] = position.length / 3;
            position.push(
                (sign * data.getInt16(i, true)) / 10000,
                data.getInt16(i + 2, true) / 10000,
                data.getInt16(i + 4, true) / 10000,
            );
            marks.push(data.getUint8(i + 6) / 255, data.getUint8(i + 7) / 255, kind);
        }
        for (let i = 0; i < triangles.length; i += 3) {
            const a = triangles[i];
            if (sign < 0 && data.getUint8(a * 9 + 8) === 3) continue;
            index.push(mirror[a], mirror[triangles[i + (sign > 0 ? 1 : 2)]], mirror[triangles[i + (sign > 0 ? 2 : 1)]]);
        }
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aSilk', new THREE.Float32BufferAttribute(marks, 3));
    geometry.setAttribute('aVisit', new THREE.InstancedBufferAttribute(new Float32Array([-1, 0.7, 1, 4.85]), 2));
    geometry.setIndex(index);
    geometry.instanceCount = count;
    return geometry;
}

/** Two close visitors on separate circuits between the moth orchids and the lanterns. */
export function createLuna({ U, tier }) {
    const geometry = lunaGeometry(tier.moths >= 8 ? 2 : 1);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    material.name = 'moonlit-greenhouse-luna';
    const silk = attribute('aSilk', 'vec3');
    const visit = attribute('aVisit', 'vec2');
    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const t = U.time;
        const side = visit.x;
        const ph = visit.y;
        const fly = U.garden.w;
        const slow = t.mul(ph.mul(0.026).add(0.29)).add(ph);
        const stroll = sin(slow).mul(0.5).add(0.5);
        const lift = sin(slow.mul(1.7).add(0.81)).mul(0.55).add(cos(slow.mul(0.61)).mul(0.48));
        const nectar = smoothstep(0.04, 0.6, stroll);
        const out = smoothstep(0.3, 0.96, stroll).mul(fly);
        const visitAge = clamp(t.sub(U.aisleCues.w).sub(ph.mul(0.23)).div(5), 0, 1);
        const rise = sin(visitAge.mul(Math.PI)).pow2().mul(fly);
        const wide = min(U.aspect.mul(0.78), 1);
        const x = float(2.48).add(cos(slow).mul(0.43).mul(fly)).sub(rise.mul(0.51));
        const y = float(2.51).add(lift.mul(fly)).add(rise.mul(1.12)).add(sin(t.mul(3.17).add(ph)).mul(fly).mul(0.053));
        const z = float(-1.07).sub(out.mul(2.04)).add(sin(slow.mul(2.12)).mul(fly).mul(0.47));
        const home = vec3(side.mul(x).mul(wide), y, z);
        const tail = clamp(p.y.negate(), 0, 1);
        const beat = t.mul(ph.mul(0.52).add(19.2)).add(ph).sub(tail.mul(1.04));
        const open = sin(beat).mul(0.59).mul(fly).mul(nectar.mul(0.8).add(0.26))
            .add(0.43);
        const hinge = select(silk.z.lessThan(2.5), open, float(0));
        const span = max(abs(p.x).sub(0.021), 0);
        const dx = p.x.add(span.mul(p.x.sign()).mul(cos(hinge).sub(1)));
        const dz = p.z.add(span.mul(sin(hinge)));
        const tilt = sin(slow.mul(1.22)).mul(fly).mul(0.38).add(0.46);
        const dy = p.y.mul(cos(tilt)).sub(dz.mul(sin(tilt)));
        const roll = side.mul(sin(slow.mul(1.54)).mul(fly).mul(0.69).add(0.25));
        const world = vec3(
            dx.mul(cos(roll)).sub(dy.mul(sin(roll))),
            dy.mul(cos(roll)).add(dx.mul(sin(roll))),
            dz.mul(cos(tilt)).add(p.y.mul(sin(tilt))),
        );
        return home.add(world.mul(side.mul(0.023).add(0.204)));
    })();
    material.colorNode = Fn(() => {
        const uv = clamp(silk.xy, 0, 1);
        const hind = silk.z.greaterThan(0.5);
        const centre = select(hind, vec2(0.49, 0.54), vec2(0.47, 0.43));
        const q = uv.sub(centre).mul(vec2(1.2, 0.88));
        const r = length(q);
        const aa = clamp(fwidth(r), 0.008, 0.08);
        const disc = (size) => float(1).sub(smoothstep(float(size).sub(aa), float(size).add(aa), r));
        const costa = float(1).sub(smoothstep(0.035, 0.128, uv.y));
        const veins = abs(fract(uv.y.mul(6).add(uv.x.mul(0.84))).sub(0.5));
        const rib = float(1).sub(smoothstep(0, 0.095, veins));
        const shade = mix(vec3(0.046, 0.39, 0.24), vec3(0.56, 0.94, 0.61), uv.x.mul(0.8).add(0.16));
        const jade = shade.mul(float(1).sub(rib.mul(0.27))).mul(U.night.moonlight.add(vec3(0.45, 0.32, 0.21)));
        const border = max(costa, smoothstep(0.9, 0.99, uv.y));
        const plum = vec3(0.17, 0.022, 0.068);
        const edged = mix(jade, plum, border);
        const eye = mix(mix(plum, vec3(1, 0.48, 0.086), disc(0.088)), vec3(0.032, 0.1, 0.16), disc(0.062));
        const pupil = mix(eye, vec3(1.7, 1.65, 1.1), disc(0.034));
        const wing = mix(edged, pupil, disc(0.121));
        const lace = select(silk.z.lessThan(2.5), edged, vec3(0.95, 0.72, 0.42));
        const colour = select(silk.z.lessThan(1.5), wing, lace);
        const level = U.queen.x.mul(0.41).add(U.moonLight.mul(0.44)).add(0.25);
        return vec4(colour.mul(level).mul(float(1).sub(U.hush.mul(0.68))), 1);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return {
        mesh,
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
        },
    };
}
